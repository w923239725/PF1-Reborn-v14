import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { backdropLibrary } from "../src/prep/backdrops";
import { budgetFor, crStep, quantity, rate, xpFor } from "../src/prep/rating";
import { menuData, randomRoster, tools } from "../src/prep/encounter";
import { checkClear, clearEncounter } from "../src/prep/generate";
import { free, place } from "../src/prep/space";
import { makePair, previewPair, removeRegions } from "../src/prep/pair";
import { frame, translated, checkGridUndo, restoreGrid } from "../src/prep/grid";
import { guard, readPrep, savePresets, start, commitPrep, undoPrep } from "../src/prep/store";
import { mapDocument } from "../src/exchange/mapping";
import { bindImportGrid } from "../src/prep/import-grid";
import * as gridView from "../src/prep/grid-panel";
import { calibrate } from "../src/prep/calibration";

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
    for (const item of data.items??[]) a.items.add(tagged(structuredClone(item)));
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
          const region={...tagged(row),levels:new Set(row.levels),behaviors:[],testPoint:()=>false,
            toObject:()=>structuredClone({...row,shapes:region.shapes,levels:[...region.levels],hidden:region.hidden})};
          return s.regions.add(region);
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
  vi.stubGlobal("CONFIG",{Scene:{documentClass:{create:async data=>{
    order.push("clone");
    const copy=scene(data._id);
    copy.getFlag=tagged(data).getFlag;
    copy.delete=async()=>scenes.delete(copy.id);
    return copy;
  }}},Combat:{documentClass:{create:async data=>{
    order.push("combat");
    const c=combats.add({...tagged(data),scene:scenes.get(data.scene),combatants:data.combatants.map(tagged),delete:async()=>combats.delete(data._id),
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
it("uses discrete fractional CR steps for parties at APL zero and one",async()=>{
  const {draft,npc}=fixture();
  expect([1,1/2,1/3,1/4,1/6,1/8].map(crStep)).toEqual([1,0,-1,-2,-3,-4]);
  const party=Array.from({length:4},(_,i)=>id(80+i));
  for (const cr of [1/8,1/2]) {
    npc.system.creature.challengeRating=cr;
    const menu=await menuData();
    menu.pcs=party.map(id=>({id,level:1}));
    const api=tools(menu),roster=[{uuid:npc.uuid,count:"1"}];
    expect(api.preview({...draft,party,roster})).toMatchObject({apl:1,cr,difficulty:"Easy"});
    expect(api.preview({...draft,party:party.slice(1),roster})).toMatchObject({apl:0,cr,difficulty:cr===.5?"Average":"Easy"});
  }
});
it("does not clear an ongoing encounter even between turns with no pending settlement",async()=>{
  const {draft,target,doc}=fixture(),api=tools(await menuData());
  await api.generate(api.preview(draft));
  const [batch]=(await readPrep()).batches;
  const combat=game.combats.get(batch.combat);
  combat.started=true;
  const writes=doc.update.mock.calls.length;
  await expect(undoPrep(batch,clearEncounter,checkClear)).rejects.toThrow("Pending");
  expect(doc.update).toHaveBeenCalledTimes(writes);
  expect(game.combats.get(combat.id)).toBe(combat);
  expect(target.tokens.size).toBe(5);
  expect(game.scenes.active).toBe(target);
});
it.each(["secret","prototype","generated"])("keeps %s ambushes hidden in the tracker and on the map",async source=>{
  const {draft,npc,target,hero}=fixture();
  hero.prototypeToken.hidden=true;
  if (source==="secret") npc.system.secret=true;
  if (source==="prototype") npc.prototypeToken.hidden=true;
  if (source==="generated") npc.getTokenDocument=async()=>({toObject:()=>({hidden:true})});
  const menu=await menuData();
  expect(menu.pcs).toEqual([]);
  const api=tools(menu);
  await api.generate(api.preview({...draft,party:[]}));
  const [b]=(await readPrep()).batches;
  expect(b.tokens.map(k=>target.tokens.get(k).hidden)).toEqual([true,true,false]);
  expect(game.combats.get(b.combat).combatants.map(c=>c.hidden)).toEqual([true,true]);
});
it("protects the entire batch when the PC token has moved to another scene",async()=>{
  const {draft,original,target}=fixture(),api=tools(await menuData());
  await api.generate(api.preview(draft));
  const [b]=(await readPrep()).batches;
  const traveler=target.tokens.get(b.tokens.at(-1));
  target.tokens.delete(traveler.id);
  original.tokens.add(traveler);
  await expect(undoPrep(b,clearEncounter,checkClear)).rejects.toThrow("Conflict");
  expect((await readPrep()).batches[0].phase).toBe("done");
  expect(target.regions.size).toBe(1);
  expect(original.tokens.get(traveler.id)).toBe(traveler);
});
it("offers all bundled boards without file access and clears only the generated scene",async()=>{
  const {draft,original,target}=fixture(),menu=await menuData(),api=tools(menu);
  const maps=menu.scenes.filter(s=>s.backdrop);
  expect(maps).toHaveLength(6);
  for (const {src} of (await backdropLibrary()).maps.values()) {
    expect(src).toMatch(/^systems\/pf1-reborn\/maps\/[a-z-]+\.webp$/);
    const file=readFileSync(src.replace("systems/pf1-reborn/","public/"));
    expect(file.toString("ascii",8,16)).toBe("WEBPVP8 ");
    expect([file.readUInt16LE(26)&0x3fff,file.readUInt16LE(28)&0x3fff]).toEqual([24*80,16*80]);
    expect(file.length).toBeLessThan(256*1024);
  }
  expect(menu.scenes.some(s=>s.id===target.id)).toBe(true);
  const map=maps.find(s=>s.name.includes("Forest road"));
  const create=vi.spyOn(CONFIG.Scene.documentClass,"create");
  const input={...draft,scene:map.id,environment:[],playlist:"",activate:false,folders:[map.folder]};
  expect(()=>api.preview(input)).toThrow("Invalid");
  const p=api.preview({...input,clone:true});
  expect(create).not.toHaveBeenCalled();
  await api.generate(p);
  const [batch]=(await readPrep()).batches;
  expect(create.mock.calls[0][0]).toMatchObject({_id:batch.scene,width:1920,height:1280,
    active:false,navigation:false,ownership:{default:0},grid:{type:1,size:80,distance:5,units:"ft"},
    levels:[{background:{src:"systems/pf1-reborn/maps/forest-road.webp"}}]});
  await undoPrep(batch,clearEncounter,checkClear);
  expect(game.scenes.has(batch.scene)).toBe(false);
  expect(game.scenes.active).toBe(original);
  expect(game.scenes.get(target.id)).toBe(target);
});

it("merges local map roots, excludes unrelated paths and rechecks browsing before using a preset",async()=>{
  const {draft,gm}=fixture();
  gm.can=k=>k==="FILES_BROWSE";
  const browse=vi.fn(async(_,path)=>({target:path,dirs:path.endsWith("/public")?[`${path}/set`]:[],
    files:[`${path}/Trail%20One.webp`,`${path}/../escape.png`,`${path}/note.json`,`${path}/%2fescape.jpg`,
      "other/unsolicited.png","https://example.org/map.png"]}));
  CONFIG.ux={FilePicker:{browse}};
  const menu=await menuData(),api=tools(menu);
  const maps=menu.scenes.filter(s=>s.backdrop);
  expect(maps).toHaveLength(10);
  expect(maps.filter(s=>s.name.endsWith("Trail One.webp"))).toHaveLength(4);
  const chosen=maps.find(s=>s.name.includes("set/Trail"));
  const preview=api.preview({...draft,clone:true,scene:chosen.id});
  gm.can=()=>false;
  await expect(api.generate(preview)).rejects.toThrow("Blocked");
  expect((await readPrep()).batches).toHaveLength(0);
  expect((await menuData()).scenes.filter(s=>s.backdrop)).toHaveLength(6);
});

it("rejects a map root changed before or during image decoding without committing an encounter",async()=>{
  const {gm,draft,flags}=fixture();
  gm.can=()=>true;
  CONFIG.ux={FilePicker:{browse:async(_,path)=>({target:path,files:[`${path}/path.webp`]})}};
  const menu=await menuData(),api=tools(menu);
  const chosen=menu.scenes.find(s=>s.name==="Custom · path.webp");
  const preview=()=>api.preview({...draft,clone:true,scene:chosen.id});
  const change=()=>{flags.mediaDirectories={mapsPrivate:{source:"data",path:"new/maps"}};};
  const decode=vi.fn(async()=>change());
  vi.stubGlobal("Image",class {decode=decode;naturalWidth=1920;naturalHeight=1280;});
  change();
  await expect(api.generate(preview())).rejects.toThrow("Conflict");
  expect(decode).not.toHaveBeenCalled();
  delete flags.mediaDirectories;
  await expect(api.generate(preview())).rejects.toThrow("Conflict");
  expect(decode).toHaveBeenCalledOnce();
  expect((await readPrep()).batches).toHaveLength(0);
});

it("clones, places and clears a private copy without touching original tokens, even when the GM changed tracks",async()=>{
  const {draft,original,target,old,music,order}=fixture(),api=tools(await menuData());
  const track=music.sounds.get(id(10));track.playing=true;
  const oldMusic=game.playlists.add({id:id(91),playing:true,sounds:new Collection([[id(92),{id:id(92),playing:true}]]),
    stopAll:async()=>{oldMusic.playing=false;return oldMusic;},update:vi.fn()});
  await api.generate(api.preview({...draft,clone:true}));
  const [b]=(await readPrep()).batches,copy=game.scenes.get(b.scene);
  expect(order[0]).toBe("clone");expect(order.at(-1)).toBe("active");
  expect(copy.tokens.size).toBe(4);expect(copy.active).toBe(true);
  expect(b.music.playing).toEqual([track.id]);
  track.playing=false;music.sounds.add({id:id(93),playing:true});
  await undoPrep(b,clearEncounter,checkClear);
  expect(music.playing).toBe(true);expect(oldMusic.update).not.toHaveBeenCalled();
  expect(game.scenes.has(b.scene)).toBe(false);expect(game.scenes.active).toBe(original);
  expect([...target.tokens]).toEqual([old]);
  expect(game.actors.size).toBe(2);expect(game.combats.size).toBe(0);
});
it("refuses a grid overlay on an outstanding encounter before writing any receipt",async()=>{
  const {draft,target,doc}=fixture(),api=tools(await menuData());
  await api.generate(api.preview(draft));
  const grid=start("grid",target.id,"x".repeat(600)),write=vi.fn(),writes=doc.update.mock.calls.length;
  expect(grid.title).toHaveLength(512);
  await expect(commitPrep(grid,write,vi.fn())).rejects.toThrow("Conflict");
  expect(write).not.toHaveBeenCalled();expect(doc.update).toHaveBeenCalledTimes(writes);
  const [b]=(await readPrep()).batches;
  await undoPrep(b,clearEncounter,checkClear);
  expect((await readPrep()).batches).toEqual([]);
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
it("P16R1 checks the party portrait before touching the active scene or combat and retries after token deletion",async()=>{
  const {draft,gm,target,hero}=fixture(),api=tools(await menuData());
  gm.role=4;CONST.USER_ROLES={GAMEMASTER:4};
  await api.generate(api.preview(draft));
  const [batch]=(await readPrep()).batches;
  const t=[...target.tokens].find(t=>t.actor===hero);
  t.parent=target;t.texture={src:"icons/test.svg"};t.width=t.height=2;
  const form={name:"Test",size:"large",source:"gm",portrait:"icons/new.svg"};
  const data={scene:target.id,token:t.id,actor:hero.uuid,linked:true,form,
    before:{width:1,height:1,texture:t.texture.src,portrait:"icons/old.svg"}};
  t.flags[scope].polymorph=data;
  hero.system.activePolymorph=form;hero.img="icons/manual.svg";
  let saved=data;
  hero.getFlag=(_,key)=>key==="formBackup"?saved:undefined;
  await expect(undoPrep(batch,clearEncounter,checkClear)).rejects.toThrow("Conflict");
  expect((await readPrep()).batches[0].phase).toBe("done");
  expect(game.combats.get(batch.combat)).toBeDefined();
  expect(game.scenes.active).toBe(target);
  hero.img=form.portrait;target.tokens.delete(t.id);
  hero.update=vi.fn(async patch=>{
    hero.img=patch.img;hero.system.activePolymorph=patch["system.==activePolymorph"];
    if(`flags.${scope}.-=formBackup` in patch)saved=undefined;
    return hero;
  });
  await undoPrep(batch,clearEncounter,checkClear);
  expect(hero.img).toBe(data.before.portrait);
  expect(saved).toBeUndefined();
});
it("P16R2 protects extra units in an existing stack before cleanup and accepts legacy chest IDs",async()=>{
  const {draft,target,storage}=fixture(),api=tools(await menuData());
  await api.generate(api.preview({...draft,budget:20,loot:["gems"]}));
  const [b]=(await readPrep()).batches;
  const chest=game.actors.get(b.chest),[item]=chest.items;
  expect(item.system.quantity).toBe(2);
  item.system.quantity++;
  await expect(undoPrep(b,clearEncounter,checkClear)).rejects.toThrow("Conflict");
  expect((await readPrep()).batches[0].phase).toBe("done");
  expect(game.scenes.active).toBe(target);
  expect(game.combats.get(b.combat)).toBeDefined();
  item.system.quantity=1;
  expect(()=>checkClear(b)).not.toThrow();
  const old=JSON.parse(storage.prepV1);
  old.batches[0].chestItems=[item.id];
  storage.prepV1=JSON.stringify(old);
  await undoPrep((await readPrep()).batches[0],clearEncounter,checkClear);
  expect(game.actors.get(chest.id)).toBeUndefined();
});
it.each(["wallet","reference"])("P16R1 refuses to clear a generated chest with changed %s before deleting anything",async kind=>{
  const {draft,target,storage}=fixture(),api=tools(await menuData());
  await api.generate(api.preview(draft));
  const [batch]=(await readPrep()).batches;
  const chest=game.actors.get(batch.chest);
  if(kind==="wallet")chest.system.wallet.cp++;
  else storage.economyV1.push({id:"split",version:1,phase:"done",steps:[{kind:"item",actor:chest.id}]});
  await expect(undoPrep(batch,clearEncounter,checkClear)).rejects.toThrow("Conflict");
  expect(target.tokens.size).toBe(5);
  expect(game.actors.get(chest.id)).toBe(chest);
  expect((await readPrep()).batches[0].phase).toBe("done");
  if(kind==="wallet")chest.system.wallet.cp--;
  else storage.economyV1[0].phase="undone";
  await undoPrep(batch,clearEncounter,checkClear);
  expect(game.actors.get(chest.id)).toBeUndefined();
});
it("P16R1 filters linked followers from encounter pack candidates before loading documents",async()=>{
  fixture();
  const pack={collection:"test.npcs",visible:true,documentName:"Actor",testUserPermission:()=>true,
    getIndex:async({fields})=>[{_id:id(90),type:"npc",name:"Linked",system:{creature:{challengeRating:1},
      ...(fields.includes("system.masterLink.master") && {masterLink:{master:id(4)}})}}]};
  game.packs.set(pack.collection,pack);
  expect((await menuData()).npcs.some(r=>r.name==="Linked")).toBe(false);
});
it("commits NPCs and loot before party and activation, then removes only owned handles",async()=>{
  const {draft,target,old,original,order,music}=fixture(),api=tools(await menuData());
  await api.generate(api.preview(draft));
  expect(order).toEqual(["npc","npc","chest","region","combat","music","character","party initiative","active"]);
  const [b]=(await readPrep()).batches;
  expect(b.phase).toBe("done");expect(target.tokens.size).toBe(5);
  expect(game.actors.get(b.chest)).toMatchObject({type:"loot",system:{venue:"loot"}});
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
it.each(["passage","shape","difficult","hidden","level"])("checks both endpoints before deleting either after a %s edit",async edit=>{
  const {original,target,level}=fixture();
  const a={scene:original.id,level:level.id,x:150,y:100,width:1,height:1};
  await makePair(a,{...a,scene:target.id});
  const [batch]=(await readPrep()).batches;
  const region=[...target.regions][0];
  if(edit==="passage") region.flags[scope].passage.target.x+=50;
  if(edit==="difficult") region.flags[scope].difficult=true;
  if(edit==="shape") region.shapes[0].width+=50;
  if(edit==="hidden") region.hidden=true;
  if(edit==="level") region.levels.clear();
  await expect(undoPrep(batch,removeRegions,checkClear)).rejects.toThrow("Conflict");
  await expect(removeRegions(batch)).rejects.toThrow("Conflict");
  expect((await readPrep()).batches[0].phase).toBe("done");
  expect([original.regions.size,target.regions.size]).toEqual([1,1]);
});
it("loads a verified split-volume image on demand for pre-import calibration",async()=>{
  fixture();
  const {sha}=await import("../src/exchange/contract");
  const bytes=Uint8Array.of(137,80,78,71,13,10,26,10,0);
  const path="art/scene.png",hash=await sha(bytes);
  const loadMedia=vi.fn(async()=>bytes);
  const panel=vi.spyOn(gridView,"gridPanel").mockResolvedValue(undefined);
  const button={dataset:{prepImport:"0"}};
  bindImportGrid({isConnected:true,querySelectorAll:()=>[button]},
    {files:{},loadMedia,manifest:{media:[{path,size:bytes.length,sha256:hash,included:true}]}},
    [{uuid:"Scene.preview",img:path,name:"Preview",scene:{grid:50,padding:0,width:1000,height:700}}],new Map());
  expect(loadMedia).not.toHaveBeenCalled();
  await button.onclick();
  expect(loadMedia).toHaveBeenCalledWith(`media/${hash}`);
  expect(panel.mock.calls[0][0].src).toMatch(/^blob:/);
});
it("retains unrounded calibration and translation on reopening and lets import return to original dimensions",async()=>{
  fixture();
  const scene={grid:50,padding:0,width:1000,height:700,lights:[{x:350,y:350}],walls:[[400,400,600,400]]};
  const row={kind:"Scene",name:"Map",uuid:"Scene.fixture",scene};
  const button={dataset:{prepImport:"0"}},drafts=new Map();
  const panel=vi.spyOn(gridView,"gridPanel").mockImplementation(async(input,guard,session)=>{
    guard();
    expect(input).toMatchObject({width:1000,height:700,size:50,shiftX:0,shiftY:0});
    if(panel.mock.calls.length===1) {
      session.draft={x:14,y:14,size:50.4};session.scaleMap=true;session.translate=true;
    } else {
      expect(session).toEqual({draft:{x:14,y:14,size:50.4},scaleMap:true,translate:true});
      if(panel.mock.calls.length===3)session.scaleMap=false;
    }
    return calibrate(input,session.draft,session.scaleMap,session.translate).result;
  });
  bindImportGrid({isConnected:true,querySelectorAll:()=>[button]},{manifest:{media:[]}},[row],drafts);
  const mapped=()=>mapDocument({row,mapping:{grid:drafts.get(row.uuid)},type:"Scene",notes:[]},new Map(),new Map());
  await button.onclick();const first=mapped();
  expect(first).toMatchObject({width:992,height:694,shiftX:14,shiftY:14});
  await button.onclick();expect(mapped()).toEqual(first);
  await button.onclick();expect(mapped()).toMatchObject({width:1000,height:700,lights:[{x:336,y:336}],walls:[{c:[386,386,586,386]}]});
  expect(panel).toHaveBeenCalledTimes(3);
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
