import { afterEach, expect, it, vi } from "vitest";
import { apply, collect, decode, diff, encode, rollback, saved } from "../src/presets/settings";
import { baseline } from "../src/spells/schema";
import { chronicleSettings } from "../src/preferences";
import { defaultBars } from "../src/hud/bars-state";
import { defaultDirectories } from "../src/exchange/directories";

afterEach(()=>vi.unstubAllGlobals());
const scope="pf1-reborn";
const rule={kind:"bonus",target:"attack",amount:2,ability:"dex",type:"morale",when:"always",reason:"Table rule"};
function fixture(){
  const gm={id:"gm",isGM:true,active:true};
  const registrations=new Map(),values=new Map(),store=new Map();
  function add(namespace,key,type,value,area="world",extra={}){
    const id=`${namespace}.${key}`;
    registrations.set(id,{namespace,key,scope:area,type,config:true,...extra});
    values.set(id,value);
  }
  add(scope,"labGM",String,gm.id);
  add(scope,"summons",Array,[]);
  add(scope,"migrationPacks",Object,{});
  add(scope,"house",Object,{entries:[rule],previous:[],gm:"local-only"});
  add(scope,"translations",Object,{[baseline[0].docId]:{name:"示例"}});
  add(scope,"sbc",Boolean,true);
  add(scope,"flow",String,"auto","client");
  add("demo","compact",Boolean,true);
  add("demo","density",Number,2,"world",{range:{min:1,max:5,step:1}});
  add("demo","theme",String,"dawn","client",{choices:{dawn:"A",dusk:"B"}});
  add("demo","apiToken",String,"hidden");
  add("demo","accessKey",Number,451);
  add("demo","actorId",String,"0123456789ABCDEF");
  add("demo","state",Object,{id:9});
  add("demo","endpoint",String,"private");
  const settings={settings:registrations,get:(id,k)=>values.get(`${id}.${k}`),
    set:vi.fn(async(id,k,v)=>{values.set(`${id}.${k}`,v);return v})};
  vi.stubGlobal("localStorage",{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)});
  vi.stubGlobal("game",{world:{id:"first"},settings,modules:new Map([["demo",{active:true}]]),combats:[],
    i18n:{localize:k=>k==="DEMO.Sensitive"?"密钥":k},
    socket:{connected:true},user:gm,users:new Map([[gm.id,gm]])});
  return {values,gm,settings,store,add};
}
it("does not transfer capture consent, even when reading an older preset with all channels enabled",async()=>{
  const {add,values}=fixture();
  for(const [k,v] of Object.entries(chronicleSettings))add(scope,k,Boolean,v);
  add(scope,"chronicleV1",String,"PRIVATE");
  const rows=collect().filter(r=>r.key.startsWith("chronicle"));
  expect(rows).toHaveLength(0);
  const entries=Object.keys(chronicleSettings).map(key=>({module:scope,key,scope:"world",value:true}));
  expect(decode(JSON.stringify({format:"pf1-reborn.preferences",version:1,entries}))).toMatchObject({result:[],blocked:9});
  expect(()=>diff(entries)).toThrow("Invalid");
  expect(values.get(`${scope}.chronicle`)).toBe(false);
  expect(values.get(`${scope}.chronicleGM`)).toBe(false);
});
it("round-trips layout only, restores local pins on rollback, and refuses foreign references and unsafe directories",async()=>{
  const {add,values}=fixture(),layout=defaultBars();
  layout.bars[0].slots=[{row:0,column:0,world:"first",user:"gm",ref:{kind:"macro",uuid:"Macro.1234567890abcdef"}}];
  add(scope,"actionBars",Object,layout,"client");
  add(scope,"loadMode",String,"strict");add(scope,"mediaDirectories",Object,defaultDirectories());
  add(scope,"partyRoster",Object,{members:["hidden"]});
  const pack=encode(collect());
  expect(pack).not.toMatch(/Macro\.|partyRoster|hidden|slots/);
  const {result}=decode(pack);
  const bars=result.find(r=>r.key==="actionBars"),dirs=result.find(r=>r.key==="mediaDirectories");
  expect(()=>diff([{...bars,value:layout}])).toThrow("Invalid");
  expect(()=>diff([{...dirs,value:{...dirs.value,maps:{source:"data",path:"worlds/secret"}}}])).toThrow("Invalid");
  bars.value.bars[0].x=0;
  await apply(diff([bars]));
  expect(values.get(`${scope}.actionBars`).bars[0]).not.toHaveProperty("slots");
  await rollback(saved());
  expect(values.get(`${scope}.actionBars`)).toEqual(layout);
});
it("refuses a commerce handoff before any other preset field is changed when there is unfinished work",async()=>{
  const {add,settings}=fixture();
  add(scope,"externalTrade",Boolean,false);
  const pack={documentName:"JournalEntry",metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE"},
    testUserPermission:()=>false,getDocument:async()=>({getFlag:()=>[{version:1,phase:"undoing",steps:[]}]})};
  game.packs=new Map([["world.rebornledger",pack]]);
  const changes=diff(collect().filter(r=>r.key==="sbc"||r.key==="externalTrade").map(r=>({...r,value:!r.value})));
  await expect(apply(changes)).rejects.toThrow("Pending");
  expect(settings.set).not.toHaveBeenCalled();
});
it("previews and rolls back portable governance, retains absent book rules and never accepts approval history",async()=>{
  const {add,values}=fixture();
  const original={disabledBooks:[],disabledPacks:[],bans:[]};
  const old=encode(collect());
  add(scope,"governance",Object,original);
  const value={disabledBooks:["apg"],disabledPacks:["missing-book"],bans:[{kind:"content",id:"leadership",reason:"Table vote"}]};
  const row=collect().find(r=>r.key==="governance");
  const raw=encode([{...row,value}]);
  expect(decode(old).blocked).toBe(0);
  const preview=diff(decode(raw).result);
  expect(preview).toMatchObject([{before:{value:original},after:{value}}]);
  for (const bad of [{...value,governanceApproval:[]},{...value,bans:[...value.bans,...value.bans]},
    {...value,disabledBooks:["constructor"]},{...value,bans:[{...value.bans[0],reason:"User.0123456789ABCDEF"}]}]) {
    expect(decode(JSON.stringify({...JSON.parse(raw),entries:[{...row,value:bad}]}))).toMatchObject({blocked:1,result:[]});
  }
  await apply(preview);
  expect(values.get(`${scope}.governance`)).toEqual(value);
  await rollback(saved());
  expect(values.get(`${scope}.governance`)).toEqual(original);
});
it("round-trips table preferences but not per-character order or routine data",async()=>{
  const {add,values}=fixture();
  add(scope,"reactionAlert",String,"highlight","client");add(scope,"hudRangeRing",Boolean,true,"client");
  add(scope,"fantasyCursor",Boolean,false,"client");add(scope,"routines",String,"Private","client");
  const rows=collect().filter(r=>["reactionAlert","hudRangeRing","fantasyCursor","routines"].includes(r.key));
  expect(rows).toHaveLength(3);
  const patch=rows.map(r=>({...r,value:r.key==="reactionAlert"?"banner":!r.value}));
  expect(decode(encode(patch).replace('"banner"','"invalid"')).blocked).toBe(1);
  await apply(diff(patch));expect(values.get(`${scope}.reactionAlert`)).toBe("banner");
  await rollback(saved());expect(values.get(`${scope}.reactionAlert`)).toBe("highlight");
  expect(values.get(`${scope}.fantasyCursor`)).toBe(false);expect(values.get(`${scope}.hudRangeRing`)).toBe(true);
});
it("exports only portable settings and current house entries, then skips absent modules",()=>{
  fixture();
  const raw=encode(collect());
  const {result}=decode(raw);
  expect(result.map(r=>r.key)).toEqual(["house","translations","sbc","flow","compact","density","theme"]);
  expect(raw).not.toMatch(/apiToken|accessKey|local-only|previous|actorId|migrationPacks|labGM|summons|endpoint/);
  game.modules.clear();
  expect(decode(raw).missing).toEqual(["demo"]);
  expect(decode(raw).result).toHaveLength(4);
});
it("syncs and rolls back only the GM toolbox switch, not local rosters, maps or receipts",async()=>{
  const {add,values}=fixture();
  add(scope,"gmPrep",Boolean,true);
  add(scope,"prepV1",Object,{scene:"private"});
  const rows=collect().filter(r=>["gmPrep","prepV1"].includes(r.key));
  expect(rows).toMatchObject([{key:"gmPrep",scope:"world",value:true}]);
  expect(()=>encode([{...rows[0],value:{batches:[]}}])).toThrow("Invalid");
  await apply(diff([{...rows[0],value:false}]));
  expect(values.get(`${scope}.gmPrep`)).toBe(false);
  await rollback(saved());
  expect(values.get(`${scope}.gmPrep`)).toBe(true);
});
it("round-trips the world prerequisite mode and rejects unknown modes",async()=>{
  const {add,values}=fixture();
  add(scope,"prerequisiteMode",String,"soft");
  const row=collect().find(r=>r.key==="prerequisiteMode");
  expect(row.scope).toBe("world");
  expect(()=>encode([{...row,value:"ignore"}])).toThrow();
  await apply(diff(decode(encode([{...row,value:"strict"}])).result));
  expect(values.get(`${scope}.prerequisiteMode`)).toBe("strict");
  await rollback(saved());
  expect(values.get(`${scope}.prerequisiteMode`)).toBe("soft");
});
it("transfers only client theme choices and leaves snapshots without theme alone",async()=>{
  const {add,values}=fixture();
  const old=encode(collect());
  add(scope,"theme",String,"fantasy","client");
  expect(diff(decode(old).result)).toEqual([]);
  const row=collect().find(r=>r.module===scope && r.key==="theme");
  expect(row).toMatchObject({scope:"client",value:"fantasy"});
  for(const value of [false,"system","<tag>","constructor"]) {
    expect(()=>encode([{...row,value}])).toThrow("Invalid");
    expect(decode(JSON.stringify({...JSON.parse(old),entries:[{...row,value}]}))).toMatchObject({blocked:1,result:[]});
  }
  for (const value of ["classic","legacy"]) {
    await apply(diff(decode(encode([{...row,value}])).result));
    expect(values.get(`${scope}.theme`)).toBe(value);
    await rollback(saved());
    expect(values.get(`${scope}.theme`)).toBe("fantasy");
  }
});
it("keeps actor translations local during preset export, replacement and rollback",async()=>{
  const {add,values}=fixture();
  const key="actor:demo.actors:creature:item";
  const original={cn:{[key]:{name:"Local only"},haste:{name:"Fast"}}};
  add(scope,"locales",Object,original);
  const rows=collect().filter(r=>r.key==="locales");
  expect(encode(rows)).not.toContain("Local only");
  await apply(diff([{...rows[0],value:{cn:{haste:{name:"New"}}}}]));
  expect(values.get(`${scope}.locales`).cn).toEqual({...original.cn,haste:{name:"New"}});
  await rollback(saved());
  expect(values.get(`${scope}.locales`)).toEqual(original);
});
it("accepts historical locale presets, exports the alias and rolls back to the unmodified local value",async()=>{
  const {add,values}=fixture(),original="Wayang Spellhunter";
  const value={cn:{"trait-metamagic-master":{name:original}}};
  add(scope,"locales",Object,value);
  const rows=collect().filter(r=>r.key==="locales");
  expect(rows).toHaveLength(1);
  const encoded=encode(rows);
  expect(encoded).toContain("Metamagic Master");
  expect(encoded).not.toContain(original);
  const {result,blocked}=decode(encoded.replace("Metamagic Master",original));
  expect(blocked).toBe(0);
  expect(result).toEqual(rows);
  expect(diff(result)).toEqual([]);
  await apply(diff([{...rows[0],value:{cn:{haste:{name:"加速"}}}}]));
  await rollback(saved());
  expect(values.get(`${scope}.locales`).cn["trait-metamagic-master"].name).toBe(original);
});
it("revalidates the imported scope, value and registration, never authorizes a user from a preset",()=>{
  const {gm}=fixture();
  const raw=JSON.parse(encode(collect()));
  raw.entries=[["labGM","gm"],["house",{entries:[{...rule,command:"invalid"}]}],["translations",{foreign:{name:"Bad"}}],
    ["flow","auto"],["demo","x"]].map(([key,value])=>({module:scope,scope:"world",key,value}));
  raw.entries.push({module:"demo",scope:"world",key:"density",value:12});
  expect(decode(JSON.stringify(raw))).toMatchObject({result:[],blocked:6});
  gm.isGM=false;
  expect(()=>decode(JSON.stringify(raw))).toThrow("Unavailable");
  expect(()=>collect()).toThrow("Unavailable");
});
it("captures local history, scopes rollback by world and stops before overwriting later edits",async()=>{
  const {values}=fixture();
  const rows=collect().filter(r=>r.key==="house" || r.key==="sbc");
  const prior=structuredClone(values);
  await apply(diff(rows.map(r=>({...r,value:r.key==="house"?{entries:[]}:false}))));
  expect(values.get(`${scope}.sbc`)).toBe(false);
  const snapshot=saved();
  game.world.id="second";
  expect(saved()).toBeUndefined();
  await expect(rollback(snapshot)).rejects.toThrow("Conflict");
  game.world.id="first";
  values.set(`${scope}.sbc`,true);
  await expect(rollback(snapshot)).rejects.toThrow("Conflict");
  expect(values.get(`${scope}.house`)).toEqual({entries:[]});
  values.set(`${scope}.sbc`,false);
  await rollback(snapshot);
  expect(values).toEqual(prior);
  expect(saved()).toBeUndefined();
});
it("preflights the entire preview and compensates on a rejected write",async()=>{
  const {values,settings}=fixture();
  const rows=collect().filter(r=>["sbc","compact"].includes(r.key)).map(r=>({...r,value:false}));
  const changes=diff(rows);
  values.set("demo.compact",false);
  await expect(apply(changes)).rejects.toThrow("Conflict");
  expect(settings.set).not.toHaveBeenCalled();
  values.set("demo.compact",true);
  settings.set.mockImplementationOnce(settings.set.getMockImplementation()).mockRejectedValueOnce(Error("cancelled"));
  await expect(apply(changes)).rejects.toThrow("cancelled");
  expect(values.get(`${scope}.sbc`)).toBe(true);
  expect(saved()).toBeUndefined();
});
it("rejects localized private fields, identity-bearing choices and repeated keys",()=>{
  const {add}=fixture();
  add("demo","display",Boolean,true,"world",{hint:"DEMO.Sensitive"});
  add("demo","primaryGM",Number,3);
  add("demo","palette",String,"none","world",{choices:{none:"None",GvOU5fKaoIzirFB2:"A"}});
  const rows=collect();
  expect(rows.some(r=>["palette","primaryGM","display"].includes(r.key))).toBe(false);
  expect(()=>encode([rows[0],rows[0]])).toThrow("Conflict");
  expect(()=>diff([rows[0],rows[0]])).toThrow("Conflict");
});
it("allows a new sync after module removal, but checks target history and interrupted combat",async()=>{
  const {values}=fixture();
  const compact=collect().find(r=>r.key==="compact");
  await apply(diff([{...compact,value:false}]));
  game.modules.clear();
  await expect(rollback(saved())).rejects.toThrow("Conflict");
  const house=collect().find(r=>r.key==="house");
  const local={entries:[{...rule,reason:"https://example.invalid/local"}],gm:"old"};
  values.set(`${scope}.house`,local);
  const changes=diff([{...house,value:{entries:[]}}]);
  game.combats.push({getFlag:()=>[{phase:"applying"}]});
  await expect(apply(changes)).rejects.toThrow("Pending");
  game.combats=[];
  await apply(changes);
  await rollback(saved());
  expect(values.get(`${scope}.house`)).toEqual(local);
});
it("rolls earlier settings back even if a module substitutes an unexpected value",async()=>{
  const {settings,values}=fixture();
  const rows=collect().filter(r=>["sbc","density"].includes(r.key)).map(r=>({...r,value:r.key==="sbc"?false:3}));
  settings.set.mockImplementationOnce(settings.set.getMockImplementation()).mockImplementationOnce(async()=>values.set("demo.density",4));
  await expect(apply(diff(rows))).rejects.toThrow("Uncertain");
  expect(values.get(`${scope}.sbc`)).toBe(true);
  expect(values.get("demo.density")).toBe(4);
  expect(saved()).toBeUndefined();
});
