import { z } from "zod";
import { guard, stamp, type Actor } from "../character/actor";
import { nameOf } from "../character/loadout";
import { ensureSettled, inventoryBlocked } from "../economy/ledger";
import { requireDirector, scope } from "../lab/authority";
import { disabled, member, pending } from "../lab/battle-state";
import { pendingCards } from "../lab/cards";
import { publicParticipant } from "../lab/private-events";
import { LabError } from "../lab/settlement";
import { digest } from "../lab/stamp";
import { requireTurn, turnWrite } from "../lab/turn";
import { disclosed } from "../library";
import { loadout, type Scheme } from "../rules/loadout";
import { confirm } from "../spells/display";
import { registerRequest, sendRequest, type Review } from "../ux/requests";
import { say } from "../ux/settings";
import { ammoKey, ammunition, weaponStock } from "./attack-ammo";
import type { CombatState } from "./combat-state";

export const grips=["main","twoHanded","offHand"] as const;
const id=z.string().regex(/^[a-zA-Z0-9]{16}$/);
const setup=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("grip"),value:z.enum(grips)}),
  z.strictObject({kind:z.literal("ammo"),value:id})
]);
const request=z.strictObject({actor:id,scheme:id,stamp:z.string().min(1).max(512),revision:z.string().length(64),setup});
const key="attackSetup";
const revision=(a:Actor,scheme:string)=>digest([stamp(a),a.items.get(scheme)?.getFlag(scope,ammoKey)]);
const conflict=()=>new LabError("Conflict");

function read(row:z.infer<typeof request>,user:LabUser) {
  const turn=requireTurn(row.stamp),{combat:c,actor:a}=turn,p=member(c,c.combatant!.id);
  if (a.id!==row.actor || a.isToken || a.visible===false || a!==game.actors.get(row.actor) || !a.isOwner ||
      !a.testUserPermission(user,"OWNER") || p.actor!==a || !p.token.actorLink || !p.token.object?.isVisible ||
      !publicParticipant(p) || pending(c) || disabled(c,p) || a.system.activePolymorph?.mechanics ||
      !user.isGM && (!disclosed(a,user) || a.system.masterLink || a.system.bond) ||
      revision(a,row.scheme)!==row.revision) throw conflict();
  const bag=loadout.parse(a.system.loadout),scheme=bag.profiles.find(s=>s.id===row.scheme);
  if (!scheme || bag.active!==scheme.id) throw conflict();
  const stock=weaponStock(a,scheme,ammunition(a,[...a.items],user),user);
  const choice=row.setup;
  if (choice.kind==="grip") {
    if (!grips.some(g=>g===scheme.style) || scheme.style===choice.value) throw conflict();
    scheme.style=choice.value;
    const next=loadout.parse(bag);
    return {a,c,label:`${scheme.name} → ${nameOf(choice.value)}`,apply:async()=>{
      if (!await a.update({"system.loadout":next}) || digest(loadout.parse(a.system.loadout))!==digest(next)) throw new LabError("Uncertain");
    }};
  }
  const {weapon,rows}=stock,ammo=rows.find(v=>v.id===choice.value);
  if (!weapon || !ammo || !stock.kind || stock.selected===ammo) throw conflict();
  return {a,c,label:`${scheme.name} → ${ammo.label}`,apply:async()=>{
    if (!weapon.isOwner || inventoryBlocked(a)) throw conflict();
    if (!await weapon.update({[`flags.${scope}.${ammoKey}`]:ammo.id}) || a.items.get(weapon.id)!==weapon ||
        weapon.getFlag(scope,ammoKey)!==ammo.id) throw new LabError("Uncertain");
  }};
}

async function settle(data:unknown,review?:Review,verifySheet?:()=>void) {
  requireDirector();
  const row=request.parse(data),user=review?.user??game.user;
  const {a,c,label}=read(row,user),before=stamp(a);
  if (!await confirm(say("核对攻击设置","Review attack setup"),`${user.name} · ${a.name} · ${label}\n`+
    say("请核对持握资格和修正。保存设置后重新确认攻击。","Verify grip and modifiers. Confirm the attack again after saving."))) return;
  await turnWrite(async()=>{
    const verify=()=>{
      verifySheet?.();
      review?.verify();
      requireDirector();
      guard(a,before);
      const live=read(row,user);
      if (live.a!==a || live.c!==c || live.label!==label) throw conflict();
      return live;
    };
    await ensureSettled();
    if (await pendingCards(c.id)) throw new LabError("Pending");
    verify();
    if (review) {
      const field=`intentReceipts.${id.parse(review.message.id)}`;
      if (c.getFlag(scope,field)!=null) throw new LabError("Duplicate");
      if (!await c.update({[`flags.${scope}.${field}`]:true}) || c.getFlag(scope,field)!==true) throw new LabError("Uncertain");
    }
    await verify().apply();
  });
}
registerRequest(key,settle,false);

export function prepareAttack(state:CombatState,scheme:Scheme,change:z.infer<typeof setup>) {
  const {actor:a,viewer,gm}=state.ctx;
  const row=request.parse({actor:a.id,scheme:scheme.id,stamp:state.ready?.stamp,revision:revision(a,scheme.id),setup:change});
  const {label}=read(row,viewer);
  return gm?settle(row,undefined,state.verify):sendRequest(key,row,`${a.name} · ${label}`);
}
