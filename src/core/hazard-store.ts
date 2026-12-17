import { hazardRecord } from "../economy/ledger";
import { decision } from "../governance/policy";
import { report, requireDirector, scope, writerEpoch } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { byId } from "../spells/catalog";
import { emptyHazard, hazardSchema, type Hazard } from "./types";

type Actor=foundry.documents.Actor;
type Binding=NonNullable<Hazard["region"]>;
type IndexState={
  epoch:string;
  actors:typeof game.actors;
  scenes:Map<string,Map<string,string[]>>;
  known:Map<string,{actor:Actor;key:string;binding:Binding|null}>;
  order:Map<string,number>;
  nextOrder:number;
  dirty:Set<string>;
  pending?:Promise<void>;
};
const indexUpdates=new WeakMap<typeof game.actors,(actor:Actor)=>void>();

export type TrapStep={actor:string;before:string;after:string};
export function usableHazard(h:Hazard) {
  if (h.spell && (!byId.has(h.spell) || decision()({contentId:h.spell}).availability!=="allowed"))
    throw new LabError("Blocked");
}
export async function saveSecret(h:Hazard) {
  requireDirector();
  const data=hazardSchema.parse(h);
  usableHazard(data);
  const key=foundry.utils.randomID()+foundry.utils.randomID();
  await hazardRecord(key,JSON.stringify(data));
  return key;
}
export async function sealHazard(a:Actor) {
  requireDirector();
  const h=a.system.hazard??(a.system.hazardKey?hazardSchema.parse(JSON.parse(await hazardRecord(a.system.hazardKey))):emptyHazard);
  const key=await saveSecret({...h,region:null});
  a.updateSource({"system.hazard":null,"system.hazardKey":key,"system.secret":true,"==ownership":{default:0}});
}
export async function readHazard(a:Actor) {
  requireDirector();
  if (a.type!=="hazard" || !a.isOwner || a.isToken) throw new LabError("Blocked");
  const key=a.system.hazardKey;
  const h=hazardSchema.parse(JSON.parse(await hazardRecord(key)));
  if (a.system.hazardKey!==key) throw new LabError("Conflict");
  return h;
}
export function trapActor(step:TrapStep) {
  requireDirector();
  const a=game.actors.get(step.actor);
  if (a?.type!=="hazard" || a.isToken || !a.isOwner) throw new LabError("Conflict");
  return a;
}
export async function changeTrap(step:TrapStep,undo:boolean,proof?:string) {
  const a=trapActor(step),key=undo?step.before:step.after;
  if (a.system.hazardKey!==(undo?step.after:step.before)) throw new LabError("Conflict");
  const saved=await a.update({"system.hazardKey":key,...(proof && {[`flags.${scope}.financeStep`]:proof})});
  if (!saved || trapActor(step)!==a || a.system.hazardKey!==key) throw new LabError("Uncertain");
  indexUpdates.get(game.actors)?.(a);
  return saved;
}

export function hazardEpoch() {
  if (!game.ready) return;
  try {requireDirector();return writerEpoch();}
  catch {return undefined;}
}
const indexable=(a:Actor|undefined):a is Actor=>
  !!a && a.type==="hazard" && !a.isToken && a.isOwner && !a.hasPlayerOwner && a.system.secret && !!a.system.hazardKey;

export function initHazardIndex() {
  let state:IndexState|undefined;
  function current() {
    const epoch=hazardEpoch();
    if (epoch===undefined) {state=undefined;return;}
    if (state?.epoch===epoch && state.actors===game.actors) return state;
    const s:IndexState={epoch,actors:game.actors,scenes:new Map(),known:new Map(),order:new Map(),nextOrder:0,dirty:new Set()};
    state=s;
    indexUpdates.set(s.actors,changed);
    queue(s,[...s.actors].filter(indexable).map(a=>a.id));
    return s;
  }
  function remove(s:IndexState,id:string) {
    const binding=s.known.get(id)?.binding;
    s.known.delete(id);
    if (!binding) return;
    const regions=s.scenes.get(binding.scene)!;
    const ids=regions.get(binding.id)!.filter(actor=>actor!==id);
    if (ids.length) regions.set(binding.id,ids);
    else regions.delete(binding.id);
    if (!regions.size) s.scenes.delete(binding.scene);
  }
  async function refresh(s:IndexState,id:string) {
    const a=s.actors.get(id),prior=s.known.get(id);
    if (!indexable(a)) {
      remove(s,id);
      if (!a) s.order.delete(id);
      return;
    }
    const key=a.system.hazardKey;
    if (prior?.actor===a && prior.key===key) return;
    const live=()=>state===s && hazardEpoch()===s.epoch && s.actors.get(id)===a &&
      indexable(a) && a.system.hazardKey===key;
    let h:Hazard;
    for (let i=0;;i++) {
      if (!live()) return;
      try {h=await readHazard(a);break;}
      catch (error) {
        if (!live()) return;
        if (error instanceof LabError && error.code==="Pending" && i<100) {
          await new Promise(resolve=>setTimeout(resolve,50));
          continue;
        }
        remove(s,id);
        report(error);
        return;
      }
    }
    if (!live()) return;
    remove(s,id);
    const binding=h.trigger==="entry" && !h.disabled?h.region:null;
    s.known.set(id,{actor:a,key,binding});
    if (!binding) return;
    const regions=s.scenes.get(binding.scene)??new Map<string,string[]>();
    regions.set(binding.id,[...(regions.get(binding.id)??[]),id]);
    s.scenes.set(binding.scene,regions);
  }
  function queue(s:IndexState,ids:Iterable<string>=[]) {
    for (const id of ids) {
      if (!s.order.has(id)) s.order.set(id,s.nextOrder++);
      s.dirty.add(id);
    }
    if (s.pending || !s.dirty.size) return;
    // Coalesce document hooks and direct writes; movement waits for the same drain.
    s.pending=Promise.resolve().then(async()=>{
      while (state===s && hazardEpoch()===s.epoch && s.dirty.size) {
        const id=s.dirty.values().next().value!;
        s.dirty.delete(id);
        await refresh(s,id);
      }
    }).catch(report).finally(()=>{
      s.pending=undefined;
      if (state===s && hazardEpoch()===s.epoch) queue(s);
    });
  }
  function changed(a?:Actor) {
    const s=current();
    if (!s) return;
    if (!a) queue(s,[...s.known.keys(),...[...s.actors].filter(indexable).map(a=>a.id)]);
    else if (!a.isToken && (a.type==="hazard" || s.known.has(a.id))) queue(s,[a.id]);
  }
  Hooks.on("createActor",changed);
  Hooks.on("deleteActor",changed);
  Hooks.on("updateActor",changed);
  for (const event of ["ready","canvasReady","updateUser","userConnected"] as const) Hooks.on(event,()=>changed());
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const)
    Hooks.on(event,setting=>{if (setting.key===`${scope}.labGM`) {state=undefined;current();}});
  current();
  return async (scene:LabScene,epoch:string,crossed:(region:LabRegion)=>boolean) => {
    for (;;) {
      const s=current();
      if (!s || s.epoch!==epoch) return [];
      while (state===s && s.pending) await s.pending;
      if (state!==s) continue;
      if (hazardEpoch()!==epoch) return [];
      const matched:{id:string;region:LabRegion}[]=[];
      for (const [regionId,ids] of s.scenes.get(scene.id)??[]) {
        const region=scene.regions.get(regionId);
        if (region && crossed(region)) for (const id of ids) matched.push({id,region});
      }
      return matched.sort((a,b)=>s.order.get(a.id)!-s.order.get(b.id)!);
    }
  };
}
