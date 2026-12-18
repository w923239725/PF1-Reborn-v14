import { afterEach, expect, it, vi } from "vitest";
import { actorRules, ruleValue } from "../src/character/house";
import { protectedPath } from "../src/character/actor";
import { catalog } from "../src/content/catalog";
import { itemRefs } from "../src/governance/changes";
import { buffSources } from "../src/item/buff";
import { formula } from "../src/item/changes";
import { baseDetails, validateDetails } from "../src/item/details";
import { itemEditor } from "../src/item/service";
import { pickerIndex } from "../src/picker";
import { packing } from "../src/sheet/inventory-packing";

afterEach(()=>vi.unstubAllGlobals());
const change={kind:"adjust",target:"ac",type:"morale",when:"always",formula:"2",reason:"Practice"};

it("searches mixed scripts and alternatives, then orders Roman and decimal suffixes before paging",()=>{
  const rows=["X","II","3"].map((id,i)=>({id,label:`召唤 ${id}`,aliases:[`Summon ${id}`,"呼唤"],
    group:"spell",tags:["arcane"],state:i?"met":"missing"}));
  const search=pickerIndex(rows);
  expect(search("呼唤ＳＵＭＭＯＮ","arcane").map(r=>r.id)).toEqual(["II","3","X"]);
  expect(search("召唤","spell","missing")).toEqual([rows[0]]);
  expect(search("Summon","gear")).toEqual([]);
  expect(search("召唤　３")).toEqual([rows[2]]);
});

it("opens catalog defaults without allowing an invalid default to poison later edits",()=>{
  const invalid=[];
  for (const e of catalog) {
    try {validateDetails(baseDetails(e.contentId,e.type));}
    catch(error) {invalid.push([e.contentId,error.issues?.[0]]);}
  }
  expect(invalid.slice(0,5)).toEqual([]);
});

it("evaluates only bounded arithmetic and exact class counts",()=>{
  expect(formula("min(5, ceil(@item.level / 3) + @classes.fighter.level)",7,
    [{job:"fighter"},{job:"wizard"}])).toBe(4);
  for (const v of ["-1/0","@classes.fake.level","@item.level.foo","1;return 7","Math.max(1,2)",
    "1000","1".repeat(161),"(".repeat(30)+"3"+")".repeat(30),"floor(1,2)","min(2)","-2**3","1+2)"])
    expect(()=>formula(v)).toThrow(RangeError);
  const data={category:"feat",changes:[change]};
  for (const c of [{target:"system.hp"},{reason:"<img>"},{reason:"\u202e"},{script:"foo"},{formula:"@actor.hp"}])
    expect(()=>validateDetails({...data,changes:[{...change,...c}]})).toThrow();
  expect(()=>validateDetails({...data,actions:[{name:"A",technique:{template:"special",manual:"<img>"}}]})).toThrow();
  expect(()=>validateDetails({...data,activeAction:1,actions:[]})).toThrow();
});

it("keeps only active changes, re-evaluates injury and expires both the preset and its changes",()=>{
  vi.stubGlobal("game",{time:{worldTime:10},settings:{get:()=>({entries:[]})}});
  const item=(id,formula,patch={})=>({id,type:"buff",system:{enabled:true,details:{category:"buff",spell:"heroism",
    level:5,changes:[{...change,formula}],expiresAt:12},...patch}});
  const a={system:{house:{entries:[]},magic:{},hp:{value:9},build:{steps:[{job:"fighter"}]}},
    items:[item("A","3"),item("B","2"),item("C","7",{enabled:false}),item("D","8",{seal:"sealed"}),
      item("E","10",{identified:false})]};
  a.items[1].system.details.changes.push({...change,type:"untyped",when:"wounded",formula:"@classes.fighter.level"});
  expect(ruleValue(10,"ac",actorRules(a,10))).toBe(14);
  a.system.hp.value=10;
  expect(ruleValue(10,"ac",actorRules(a,10))).toBe(13);
  expect(buffSources(a)).toHaveLength(2);
  game.time.worldTime=12;
  expect(actorRules(a,10)).toEqual([]);
  expect(buffSources(a)).toEqual([]);
});

it("accounts for inactive spell actions, blocks direct replacements and never edits a sealed item",async()=>{
  const d=validateDetails({category:"feat",actions:["bless","haste"].map(spell=>({name:spell,technique:{template:"sla",spell}}))});
  expect(itemRefs({details:d}).filter(r=>r.use==="action").map(r=>r.contentId)).toEqual(["bless","haste"]);
  for (const path of ["system.details.changes","system.==details","system.-=details"]) expect(protectedPath(path)).toBe(true);
  vi.stubGlobal("game",{ready:true,user:{isGM:true}});
  const editor=itemEditor({system:{identified:false}},true);
  expect(editor.mode).toBe("read");
  await expect(editor.save({})).rejects.toThrow("Blocked");
});

it("discounts nested contents only within capacity, never through a second weight reduction",()=>{
  const gear=(id,weight,details)=>({id,type:"gear",system:{kind:"gear",weight,quantity:1,carried:true,details}});
  const bag=gear("bag",1,{category:"container",capacity:10,weightPercent:50});
  const box=gear("box",2,{category:"container"}),kit=gear("kit",8);
  const links=JSON.stringify([["box","bag"],["kit","box"]]);
  const pack=()=>packing([kit,bag,box],links);
  expect(pack().weights.get("kit")).toBe(4);
  kit.system.weight=9;
  expect(pack().weights.size).toBe(0);
  expect(pack().overloaded.has("bag")).toBe(true);
  box.system.details.weightPercent=0;
  expect(pack().parents.size).toBe(0);
});
