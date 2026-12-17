import {afterEach,expect,it,vi} from "vitest";
import {animal,emptyHazard,masterSchema} from "../src/core/types";
import * as forms from "../src/core/forms";
import {animalStats,wolf} from "../src/character/companion";
import {stature} from "../src/character/stature";
import {estimate} from "../src/core/calculator";
import {entered} from "../src/core/hazard";
import {squares,bodySubjects,preflightForms,reconcileForms,recoverForm,setPolymorph} from "../src/core/forms";
import {sizes} from "../src/rules/size";

afterEach(()=>vi.unstubAllGlobals());
const options={kind:"mechanical",level:3,multiple:false,rounds:1,extraCR:0,materials:25,fees:10};
it("P16R1 prices a cantrip at half a spell level without changing its CR",()=>{
  expect(estimate({...emptyHazard,reset:"none",cl:1},{...options,kind:"device",level:0,materials:0,fees:0})).toMatchObject({cr:1,price:25,dc:25});
});
it("P16R1 preserves official and localized familiar skill keys, without executable fragments",()=>{
  const ranks={"perform:string instruments":3,"profession:stable master":4,"craft:古代 陶器":2};
  expect(masterSchema.shape.ranks.parse(ranks)).toEqual(ranks);
  for (const key of ["constructor","__proto__","craft:<script>","craft:a.b","craft:\n"])
    expect(masterSchema.shape.ranks.safeParse({[key]:2}).success).toBe(false);
});
it("uses the CRB mechanical thresholds and never prices a nonpositive rating",()=>{
  expect(estimate({...emptyHazard,save:"none"},options).price).toBeNull();
  expect(estimate({...emptyHazard,perception:25,disable:26,dc:30,count:3,reset:"auto"},options))
    .toMatchObject({cr:8,average:10.5,price:12510});
  expect(estimate({...emptyHazard,save:"none",attack:12,touch:true,reset:"none"},options)).toMatchObject({cr:2,price:1035});
});
it("selects the larger magic adjustment, not their sum, and distinguishes device reset cost",()=>{
  const trap={...emptyHazard,reset:"auto",cl:5,count:4};
  expect(estimate(trap,{...options,kind:"device",multiple:true,rounds:2})).toMatchObject({cr:5,dc:28,price:10010});
  expect(estimate({...trap,reset:"none"},{...options,kind:"device"})).toMatchObject({cr:4,price:785});
  expect(estimate(trap,{...options,kind:"spell"}).price).toBe(10);
});
it("requires a genuine outside-to-inside transition on the bound floor",()=>{
  const r={levels:new Set(["one"]),testPoint:p=>p.x>=100 && p.x<200};
  const t={parent:{grid:{size:100}},width:1,height:1};
  const a={level:"one",x:0,y:0},b={...a,x:100};
  expect(entered(r,t,a,b)).toBe(true);
  expect(entered(r,t,b,b)).toBe(false);
  expect(entered(r,t,a,{...b,level:"two"})).toBe(false);
});
it.each([[4,"small","medium",4,6],[7,"medium","large",6,8]])("applies advancement once at rank %d",(growth,from,to,die,advanced)=>{
  const pet=rank=>({system:{masterLink:{kind:"companion",rank,growth},stature:{base:"auto"}}});
  expect(stature(pet(growth-1)).current.name).toBe(from);
  expect(stature(pet(growth)).current.name).toBe(to);
  expect(animalStats(animal(pet(growth-1).system)).damage.faces).toBe(die);
  expect(animalStats(animal(pet(growth).system)).damage.faces).toBe(advanced);
  expect(animalStats(animal({bond:{master:"owner",rank:growth}}))).toEqual(wolf(growth));
});
function scene(linked=true) {
  const owner={id:"a",uuid:"Actor.a",type:"npc",img:"icons/a.svg",items:[],system:{activePolymorph:null}};
  const actor=linked?owner:{...owner,uuid:"Scene.x.Token.t.Actor.a",system:{...owner.system},isToken:true};
  const actorFlags={};
  actor.getFlag=(_,key)=>actorFlags[key];
  const s={id:"x",tokens:[]},flags={};
  const t={id:"t",parent:s,actorId:"a",actor,actorLink:linked,width:1,height:1,texture:{src:"icons/b.svg"},
    getFlag:(_,key)=>flags[key],toObject:()=>({delta:null})};
  if (!linked)actor.token=t;
  t.update=vi.fn(async patch=>{
    for(const key of ["width","height"])if(key in patch)t[key]=patch[key];
    if(patch["texture.src"])t.texture.src=patch["texture.src"];
    for(const name of ["polymorph","bodyReceipt","formPending"]){
      if(patch[`flags.pf1-reborn.==${name}`])flags[name]=patch[`flags.pf1-reborn.==${name}`];
      if(`flags.pf1-reborn.-=${name}` in patch)delete flags[name];
    }
    return t;
  });
  actor.update=vi.fn(async patch=>{
    if ("img" in patch) actor.img=patch.img;
    if ("system.==activePolymorph" in patch) actor.system.activePolymorph=patch["system.==activePolymorph"];
    if(patch["flags.pf1-reborn.==formBackup"])actorFlags.formBackup=patch["flags.pf1-reborn.==formBackup"];
    if("flags.pf1-reborn.-=formBackup" in patch)delete actorFlags.formBackup;
    return actor;
  });
  s.tokens.push(t);s.tokens.get=id=>s.tokens.find(t=>t.id===id);
  const scenes=[s];scenes.active=s;scenes.get=id=>scenes.find(s=>s.id===id);
  const gm={isGM:true,id:"gm",role:4,active:true};
  const c={id:"c",scene:s,active:true,started:true,turn:0,round:1,turns:[{id:"p",token:t,actor}],getFlag:()=>undefined};
  vi.stubGlobal("game",{ready:true,scenes,combats:[c],user:gm,users:new Map([[gm.id,gm]]),settings:{get:()=>gm.id},socket:{connected:true}});
  game.actors=Object.assign([owner],{get:id=>id===owner.id?owner:undefined});
  vi.stubGlobal("CONST",{USER_ROLES:{GAMEMASTER:4}});
  return {t,c,flags,owner,actor,scenes};
}
const shape={size:"large",portrait:"icons/c.svg",texture:"icons/d.svg",name:"test",source:"gm"};
it("P16.5A-R2 only exempts the matching form undo when the token has left combat",async()=>{
  const {actor,c,scenes}=scene();
  await setPolymorph(scenes[0].tokens[0],{...shape,source:"wild:batch"});
  scenes.pop();
  c.turns[0].token=null;
  const event={id:"batch",phase:"undoing",formBatch:true};
  c.getFlag=(_,key)=>key==="events"?[event]:undefined;
  await expect(forms.restoreDetached(actor)).rejects.toThrow("Conflict");
  await expect(forms.restoreDetached(actor,{combat:"other",id:"batch"})).rejects.toThrow("Conflict");
  await expect(forms.restoreDetached(actor,{combat:c.id,id:"other"})).rejects.toThrow("Conflict");
  expect(actor.img).toBe(shape.portrait);
  await forms.restoreDetached(actor,{combat:c.id,id:"batch"});
  expect(actor.img).toBe("icons/a.svg");
  expect(actor.getFlag("pf1-reborn","formBackup")).toBeUndefined();
});
it("P16R1 preserves an intact 1.4.18 token-only form before scene cleanup",async()=>{
  const {t,actor,flags,scenes}=scene();
  flags.polymorph={scene:"x",token:"t",actor:actor.uuid,linked:true,
    before:{width:1,height:1,portrait:actor.img,texture:t.texture.src},form:shape};
  actor.img=shape.portrait;actor.system.activePolymorph=shape;
  t.texture.src=shape.texture;t.width=t.height=2;
  await forms.preserveLinkedForm(t);
  expect(actor.getFlag("pf1-reborn","formBackup")).toEqual(flags.polymorph);
  scenes.pop();game.combats=[];
  await forms.restoreDetached(actor);
  expect(actor.img).toBe("icons/a.svg");
  expect(actor.system.activePolymorph).toBeNull();
});
it("P16R1 restores a linked world actor after the sole token and scene disappear",async()=>{
  const {t,actor,scenes}=scene();
  await setPolymorph(t,shape);
  expect(actor.getFlag("pf1-reborn","formBackup")?.before.portrait).toBe("icons/a.svg");
  scenes.pop();game.combats=[];
  actor.img="icons/manual.svg";
  await expect(forms.restoreDetached(actor)).rejects.toThrow("Conflict");
  actor.img=shape.portrait;
  await forms.restoreDetached(actor);
  expect(actor.img).toBe("icons/a.svg");expect(actor.system.activePolymorph).toBeNull();
  expect(actor.getFlag("pf1-reborn","formBackup")).toBeUndefined();
});
it("maps all nine sizes to physical grid spaces",()=>{
  expect(sizes.map(squares)).toEqual([0.1,0.2,0.5,1,1,2,3,4,6]);
});
it.each([true,false])("restores artwork and exact nonstandard dimensions, linked=%s",async linked=>{
  const {t,actor,owner,flags}=scene(linked);
  t.height=1.5;
  await setPolymorph(t,shape);
  expect(t).toMatchObject({width:2,height:2,texture:{src:"icons/d.svg"}});
  expect(actor.img).toBe("icons/c.svg");
  if(!linked)expect(owner.img).toBe("icons/a.svg");
  await setPolymorph(t,null);
  expect(t).toMatchObject({width:1,height:1.5,texture:{src:"icons/b.svg"}});
  expect(actor.img).toBe("icons/a.svg");expect(flags).toEqual({});
});
it("allows an inactive scene copy, but rejects same-scene duplicates, artwork conflicts and a refused update",async()=>{
  const {t,scenes,actor}=scene();
  scenes.push({tokens:[{...t}]});
  t.parent.tokens.push({...t,id:"duplicate"});
  await expect(setPolymorph(t,shape)).rejects.toThrow();
  t.parent.tokens.pop();
  t.update.mockImplementationOnce(t.update.getMockImplementation()).mockResolvedValueOnce(undefined);
  await expect(setPolymorph(t,shape)).rejects.toThrow("Uncertain");
  expect(actor.img).toBe("icons/a.svg");expect(actor.system.activePolymorph).toBeNull();
  expect(actor.update).toHaveBeenCalledTimes(2);
  await setPolymorph(t,shape);
  t.texture.src="icons/manual.svg";
  await expect(setPolymorph(t,null)).rejects.toThrow("Conflict");
  expect(t.texture.src).toBe("icons/manual.svg");
});
it("recovers a disconnected form write once and refuses to overwrite an unrelated portrait",async()=>{
  const {flags,t,actor}=scene();
  flags.formPending={scene:"x",token:"t",actor:actor.uuid,linked:true,restore:false,
    before:{width:1,height:1,portrait:actor.img,texture:t.texture.src},form:shape};
  actor.img="icons/manual.png";actor.system.activePolymorph=shape;
  await expect(recoverForm(t)).rejects.toThrow("Conflict");
  expect(actor.img).toBe("icons/manual.png");
  actor.img=shape.portrait;
  await recoverForm(t);await recoverForm(t);
  expect(actor.update).toHaveBeenCalledTimes(1);
  expect(actor.img).toBe("icons/a.svg");expect(actor.system.activePolymorph).toBeNull();
  expect(flags.formPending).toBeUndefined();
});
it("preflights only the affected creature and keeps a conflicting bystander out of spell rollback",async()=>{
  const {c,t,actor}=scene();
  const bad={...t,id:"bad",getFlag:()=>({invalid:true}),actor:{...actor,uuid:"Actor.b"}};
  c.turns.unshift({id:"other",token:bad,actor:bad.actor});
  t.parent.tokens.push(bad);
  const e={id:"grant",clock:{round:1,turn:0},phase:"done",magic:{grants:[{subject:"p",rounds:10,body:1,bonuses:[]}]}};
  const subjects=bodySubjects(e,[]);
  expect(bodySubjects({cancel:["grant:p"]},[e])).toEqual(subjects);
  game.user.role=3;
  expect(()=>preflightForms(c,[e],subjects)).toThrow("Unavailable");
  expect(t.update).not.toHaveBeenCalled();
  game.user.role=4;
  preflightForms(c,[e],subjects);
  await reconcileForms(c,[e],subjects);expect(t.width).toBe(2);
  await reconcileForms(c,[],subjects);expect(t.width).toBe(1);
});
it("refuses actual size spells during a manual form or a pending recovery, without changing the backup",()=>{
  const {t,c,actor,flags}=scene();
  const e={id:"grant",clock:{round:1,turn:0},phase:"done",magic:{grants:[{subject:"p",rounds:10,body:1,bonuses:[]}]}};
  const check=()=>preflightForms(c,[e],bodySubjects(e,[]));
  flags.formPending={};
  expect(check).toThrow("Manual");
  delete flags.formPending;
  actor.system.activePolymorph=shape;
  actor.items=[{type:"buff",system:{sizeChange:{kind:"actual",steps:1,person:true}}}];
  expect(stature(actor).current.name).toBe("large");
  expect(check).toThrow("Manual");
  expect(t.update).not.toHaveBeenCalled();
});
it.each([true,false])("reconciles re-cast, cancellation, undo and expiry without multiplying footprint, linked=%s",async linked=>{
  const {t,c,actor,flags}=scene(linked);
  const grant={id:"first",clock:{round:1,turn:0},phase:"done",magic:{grants:[{subject:"p",recipient:actor.uuid,rounds:10,body:1,bonuses:[]}]}};
  const cancel={id:"cancel",phase:"done",clock:grant.clock,cancel:["first:p"]};
  await reconcileForms(c,[grant]);expect(t.width).toBe(2);
  await reconcileForms(c,[grant,{...grant,id:"second"}]);expect(t.update).toHaveBeenCalledTimes(1);
  await reconcileForms(c,[grant,cancel]);expect(t.width).toBe(1);
  await reconcileForms(c,[grant]);expect(t.width).toBe(2);
  c.round=11;await reconcileForms(c,[grant]);expect(t.width).toBe(1);expect(flags).toEqual({});
});
