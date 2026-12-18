import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { marked } from "marked";
import ts from "typescript";
import { afterEach, expect, it, vi } from "vitest";
import { preset } from "../src/economy/shop/config";
import { stages } from "../src/lifecycle";
import { initPanels } from "../src/sdk/display";
import { applyTheme, currentTheme } from "../src/sdk/skin";

const text = file => readFileSync(file, "utf8");
const system = JSON.parse(text("public/system.json"));
const manuals = ["docs/MODDING.md", "docs/MODDING.en.md"];

// JS arity alone cannot distinguish trailing options, defaults or parameter types.
// Resolve shorthand exports to their declarations without loading a second type checker.
function signatures() {
  const parse = file => ts.createSourceFile(file, text(file), ts.ScriptTarget.Latest, true);
  const entry = parse("src/integrations.ts");
  const declarations = new Map();
  for (const statement of entry.statements) {
    if (ts.isFunctionDeclaration(statement)) declarations.set(statement.name.text, statement);
    if (!ts.isImportDeclaration(statement) || statement.importClause?.isTypeOnly) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const file = resolve(dirname(entry.fileName), `${statement.moduleSpecifier.text}.ts`);
    const source = parse(file);
    for (const spec of bindings.elements) {
      const fn = source.statements.find(s => ts.isFunctionDeclaration(s) &&
        s.name?.text === (spec.propertyName ?? spec.name).text);
      if (fn) declarations.set(spec.name.text, fn);
    }
  }
  const api = entry.statements.filter(ts.isVariableStatement).flatMap(s => s.declarationList.declarations)
    .find(d => d.name.getText() === "apiV1").initializer.arguments[0];
  return new Map(api.properties.flatMap(property => {
    const name = property.name.text;
    const fn = ts.isMethodDeclaration(property) ? property : declarations.get(name);
    if (!fn) return [];
    const async = fn.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
    const args = fn.parameters.map(p => p.getText().replace(/\s/g, "")).join(",");
    const firstDefault = fn.parameters.findIndex(p => p.initializer);
    return [[name, {signature:`${async ? "async " : ""}${name}(${args})`,
      arity:firstDefault < 0 ? fn.parameters.length : firstDefault}]];
  }));
}

const expected = signatures();
afterEach(() => vi.unstubAllGlobals());

it("registers a detached sheet topology through v1, rejects executable data and releases it exactly once",async()=>{
  const mod={id:"layout-fixture",active:true};
  await host(mod);
  const {registerLayoutBlueprint}=game.system.api.v1;
  const {layoutChoices}=await import("../src/sheet/layout");
  const spec={moduleId:mod.id,id:"layout-fixture--brief",name:"Brief",mode:"flow",
    header:{id:"identity",name:"Identity",widgets:[{id:"header-identity"}]},
    zones:[{id:"stats",name:"Stats",widgets:[{id:"combat-core"}]}]};
  const trap=vi.fn();
  expect(()=>registerLayoutBlueprint({...spec,header:Object.defineProperty({},"id",{enumerable:true,get:trap})})).toThrow();
  expect(trap).not.toHaveBeenCalled();
  for (const extra of [{moduleId:"other"},{tabs:spec.zones},{run:()=>{}},{name:"<script>"},
    {zones:[{...spec.zones[0],widgets:[{id:"combat-core",colSpan:2}]}]},{zones:[spec.header]},
    {defaults:{"combat-core":{hidden:["notDefined"]}}},{zones:new Array(1)}])
    expect(()=>registerLayoutBlueprint({...spec,...extra})).toThrow();
  const off=registerLayoutBlueprint(spec);
  try {
    spec.name="Mutated";
    expect(layoutChoices()[spec.id]).toBe("Brief");
    expect(()=>registerLayoutBlueprint(spec)).toThrow();
    mod.active=false;
    expect(layoutChoices()[spec.id]).toBeUndefined();
  } finally {off();off();}
  mod.active=true;
  const replacement=registerLayoutBlueprint(spec);
  try {off();expect(layoutChoices()[spec.id]).toBe("Mutated");} finally {replacement();}
});

async function host(mod) {
  const hooks = new Map();
  vi.stubGlobal("Hooks", {
    on(name, fn) {
      if (!hooks.has(name)) hooks.set(name, []);
      hooks.get(name).push(fn);
    },
    once:vi.fn()
  });
  const user = {id:"observer", isGM:false};
  const settings = {theme:mod && `${mod.id}--lake`, economy:true, externalTrade:false};
  vi.stubGlobal("game", {system:{id:system.id}, modules:new Map(mod ? [[mod.id, mod]] : []),
    user, users:new Map([[user.id, user]]), i18n:{lang:"en", localize:key => key},
    settings:{register:vi.fn(), get:(_, key) => settings[key]}});
  vi.stubGlobal("foundry", {documents:{Combat:class {}}});
  const {initIntegrations} = await import("../src/integrations");
  initIntegrations();
  initPanels();
  return (name, ...args) => {
    for (const fn of hooks.get(name) ?? []) fn(...args);
  };
}

function card() {
  const css = new Map(), children = new Set();
  const root = {
    dataset:{}, isConnected:true,
    style:{setProperty:(key, value) => css.set(key, value), removeProperty:key => css.delete(key)},
    ownerDocument:{createElement:() => ({
      dataset:{},
      attachShadow({mode}) {
        expect(mode).toBe("closed");
        this.lines = [];
        const lines = this.lines;
        return {append:row => lines.push(row.textContent), get childElementCount() {return lines.length;}};
      },
      remove() {children.delete(this);}
    })},
    append:node => children.add(node),
    querySelector:selector => selector === "[data-reborn-panels]" ?
      [...children].find(node => node.dataset.rebornPanels !== undefined) : null
  };
  const html = {querySelector:selector => selector === ".reborn-card" ? root : null};
  const sheet = {actor:{type:"npc", visible:true, testUserPermission:(_, level) => level === "OBSERVER"}};
  return {root, html, sheet, children, css};
}

it.each(manuals)("N06: %s matches the published API and runs and unloads its actual example", async file => {
  const markdown = text(file);
  const tokens = marked.lexer(markdown);
  const [manifest, script] = tokens.filter(token => token.type === "code");
  const mod = {...JSON.parse(manifest.text), active:true};
  const fire = await host(mod);
  const api = game.system.api.v1;
  expect(Object.isFrozen(api)).toBe(true);
  expect(api.version).toBe(1);
  expect(Object.keys(api).sort()).toEqual(["version","preferences","themeTokens",...expected.keys()].sort());
  const index = marked.lexer(text("docs/FEATURE_INDEX.md"));
  const members = index.find(t => t.type === "table" && t.header[0].text.includes("Member"));
  expect(members.rows.map(([cell]) => cell.tokens[0].text).sort()).toEqual(Object.keys(api).sort());
  const rows = tokens.find(t => t.type === "table").rows.map(([cell]) => cell.tokens[0].text);
  expect(rows.sort()).toEqual([...expected.values()].map(v => v.signature).sort());
  for (const [name, {arity}] of expected) {
    expect(api[name], name).toBeTypeOf("function");
    expect(api[name].length, name).toBe(arity);
  }
  for (const key of ["preferences", "themeTokens"]) {
    expect(Object.isFrozen(api[key])).toBe(true);
    expect(markdown).toContain(`\`${key}\``);
  }
  for (const key of [...api.themeTokens, ...stages]) expect(markdown).toContain(`\`${key}\``);
  for (const [family, types] of Object.entries(system.documentTypes))
    for (const key of Object.keys(types)) expect(markdown).toContain(`\`${family}.${key}\``);

  expect(mod.esmodules).toEqual(["main.mjs"]);
  expect(currentTheme()).toBe("fantasy");
  const url = `data:text/javascript,${encodeURIComponent(script.text)}#${file}`;
  await import(/* @vite-ignore */ url);
  expect(Hooks.once).toHaveBeenCalledExactlyOnceWith("ready", expect.any(Function));
  const start = Hooks.once.mock.calls[0][1];
  const {root, html, sheet, children, css} = card();
  try {
    for (const [lang, line] of [["cn", "卡片类型: npc"], ["en", "Sheet type: npc"]]) {
      start();
      game.i18n.lang = lang;
      fire("renderCreatureSheet", sheet, html);
      applyTheme(root);
      expect(children.size).toBe(1);
      expect(root.querySelector("[data-reborn-panels]").lines).toEqual([line]);
      expect(root.dataset.pf1Theme).toBe("reborn-notes--lake");
      expect(Object.fromEntries(css)).toEqual({"--pf1-theme-accent":"#087f8c", "--pf1-theme-accent-text":"#ffffff"});
      for (let attempt = 0; attempt < 2; attempt++) {
        mod.api.stop();
        expect(children.size).toBe(0);
        expect(css.size).toBe(0);
        expect(root.dataset.pf1CustomTheme).toBeUndefined();
        expect(root.dataset.pf1Theme).toBe("fantasy");
        expect(currentTheme()).toBe("fantasy");
      }
    }
  } finally {
    mod.api?.stop();
    fire("closeApplicationV2", sheet);
  }
});

it("quotes through api.v1 with distinct frozen physical and virtual revision contracts", async () => {
  await host();
  const api = game.system.api.v1;
  const id = n => String(n).padStart(16, "0");
  const visible = {visible:true, testUserPermission:() => true};
  const item = {...visible, id:id(1), name:"Bag", type:"gear", system:{quantity:3, price:125},
    _stats:{modifiedTime:52}, getFlag:() => undefined};
  const buyer = {...visible, id:id(2), type:"character", system:{wallet:{pp:0, gp:100, sp:0, cp:0}}};
  const shop = {...visible, id:id(3), type:"npc", system:{venue:"shop"}, items:new Map([[item.id,item]])};
  const config = preset("smallTown", id(5));
  const market = {...visible, id:id(4), type:"npc", system:{venue:"market"},
    getFlag:(_, key) => key === "virtualShop" ? config : undefined};
  Object.assign(game, {scenes:[], combats:[], actors:new Map([buyer, shop, market].map(a => [a.id,a])),
    packs:new Map([["pf1-reborn.content", {...visible, documentName:"Item"}]])});

  const transfer = {shop:shop.id, buyer:buyer.id, item:item.id, quantity:2};
  const physical = api.quoteTransfer(transfer);
  expect(Object.isFrozen(physical)).toBe(true);
  expect(physical).toEqual({...transfer, name:item.name, stock:3, price:250, revision:52});
  expect(Number.isSafeInteger(physical.revision)).toBe(true);

  const order = {shop:market.id, buyer:buyer.id, key:"gear-backpack", action:"buy", quantity:2};
  const pending = api.quoteVirtualShop(order);
  expect(pending).toBeInstanceOf(Promise);
  const virtual = await pending;
  expect(Object.isFrozen(virtual)).toBe(true);
  expect(virtual).toEqual({...order, name:expect.any(String), cycle:config.cycle, readOnly:false,
    revision:expect.stringMatching(/^[0-9a-f]{64}$/), unit:expect.any(Number), price:virtual.unit * order.quantity});
});
