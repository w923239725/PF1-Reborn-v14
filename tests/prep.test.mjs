import { afterEach, expect, it, vi } from "vitest";
import { budgetFor, quantity, rate, xpFor } from "../src/prep/rating";
import { menuData, randomRoster, tools } from "../src/prep/encounter";
import { checkClear, clearEncounter } from "../src/prep/generate";
import { free, place } from "../src/prep/space";
import { makePair, previewPair, removeRegions } from "../src/prep/pair";
import { frame, translated, checkGridUndo, restoreGrid } from "../src/prep/grid";
import { guard, readPrep, savePresets, start, commitPrep, undoPrep } from "../src/prep/store";
import { mapDocument } from "../src/exchange/mapping";

const id=n=>String(n).padStart(16,"0");
const scope="pf1-reborn";
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
class Collection extends Map {
  [Symbol.iterator]() {return this.values();}
  add(d) {this.set(d.id,d);return d;}
}
function fixture(){
  let seq=100;
  const order=[],gm={id:id(1),isGM:true,active:true},pc={id:id(2),isGM:false,active:true};
  const policy={disabledBooks:[],disabledPacks:[],bans:[]},flags={labGM:gm.id,gmPrep:true,economy:true,governance:policy};
  const storage={economyV1:[]};
  const doc={getFlag:(_,k)=>storage[k],update:vi.fn(async data=>{
    for (const [k,v] of Object.entries(data)) storage[k.split(".").at(-1)]=v;
    return doc;
  })};
  const vault={metadata:{packageType:"world"},ownership:{PLAYER:"NONE",TRUSTED:"NONE"},testUserPermission:()=>false,
    locked:false,documentName:"JournalEntry",getDocument:async()=>doc,getDocuments:async()=>[doc],set(){}};
  const actors=new Collection(),scenes=new Collection(),combats=new Collection(),playlists=new Collection();
  const tagged=data=>({...data,id:data._id,getFlag:(s,k)=>data.flags?.[s]?.[k]});
  const makeActor=(n,type,data={})=>{
    const a=actors.add({...tagged(data),name:"Actor "+n,id:n,uuid:`Actor.${n}`,type,
      prototypeToken:{width:1,height:1},items:new Collection(),getTokenDocument:async()=>({toObject:()=>({})}),
      system:{initiative:2,venue:"none",secret:false,...data.system},delete:async()=>actors.delete(n)});
    return a;
  };
  const npc=makeActor(id(3),"npc",{system:{creature:{challengeRating:4,traits:["stone"],contentId:"fixture"}}});
  const hero=makeActor(id(4),"character",{system:{creature:{level:5}}});
  const level={id:id(5),name:"First",elevation:{base:0,bottom:null,top:10}};
  function scene(n) {
    const s=scenes.add({id:n,name:"Test "+n,grid:{size:50,type:1,units:"ft",distance:5},
      width:1000,height:800,padding:0,shiftX:0,shiftY:0,active:false,ownership:{default:2},navigation:true,
      environment:{darknessLock:false,darknessLevel:0},initialLevel:level,levels:new Collection([[level.id,level]]),
      getFlag:()=>null,testUserPermission:()=>true,dimensions:{sceneX:0,sceneY:0,sceneRect:{contains:(x,y)=>x>=0&&x<1000&&y>=0&&y<800}},
      tokens:new Collection(),regions:new Collection(),walls:new Collection(),lights:new Collection(),
      toObject:()=>({_id:n,width:s.width,height:s.height}),
      activate:async()=>{order.push("active");scenes.active.active=false;s.active=true;scenes.active=s;return s;},
      update:async patch=>{
        if ("environment.darknessLevel" in patch) s.environment.darknessLevel=patch["environment.darknessLevel"];
        for (const k of ["shiftX","shiftY","width","height"]) if (k in patch) s[k]=patch[k];
        if (patch.grid) Object.assign(s.grid,patch.grid);
        for (const k of ["walls","tokens","lights"]) for (const d of patch[k]??[]) Object.assign(s[k].get(d._id),d);
        return s;
      },
      createEmbeddedDocuments:vi.fn(async(type,rows)=>rows.map(row=>{
        if(type==="Region") {
          order.push("region");
          return s.regions.add({...tagged(row),levels:new Set(row.levels),behaviors:[],testPoint:()=>false});
        }
        const actor=actors.get(row.actorId);
        order.push(actor.system.venue==="loot"?"chest":actor.type);
        return s.tokens.add({...tagged(row),actor});
      })),
      deleteEmbeddedDocuments:async(type,ids)=>ids.forEach(k=>(type==="Token"?s.tokens:s.regions).delete(k))});
    return s;
  }
  const original=scene(id(6)),target=scene(id(7));
  original.active=true;scenes.active=original;
  const old=target.tokens.add({id:id(8),x:100,y:100,actorId:hero.id,level:level.id,width:1,height:1,getFlag:()=>null});
  const music=playlists.add({id:id(9),name:"Loop",mode:0,sounds:new Collection([[id(10),{id:id(10)}]]),
    playing:false,playAll:async()=>{order.push("music");music.playing=true;return music;},stopAll:async()=>{music.playing=false;return music;}});
  vi.stubGlobal("game",{user:gm,users:new Map([[gm.id,gm],[pc.id,pc]]),socket:{connected:true},actors,combats,scenes,
    packs:new Collection([["world.rebornledger",vault]]),folders:[],playlists,
    settings:{get:(_,k)=>flags[k],settings:new Map([[`${scope}.governance`,{}]])},i18n:{lang:"en",localize:k=>k}});
  vi.stubGlobal("foundry",{utils:{randomID:()=>id(seq++),escapeHTML:x=>x},
    applications:{api:{DialogV2:{confirm:async()=>true}}},documents:{Actor:{create:async data=>makeActor(data._id,data.type,data)}},
    dice:{Roll:class {async evaluate(){return {total:12};}}}});
  vi.stubGlobal("CONFIG",{Combat:{documentClass:{create:async data=>{
    order.push("combat");
    const c=combats.add({...tagged(data),scene:target,combatants:data.combatants.map(tagged),delete:async()=>combats.delete(data._id),
      createEmbeddedDocuments:async(_,rows)=>{order.push("party initiative");c.combatants.push(...rows.map(tagged));return rows;}});
    return c;
  }}}});
  vi.stubGlobal("ui",{notifications:{info:vi.fn(),warn:vi.fn()}});
  vi.stubGlobal("CONST",{GRID_TYPES:{SQUARE:1}});
  const draft={scene:target.id,folders:[],clone:false,party:[hero.id],bring:true,initiative:true,activate:true,
    playlist:music.id,environment:["mud","dim"],roster:[{uuid:npc.uuid,count:"2"}],target:6,filter:"stone",
    budget:50,pace:"medium",loot:["coins"]};
  return {order,gm,pc,flags,npc,hero,level,original,target,old,music,doc,draft,policy,storage};
}

it("reproduces AoN's mixed encounter budget, approximately rated totals and party rounding",()=>{
  expect(rate([4,4,5,5,5,5],[{cr:4,count:4},{cr:8,count:1}])).toEqual({apl:6,cr:10,xp:9600,exact:true});
  expect(rate([5,5,5],[{cr:8,count:4}])).toEqual({apl:4,cr:12,xp:19200,exact:true});
  expect(rate([3,4,4,3],[{cr:2,count:2},{cr:.5,count:1}])).toEqual({apl:4,cr:5,xp:1400,exact:false});
  expect(rate([],[{cr:null,count:1}])).toMatchObject({cr:null,xp:null,apl:null});
  expect(xpFor(1/6)).toBe(65);
  expect(budgetFor(8,"fast")).toBe(6000);
  expect(budgetFor(20,"medium")).toBe(67000);
  expect(budgetFor(.5,"slow")).toBeUndefined();
});
it("bounds dice and fits only matching creature types into a combined XP budget",()=>{
  expect(quantity("1d4+1",()=>0)).toBe(2);
  expect(quantity("2d6-1",()=>.999)).toBe(11);
  for(const v of ["1d6-1","64d99","0","1e3","2+1"]) expect(()=>quantity(v)).toThrow();
  const rows=[{uuid:"x",name:"Boulder",tags:["stone"],cr:4},{uuid:"y",name:"Sky",tags:[],cr:2}];
  expect(randomRoster(rows,6,"stone")).toEqual([{uuid:"x",count:"2"}]);
});
it("keeps preview in memory, rejects edited or newly forbidden previews, serializes only explicit presets",async()=>{
  const {draft,doc,order,policy}=fixture();
  const menu=await menuData(),api=tools(menu);
  const p=api.preview({...draft,budget:null});
  expect(p).toMatchObject({xp:2400,cr:6,apl:4,budget:2000,difficulty:"Hard"});
  expect(doc.update).not.toHaveBeenCalled();expect(order).toEqual([]);
  await savePresets({party:draft.party,rows:[{id:id(75),name:"Preset",draft}]},menu.presets);
  expect((await readPrep()).presets.rows[0].draft).toEqual(draft);
  expect(order).toEqual([]);
  await expect(savePresets(menu.presets,menu.presets)).rejects.toThrow("Conflict");
  await expect(api.generate(structuredClone(p))).rejects.toThrow("Conflict");
  policy.bans.push({kind:"content",id:"fixture",reason:"Not here"});
  await expect(api.generate(p)).rejects.toThrow("Conflict");
  expect((await menuData()).npcs).toEqual([]);
  expect(order).toEqual([]);
});
it.each(["player","other","offline","disabled"])("blocks %s before any private lookup or write",async mode=>{
  const {pc,flags,doc}=fixture();
  if(mode==="disabled") flags.gmPrep=false;
  if(mode==="player") game.user=pc;
  if(mode==="offline") game.socket.connected=false;
  if(mode==="other") game.user={...pc,isGM:true};
  const read=vi.spyOn(game.packs,"get");
  expect(guard).toThrow();
  await expect(menuData()).rejects.toThrow();
  await expect(savePresets({},{})).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();expect(doc.update).not.toHaveBeenCalled();
});
it("commits NPCs and loot before party and activation, then removes only owned handles",async()=>{
  const {draft,target,old,original,order,music}=fixture(),api=tools(await menuData());
  await api.generate(api.preview(draft));
  expect(order).toEqual(["npc","npc","chest","region","combat","music","character","party initiative","active"]);
  const [b]=(await readPrep()).batches;
  expect(b.phase).toBe("done");expect(target.tokens.size).toBe(5);
  expect(target.tokens.get(b.tokens[0]).actorLink).toBe(false);
  expect(target.tokens.get(b.tokens.at(-1)).actorLink).toBe(true);
  const created=target.tokens.get(b.tokens[0]);
  target.tokens.set(created.id,{...created,getFlag:()=>null});
  await expect(undoPrep(b,clearEncounter,checkClear)).rejects.toThrow("Conflict");
  expect(target.tokens.size).toBe(5);
  target.tokens.set(created.id,created);
  await undoPrep(b,clearEncounter,checkClear);
  expect([...target.tokens]).toEqual([old]);expect(game.scenes.active).toBe(original);
  expect(target.regions.size+game.combats.size).toBe(0);expect(game.actors.size).toBe(2);
  expect(music.playing).toBe(false);expect(target.environment.darknessLevel).toBe(0);
  expect((await readPrep()).batches).toEqual([]);
});
it("compensates a partial write without admitting PCs, and preserves pre-existing tokens",async()=>{
  const {draft,target,old,order,music}=fixture(),api=tools(await menuData());
  music.playAll=async()=>{throw Error("fixture")};
  await expect(api.generate(api.preview(draft))).rejects.toThrow("fixture");
  expect(order).not.toContain("character");expect(order).not.toContain("active");
  expect([...target.tokens]).toEqual([old]);expect(target.regions.size+game.combats.size).toBe(0);
  expect(game.actors.size).toBe(2);expect((await readPrep()).batches).toEqual([]);
});
it("keeps later lighting changes and clears a reused map even after the previous scene or track disappeared",async()=>{
  const {draft,target,original,old}=fixture(),api=tools(await menuData());
  const oldMusic=game.playlists.add({id:id(88),playing:true,sounds:new Collection([[id(89),{id:id(89),playing:true}]]),
    stopAll:async()=>{oldMusic.playing=false;return oldMusic;},update:vi.fn()});
  await api.generate(api.preview(draft));
  const [b]=(await readPrep()).batches;
  game.scenes.delete(original.id);oldMusic.sounds.clear();target.environment.darknessLevel=.27;
  await undoPrep(b,clearEncounter,checkClear);
  expect(oldMusic.update).not.toHaveBeenCalled();
  expect([...target.tokens]).toEqual([old]);expect(target.active).toBe(true);
  expect(target.environment.darknessLevel).toBe(.27);
  expect((await readPrep()).batches).toEqual([]);
});
it("guards against a global combat referencing a batch token before any cleanup or calibration",async()=>{
  const {draft,target,npc}=fixture(),api=tools(await menuData());
  await api.generate(api.preview(draft));
  const [b]=(await readPrep()).batches;
  const token=target.tokens.get(b.tokens[0]);
  game.combats.add({id:id(77),scene:null,started:true,getFlag:()=>null,
    combatants:[{actorId:npc.id,tokenId:token.id,token:{...token,parent:target}}]});
  await expect(undoPrep(b,clearEncounter,checkClear)).rejects.toThrow("Conflict");
  expect((await readPrep()).batches[0].phase).toBe("done");
  expect(()=>checkGridUndo({scene:target.id,grid:{before:frame(target),after:frame(target)}})).toThrow("Pending");
  expect(target.tokens.get(token.id)).toBe(token);
});
it("rolls back the partial placement, not a concurrent darkness edit, when the light changes during creation",async()=>{
  const {draft,target,old}=fixture(),api=tools(await menuData());
  const create=target.createEmbeddedDocuments.getMockImplementation();
  target.createEmbeddedDocuments.mockImplementationOnce((kind,data)=>{
    target.environment.darknessLevel=.27;
    return create(kind,data);
  });
  await expect(api.generate(api.preview(draft))).rejects.toThrow("Conflict");
  expect([...target.tokens]).toEqual([old]);
  expect(target.environment.darknessLevel).toBe(.27);
  expect((await readPrep()).batches).toEqual([]);
});
it("reads only the NPC index during composition, filters governed packs and leaves no scene if policy changes",async()=>{
  const {draft,policy,order}=fixture();
  policy.disabledBooks.push("apg");
  const meta={id:"apg",en:"Guide",cn:"指南"};
  const pack={documentName:"Actor",collection:"world.book",visible:true,testUserPermission:()=>true,
    getIndex:async()=>[{}, {sourceBook:meta},{sourcePack:"missing-module"}].map((tags,i)=>({
      _id:id(30+i),name:`Unit ${i}`,type:"npc",system:{creature:{challengeRating:3,...tags}}})),
    getDocument:vi.fn()};
  game.packs.set(pack.collection,pack);
  const menu=await menuData();
  expect(menu.npcs.map(n=>n.name)).toContain("Unit 0");
  expect(menu.npcs.map(n=>n.name)).not.toContain("Unit 1");
  expect(menu.npcs.map(n=>n.name)).not.toContain("Unit 2");
  const api=tools(menu),p=api.preview({...draft,roster:[{uuid:menu.npcs.at(-1).uuid,count:"2d4+1"}]});
  expect(pack.getDocument).not.toHaveBeenCalled();
  policy.disabledPacks.push("other");
  await expect(api.generate(p)).rejects.toThrow("Conflict");
  expect(order).toEqual([]);
});
it("refuses to place over a changed map and never undoes unrelated lighting or music on preflight failure",async()=>{
  const {target,order,music,draft,doc}=fixture();
  const api=tools(await menuData()),plan=api.preview(draft);
  const original=doc.update.getMockImplementation();
  doc.update.mockImplementationOnce(async data=>{
    target.width+=50;target.environment.darknessLevel=.55;music.playing=true;
    return original(data);
  });
  await expect(api.generate(plan)).rejects.toThrow("Conflict");
  expect(target.environment.darknessLevel).toBe(.55);
  expect(music.playing).toBe(true);
  expect(order).toEqual([]);
});
it("blocks new batches while recovery is outstanding and retries only cleanup",async()=>{
  const {target}=fixture();
  const b=start("pair",target.id,"Failure");
  vi.spyOn(console,"error").mockImplementation(()=>{});
  await expect(commitPrep(b,async()=>{throw Error("write")},async()=>{throw Error("offline")})).rejects.toThrow("Pending");
  const [pending]=(await readPrep()).batches;
  expect(pending.phase).toBe("building");
  await expect(commitPrep(start("grid",target.id,"G"),vi.fn(),vi.fn())).rejects.toThrow("Pending");
  await undoPrep(pending,removeRegions);
  expect((await readPrep()).batches).toEqual([]);
});
it("keeps multi-cell placements off walls, occupied squares and competing passages",()=>{
  const {target,level}=fixture();
  const spot={x:150,y:150,width:2,height:2};
  target.walls.add({id:id(11),c:[200,150,200,250],move:20});
  expect(free(target,level.id,spot)).toBe(false);
  expect(free(target,level.id,{...spot,width:1})).toBe(true);
  expect(free(target,level.id,{...spot,x:100,y:100})).toBe(false);
  target.regions.add({id:id(12),levels:new Set(),getFlag:()=>true,testPoint:()=>true});
  expect(()=>place(target,level.id,[spot])).toThrow("Terrain");
});
it("builds reciprocal P6 links with independent safe landings and removes exactly the pair",async()=>{
  const {original,target,level}=fixture();
  const a={scene:original.id,level:level.id,x:150,y:100,width:1,height:1},b={...a,scene:target.id};
  expect(()=>previewPair(a,a)).toThrow("Terrain");
  expect(()=>previewPair(a,{...b,x:100})).toThrow("Terrain");
  original.walls.add({id:id(33),c:[200,100,200,150],move:20});
  expect(previewPair(a,b)[0].dest).toMatchObject({x:100,y:100});
  original.walls.clear();
  await makePair(a,b);
  const [record]=(await readPrep()).batches;
  for (const [s,dest] of [[original,target],[target,original]]) {
    expect([...s.regions][0].getFlag(scope,"passage")).toMatchObject({auto:true,target:{scene:dest.id,x:200,y:100}});
  }
  await undoPrep(record,removeRegions,checkClear);
  expect(target.regions.size+original.regions.size).toBe(0);
});
it("translates all supported objects by the actual padded origin and refuses to roll over later changes",async()=>{
  const {target}=fixture();
  target.lights.add({id:id(16),x:175,y:225});
  target.walls.add({id:id(17),c:[150,125,200,175]});
  const before=frame(target),result={size:51,shiftX:4,shiftY:-3,width:1000,height:800,translate:true};
  const after=translated(before,result);
  expect(after.walls[0].c).toEqual([146,128,196,178]);
  expect(after.lights[0]).toMatchObject({x:171,y:228});expect(after.tokens[0]).toMatchObject({x:96,y:103});
  const b={...start("grid",target.id,"G"),grid:{before,after}};
  await target.update({...after,grid:{size:51}});
  target.tokens.get(id(8)).x++;
  expect(()=>checkGridUndo(b)).toThrow("Conflict");
  target.tokens.get(id(8)).x--;
  await restoreGrid(b);expect(frame(target)).toEqual(before);
  const scene={type:"Scene",id:id(55),row:{kind:"Scene",scene:{grid:50,padding:0,width:1000,height:800,
    lights:[{x:175,y:225}],walls:[[150,125,200,175]]}},mapping:{grid:result},notes:[]};
  const mapped=mapDocument(scene,new Map(),new Map());
  expect(mapped).toMatchObject({shiftX:4,shiftY:-3,walls:[{c:after.walls[0].c}],lights:[{x:171,y:228}]});
});
