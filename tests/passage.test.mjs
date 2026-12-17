import { afterEach, expect, it, vi } from "vitest";
import { enter, imageHash, internalPassage, recoverPassage, transferToken } from "../src/lab/passage";
import { changeForm } from "../src/core/forms";
import { batches, save } from "../src/forms/batches";
import { examples } from "../src/forms/library";
import { shapeFor } from "../src/forms/shapes";
import { arrivalEntry } from "../src/core/hazard";

afterEach(()=>vi.unstubAllGlobals());
it("distinguishes cross-map arrival from movement inside one visible hazard",()=>{
  const token={parent:{id:"here",grid:{size:100}},width:1,height:1};
  const region={levels:new Set(["ground"]),testPoint:p=>p.x>=100};
  const to={x:100,y:0,level:"ground",elevation:0};
  expect(arrivalEntry(region,token,{...to,scene:"here"},to)).toBe(false);
  expect(arrivalEntry(region,token,{...to,scene:"there"},to)).toBe(true);
  expect(arrivalEntry(region,token,{...to,x:0,scene:"here"},to)).toBe(true);
  expect(arrivalEntry({...region,hidden:true},token,{...to,scene:"there"},to)).toBe(false);
  expect(arrivalEntry(region,token,{...to,scene:"there"},{...to,level:"upper"})).toBe(false);
});
function fixture(){
  const gm={id:"GM",isGM:true,active:true,role:4},pc={id:"PC",isGM:false};
  const users=new Map([[gm.id,gm],[pc.id,pc]]);
  const level="defaultLevel0000";
  const zone=id=>({id,name:id,navigation:true,ownership:{default:2},regions:[],testUserPermission:()=>true,
    grid:{size:100,distance:5,type:1,units:"ft"},dimensions:{sceneRect:{contains:()=>true}},
    levels:new Map([[level,{id:level,elevation:{bottom:0,top:20}}]]),tokens:Object.assign([],{
      get(id){return this.find(t=>t.id===id)}
    })});
  const source=zone("groundScene00001"),target=zone("secondScene00001");
  const actorFlags={};
  const actor={id:"testActor0000001",uuid:"Actor.testActor0000001",type:"character",isToken:false,
    img:"icons/portrait.svg",system:{activePolymorph:null},prototypeToken:{},
    getFlag:(_,k)=>actorFlags[k],update:vi.fn(async patch=>{
      if ("img" in patch) actor.img=patch.img;
      if ("system.==activePolymorph" in patch) actor.system.activePolymorph=patch["system.==activePolymorph"];
      if (patch["flags.pf1-reborn.==formBackup"]) actorFlags.formBackup=patch["flags.pf1-reborn.==formBackup"];
      if ("flags.pf1-reborn.-=formBackup" in patch) delete actorFlags.formBackup;
      return actor;
    })};
  const data={_id:"testToken0000001",actorId:actor.id,actorLink:true,width:1,height:1,x:100,y:100,
    level,elevation:0,hidden:false,delta:null,texture:{src:"icons/token.svg"},flags:{"pf1-reborn":{}}};
  const make=(parent,image)=>{
    const d=structuredClone(image);
    const token={...d,parent,id:d._id,actor,getFlag:(s,k)=>d.flags[s]?.[k],toObject:()=>structuredClone(d)};
    token.update=vi.fn(async patch=>{
      for (const k of ["width","height","x","y","level","elevation"]) if (k in patch) d[k]=token[k]=patch[k];
      if (patch["texture.src"]) d.texture.src=patch["texture.src"];
      for (const k of ["polymorph","formPending"]) {
        if (patch[`flags.pf1-reborn.==${k}`]) d.flags["pf1-reborn"][k]=patch[`flags.pf1-reborn.==${k}`];
        if (`flags.pf1-reborn.-=${k}` in patch) delete d.flags["pf1-reborn"][k];
      }
      return token;
    });
    return token;
  };
  const token=make(source,data);
  source.tokens.push(token);
  const to={scene:target.id,level,x:400,y:400,elevation:0};
  for(const scene of [source,target]) {
    scene.createEmbeddedDocuments=vi.fn(async(_,rows)=>{
      const saved=make(scene,rows[0]);
      scene.tokens.push(saved);
      return [saved];
    });
    scene.deleteEmbeddedDocuments=vi.fn(async()=>scene.tokens.splice(0,1));
  }
  const store=new Map();
  const book={getFlag:(_,k)=>store.get(k),update:async patch=>{
    for (const [k,v] of Object.entries(patch)) store.set(k.split(".").at(-1),v);
    return book;
  }};
  const pack={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE",ASSISTANT:"NONE"},testUserPermission:()=>false,
    locked:false,documentName:"JournalEntry",getDocument:async()=>book};
  vi.stubGlobal("game",{user:gm,users,world:{id:"lab"},actors:new Map([[actor.id,actor]]),
    scenes:Object.assign(new Map([[source.id,source],[target.id,target]]),{active:source}),
    packs:new Map([["world.rebornledger",pack]]),combats:[],settings:{get:()=>gm.id},socket:{connected:true},i18n:{localize:k=>k}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1},USER_ROLES:{GAMEMASTER:4}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:v=>v},applications:{api:{DialogV2:{confirm:async()=>true}}}});
  return {source,target,to,token,actor,gm,store,run:()=>transferToken(token,to,imageHash(token.toObject()))};
}

it("recognizes only the exact linked copy in flight for passage and recovery, never an unrelated creation",async()=>{
  const {run,source,target,token,gm}=fixture();
  token.actor.system.creature={contentId:"absent--wisp",sourcePack:"absent"};
  const seen=[];
  for (const scene of [source,target]) {
    const create=scene.createEmbeddedDocuments.getMockImplementation();
    scene.createEmbeddedDocuments.mockImplementation(async(k,rows)=>{
      const [next]=await create(k,rows);
      seen.push(internalPassage(next,gm.id));
      expect(internalPassage(next,"PC")).toBe(false);
      expect(internalPassage({...next,toObject:()=>({...rows[0],x:999})},gm.id)).toBe(false);
      return [next];
    });
  }
  await run();
  expect(internalPassage(target.tokens[0],gm.id)).toBe(false);
  await recoverPassage();
  expect(seen).toEqual([true,true]);
  expect(internalPassage(source.tokens[0],gm.id)).toBe(false);
});
it("moves the linked token only after the destination image has been verified",async()=>{
  vi.stubGlobal("crypto",undefined);
  const {run,source,target,store,token}=fixture();
  await run();
  expect(source.tokens).toHaveLength(0);
  expect(target.tokens[0]).toMatchObject({id:token.id,actorId:token.actorId,x:400,y:400});
  expect(JSON.parse([...store.values()][0]).phase).toBe("done");
});
it.each(["hidden","private","unlinked","combat","wrongGM","occupied"])("refuses a %s crossing before creating or deleting",async mode=>{
  const {run,source,target,token,gm}=fixture();
  if(mode==="hidden")token.hidden=true;
  if(mode==="private")target.testUserPermission=()=>false;
  if(mode==="unlinked")token.actorLink=false;
  if(mode==="combat")game.combats=[{turns:[{token}]}];
  if(mode==="wrongGM")gm.isGM=false;
  if(mode==="occupied")target.tokens.push({...token,id:"other",x:400,y:400});
  await expect(run()).rejects.toThrow();
  expect(target.createEmbeddedDocuments).not.toHaveBeenCalled();
  expect(source.deleteEmbeddedDocuments).not.toHaveBeenCalled();
});
it("retains the source on creation veto or a destination that changed in flight",async()=>{
  const {run,source,target}=fixture();
  target.createEmbeddedDocuments.mockResolvedValueOnce([]);
  await expect(run()).rejects.toThrow("Uncertain");
  const create=target.createEmbeddedDocuments.getMockImplementation();
  target.createEmbeddedDocuments.mockImplementationOnce((k,rows)=>create(k,[{...rows[0],name:"altered"}]));
  await expect(run()).rejects.toThrow("Uncertain");
  expect(source.deleteEmbeddedDocuments).not.toHaveBeenCalled();
});
it("saves a recoverable two-copy state if the source deletion is vetoed",async()=>{
  const {run,store,source,target}=fixture();
  source.deleteEmbeddedDocuments.mockResolvedValueOnce([]);
  await expect(run()).rejects.toThrow("Uncertain");
  expect(JSON.parse([...store.values()][0]).phase).toBe("copied");
  expect(source.tokens).toHaveLength(1);
  expect(target.tokens).toHaveLength(1);
  await recoverPassage();
  expect(source.tokens).toHaveLength(1);
  expect(target.tokens).toHaveLength(0);
  expect(store.get("passageV1")).toBeNull();
});
it("keeps the original direction while retrying a vetoed return",async()=>{
  const {run,store,source,target}=fixture();
  await run();
  target.deleteEmbeddedDocuments.mockResolvedValueOnce([]);
  await expect(recoverPassage()).rejects.toThrow("Uncertain");
  expect(JSON.parse(store.get("passageV1"))).toMatchObject({phase:"reversing",from:{scene:source.id}});
  await recoverPassage();
  expect(source.tokens).toHaveLength(1);
  expect(target.tokens).toHaveLength(0);
});
it("rejects a private landing even without players, and avoids native behavior chains",async()=>{
  const {run,target}=fixture();
  game.users.delete("PC");
  target.ownership.default=0;
  await expect(run()).rejects.toThrow("Conflict");
  target.ownership.default=2;
  target.regions.push({levels:new Set(),testPoint:()=>true,behaviors:[{type:"teleportToken",disabled:false}]});
  await expect(run()).rejects.toThrow("Terrain");
  expect(target.createEmbeddedDocuments).not.toHaveBeenCalled();
});

async function formed() {
  const f=fixture(),{token,actor,source}=f;
  const batch={id:"shapeBatch000001",actor:actor.id,user:"shapeOwner000001",scene:source.id,origin:token.id,
    phase:"active",tokens:[],count:1,time:1234,signature:"original"};
  const mechanics=shapeFor(examples.find(c=>c.contentId==="aurochs"),"beast",2);
  expect(mechanics).toBeDefined();
  await changeForm(token,{source:`wild:${batch.id}`,name:"Aurochs",size:"large",portrait:"icons/wild.svg",
    texture:"icons/horns.svg",mechanics});
  await save([batch]);
  return {...f,batch};
}
it("checks every occupied cell for existing portal overlap and competing destination regions",async()=>{
  const {token,source}=await formed();
  const dest={x:100,y:100,level:token.level,elevation:0};
  const gate={levels:new Set(),getFlag:()=>true,behaviors:[],testPoint:p=>p.x===150 && p.y===150};
  source.regions.push(gate);
  expect(enter(token,{...dest,x:0},dest)).toBeUndefined();
  expect(enter(token,{...dest,x:400},dest)).toBe(gate);
  source.regions.push({...gate,getFlag:()=>false,behaviors:[{type:"teleportToken"}],testPoint:p=>p.x===250 && p.y===250});
  expect(()=>enter(token,{...dest,x:400},dest)).toThrow("Manual");
});
it.each(["restore","return","compensate"])("hands the same shape batch across scenes: %s",async mode=>{
  const {run,source,target,token,actor,batch,store}=await formed();
  if (mode==="compensate") {
    source.deleteEmbeddedDocuments.mockResolvedValueOnce([]);
    await expect(run()).rejects.toThrow("Uncertain");
    expect(source.tokens).toHaveLength(1);
    expect(source.tokens.get(token.id)).toBe(token);
    expect(target.tokens).toHaveLength(0);
    expect(store.get("passageV1")).toBeNull();
  } else {
    await run();
    expect(source.tokens).toHaveLength(0);
    const [next]=target.tokens;
    expect(next).toMatchObject({width:2,height:2,texture:{src:"icons/horns.svg"}});
    expect(next.getFlag("pf1-reborn","polymorph")).toEqual(actor.getFlag("pf1-reborn","formBackup"));
    expect((await batches())[0]).toEqual({...batch,scene:target.id});
    expect(actor.system.activePolymorph.mechanics).toBeDefined();
    if (mode==="restore") {
      game.scenes.active=target;
      await changeForm(next,null);
      expect(next).toMatchObject({width:1,height:1,texture:{src:"icons/token.svg"}});
      expect(actor.img).toBe("icons/portrait.svg");expect(actor.system.activePolymorph).toBeNull();
      return;
    }
    await recoverPassage();
    expect(target.tokens).toHaveLength(0);
  }
  expect((await batches())[0]).toEqual(batch);
  expect(actor.getFlag("pf1-reborn","formBackup")).toMatchObject({scene:source.id,token:token.id});
});
it("checks all cells of a large form and names the destination with a duplicate projection",async()=>{
  const {run,target,token,to}=await formed();
  target.tokens.push({...token,id:"obstacle",actorId:"different",x:to.x+100,y:to.y+100,width:1,height:1});
  await expect(run()).rejects.toThrow("Terrain");
  target.tokens[0].actorId=token.actorId;
  target.tokens[0].x=0;
  await expect(run()).rejects.toThrow(target.name);
  expect(target.createEmbeddedDocuments).not.toHaveBeenCalled();
});
