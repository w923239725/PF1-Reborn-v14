import { z } from "zod";
import { type Actor } from "../character/actor";
import { changeForm, formProjection, preflightRestore, singleProjection, squares } from "../core/forms";
import { ensureSettled } from "../economy/ledger";
import { readPolicy } from "../governance/policy";
import { healthState } from "../depth/health";
import { requireDirector, scope } from "../lab/authority";
import { costFor, start } from "../lab/battle";
import { commit } from "../lab/battle-ledger";
import { disabled, events, member, pending } from "../lab/battle-state";
import { castingFootprint, clearPlacement } from "../lab/space";
import { digest } from "../lab/stamp";
import { LabError } from "../lab/settlement";
import { activeTurn, requireTurn, turnWrite } from "../lab/turn";
import { separation } from "../rules/geometry";
import { abilities, artwork, eligibleOrigin, enabled, evaluate, fingerprint, sources, summoning } from "./catalog";
import { batches, cancelPlacement, charge, clearBatch, expired, id, ownedToken, save, summonProgress, wildKey, type Batch } from "./batches";
import { fitsForm, summonStats, total } from "./mechanics";
import { summonProfile } from "./bestiary";
import { issue } from "./authority";
import { anchorCandidates, expandsAnchor, freeFootprint, sameCell, summonLanding } from "./anchors";
import { batchCode, newBatchCode, summonDisplay, unitCode } from "./summon-display";
import type { Point } from "./contract";

const point=z.strictObject({x:z.int(),y:z.int()});
const base={actor:id,scene:id,origin:id};
const releaseOrDismiss=z.discriminatedUnion("kind",[
  z.strictObject({...base,kind:z.literal("dismiss"),batch:id}),
  z.strictObject({...base,kind:z.literal("finish"),batch:id,placed:z.int().min(1).max(6)}),
  z.strictObject({...base,kind:z.literal("release"),cast:z.string().max(128),entry:z.string().max(160),
    options:z.strictObject({augment:z.boolean(),water:z.boolean(),template:z.enum(["auto","celestial","fiendish"])}),
    key:z.string().length(64),position:z.string().length(64),cell:point.optional(),anchor:point.optional(),
    next:z.strictObject({id,index:z.int().min(1).max(5)}).optional()})
]);
const status=z.strictObject({kind:z.literal("status"),actor:id,key:z.union([
  z.strictObject({batch:id}),z.strictObject({request:id})
])});
export const request=z.union([releaseOrDismiss,status]);
export type Request=z.infer<typeof releaseOrDismiss>;
export type StatusRequest=z.infer<typeof status>;
export type Reply={id:string;count:number;placed:number;code?:string};
export type Progress=Pick<Reply,"count"|"placed">&{closed?:true};
export async function inspectSummon(input:StatusRequest,user:LabUser,verify:()=>void=()=>{}) {
  const {actor,key}=status.parse(input);
  let result:Progress|undefined;
  await turnWrite(async()=>{
    verify();
    result=await summonProgress(actor,user,key,verify);
  });
  return result;
}
export const range=(cl:number)=>25+5*Math.floor(cl/2);
export function legal(origin:LabToken,width:number,feet:number,p:Point,own=false) {
  const size=origin.parent.grid.size,w=Math.ceil(width);
  const from=castingFootprint(origin);
  if (!from || !own && separation(from,{...p,width:w,height:w},size)>feet) return false;
  return own ? freeFootprint(origin,p,w,w,game.user.isGM,origin) && clearPlacement(origin,p,w) :
    summonLanding(origin,p,w,game.user.isGM);
}
export function position(t:LabToken) {
  const c=game.combat;
  return digest([t.parent.id,t.id,t.actorId,t.x,t.y,t.level,t.elevation,t.width,t.height,t.parent.grid.size,
    c?.started && [c.id,c.round,c.turn,c.combatant?.id]]);
}
function caster(r:Request,user:LabUser) {
  requireDirector();
  const scene=game.scenes.active,t=scene?.tokens.get(r.origin),a=game.actors.get(r.actor);
  if (!a || !scene || scene.id!==r.scene || !t || !eligibleOrigin(a,t) ||
      game.users.get(user.id)!==user || !user.active || !a.testUserPermission(user,"OWNER")) throw new LabError("Blocked");
  return {scene,t,a};
}
function current(t:LabToken) {
  if (!game.combat?.started || game.combat.scene!==t.parent) return;
  const turn=activeTurn();
  if (!turn || turn.token!==t || pending(turn.combat) || !turn.combat.combatant ||
    disabled(turn.combat,member(turn.combat,turn.combat.combatant.id))) throw new LabError("StaleTurn");
  return turn;
}
function wildReceipt(a:Actor) {
  const raw=a.toObject().system.extensions as typeof a.system.extensions;
  return {day:a.system.lastRest,before:a.system.extensions.pools[wildKey].spent,existed:Object.hasOwn(raw.pools,wildKey)};
}
function conscious(a:Actor) {
  if (["dead","dying","stable","unconscious"].includes(healthState(a))) throw new LabError("Blocked");
}
export async function execute(input:Request,user:LabUser,verify:()=>void=()=>{},nonce?:string,writing:()=>void=()=>{}) {
  const r=releaseOrDismiss.parse(input);
  let result:Reply|undefined;
  await turnWrite(async()=>{
    verify();
    if (r.kind==="finish") {
      requireDirector();
      await ensureSettled();
      const rows=await batches(),a=game.actors.get(r.actor);
      verify();
      const b=rows.find(v=>v.id===r.batch && v.actor===r.actor && v.scene===r.scene && v.origin===r.origin);
      if (!a || a.system.secret || !user.active || game.users.get(user.id)!==user ||
          !a.testUserPermission(user,"OWNER") || !b?.template || b.user!==user.id && !user.isGM ||
          b.phase!=="active" || b.placing || b.tokens.length!==r.placed) throw new LabError("Blocked");
      if (!b.closed && b.tokens.length<b.count) {
        writing();b.closed=true;await save(rows);
      }
      result={id:b.id,count:b.count,placed:b.tokens.length,code:b.code??batchCode(b.id)};
      return;
    }
    const {scene,t,a}=caster(r,user);
    await ensureSettled();
    const rows=await batches();
    verify();
    if (r.kind==="release" && !r.next && nonce && rows.some(b=>b.user===user.id && b.request===nonce)) throw new LabError("Duplicate");
    if (r.kind==="dismiss") {
      const b=rows.find(v=>v.id===r.batch && v.actor===a.id && v.origin===t.id && v.scene===scene.id);
      verify();caster(r,user);
      if (!b || b.phase!=="active" || b.user!==user.id && !user.isGM) throw new LabError("Conflict");
      if (!b.template) {
        const projection=formProjection(a);
        if (projection && projection!==t) throw new LabError("Conflict");
        singleProjection(t);
        if (a.system.activePolymorph?.source.endsWith(`:${b.id}`) && !t.getFlag(scope,"formPending")) preflightRestore(t);
      }
      if (!user.isGM) {conscious(a);current(t);}
      writing();
      await clearBatch(rows,b);
      result={id:b.id,count:0,placed:0};
      return;
    }
    const row=(await sources(user)).find(v=>v.id===r.entry);
    if (!row || row.reason) throw new LabError("Blocked");
    conscious(a);
    const policy=JSON.stringify(readPolicy());
    const c=row.c,width=squares(c.size),cell=r.cell;
    const signature=digest([r.key,r.entry,r.options,r.position]);
    const previous=r.next && rows.find(v=>v.id===r.next?.id);
    if (r.next && (!previous?.template || previous.placing || previous.closed || previous.phase!=="active" || previous.signature!==signature ||
      previous.scene!==scene.id || previous.actor!==a.id || previous.user!==user.id || previous.origin!==t.id ||
      previous.tokens.length!==r.next.index || previous.count<=r.next.index))
      throw new LabError("Conflict");
    const qualify=()=>{
      conscious(a);
      // Exempt only this batch's original preparation, never another receipt.
      const powers=abilities(a,user,previous?.id),cast=powers.casts.find(v=>v.id===r.cast);
      if (!cast || row.modes && !row.modes.has(cast.mode) || fingerprint(c,cast,powers)!==r.key ||
          r.options.augment && !powers.augment) throw new LabError("Blocked");
      if (previous && (expired(previous) || !previous.debit ||
          !previous.tokens.every(k=>{const token=scene.tokens.get(k);return token && ownedToken(previous,token);}) ||
          !a.system.spellSlots[`${cast.book}-${cast.level}`]?.spent.some(s=>s.id===previous.id && s.spell===cast.spell)))
        throw new LabError("Conflict");
      const plan=evaluate(c,cast,powers,r.options);
      if (plan.reason) throw new LabError("Blocked");
      if (plan.form && !fitsForm(a.system.loadout,plan.form)) throw new LabError("Blocked");
      return {cast,powers,plan};
    };
    const {cast,powers,plan}=qualify(),summon=summoning(cast);
    if (summon!==!!cell || summon && !plan.formula || !summon && (!plan.form || !a.system.build || a.system.activePolymorph))
      throw new LabError("Invalid");
    const anchored=!summon && expandsAnchor(t,width);
    if (r.anchor && !anchored || anchored && !r.anchor && !user.isGM) throw new LabError("Invalid");
    if (!summon) singleProjection(t);
    const turn=current(t);
    const event=turn && !previous?start(turn,member(turn.combat,turn.combat.combatant!.id),[],"cast"):undefined;
    const cost=event && turn?costFor(turn,member(turn.combat,event.source),event,summon?"full":"standard"):undefined;
    const key=event?.id??foundry.utils.randomID();
    const validate=()=>{
      verify();
      if (!enabled() || caster(r,user).t!==t || JSON.stringify(readPolicy())!==policy) throw new LabError("Conflict");
      if (turn) requireTurn(turn.stamp);
    };
    const verifyPosition=()=>{
      validate();
      if (position(t)!==r.position) throw new LabError("Conflict");
    };
    const preflight=()=>{
      verifyPosition();
      qualify();
      if (!summon) singleProjection(t);
      if (anchored) {
        const candidates=anchorCandidates(t,width,true);
        if (r.anchor ? !candidates.some(p=>sameCell(p,r.anchor!)) : candidates.length!==1) throw new LabError("Terrain");
      } else if (!legal(t,width,range(cast.cl),cell??t,!summon)) throw new LabError("Terrain");
    };
    preflight();
    let count=previous?.count??1;
    if (!previous && plan.formula && plan.formula!=="1") {
      const roll=await new foundry.dice.Roll(plan.formula).evaluate({allowInteractive:false});
      count=total(plan.formula,roll.total,powers.superior);
      preflight();
    }
    const duration=cast.cl*(summon?6:cast.mode==="wild"?3600:60);
    const b:Batch=previous??{id:key,signature,scene:scene.id,origin:t.id,actor:a.id,user:user.id,
      phase:"building",tokens:[],count,time:game.time.worldTime+duration,
      ...(nonce && {request:nonce}),
      ...(turn && {combat:turn.combat.id,...(summon && {round:turn.combat.round+cast.cl,turn:turn.combat.turn,anchor:event?.source})}),
      ...(summon && {template:foundry.utils.randomID(),code:newBatchCode(key,rows.filter(b=>b.template).map(b=>b.code??batchCode(b.id)))}),
      ...(cast.spell?{debit:{id:key,book:cast.book,level:cast.level,spell:cast.spell}}:!cast.free?{wild:wildReceipt(a)}:{})};
    const tokenId=foundry.utils.randomID();
    if (previous) b.placing=tokenId;
    else if (summon) b.tokens.push(tokenId);
    if (!previous) rows.push(b);
    const art=artwork(c);
    const name=[plan.template,c.name,c.entry?.variant?.label].filter(Boolean).join(" ");
    writing();
    await save(rows);
    try {
      preflight();
      if (b.template && cell) {
        const display=summonDisplay.parse({code:b.code??batchCode(b.id),index:(r.next?.index??0)+1,caster:b.user,
          rounds:cast.cl,...(b.round!==undefined && {combat:b.combat})});
        const unitName=`${name} · ${unitCode(display.code,display.index)}`;
        const template=previous?game.actors.get(b.template):await issue({id:b.template,batch:b.id},()=>foundry.documents.Actor.create({
          _id:b.template,name,type:"npc",img:art.portrait,ownership:{default:0,[user.id]:3},
          flags:{[scope]:{summonBatchId:b.id,...(c.entry && {summonProfile:summonProfile(c.entry,r.options.augment)})}},
          prototypeToken:{actorLink:false,texture:{src:art.texture}},
          system:summonStats(c,r.options.augment,plan.template)
        },{keepId:true}));
        if (!template || template.id!==b.template || template.getFlag(scope,"summonBatchId")!==b.id ||
            !template.testUserPermission(user,"OWNER")) throw new LabError("Uncertain");
        const data=await template.getTokenDocument({...cell,width,height:width,actorLink:false,hidden:false,
          name:unitName,level:t.level,elevation:t.elevation,disposition:t.disposition,texture:{src:art.texture},
          flags:{[scope]:{summonBatchId:b.id,summon:b.id,summoner:t.id,expires:b.round??b.time,summonDisplay:display}}},{parent:scene});
        preflight();
        const [token]=await issue({id:tokenId,batch:b.id,actor:b.template,scene},()=>
          scene.createEmbeddedDocuments("Token",[{...data.toObject(),_id:tokenId}],{keepId:true}));
        const liveDisplay=summonDisplay.safeParse(token?.getFlag(scope,"summonDisplay"));
        if (!token || token.id!==tokenId || scene.tokens.get(tokenId)!==token ||
            position(t)!==r.position || token.x!==cell.x || token.y!==cell.y || token.width!==width || token.height!==width ||
            token.level!==t.level || token.elevation!==t.elevation || token.name!==unitName ||
            !liveDisplay.success || JSON.stringify(liveDisplay.data)!==JSON.stringify(display) ||
            !summonLanding(t,cell,width,true,token) ||
            !ownedToken(previous?{...b,tokens:[tokenId]}:b,token) || token.hidden || !token.actor?.testUserPermission(user,"OWNER"))
          throw new LabError("Uncertain");
        qualify();
      } else if (plan.form) {
        await changeForm(t,{source:`${cast.mode}:${key}`,issuer:user.id,size:c.size,name:c.name,...art,mechanics:plan.form},
          undefined,{anchor:r.anchor,verify:verifyPosition,beforeActor:qualify});
      }
      validate();
      conscious(a);
      if (!previous) {
        if (turn) requireTurn(turn.stamp);
        await charge(a,b,false);
        validate();
        if (event && turn) {
          event.formBatch=true;event.summary="Summoning / transformation";
          // Once the placement and debit are durable, a deleted Combat cannot
          // prove a failed cast. Only a verified failure may compensate it.
          b.phase="committing";
          await save(rows);
          validate();
          await commit(turn,event,cost);
        }
        b.phase="active";
        await save(rows);
      } else {
        b.tokens.push(tokenId);
        delete b.placing;
        await save(rows);
      }
      result={id:b.id,count:b.count,placed:b.tokens.length,...(b.template && {code:b.code??batchCode(b.id)})};
    } catch (error) {
      verify();
      if (previous) {
        if (b.tokens.at(-1)===tokenId) b.tokens.pop();
        b.placing=tokenId;
        await cancelPlacement(rows,b);
      } else if (!turn || !events(turn.combat).some(e=>e.id===key)) await clearBatch(rows,b,true);
      throw error;
    }
  });
  if (!result) throw new LabError("Uncertain");
  return result;
}
