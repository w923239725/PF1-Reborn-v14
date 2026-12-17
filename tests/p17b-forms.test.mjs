import {afterEach, expect, it, vi} from "vitest";
import {changeForm, passageForm, relocateForm, setPolymorph} from "../src/core/forms";
import * as ledger from "../src/economy/ledger";
import {anchorCandidates} from "../src/forms/anchors";
import {abilities, fingerprint} from "../src/forms/catalog";
import {execute, legal, position} from "../src/forms/execute";
import {workbench} from "../src/forms";
import {examples} from "../src/forms/library";
import * as panel from "../src/forms/panel";
import * as placement from "../src/forms/placement";
import {summonRows} from "../src/forms/summon-display";
import {authorityPath} from "../src/forms/authority";
import {emptyPolicy} from "../src/governance/policy";
import {slot} from "../src/spells/books";

const scope="pf1-reborn", id=n=>String(n).padStart(16,"0");
const large={source:"gm",name:"Large form",size:"large",portrait:"icons/form.svg",texture:"icons/form-token.svg"};
class Collection extends Map {
  [Symbol.iterator](){return this.values();}
  add(doc){this.set(doc.id,doc);return doc;}
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

function fixture() {
  const gm={id:id(1),active:true,isGM:true,role:4},player={id:id(2),active:true,isGM:false,role:1};
  const otherPlayer={id:id(3),active:true,isGM:false,role:1};
  const actors=new Collection(),tokens=new Collection(),aFlags={},flags={};
  const scene={id:id(4),name:"Court",width:1200,height:1200,grid:{type:1,size:100,distance:5,units:"ft"},
    dimensions:{sceneX:0,sceneY:0,sceneRect:{contains:(x,y)=>x>=0&&y>=0&&x<1200&&y<1200}},
    levels:new Map([["ground",{id:"ground",elevation:{}}]]),walls:new Set(),tokens};
  const spell="summon-monster-3",pool=slot(2,[spell,spell],"cleric",3);
  const a=actors.add({id:id(5),uuid:`Actor.${id(5)}`,type:"character",isOwner:true,isToken:false,
    img:"icons/hero.svg",prototypeToken:{hidden:false},sheet:{rendered:false},render:vi.fn(),
    items:[{type:"feat",visible:true,testUserPermission:()=>true,system:{contentId:"superiorSummoning"}}],
    system:{activePolymorph:null,venue:"none",battle:{level:6},spellSlots:{"cleric-3":pool}},
    testUserPermission:u=>[gm,player,otherPlayer].includes(u),
    getFlag:(_,key)=>key==="alignment"?"lg":aFlags[key]});
  const t=tokens.add({id:id(6),parent:scene,actor:a,actorId:a.id,x:500,y:500,width:1,height:1,
    texture:{src:"icons/token.svg"},actorLink:true,hidden:false,level:"ground",elevation:0,
    object:{isVisible:true},getFlag:(_,key)=>flags[key]});
  const applyFlags=(patch,bag)=>{
    for (const [k,v] of Object.entries(patch)) {
      if (k.startsWith(`flags.${scope}.==`)) bag[k.split(".").at(-1).slice(2)]=v;
      if (k.startsWith(`flags.${scope}.-=`)) delete bag[k.split(".").at(-1).slice(2)];
      if (k===`flags.${scope}.formAttack`) bag.formAttack=v;
    }
  };
  a.update=vi.fn(async patch=>{
    if ("img" in patch) a.img=patch.img;
    if ("system.==activePolymorph" in patch) a.system.activePolymorph=patch["system.==activePolymorph"];
    if ("system.spellSlots.cleric-3.spent" in patch) pool.spent=patch["system.spellSlots.cleric-3.spent"];
    applyFlags(patch,aFlags);
    return a;
  });
  t.update=vi.fn(async patch=>{
    for (const key of ["x","y","width","height"]) if (key in patch) t[key]=patch[key];
    if ("texture.src" in patch) t.texture.src=patch["texture.src"];
    applyFlags(patch,flags);
    return t;
  });
  const document=d=>({...d,id:d._id,getFlag:(s,k)=>d.flags?.[s]?.[k]});
  scene.createEmbeddedDocuments=vi.fn(async(_,arr)=>arr.map(d=>tokens.add({...document(d),parent:scene,
    actor:actors.get(d.actorId),baseActor:actors.get(d.actorId),object:{isVisible:true}})));
  scene.deleteEmbeddedDocuments=async(_,arr)=>arr.forEach(key=>tokens.delete(key));
  const template=async d=>actors.add({...document(d),isOwner:true,testUserPermission:u=>u.isGM||d.ownership[u.id]===3,
    getTokenDocument:async v=>({toObject:()=>({...v,actorId:d._id})}),delete:async()=>actors.delete(d._id)});
  const roll=vi.fn(async()=>({total:2})),policy=emptyPolicy();
  let seq=100,record=null;
  vi.spyOn(ledger,"formRecord").mockImplementation(async next=>next===undefined?record:(record=next));
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1},USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(++seq)},dice:{Roll:class{evaluate=roll;}},
    documents:{Actor:{create:template}}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm],[player.id,player],[otherPlayer.id,otherPlayer]]),actors,
    scenes:Object.assign(new Collection([[scene.id,scene]]),{active:scene}),combats:[],packs:new Map(),modules:new Map(),
    world:{id:"p17b"},time:{worldTime:0},i18n:{lang:"en",localize:k=>k},socket:{connected:true},
    settings:{settings:new Map([[`${scope}.governance`,{}]]),
      get:(_,k)=>({labGM:gm.id,governance:policy,formsSummons:true})[k]}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn(),error:vi.fn()}});
  const block=(x,y,extra={})=>tokens.add({id:id(++seq),parent:scene,x,y,width:1,height:1,level:"ground",
    elevation:0,hidden:false,object:{isVisible:true},...extra});
  const request=user=>{
    const powers=abilities(a,user),cast=powers.casts.find(c=>c.spell===spell);
    return {kind:"release",actor:a.id,scene:scene.id,origin:t.id,entry:"pf1-reborn-forms:dog",cast:cast.id,
      options:{augment:false,water:false,template:"auto"},key:fingerprint(examples.find(c=>c.contentId==="dog"),cast,powers),
      position:position(t),cell:{x:600,y:500}};
  };
  return {gm,player,otherPlayer,a,t,scene,flags,aFlags,tokens,block,pool,request,roll,record:()=>JSON.parse(record)};
}

it("pans to a visible observer token without granting summon controls or locating a hidden token",async()=>{
  const {t,scene}=fixture();
  const animatePan=vi.fn();
  vi.stubGlobal("canvas",{ready:true,scene,level:{id:t.level},animatePan});
  t.actor.isOwner=false;
  expect(await placement.locateSummon(t)).toBe(false);
  expect(await placement.panToToken(t)).toBe(true);
  t.hidden=true;
  expect(await placement.panToToken(t)).toBe(false);
  expect(animatePan).toHaveBeenCalledOnce();
});
it("offers all 2×2 and 3×3 origins containing the original cell; the board edge clips candidates",()=>{
  const {t}=fixture();
  expect(anchorCandidates(t,2,true)).toEqual([
    {x:400,y:400},{x:500,y:400},{x:400,y:500},{x:500,y:500}
  ]);
  expect(anchorCandidates(t,3,true)).toHaveLength(9);
  t.x=0;t.y=1100;
  expect(anchorCandidates(t,3,true)).toEqual([{x:0,y:900}]);
});

it("auto-selects and announces the only legal expansion, then restores exactly to the original square",async()=>{
  const {t,block,scene,flags,aFlags}=fixture();
  block(600,500);
  scene.walls.add({move:20,sight:0,c:[411,611,420,620]});
  expect(anchorCandidates(t,2,true)).toEqual([{x:400,y:400}]);
  await setPolymorph(t,large);
  expect(t).toMatchObject({x:400,y:400,width:2,height:2});
  expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringMatching(/north.*west/i));
  expect(aFlags.formBackup).toEqual(flags.polymorph);
  expect(relocateForm(passageForm(t),"other-scene").anchor).toEqual({dx:1,dy:1});
  await changeForm(t,null);
  expect(t).toMatchObject({x:500,y:500,width:1,height:1,texture:{src:"icons/token.svg"}});
  expect(flags).toEqual({});
});

it("does not include a hidden/non-visible token in the preview but rejects its footprint at authoritative write time",async()=>{
  const {t,block,player,a}=fixture(),cell={x:400,y:400};
  const enemy=block(400,400,{hidden:true,object:{isVisible:false}});
  expect(anchorCandidates(t,2,false)).toContainEqual(cell);
  expect(anchorCandidates(t,2,true)).not.toContainEqual(cell);
  await expect(changeForm(t,large,undefined,{anchor:cell})).rejects.toMatchObject({code:"Terrain"});
  expect(t.update).not.toHaveBeenCalled();
  expect(a.update).not.toHaveBeenCalled();
  enemy.hidden=false;enemy.object.isVisible=true;
  expect(anchorCandidates(t,2,false)).not.toContainEqual(cell);
  game.user=player;
  await expect(changeForm(t,large,undefined,{anchor:{x:500,y:500}})).rejects.toMatchObject({code:"Unavailable"});
});

it("requires a real choice among multiple origins and rejects forged origins outside the old square",async()=>{
  const {t}=fixture();
  await expect(changeForm(t,large,undefined,{anchor:{x:300,y:400}})).rejects.toMatchObject({code:"Terrain"});
  await expect(changeForm(t,large)).rejects.toMatchObject({code:"Manual"});
  expect(t.update).not.toHaveBeenCalled();
});
it("does not commit a highlighted choice after moving the source while the canvas is open",async()=>{
  const {t}=fixture();
  vi.spyOn(placement,"pickFormAnchor").mockImplementationOnce(async()=>{
    t.x=600;
    return {state:"chosen",cell:{x:400,y:400}};
  });
  await expect(setPolymorph(t,large)).rejects.toMatchObject({code:"Conflict"});
  expect(t.update).not.toHaveBeenCalled();
});

it("rolls the actor back if movement races the resize, without overwriting the native move",async()=>{
  const {t,a,flags,aFlags}=fixture();
  const update=a.update.getMockImplementation();
  a.update.mockImplementationOnce(async patch=>{await update(patch);t.x+=100;return a;});
  await expect(changeForm(t,large,undefined,{anchor:{x:400,y:400}})).rejects.toMatchObject({code:"Conflict"});
  expect(a.system.activePolymorph).toBeNull();
  expect(t).toMatchObject({x:600,y:500,width:1,height:1});
  expect(flags).toEqual({});
  expect(aFlags).toEqual({});
});

it("keeps the active form when the return cell is blocked and restores the local anchor after walking",async()=>{
  const {t,block,tokens,a,aFlags}=fixture();
  await changeForm(t,large,undefined,{anchor:{x:400,y:400}});
  t.x=700;t.y=600;
  const occupant=block(800,700);
  await expect(changeForm(t,null)).rejects.toMatchObject({code:"Terrain"});
  expect(a.system.activePolymorph).toEqual(large);
  tokens.delete(occupant.id);
  aFlags.formAttack="claw";
  t.update.mockImplementationOnce(t.update.getMockImplementation()).mockResolvedValueOnce(undefined);
  await expect(changeForm(t,null)).rejects.toMatchObject({code:"Uncertain"});
  expect(aFlags.formAttack).toBe("claw");
  expect(t).toMatchObject({x:700,y:600,width:2,height:2});
  await changeForm(t,null);
  expect(t).toMatchObject({x:800,y:700,width:1,height:1});
});

it("restores a legacy receipt without inventing an anchor or moving the token",async()=>{
  const {t,a,flags,aFlags}=fixture();
  t.x=600;t.y=700;t.width=t.height=2;t.texture.src=large.texture;
  a.img=large.portrait;a.system.activePolymorph=large;
  flags.polymorph=aFlags.formBackup={scene:t.parent.id,token:t.id,actor:a.uuid,linked:true,form:large,
    before:{width:1,height:1,texture:"icons/token.svg",portrait:"icons/hero.svg"}};
  await changeForm(t,null);
  expect(t).toMatchObject({x:600,y:700,width:1,height:1,texture:{src:"icons/token.svg"}});
  expect(aFlags).toEqual({});
});

it.each(["cancel","empty"])("stops before the first summon without rolling, paying or sending a request (%s)",async reason=>{
  const {gm,a,t,request,pool,roll,scene}=fixture(),{entry,cast,options}=request(gm);
  vi.spyOn(panel,"chooseCreature").mockResolvedValue({entry,cast,options});
  vi.spyOn(placement,"pickCell").mockImplementation(async(...args)=>{
    if (reason==="empty") args[5].stopped("empty");
  });
  await workbench(a,undefined,t);
  expect(pool.spent).toEqual([]);
  expect(roll).not.toHaveBeenCalled();
  expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining("no spell or action spent"));
  if (reason==="empty") expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining("No legal placement"));
});

it("finishes a partial placement once, forfeits unused units, and leaves its existing summon and debit intact",async()=>{
  const {gm,a,t,request,pool,tokens,record,roll}=fixture(),r=request(gm);
  vi.spyOn(panel,"chooseCreature").mockResolvedValue({entry:r.entry,cast:r.cast,options:r.options});
  vi.spyOn(placement,"pickCell").mockResolvedValueOnce(r.cell).mockResolvedValueOnce(undefined);
  await workbench(a,undefined,t);
  const [b]=record();
  expect([b.phase,b.closed,b.tokens.length,b.count]).toEqual(["active",true,1,3]);
  expect(pool.spent).toHaveLength(1);
  expect(roll).toHaveBeenCalledOnce();
  expect(tokens.get(b.tokens[0]).name).toContain(`${b.code}-01`);
  expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining("2 unplaced forfeited"));
  await expect(execute({...r,cell:{x:700,y:500},next:{id:b.id,index:1}},gm)).rejects.toMatchObject({code:"Conflict"});
});

it("stamps same-name batches and units distinctly, shows only visible summons, and pans without changing scene",async()=>{
  const {a,t,player,otherPlayer,request,tokens,record}=fixture(),r=request(player);
  const one=await execute(r,player);
  await execute({...r,cell:{x:700,y:500},next:{id:one.id,index:1}},player);
  const two=await execute({...r,cell:{x:800,y:500}},player);
  const [first,second]=record(),units=first.tokens.map(k=>tokens.get(k));
  expect(one.code).not.toBe(two.code);
  expect(units.map(u=>u.name)).toEqual([`${units[0].name.split(" · ")[0]} · ${one.code}-01`,
    `${units[0].name.split(" · ")[0]} · ${one.code}-02`]);
  const finish={kind:"finish",actor:a.id,scene:t.parent.id,origin:t.id,batch:two.id,placed:1};
  await expect(execute(finish,otherPlayer)).rejects.toMatchObject({code:"Blocked"});
  game.user=player;game.time.worldTime=6;
  const animatePan=vi.fn();
  vi.stubGlobal("canvas",{ready:true,scene:t.parent,level:{id:t.level},animatePan});
  units[1].object.isVisible=false;
  tokens.get(second.tokens[0]).hidden=true;
  const rows=summonRows(a);
  expect([...rows.keys()]).toEqual([one.id]);
  expect(rows.get(one.id).units).toEqual([{token:units[0],code:`${one.code}-01`,rounds:5,total:6}]);
  await expect(placement.locateSummon(units[0])).resolves.toBe(true);
  await expect(placement.locateSummon(units[1])).resolves.toBe(false);
  expect(animatePan).toHaveBeenCalledExactlyOnceWith({x:650,y:550,duration:250});
  expect(authorityPath(`flags.${scope}.summonDisplay`)).toBe(true);
});

it("keeps summon highlights independent of hidden enemies but rejects occupied placement without debit",async()=>{
  const {player,gm,t,block,request,pool,roll}=fixture(),r=request(player);
  const hidden=block(600,500,{hidden:true,object:{isVisible:false}});
  game.user=player;
  expect(legal(t,1,40,r.cell)).toBe(true);
  game.user=gm;
  await expect(execute(r,player)).rejects.toMatchObject({code:"Terrain"});
  expect(pool.spent).toEqual([]);
  expect(roll).not.toHaveBeenCalled();
  expect(hidden).toMatchObject({x:600,y:500,hidden:true});
});
