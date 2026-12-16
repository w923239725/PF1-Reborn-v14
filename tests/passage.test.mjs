import { afterEach, expect, it, vi } from "vitest";
import { imageHash, internalPassage, recoverPassage, transferToken } from "../src/lab/passage";

afterEach(()=>vi.unstubAllGlobals());
function fixture(){
  const gm={id:"GM",isGM:true,active:true},pc={id:"PC",isGM:false};
  const users=new Map([[gm.id,gm],[pc.id,pc]]);
  const level="defaultLevel0000";
  const zone=id=>({id,navigation:true,ownership:{default:2},regions:[],testUserPermission:()=>true,
    grid:{size:100,distance:5,type:1,units:"ft"},dimensions:{sceneRect:{contains:()=>true}},
    levels:new Map([[level,{id:level,elevation:{bottom:0,top:20}}]]),tokens:Object.assign([],{
      get(id){return this.find(t=>t.id===id)}
    })});
  const source=zone("groundScene00001"),target=zone("secondScene00001");
  const actor={id:"testActor0000001",isToken:false,system:{},prototypeToken:{}};
  const data={_id:"testToken0000001",actorId:actor.id,actorLink:true,width:1,height:1,x:100,y:100,
    level,elevation:0,hidden:false,delta:null};
  const make=(parent,d)=>({...d,parent,id:d._id,actor,getFlag:()=>null,toObject:()=>structuredClone(d)});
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
    store.set("passageV1",patch["flags.pf1-reborn.passageV1"]);return book;
  }};
  const pack={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE"},testUserPermission:()=>false,
    locked:false,documentName:"JournalEntry",getDocument:async()=>book};
  vi.stubGlobal("game",{user:gm,users,world:{id:"lab"},scenes:new Map([[source.id,source],[target.id,target]]),
    packs:new Map([["world.rebornledger",pack]]),combats:[],settings:{get:()=>gm.id},socket:{connected:true},i18n:{localize:k=>k}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn()}});
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1}});
  vi.stubGlobal("foundry",{utils:{escapeHTML:v=>v},applications:{api:{DialogV2:{confirm:async()=>true}}}});
  return {source,target,to,token,gm,store,run:()=>transferToken(token,to,imageHash(data))};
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
