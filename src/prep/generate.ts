import { assertNative, equal, hasLiveReference } from "../economy/ledger";
import { travel } from "../chronicle/record";
import { cleanupForms, preserveLinkedForm, restoreDetached } from "../core/forms";
import { scope } from "../lab/authority";
import { projectedLog } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { spatialStamp } from "../lab/stamp";
import { square } from "../lab/space";
import { commitPrep, guard, requirePrep, say, start, type Batch } from "./store";
import { checkRegions, removeRegions, regionStamp } from "./pair";
import { free, inBattle, place } from "./space";
import type { Preview } from "./model";
import type { MapTemplate } from "./backdrops";

type Actor=foundry.documents.Actor;
const id=()=>foundry.utils.randomID();
const keep={keepId:true as const,keepEmbeddedIds:true as const};
const combatById=(key?:string)=>[...game.combats].find(c=>c.id===key);
const tag=(b:Batch)=>({[scope]:{prepBatch:b.id}});
const playing=(p:LabPlaylist)=>[...p.sounds].filter(s=>s.playing).map(s=>s.id).sort();
function owned(doc:{getFlag:(scope:string,key:string)=>unknown}|undefined,b:Batch) {
  if (doc && doc.getFlag(scope,"prepBatch")!==b.id) throw new LabError("Conflict");
}
function layout(scene:LabScene) {
  const data=scene.toObject();
  for (const key of ["_stats","active","navOrder","tokens","regions","environment","thumb","fog"]) delete data[key];
  return spatialStamp(JSON.stringify(data));
}
export function prepActorStamp(actor:Actor) {
  return spatialStamp(JSON.stringify(actor.toObject(),(key,value)=>{
    if (key==="_stats") return undefined;
    return value && typeof value==="object" && !Array.isArray(value)?
      Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value;
  }));
}
type Retirement={verify:()=>void;keepActor:(actor:Actor)=>boolean};
export function checkClear(b:Batch,retirement?:Retirement) {
  guard();
  retirement?.verify();
  if (b.phase==="retiring" && !retirement) throw new LabError("Conflict");
  const scene=game.scenes.get(b.scene),combat=combatById(b.combat);
  owned(combat,b);
  if (combat?.started) throw new LabError("Pending");
  if (retirement && combat && projectedLog(combat).length) throw new LabError("Conflict");
  if (combat && (combat.scene!==scene || [...combat.combatants].some(c=>!b.combatants?.includes(c.id) ||
      !c.tokenId || !b.tokens.includes(c.tokenId)))) throw new LabError("Conflict");
  for (const c of game.combats) if (c!==combat && (b.copy && c.scene?.id===b.scene || [...c.combatants].some(p=>
    p.actorId && b.actors.includes(p.actorId) || (c.scene?.id===b.scene || p.sceneId===b.scene || p.token?.parent.id===b.scene) &&
      b.tokens.includes(p.tokenId??p.token?.id??"")))) throw new LabError("Conflict");
  checkRegions(b);
  if (retirement && b.regions.some(r=>!r.stamp && game.scenes.get(r.scene)?.regions.get(r.id)))
    throw new LabError("Conflict");
  if (scene) {
    for (const key of b.tokens) {
      const token=scene.tokens.get(key);
      owned(token,b);
      if (retirement && token) {
        const saved=b.tokenActors?.[key],delta=token.delta?.toObject();
        const items=delta && Reflect.get(delta,"items");
        if (saved && (token.actorId!==saved.actor || token.actorLink!==saved.linked) ||
            !token.actorLink && (items && (!Array.isArray(items) || items.length) ||
              delta?.system && Object.hasOwn(delta.system,"wallet"))) throw new LabError("Conflict");
      }
    }
    if (b.copy) {
      owned(scene,b);
      if ([...scene.tokens].some(t=>!b.tokens.includes(t.id)) || [...scene.regions].some(r=>!b.regions.some(ref=>ref.id===r.id)) ||
          retirement && !b.copyStamp ||
          b.copyStamp && layout(scene)!==b.copyStamp) throw new LabError("Conflict");
    }
    if (b.copy && scene.active && (!b.restoring?.scene || !game.scenes.get(b.priorScene??""))) throw new LabError("Conflict");
  }
  for (const key of b.actors) {
    const actor=game.actors.get(key);
    owned(actor,b);
    if (actor?.hasPlayerOwner || !retirement && key===b.chest && actor && (hasLiveReference(key) ||
        !equal({...actor.system.wallet},b.chestWallet??{pp:0,gp:0,sp:0,cp:0}) ||
        [...actor.items].some(i=>!b.chestItems?.some(saved=>typeof saved==="string"?saved===i.id:
          saved.id===i.id && i.system.quantity<=saved.quantity))))
      throw new LabError("Conflict");
  }
  for (const s of game.scenes) for (const t of s.tokens) {
    if (s!==scene && b.tokens.includes(t.id)) throw new LabError("Conflict");
    if (b.actors.includes(t.actorId) && !b.tokens.includes(t.id)) throw new LabError("Conflict");
  }
  return cleanupForms(b.scene,b.tokens);
}
export async function clearEncounter(b:Batch,retirement?:Retirement) {
  const check=()=>checkClear(b,retirement);
  const forms=check();
  const scene=game.scenes.get(b.scene),combat=combatById(b.combat);
  if (b.restoring?.scene && scene?.active && b.priorScene && b.priorScene!==b.scene) {
    const prior=game.scenes.get(b.priorScene);
    if (prior) {
      await prior.activate();
      if (!prior.active) throw new LabError("Uncertain");
    } else if (b.copy) throw new LabError("Conflict");
  }
  if (b.restoring?.music && b.music && (!retirement || b.music.playing) && musicUnchanged(b.music)) {
    if (retirement) check();
    else guard();
    const target=game.playlists.get(b.music.start);
    if (target?.playing && (!await target.stopAll() || target.playing)) throw new LabError("Uncertain");
    for (const saved of b.music.paused) {
      if (retirement) check();
      else guard();
      const p=game.playlists.get(saved.id);
      if (!p || p.playing) continue;
      const sounds=[...p.sounds].filter(s=>saved.sounds.includes(s.id)).map(s=>({_id:s.id,playing:true}));
      if (sounds.length && (!await p.update({playing:true,sounds}) || !p.playing)) throw new LabError("Uncertain");
    }
  }
  if (combat) {
    check();
    await combat.delete();
    if (combatById(b.combat)) throw new LabError("Uncertain");
  }
  if (scene) {
    check();
    for (const key of b.tokens) {
      const t=scene.tokens.get(key);
      if (t?.actorLink && t.getFlag(scope,"polymorph")) await preserveLinkedForm(t);
    }
    check();
    if (b.copy) {
      await scene.delete();
      if (game.scenes.get(scene.id)) throw new LabError("Uncertain");
    } else {
      const ids=b.tokens.filter(k=>scene.tokens.get(k));
      if (ids.length) await scene.deleteEmbeddedDocuments("Token",ids);
      if (ids.some(k=>scene.tokens.get(k))) throw new LabError("Uncertain");
      retirement?.verify();
      await removeRegions(b);
      if (retirement) check();
      else guard();
      if (b.restoring?.light && b.light && !scene.environment.darknessLock && scene.environment.darknessLevel===b.light.after) {
        await scene.update({"environment.darknessLevel":b.light.before});
        if (scene.environment.darknessLevel!==b.light.before) throw new LabError("Uncertain");
      }
    }
  }
  for (const a of forms) {retirement?.verify();await restoreDetached(a);}
  for (const key of b.actors) {
    const actor=game.actors.get(key);
    if (!actor || retirement?.keepActor(actor)) continue;
    check();
    await actor.delete();
    if (game.actors.get(key)) throw new LabError("Uncertain");
  }
  retirement?.verify();
}

function musicUnchanged(music:NonNullable<Batch["music"]>) {
  if (!music.playing) return true; // Failure before playAll finished, or a 1.2.0 receipt.
  const target=game.playlists.get(music.start);
  return target?.playing && equal(playing(target),music.playing) &&
    ![...game.playlists].some(p=>p!==target && p.playing);
}
async function play(b:Batch) {
  if (!b.music) return;
  for (const old of b.music.paused) {
    guard();
    const p=game.playlists.get(old.id);
    if (!p || !await p.stopAll() || p.playing) throw new LabError("Uncertain");
  }
  guard();
  const p=game.playlists.get(b.music.start);
  if (!p || !await p.playAll() || !p.playing) throw new LabError("Uncertain");
  b.music.playing=playing(p);
}
async function tokens(scene:LabScene,b:Batch,actors:Actor[],positions:ReturnType<typeof place>,offset:number,friendly:boolean,verify:()=>void) {
  if (!actors.length) return [];
  const floor=scene.initialLevel;
  const data=await Promise.all(actors.map(async(a,i)=>{
    const original=(await a.getTokenDocument({},{parent:scene})).toObject();
    const chest=a.id===b.chest;
    return {...original,...positions[i],_id:b.tokens[offset+i],actorId:a.id,actorLink:friendly || chest,
      level:floor.id,elevation:floor.elevation.base,hidden:!friendly && !chest &&
        Boolean(a.system.secret || a.prototypeToken?.hidden || original.hidden),
      disposition:friendly?1:chest?0:-1,delta:null,flags:tag(b)};
  }));
  verify();
  if (game.scenes.get(scene.id)!==scene || scene.active || actors.some(a=>game.actors.get(a.id)!==a) ||
      positions.some(p=>!free(scene,floor.id,p))) throw new LabError("Conflict");
  const created=await scene.createEmbeddedDocuments("Token",data,{keepId:true});
  if (created.length!==data.length) throw new LabError("Uncertain");
  return data.map(row=>{
    const t=scene.tokens.get(row._id);
    if (!t || t.actorId!==row.actorId || t.actorLink!==row.actorLink || t.x!==row.x || t.y!==row.y ||
        t.level!==floor.id || t.hidden!==row.hidden) throw new LabError("Uncertain");
    owned(t,b);
    (b.tokenActors??={})[t.id]={actor:t.actorId,linked:t.actorLink};
    return t;
  });
}
async function environment(scene:LabScene,b:Batch,p:Preview) {
  if (b.light) {
    guard();
    if (scene.environment.darknessLock || scene.environment.darknessLevel!==b.light.before) throw new LabError("Conflict");
    await scene.update({"environment.darknessLevel":b.light.after});
    if (scene.environment.darknessLevel!==b.light.after) throw new LabError("Uncertain");
  }
  if (!b.regions.length) return;
  guard();
  const {sceneX:x,sceneY:y}=scene.dimensions;
  const difficult=p.draft.environment.some(k=>k==="mud" || k==="snow");
  const label=p.draft.environment.map(k=>say(({dark:"黑暗",dim:"昏暗",mud:"泥泞",snow:"积雪",fog:"雾：核对隐蔽",rain:"雨：核对远程"})[k],k)).join(" · ");
  const [r]=await scene.createEmbeddedDocuments("Region",[{_id:b.regions[0].id,name:label,
    shapes:[{type:"rectangle",x,y,width:scene.width,height:scene.height}],levels:[scene.initialLevel.id],
    flags:{[scope]:{prepBatch:b.id,difficult}},behaviors:difficult?[{type:"modifyMovementCost",system:{difficulties:{walk:2}}}]:[]
  }],{keepId:true});
  if (!r || r.id!==b.regions[0].id) throw new LabError("Uncertain");
  owned(r,b);
  b.regions[0].stamp=regionStamp(r);
}
export async function generate(p:Preview,sources:Map<string,Actor>,verify:()=>void,map?:MapTemplate) {
  guard();
  const d=p.draft,base=game.scenes.get(d.scene),prior=game.scenes.active;
  if (map ? base || !d.clone : !base || !square(base) || !prior) throw new LabError("Terrain");
  requirePrep(!d.activate || prior,"激活遭遇前请先启用一张返回地图。","Activate a return scene before switching to the encounter.");
  requirePrep(d.clone || !base?.active,"使用中的地图请选克隆，避免提前揭示遭遇。","Clone an active scene to avoid revealing the encounter.");
  if (p.treasure.total) assertNative("trade");
  const name=map?.name??base!.name;
  const b=start("encounter",d.clone?id():d.scene,name);
  if (!d.clone && base && inBattle(base)) throw new LabError("Pending");
  b.copy=d.clone;
  if (d.activate && prior) b.priorScene=prior.id;
  const external=new Map<string,string>();
  for (const key of sources.keys()) if (key.startsWith("Compendium.")) external.set(key,id());
  b.actors=[...external.values()];
  const npcCount=p.roster.reduce((n,r)=>n+r.count,0);
  const party=d.bring?d.party:[];
  const stacks=p.treasure.items.map(item=>{
    const quantity=item.system.quantity;
    if (typeof quantity!=="number") throw new LabError("Invalid");
    return {id:id(),quantity};
  });
  if (p.treasure.total) {
    b.chest=id();b.actors.push(b.chest);
    b.chestWallet={...p.treasure.wallet};
    b.chestItems=stacks;
  }
  b.tokens=Array.from({length:npcCount+Number(!!b.chest)+party.length},id);
  if (d.initiative) {
    b.combat=id();
    b.combatants=Array.from({length:npcCount+party.length},id);
  }
  if (d.environment.some(k=>k==="dim" || k==="dark"))
    b.light={before:base?.environment.darknessLevel??0,after:d.environment.includes("dark")?1:.55};
  if (d.environment.some(k=>!["dim","dark"].includes(k))) b.regions.push({scene:b.scene,id:id()});
  if (d.playlist && !game.playlists.get(d.playlist)?.playing) {
    const list=game.playlists.get(d.playlist);
    if (!list || !list.sounds.size || list.mode<0) throw new LabError("Invalid");
    b.music={start:d.playlist,paused:[...game.playlists].filter(p=>p.playing)
      .map(p=>({id:p.id,sounds:playing(p)}))};
  }
  if (d.playlist && d.activate && (prior?.playlist || !d.clone && base?.playlist))
    throw new Error(say("切图会自动更换场景音乐，请先解除场景播放列表绑定或不指定 BGM。",
      "Scene audio would override BGM. Unbind scene playlists or omit the BGM override."));
  const signature=base && layout(base),restoring={light:false,music:false,scene:false};
  b.restoring=restoring;
  await commitPrep(b,async checkpoint=>{
    verify();
    if (game.scenes.get(d.scene)!==base || game.scenes.active!==prior || base && (layout(base)!==signature ||
        !d.clone && inBattle(base) || b.light && (base.environment.darknessLock || base.environment.darknessLevel!==b.light.before)))
      throw new LabError("Conflict");
    // 1. A private copy never carries live tokens, transition links or prior combat state.
    const data=map?{width:map.width,height:map.height,padding:0,grid:{type:CONST.GRID_TYPES.SQUARE,size:80,distance:5,units:"ft"},
      levels:[{_id:id(),name:say("地面","Ground"),background:{src:map.src}}]}:base?.toObject();
    const scene=d.clone?await CONFIG.Scene.documentClass.create({...data,_id:b.scene,
      name:`${name} · ${b.id.slice(-5)}`,tokens:[],regions:[],active:false,navigation:false,
      ownership:{default:0},flags:tag(b),playlist:null,playlistSound:null},keep):base;
    if (!scene || scene.id!==b.scene || scene.active) throw new LabError("Uncertain");
    if (d.clone) {owned(scene,b);b.copyStamp=layout(scene);await checkpoint();}
    // 2. Import each approved origin only once, then place independent synthetic tokens.
    const live=new Map(sources);
    for (const [uuid,key] of external) {
      verify();
      const actor=await foundry.documents.Actor.create({...sources.get(uuid)!.toObject(),_id:key,folder:null,
        ownership:{default:0},flags:tag(b)},keep);
      if (!actor || actor.id!==key) throw new LabError("Uncertain");
      owned(actor,b);
      (b.actorStamps??={})[key]=prepActorStamp(actor);
      live.set(uuid,actor);
    }
    const npcs=p.roster.flatMap(r=>Array<Actor>(r.count).fill(live.get(r.uuid)!));
    const pcs=party.map(key=>game.actors.get(key)!);
    if (b.chest) {
      verify();
      const chest=await foundry.documents.Actor.create({_id:b.chest,type:"loot",name:say("遭遇宝箱","Encounter chest"),
        ownership:{default:0},system:{venue:"loot",wallet:p.treasure.wallet},prototypeToken:{actorLink:true},
        items:p.treasure.items.map((v,i)=>({...v,_id:stacks[i].id})),flags:tag(b)},keep);
      if (!chest || chest.id!==b.chest || chest.type!=="loot" || chest.system.venue!=="loot" ||
          stacks.some(({id,quantity})=>chest.items.get(id)?.system.quantity!==quantity)) throw new LabError("Uncertain");
      owned(chest,b);npcs.push(chest);
    }
    const cells=place(scene,scene.initialLevel.id,[...npcs,...pcs].map(a=>({
      width:Math.max(1,Math.ceil(a.prototypeToken.width)),height:Math.max(1,Math.ceil(a.prototypeToken.height))
    })));
    verify();
    const placed=await tokens(scene,b,npcs,cells.slice(0,npcs.length),0,false,verify);
    if (b.light) {
      if (scene.environment.darknessLock || scene.environment.darknessLevel!==b.light.before) throw new LabError("Conflict");
      restoring.light=true;
      await checkpoint();
    }
    await environment(scene,b,p);
    if (b.regions.length) await checkpoint();
    let combat:foundry.documents.Combat|undefined;
    if (b.combat) {
      const combatants=await Promise.all(placed.slice(0,npcCount).map(async(t,i)=>({
        _id:b.combatants![i],sceneId:scene.id,tokenId:t.id,actorId:t.actorId,hidden:t.hidden,
        initiative:(await new foundry.dice.Roll(`1d20 + ${t.actor!.system.initiative}`).evaluate()).total
      })));
      verify();
      combat=await CONFIG.Combat.documentClass.create({_id:b.combat,scene:scene.id,active:false,combatants,flags:tag(b)},keep);
      if (!combat || combat.id!==b.combat) throw new LabError("Uncertain");
      const tracked=new Map([...combat.combatants].map(c=>[c.id,c]));
      if (tracked.size!==npcCount || combatants.some(row=>{
        const saved=tracked.get(row._id);
        return saved?.tokenId!==row.tokenId || saved.hidden!==row.hidden;
      })) throw new LabError("Uncertain");
      owned(combat,b);
    }
    if (b.music) {
      verify();
      if (game.playlists.get(b.music.start)?.playing || b.music.paused.some(s=>!game.playlists.get(s.id)?.playing))
        throw new LabError("Conflict");
      restoring.music=true;
      await checkpoint();
      await play(b);
      await checkpoint();
    }
    // 3. Party and activation must be last. Never move the party's original tokens.
    verify();
    const players=await tokens(scene,b,pcs,cells.slice(npcs.length),npcs.length,true,verify);
    if (combat && players.length) {
      guard();
      const added=await combat.createEmbeddedDocuments("Combatant",players.map((t,i)=>({
        _id:b.combatants![npcCount+i],tokenId:t.id,sceneId:scene.id,actorId:t.actorId
      })),{keepId:true});
      if (added.length!==players.length) throw new LabError("Uncertain");
    }
    verify();
    if (d.activate) {
      restoring.scene=true;
      await checkpoint();
      verify();
      if (game.scenes.active!==prior) throw new LabError("Conflict");
      await scene.activate();
      if (!scene.active) throw new LabError("Uncertain");
    }
  },clearEncounter);
  travel(game.scenes.get(b.scene));
  ui.notifications.info(say("遭遇已生成。","Encounter generated."));
}
