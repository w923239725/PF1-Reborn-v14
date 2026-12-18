import { creatureSchema, creatureTags } from "../content/character";
import { actorLocale } from "../content/actor-locale";
import { equal } from "../economy/ledger";
import { candidateSnapshot, freshCandidateActor, readableCandidateActor, readableCandidatePack, watchCandidates } from "../forms/candidates";
import { decision, readPolicy } from "../governance/policy";
import { listed, visibleSource } from "../governance/registry";
import { scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { square } from "../lab/space";
import { spatialStamp } from "../lab/stamp";
import { config, type Candidate, type Draft, type Menu, type Preview, type Tools } from "./model";
import { budgetFor, crStep, quantity, rate, xpFor } from "./rating";
import { guard, readPrep, requirePrep, savePresets, say } from "./store";
import { treasure } from "./treasure";
import { generate } from "./generate";
import { backdropLibrary, checkBackdrop, mapTemplate } from "./backdrops";

type Actor=foundry.documents.Actor;
const choice=({id,name}:{id:string;name:string})=>({id,name});
const menus=new WeakMap<Menu,ReturnType<typeof candidateSnapshot>>();
const libraries=new WeakMap<Menu,Awaited<ReturnType<typeof backdropLibrary>>>();
function candidate(actor:Actor,check:ReturnType<typeof decision>,pack?:LabPack):Candidate|undefined {
  if (actor.type!=="npc" || actor.system.bond || actor.system.masterLink || actor.system.venue && actor.system.venue!=="none" ||
      !pack && actor.hasPlayerOwner || actor.getFlag(scope,"prepBatch")) return;
  const tags=creatureTags(actor);
  if (actor.system.creature && !equal(tags,actor.system.creature) || check(tags).reason || !visibleSource(tags,check) ||
      pack && !listed(pack.collection,actor.id,tags,check)) return;
  const local=pack && actorLocale(pack.collection,actor.id);
  return {uuid:actor.uuid,name:local?.displayName??local?.name??actor.name,cr:tags.challengeRating??null,
    tags:[tags.creatureType??"",...tags.traits??[],tags.sourceBook?.id??"",pack?.collection??"world"].filter(Boolean)};
}
function party() {
  return [...game.actors].filter(a=>a.type==="character" && !a.system.secret && !a.prototypeToken?.hidden && !a.system.bond && !a.getFlag(scope,"prepBatch"))
    .map(a=>({...choice(a),level:a.system.build?.steps.length??creatureTags(a).level??a.system.battle.level??null}));
}
export async function menuData():Promise<Menu> {
  guard();
  const {presets}=await readPrep();
  const policy=readPolicy(),check=decision(policy),npcs:Candidate[]=[];
  const snapshot=candidateSnapshot(game.user,policy);
  for (const actor of game.actors) {
    const c=candidate(actor,check);
    if (c) npcs.push(c);
  }
  for (const pack of snapshot.packs) {
    try {
      const index=await snapshot.load(pack,"prep",async()=>[...await pack.getIndex({
        fields:["type","system.creature","system.venue","system.bond.master","system.masterLink.master"]
      })]);
      guard();
      for (const row of index) {
        if (row.type!=="npc" || row.system?.bond?.master || row.system?.masterLink?.master || row.system?.venue && row.system.venue!=="none" ||
            !listed(pack.collection,row._id,row.system?.creature,check)) continue;
        const parsed=creatureSchema.safeParse(row.system?.creature??{});
        if (!parsed.success) continue;
        const meta=parsed.data;
        if (check(meta).reason) continue;
        const local=actorLocale(pack.collection,row._id);
        npcs.push({name:local?.displayName??local?.name??row.name,uuid:`Compendium.${pack.collection}.Actor.${row._id}`,cr:meta.challengeRating??null,
          tags:[meta.creatureType??"",...meta.traits??[],meta.sourceBook?.id??"",pack.collection].filter(Boolean)});
      }
    } catch (error) {
      guard();
      snapshot.verify();
      console.warn("PF1 Reborn | Encounter index",pack.collection,error);
      ui.notifications.warn(say("部分生物合集不可用。","Some creature packs are unavailable."));
    }
  }
  const library=await backdropLibrary();
  guard();
  snapshot.verify();
  const folders=[...game.folders].filter(f=>f.type==="Scene").map(choice);
  const scenes:Menu["scenes"]=[...game.scenes].filter(s=>square(s) && !s.getFlag(scope,"prepBatch"))
    .map(s=>({...choice(s),folder:s.folder?.id??""}));
  for (const {id,name,folder} of library.maps.values()) scenes.push({id,name,folder,backdrop:true});
  const menu={npcs,pcs:party(),presets,folders:folders.concat(library.folders),scenes,
    playlists:[...game.playlists].filter(p=>p.sounds.size && p.mode>=0).map(choice)};
  menus.set(menu,snapshot);
  libraries.set(menu,library);
  return menu;
}
export function randomRoster(rows:Candidate[],target:number,filter:string,random=Math.random) {
  const budget=xpFor(target);
  if (!budget) throw new LabError("InvalidNumber");
  const terms=filter.toLowerCase().trim().split(/[\s,，]+/);
  const pool=rows.filter(c=>xpFor(c.cr) && terms.every(t=>[c.name,...c.tags].join(" ").toLowerCase().includes(t)));
  const result=new Map<string,number>();
  let remaining=budget;
  for (let i=0;i<32 && remaining;i++) {
    const fits=pool.filter(c=>xpFor(c.cr)!<=remaining);
    if (!fits.length) break;
    const best=fits.reduce((top,c)=>Math.max(top,xpFor(c.cr)!),0);
    const group=fits.filter(c=>xpFor(c.cr)!>=best/2);
    const actor=group[Math.floor(random()*group.length)];
    result.set(actor.uuid,(result.get(actor.uuid)??0)+1);
    remaining-=xpFor(actor.cr)!;
  }
  requirePrep(result.size,"没有符合条件和经验预算的生物。","No matching creatures fit this XP budget.");
  return [...result].map(([uuid,n])=>({uuid,count:String(n)}));
}
export function tools(menu:Menu):Tools {
  guard();
  const candidates=new Map(menu.npcs.map(c=>[c.uuid,c]));
  const issued=new WeakMap<Preview,string>();
  const sign=(p:Preview)=>spatialStamp(JSON.stringify(p));
  const policy=readPolicy();
  const check=decision(policy);
  const snapshot=menus.get(menu);
  const valid=()=>{
    guard();
    snapshot?.verify();
    if (!equal(policy,readPolicy())) throw new LabError("Conflict");
  };
  return {guard:valid,save:savePresets,watch:watchCandidates,
    random:d=>{valid();return randomRoster(menu.npcs,d.target,d.filter);},
    preview(raw,previous) {
      valid();
      const draft=config.parse(raw);
      if (previous && issued.get(previous)!==sign(previous)) throw new LabError("Conflict");
      const selected=menu.scenes.find(s=>s.id===draft.scene);
      if (!selected || draft.folders.length && !draft.folders.includes(selected.folder)) throw new LabError("Invalid");
      if (selected.backdrop && !draft.clone) throw new LabError("Invalid");
      const roster=draft.roster.map(({uuid,count},i)=>{
        if (!candidates.has(uuid)) throw new LabError("Blocked");
        const old=previous?.draft.roster[i];
        return {uuid,count:old?.uuid===uuid && old.count===count?previous!.roster[i].count:quantity(count)};
      });
      requirePrep(roster.reduce((s,v)=>s+v.count,0)<=64,"每批最多 64 个敌方棋子。","At most 64 enemies per batch.");
      const levels=draft.party.map(id=>{
        const pc=menu.pcs.find(p=>p.id===id);
        if (!pc) throw new LabError("Conflict");
        return pc.level;
      });
      const score=rate(levels,roster.map(r=>({...r,cr:candidates.get(r.uuid)!.cr})));
      const {cr,apl,exact}=score,warnings:string[]=[];
      const delta=cr===null || apl===null?null:crStep(cr)-apl;
      const difficulty=delta===null?"—":delta<=-1?say("简单","Easy"):delta<=0?say("标准","Average"):
        delta<=1?say("挑战","Challenging"):delta<=2?say("困难","Hard"):delta<=3?say("史诗","Epic"):say("超出史诗","Beyond epic");
      if (roster.length && cr===null) warnings.push(say("资料不全或超出经验表，不推测 CR。","Unknown CR or outside the XP table."));
      if (cr!==null && !exact) warnings.push(say("合计 XP 介于两档，按可容纳的上一档预算估算。","Between XP tiers; using the smallest sufficient budget."));
      const gp=draft.budget??budgetFor(cr,draft.pace);
      if (gp===undefined && draft.loot.length) warnings.push(say("无对应财富档，需手填金额；否则不生成宝箱。","No treasure tier; set gp manually or omit the chest."));
      if (draft.environment.includes("fog")) warnings.push(say("浓雾：请核对隐蔽。","Fog: adjudicate concealment."));
      if (draft.environment.includes("rain")) warnings.push(say("暴雨：请核对远程判定。","Rain: review ranged checks."));
      const budget=gp??0;
      const loot=previous && previous.budget===budget && equal(previous.draft.loot,draft.loot)?previous.treasure:
        treasure(budget,draft.loot,id=>!check({contentId:id}).reason);
      if (loot.total<Math.round(budget*100) && draft.loot.length)
        warnings.push(say("可选宝物未用完预算。","Selected categories leave unspent treasure."));
      if (previous) issued.delete(previous);
      const p={draft,roster,...score,difficulty,budget,treasure:loot,warnings,proof:foundry.utils.randomID()};
      issued.set(p,sign(p));
      return p;
    },
    async generate(p) {
      valid();
      if (issued.get(p)!==sign(p)) throw new LabError("Conflict");
      issued.delete(p);
      const view=structuredClone(p);
      const {draft,roster}=view;
      const map=libraries.get(menu)?.maps.get(draft.scene);
      requirePrep(roster.length,"请添加生物。","Add creatures.");
      const actors=new Map<string,Actor>();
      const sourcePacks=new Map<string,LabPack>();
      function verify() {
        valid();
        if (map) checkBackdrop(map);
        const pcs=party();
        for (const id of draft.party) if (!equal(menu.pcs.find(a=>a.id===id),pcs.find(a=>a.id===id))) throw new LabError("Conflict");
        for (const [uuid,a] of actors) {
          const pack=sourcePacks.get(uuid);
          if (pack?!readableCandidatePack(pack,game.user) || pack.index && !pack.index.has(a.id) ||
              !readableCandidateActor(a,game.user):
              game.actors.get(a.id)!==a) throw new LabError("Conflict");
          const live=candidate(a,check,pack);
          if (!live || !equal(live,candidates.get(uuid))) throw new LabError("Blocked");
        }
      }
      for (const {uuid} of roster) {
        if (actors.has(uuid)) continue;
        const parts=uuid.split("."),pack=parts.length===5?game.packs.get(`${parts[1]}.${parts[2]}`):undefined;
        if (parts.length===5 && !pack) throw new LabError("Blocked");
        const a=pack?await freshCandidateActor(pack,parts[4],game.user):game.actors.get(parts[1]);
        guard();
        if (!a || !("prototypeToken" in a) || a.uuid!==uuid) throw new LabError("Conflict");
        actors.set(uuid,a);
        if (pack) sourcePacks.set(uuid,pack);
      }
      const background=map && await mapTemplate(map);
      verify();
      await generate(view,actors,verify,background);
    }
  };
}
