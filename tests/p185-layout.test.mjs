import {readFileSync} from "node:fs";
import {beforeAll,afterEach,expect,it,vi} from "vitest";
import {protectedPath} from "../src/character/actor";
import {characterDefs} from "../src/sheet/definitions";
import {inventoryDefs} from "../src/sheet/inventory";
import {spellDefs} from "../src/sheet/spells";
import {arrange,builtins,installWidgets,layoutFor,orderSlots,parseBlueprint,preferencesFor,registerLayoutBlueprint,
  widgetRegistry,zonesOf} from "../src/sheet/layout";

beforeAll(async()=>{
  vi.stubGlobal("foundry",{documents:{Combat:class{}}});
  const {combatDefs}=await import("../src/sheet/combat");
  installWidgets([...characterDefs,...inventoryDefs,...spellDefs,...combatDefs]);
});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
function client() {
  const saved={sheetLayout:"classic-pf1",sheetWidgets:{}},mod={active:true};
  vi.stubGlobal("game",{i18n:{lang:"en"},modules:new Map([["fixture",mod]]),
    settings:{settings:new Map([["pf1-reborn.sheetLayout",{}]]),get:(_,key)=>saved[key]}});
  return {saved,mod};
}
it("uses the same registered widget set in both full blueprints; the two specialist views stay scoped",()=>{
  client();
  const [classic,modern]=builtins();
  const ids=b=>new Set(zonesOf(b).flatMap(z=>z.widgets.map(w=>w.id)));
  expect(classic.tabs.map(t=>t.id)).toEqual(["summary","attributes","combat","inventory","features","skills","spells","buffs","biography","notes"]);
  expect(ids(classic)).toEqual(new Set(widgetRegistry.keys()));
  expect(ids(modern)).toEqual(ids(classic));
  expect(ids(layoutFor("loot"))).toEqual(new Set(["header-identity","inventory-grouped","encumbrance","wealth","notes"]));
  expect(ids(layoutFor("npc",true))).toContain("combat-core");
  expect(readFileSync("public/layout-classic.css","utf8")).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\[data-pf1-theme=/i);
});
it("applies per-layout slot and widget choices without mutating the definitions or affecting fallback",()=>{
  const {saved,mod}=client();
  const b=builtins()[0],id="fixture--test";
  const spec={...b,moduleId:"fixture",id,defaults:{"combat-core":{hidden:["initiative"]}}};
  const fields=widgetRegistry.get("combat-core").fields;
  vi.useFakeTimers();
  const off=registerLayoutBlueprint(spec);
  try {
    saved.sheetLayout=id;
    const active=layoutFor("character");
    expect(active.id).toBe(id);
    active.header.widgets.pop();
    expect(layoutFor("character").header.widgets).toHaveLength(2);
    saved.sheetWidgets[id]={widgets:{"combat-core":{order:["cmb"]}},zones:{summary:{hidden:["quick-actions"],order:["speeds-senses"]}}};
    const prefs=preferencesFor(active);
    const visible=orderSlots(fields,active,prefs,"combat-core").map(s=>s[0]);
    expect(visible[0]).toBe("cmb");
    expect(visible).not.toContain("initiative");
    expect(arrange(active.tabs[0].widgets,w=>w.id,prefs.zones.summary).map(w=>w.id))
      .toEqual(["speeds-senses","combat-core","defenses-table"]);
    expect(()=>parseBlueprint({...spec,defaults:{"combat-core":{hidden:["__proto__"]}}})).toThrow();
    expect(()=>parseBlueprint({...spec,header:{...spec.header,id:"prototype"}})).toThrow();
    mod.active=false;
    vi.advanceTimersByTime(501);
    mod.active=true;
    expect(layoutFor("character").id).toBe("classic-pf1");
    expect(orderSlots(fields,b,preferencesFor(b),"combat-core")).toEqual(fields);
  } finally {off();}
});
it("protects personal packing against token deltas, deletion and replacement",()=>{
  for (const key of ["flags.pf1-reborn.personalPacking","delta.flags.pf1-reborn.-=personalPacking",
    "flags.pf1-reborn.==personalPacking","delta.==flags.pf1-reborn"]) expect(protectedPath(key)).toBe(true);
});
