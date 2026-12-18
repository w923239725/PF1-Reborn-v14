import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { defaultPalette } from "../src/preferences";
import { applyAppearance, contrast, watchSkin } from "../src/sdk/skin";
import { initStyle, openStyle } from "../src/sdk/style";
import { initLayouts } from "../src/sheet/layout";

vi.mock("../src/character/parchment",()=>({syncParchment:vi.fn(),syncSheetThemePicker:vi.fn()}));

const scope="pf1-reborn";
afterEach(()=>vi.unstubAllGlobals());

function client(saved={},fallback="parchment") {
  const hooks={},settings=new Map(),storage=new Map(Object.entries(saved).map(([k,v])=>[`${scope}.${k}`,v]));
  const values={theme:fallback,...saved};
  const set=vi.fn(async(_,key,value)=>{
    values[key]=value;
    storage.set(`${scope}.${key}`,value);
    settings.get(`${scope}.${key}`)?.onChange?.();
  });
  vi.stubGlobal("game",{i18n:{lang:"en",localize:key=>key},modules:new Map(),settings:{
    settings,storage:new Map([["client",storage]]),get:(_,key)=>values[key],set,
    register(namespace,key,config){
      settings.set(`${namespace}.${key}`,{...config,namespace,key});
      values[key]??=config.default;
    }
  }});
  vi.stubGlobal("Hooks",{on:(key,fn)=>hooks[key]=fn});
  initLayouts();
  initStyle();
  const card={dataset:{},style:{setProperty(){},removeProperty(){}}};
  watchSkin(()=>applyAppearance(card));
  applyAppearance(card);
  return {values,card,set,setup:hooks.setup};
}

it("migrates only an explicitly saved fantasy choice and never reinterprets a later color change",async()=>{
  const fresh=client();
  await fresh.setup();
  expect(fresh.card.dataset).toMatchObject({pf1Theme:"parchment",pf1Layout:"classic-pf1",pf1Shape:"classic",pf1Density:"compact"});
  const implicit=client({},"fantasy");
  await implicit.setup();
  expect(implicit.values).toMatchObject({sheetLayout:"classic-pf1",sheetShape:"classic",sheetDensity:"compact"});
  const old=client({theme:"fantasy"});
  await old.setup();
  expect(old.card.dataset).toMatchObject({pf1Theme:"fantasy",pf1Layout:"modern-dashboard",pf1Shape:"chamfered",pf1Density:"comfortable"});
  await old.set(scope,"sheetShape","rounded");
  await old.set(scope,"sheetLayout","classic-pf1");
  await old.setup();
  expect(old.card.dataset).toMatchObject({pf1Theme:"fantasy",pf1Layout:"classic-pf1",pf1Shape:"rounded",pf1Density:"comfortable"});
  const user=client({theme:"fantasy",sheetDensity:"spacious"});
  await user.setup();
  expect(user.values).toMatchObject({sheetLayout:"classic-pf1",sheetShape:"classic",sheetDensity:"spacious"});
});

it("normalizes legacy colors while keeping existing axes, rollback values and unavailable modules intact",async()=>{
  const legacy=client({theme:"legacy",sheetLayout:"modern-dashboard",sheetShape:"rounded"});
  await legacy.setup();
  expect(legacy.values).toMatchObject({theme:"parchment",sheetLayout:"modern-dashboard",sheetShape:"rounded",sheetDensity:"compact"});
  await legacy.set(scope,"theme","legacy");
  await legacy.setup();
  applyAppearance(legacy.card);
  expect(legacy.values.theme).toBe("legacy");
  expect(legacy.card.dataset).toMatchObject({pf1Theme:"parchment",pf1Layout:"modern-dashboard",pf1Shape:"rounded"});
  const module=client({theme:"example--lake",sheetLayout:"example--tiles"});
  await module.setup();
  expect(module.values).toMatchObject({theme:"example--lake",sheetLayout:"example--tiles"});
  expect(module.card.dataset).toMatchObject({pf1Theme:"fantasy",pf1Layout:"classic-pf1"});
});

it("previews WCAG AA on input, commits just one axis at a time and restores the custom colors",async()=>{
  const {values,set}=client();
  const ownerDocument={createElement:()=>({})};
  const controls={};
  const control=selector=>controls[selector]??=Object.assign(new EventTarget(),{
    ownerDocument,children:[],dataset:{},value:"",replaceChildren(...children){this.children=children;},
    querySelector:control
  });
  const panel=control("panel");
  panel.isConnected=true;
  panel.style={setProperty(){},removeProperty(){}};
  let content;
  vi.stubGlobal("foundry",{utils:{escapeHTML:v=>v},applications:{api:{DialogV2:class {
    constructor(options){content=options.content;this.element={querySelector:()=>panel};}
    async render(){}
  }}}});
  await openStyle();
  expect(content.match(/<select /g)).toHaveLength(4);
  expect(content).toContain("data-style-customize");
  const theme=control('select[name="theme"]'),fields=control("fieldset"),status=control("output");
  expect(fields.hidden).toBe(true);
  theme.value="custom";
  theme.dispatchEvent(new Event("change"));
  await vi.waitFor(()=>expect(fields.hidden).toBe(false));
  expect(set).toHaveBeenCalledExactlyOnceWith(scope,"theme","custom");
  expect(contrast("#ffffff","#000000")).toBe(21);
  control('input[name="text"]').value="#767676";
  control('input[name="surface"]').value="#ffffff";
  control('input[name="background"]').value="#ffffff";
  fields.dispatchEvent(new Event("input"));
  expect(status.textContent).toContain("Reborn.Style.muted");
  expect(status.dataset.low).toBe("true");
  control('input[name="background"]').value=defaultPalette.background;
  control('input[name="surface"]').value=defaultPalette.surface;
  control('input[name="text"]').value=defaultPalette.background;
  fields.dispatchEvent(new Event("input"));
  expect(status.textContent).toContain("1.00:1");
  expect(status.dataset.low).toBe("true");
  expect(set).toHaveBeenCalledOnce();
  fields.dispatchEvent(new Event("change"));
  await vi.waitFor(()=>expect(fields.disabled).toBe(false));
  expect(values.customPalette.text).toBe(defaultPalette.background);
  control("[data-palette-reset]").dispatchEvent(new Event("click"));
  await vi.waitFor(()=>expect(status.dataset.low).toBe("false"));
  const count=status.textContent.split("\n").length-1;
  for (const code of ["cn","en"]) {
    const {pass}=JSON.parse(readFileSync(`public/lang/${code}.json`,"utf8")).Reborn.Style;
    expect.soft(pass).toContain(String(count));
  }
  expect(values).toMatchObject({theme:"custom",customPalette:defaultPalette,sheetDensity:"compact",sheetShape:"classic"});
});

it("paints the owning Reborn dialog, skips unrelated dialogs and leaves mounted blueprint DOM and layout intact",async()=>{
  const {values}=client({theme:"legacy",sheetShape:"rounded"});
  vi.stubGlobal("foundry",{documents:{Combat:class{}},applications:{instances:new Map()}});
  const {skin}=await import("../src/hud/dock");
  const {syncParchment,syncSheetThemePicker}=await import("../src/character/parchment");
  function element(selector,dataset={}) {
    return {dataset,style:{},matches:s=>s.split(",").includes(selector),querySelector:()=>null};
  }
  const marker=element(".pf1-reborn-prep"),own=element("dialog.application"),other=element("dialog.application");
  own.querySelector=selector=>selector.includes("pf1-reborn-")?marker:null;
  const sheet=element("[data-pf1-theme]",{sheetRoot:"",sheetMode:"tabbed",pf1Layout:"loot-box"});
  const card=element(".reborn-card");
  card.querySelector=selector=>selector.includes("data-sheet-root")||selector.includes("data-dashboard")?sheet:null;
  const doc={querySelectorAll:()=>[other,card,sheet,own]};
  skin(doc);
  values.theme="emerald-grove";
  values.sheetDensity="spacious";
  skin(doc);
  for (const el of [own,marker,card,sheet]) expect(el.dataset).toMatchObject({
    pf1Theme:"emerald-grove",pf1Shape:"rounded",pf1Density:"spacious"
  });
  expect(own.dataset.pf1PanelWindow).toBe("");
  expect(other.dataset).toEqual({});
  expect(sheet.dataset.pf1Layout).toBe("loot-box");
  expect(syncParchment).not.toHaveBeenCalled();
  expect(syncSheetThemePicker).not.toHaveBeenCalled();
});
