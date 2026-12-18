import { afterEach, expect, it, vi } from "vitest";
import { emptyPolicy } from "../src/governance/policy";
import { writerEpoch } from "../src/lab/authority";
import { pickerIndex } from "../src/picker";
import { byId } from "../src/spells/catalog";
import * as requests from "../src/ux/requests";
import * as exploration from "../src/ux/exploration";

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

async function fixture(pc=false) {
  const gm={id:"gm",name:"GM",isGM:true,active:true,role:4},player={id:"pc",name:"PC",isGM:false,active:true,role:1};
  const user=pc?player:gm,policy=emptyPolicy(),flags=new Map();
  const items=Object.assign([],{get:id=>items.find(i=>i.id===id)});
  const slots={
    "wizard-3":{capacity:2,prepared:["fireball"],known:["fireball"],spent:[]},
    "wizard-5":{capacity:1,prepared:[],known:[],spent:[]},
    "cleric-1":{capacity:1,prepared:[],special:"bless",spent:[]},
    "sorcerer-3":{capacity:3,prepared:[],known:["fireball"],spent:[]}
  };
  const actor={id:"Actor12345678901",uuid:"Actor.Actor12345678901",name:"Caster",type:"character",
    visible:true,isOwner:true,items,testUserPermission:()=>true,getFlag:(_,k)=>flags.get(k),
    system:{battle:{level:10,dc:18},npcScores:{int:16,wis:15,cha:14},spellSlots:slots,hp:{value:20,max:20}},
    toObject(){return {system:structuredClone(this.system)};},
    update:vi.fn(async patch=>{
      for (const [path,value] of Object.entries(patch)) {
        const [domain,,key,field]=path.split(".");
        if (domain==="flags") flags.set(key,value);
        else slots[key][field]=value;
      }
      return actor;
    }),
    createEmbeddedDocuments:vi.fn(async(_,[data])=>{
      const i={...data,id:"custom",visible:true,parent:actor,testUserPermission:()=>true};
      items.push(i);
      return [i];
    })};
  const input=vi.fn(),confirm=vi.fn(async()=>true);
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("foundry",{documents:{Combat:class{}},utils:{escapeHTML:String},applications:{api:{DialogV2:{input,confirm}}}});
  vi.stubGlobal("game",{user,ready:true,users:new Map([["gm",gm],["pc",player]]),socket:{connected:true},messages:new Map(),
    actors:new Map([[actor.id,actor]]),combats:[],scenes:[],packs:new Map(),time:{worldTime:0},
    i18n:{lang:"en",localize:key=>key.split(".").at(-1)},settings:{settings:new Map([["pf1-reborn.governance",true]]),
      get:(_,key)=>({labGM:"gm",governance:policy})[key]}});
  const {spellWidgets}=await import("../src/sheet/spells");
  const {prepare}=await import("../src/sheet/spell-preparation");
  const ctx={actor,viewer:user,gm:!pc,mode:"free",editable:true,items,say:(_,en)=>en,verify:vi.fn(),refresh:vi.fn(),roll:vi.fn()};
  const view=()=>spellWidgets(ctx)["spellbook-rings"];
  const ring=id=>view().groups.find(g=>g.id===id);
  const submit=(book,level,id,edit)=>prepare(ctx,book,level,id,edit,ctx.verify);
  return {gm,player,actor,slots,policy,input,confirm,view,ring,submit};
}

it("scopes filters to each book, previews bilingual spell data and never lends slots to manual records",async()=>{
  const {view,ring,actor,submit,slots}=await fixture();
  const {spellRow}=await import("../src/sheet/spell-picker");
  const {recordDefaults}=await import("../src/sheet/spell-record");
  const s=byId.get("fireball"),row=spellRow(s,true,10);
  expect(pickerIndex([row])("塑能 Fireball","In book")[0].detail).toMatch(/evocation.*V, S, M.*800 ft/);
  view().books.find(b=>b.id==="wizard").fields.schoolFilter.run("illusion");
  expect(ring("wizard-3").rows).toHaveLength(0);
  expect(ring("sorcerer-3").rows).toHaveLength(1);
  view().books.find(b=>b.id==="wizard").fields.schoolFilter.run("");
  const fields={...recordDefaults(s),name:"Sunset"};
  await submit("wizard",3,"fireball",{kind:"record",fields});
  const manual=ring("wizard-3").rows.find(r=>r.cells.name.text==="Sunset");
  expect(manual.cells.cast).toBeUndefined();
  expect(manual.cells.increase).toBeUndefined();
  expect(actor.items[0].system).toMatchObject({enabled:false,contentId:"",details:{category:"spell",bindings:"wizard",level:3}});
  expect(slots["wizard-3"].prepared).toEqual(["fireball"]);
  actor.items[0].system._source={identified:false};
  expect(JSON.stringify(view())).not.toContain("Sunset");
  await expect(async()=>submit("wizard",3,"",{kind:"record",fields:{...fields,actions:[]}})).rejects.toThrow();
  await expect(async()=>submit("wizard",3,"",{kind:"record",fields:{...fields,summary:"[[1d20]]"}})).rejects.toThrow();
  expect(actor.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
});

it("writes only the selected list, preserves the dedicated slot and rejects wrong bindings and ordinary overbooking",async()=>{
  const {submit,slots}=await fixture();
  await submit("wizard",3,"haste",{kind:"learn"});
  await submit("wizard",3,"haste",{kind:"prepare"});
  expect(slots["wizard-3"]).toMatchObject({prepared:["fireball","haste"],known:["fireball","haste"]});
  await expect(submit("wizard",3,"haste",{kind:"prepare"})).rejects.toThrow();
  await expect(submit("cleric",1,"fireball",{kind:"prepare"})).rejects.toThrow();
  await submit("cleric",1,"bless",{kind:"prepare"});
  expect(slots["cleric-1"]).toEqual({capacity:1,special:"bless",prepared:["bless"],spent:[]});
  slots["cleric-1"].spent.push({id:"cast",spell:"bless"});
  await expect(submit("cleric",1,"bless",-1)).rejects.toThrow();
  expect(slots["cleric-1"].spent).toHaveLength(1);
});

it("uses the elevated ordinary slot and rejects a spent destination or duplicate metamagic",async()=>{
  const {input,ring,slots,submit}=await fixture();
  input.mockResolvedValueOnce({empower:true});
  await ring("wizard-3").rows[0].cells.meta.run();
  expect(slots["wizard-5"].metamagic).toEqual([{spell:"fireball",meta:["empower"]}]);
  expect(slots["wizard-3"].prepared).toEqual(["fireball"]);
  const elevated=ring("wizard-5").rows[0].cells;
  expect(elevated.cast.run).toBeUndefined();
  await elevated.meta.run();
  expect(slots["wizard-5"].metamagic).toEqual([]);
  await expect(submit("wizard",3,"fireball",{kind:"meta",meta:["empower","empower"],delta:1})).rejects.toThrow();
  slots["wizard-5"].spent.push({id:"cast",spell:"fireball",meta:["empower"]});
  await expect(submit("wizard",3,"fireball",{kind:"meta",meta:["empower"],delta:1})).rejects.toThrow();
  expect(slots["wizard-5"].metamagic).toEqual([]);
});

it("rechecks the active request and policy after GM confirmation, before writing anything",async()=>{
  const {gm,player,actor,submit,policy,confirm}=await fixture(true);
  const send=vi.spyOn(requests,"sendRequest").mockResolvedValue();
  await submit("wizard",3,"haste",{kind:"learn"});
  const [kind,data]=send.mock.calls[0];
  expect(kind).toBe("spell-preparation");
  expect(actor.update).not.toHaveBeenCalled();
  game.user=gm;
  const message={id:"Request123456789",author:player,whisper:["gm","pc"],isContentVisible:true,timestamp:Date.now(),
    getFlag:(_,key)=>({writerEpoch:writerEpoch(),uxRequest:{kind,data}})[key]};
  game.messages.set(message.id,message);
  await requests.review(message,false);
  expect(confirm).not.toHaveBeenCalled();
  confirm.mockImplementationOnce(async()=>{policy.bans.push({kind:"content",id:"haste",reason:""});return true;});
  await expect(requests.review(message,true)).rejects.toThrow("Conflict");
  expect(confirm).toHaveBeenCalledOnce();
  expect(actor.update).not.toHaveBeenCalled();
});

it("keeps ruling formulas inert and stops before routing if cast preview is cancelled",async()=>{
  const {view,ring,input,actor}=await fixture();
  const fields=()=>view().books.find(b=>b.id==="wizard").fields;
  fields().gear.run();
  input.mockResolvedValueOnce({cl:"+10",points:true,notes:"GM review"});
  await fields().bookNotes.run();
  expect(fields().ruling.text).toContain("GM review");
  expect(fields().cl.text).toBe("+10");
  expect(actor.update.mock.calls[0][0]).not.toHaveProperty("system.spellSlots");
  const route=vi.spyOn(exploration,"explore").mockResolvedValue();
  input.mockResolvedValueOnce(null);
  await ring("wizard-3").rows[0].cells.cast.run();
  expect(route).not.toHaveBeenCalled();
  input.mockResolvedValueOnce({});
  await ring("wizard-3").rows[0].cells.cast.run();
  expect(route).toHaveBeenCalledWith(actor,{kind:"spell",book:"wizard",level:3,spell:"fireball"});
});
