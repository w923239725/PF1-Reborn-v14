import { z } from "zod";
import { character, cn, designated, stamp, type Actor } from "../character/actor";
import { classPools } from "../content/character";
import { poolControls, spendResource } from "../content/panel";
import { itemView, readableItem } from "../content/view";
import { disclosed } from "../library";
import { flow } from "../flow";
import { ensureSettled } from "../economy/ledger";
import { issuedSummon } from "../forms/batches";
import { loadout, switches } from "../rules/loadout";
import { classes } from "../spells/schema";
import { button, confirm, esc, input } from "../spells/display";
import { castRequested, spellChoices } from "../spells/cast";
import { useTechnique } from "./actions";
import { requireDirector, report, scope, writer, writerEpoch } from "./authority";
import { disabled, member, participants, pending, type Participant } from "./battle-state";
import { interrupt } from "./clock";
import { writeHealth } from "./health-write";
import { initiative, toggle } from "./options";
import { publicParticipant } from "./private-events";
import { activeStances, unseen, veil } from "./relations";
import { evidence } from "./space";
import { signature } from "./battle";
import { LabError } from "./settlement";
import { activeTurn, canSpend, requireTurn, turnText, turnWrite, type ActiveTurn } from "./turn";
import { volley, requireVolleyAmmo } from "./volley";

const id=z.string().regex(/^[A-Za-z0-9]{16}$/);
const action=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("switch"),scheme:id}),
  z.strictObject({kind:z.literal("stance"),key:z.enum(switches),enabled:z.boolean()}),
  z.strictObject({kind:z.enum(["strike","full"]),scheme:z.union([id,z.literal("")])}),
  z.strictObject({kind:z.literal("spell"),spell:z.string().regex(/^[A-Za-z0-9_-]{1,96}$/),book:z.enum(classes),
    level:z.int().min(0).max(9),meta:z.array(z.enum(["extend","empower","maximize","quicken"])).max(4).optional()}),
  z.strictObject({kind:z.literal("technique"),item:id}),
  z.strictObject({kind:z.literal("pool"),key:z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/)}),
  z.strictObject({kind:z.literal("delay"),after:id}),
  z.strictObject({kind:z.literal("ready"),note:z.string().trim().min(1).max(160).regex(/^[^<>\p{C}]+$/u)}),
  z.strictObject({kind:z.literal("end")})
]);
export type Declaration=z.infer<typeof action>;
const envelope=z.strictObject({epoch:z.string().min(1).max(128),stamp:z.string().min(1).max(512),source:id,
  targets:z.array(id).max(64).refine(ids=>new Set(ids).size===ids.length),action,flow:z.enum(["auto","manual","assisted"])});
const say=(zh:string,en:string)=>cn()?zh:en;
const resolves=(kind:string)=>["strike","full","spell","technique"].includes(kind);
const label=(a:Declaration)=>a.kind==="stance"?turnText(a.key):({
  switch:say("切换武器","Switch weapon"),strike:say("单次攻击","Strike"),full:turnText("FullAttack"),
  spell:say("施法","Cast"),technique:say("使用能力","Use ability"),pool:say("消耗职业资源","Spend resource"),
  delay:turnText("delay"),ready:turnText("ready"),end:say("结束回合","End turn")
})[a.kind];

function owner(p:Participant,user:LabUser,authority:boolean) {
  const a=p.actor,s=a.system;
  const link=s.masterLink??s.bond;
  if (!publicParticipant(p) || p.defeated || !a.testUserPermission(user,"OWNER") ||
      link && (link.suspended || !game.actors.get(link.master)?.testUserPermission(user,"OWNER") || !disclosed(a,user)) ||
      !p.token.object || !authority && !p.token.object.isVisible || p.token.parent.tokens.get(p.token.id)!==p.token) return false;
  if (!p.token.actorLink) return authority?issuedSummon(p.token):!!p.token.getFlag(scope,"summonBatchId");
  return game.actors.get(a.id)===a && (a.type==="character" || a.type==="npc" && !!(s.masterLink || s.bond));
}
function publicMember(turn:ActiveTurn,id:string) {
  const p=member(turn.combat,id);
  if (!publicParticipant(p) || p.defeated || p.token.parent.tokens.get(p.token.id)!==p.token) throw new LabError("Blocked");
  return p;
}
function targetsFor(turn:ActiveTurn,ids:string[]) {
  return ids.map(id=>{
    const target=publicMember(turn,id);
    if (!target.token.object || !game.user.isGM && !target.token.object.isVisible ||
        game.user.isGM && unseen(turn.combat,id,turn.combat.combatant!.id)) throw new LabError("Blocked");
    if (target.token!==turn.token && game.user.isGM && turn.token.parent.tokenVision) {
      const vision=turn.token.object?.vision,pos=target.token.object.center;
      if (vision?.active ? !pos || !vision.fov?.contains(pos.x,pos.y) :
        !["clear","cover"].includes(evidence(turn.token,target.token).kind)) throw new LabError("Blocked");
    }
    return target;
  });
}
export async function sendIntent(actor:Actor,choice:Declaration) {
  const turn=activeTurn(),gm=writer(),user=game.user;
  if (!turn || turn.actor!==actor || user.isGM || gm.role!==CONST.USER_ROLES.GAMEMASTER ||
      !turn.combat.combatant || !owner(member(turn.combat,turn.combat.combatant.id),user,false)) throw new LabError("Blocked");
  const targets=resolves(choice.kind)?[...user.targets].map(t=>{
    const p=participants(turn.combat).find(v=>v.token===t.document);
    if (!t.isVisible || !p) throw new LabError("Manual");
    return p.id;
  }):[];
  targetsFor(turn,targets);
  if (["strike","full"].includes(choice.kind) && !targets.length) throw new LabError("Manual");
  if (choice.kind==="strike" || choice.kind==="full")
    requireVolleyAmmo(turn.combat,member(turn.combat,turn.combat.combatant.id),choice.scheme,choice.kind==="full");
  const data=envelope.parse({source:turn.combat.combatant.id,epoch:writerEpoch(),stamp:turn.stamp,targets,action:choice,flow:flow()});
  const sent=await foundry.documents.ChatMessage.create({whisper:[user.id,gm.id],
    content:`<p>${esc(turn.token.name)} · ${esc(label(choice))} · ${say("申请中","Requested")}</p>`,
    flags:{[scope]:{combatIntent:data}}});
  if (!sent) throw new LabError("Uncertain");
  ui.notifications.info(turnText("Sent"));
}

function read(m:LabMessage) {
  requireDirector();
  const author=m.author;
  if (!author || author.isGM || !author.active || game.users.get(author.id)!==author ||
      game.messages.get(m.id)!==m || m.blind || !m.isContentVisible || m.rolls?.length ||
      m.whisper.length!==2 || !m.whisper.includes(author.id) || !m.whisper.includes(game.user.id) ||
      !id.safeParse(m.id).success || m.getFlag(scope,"labRequest") || m.getFlag(scope,"turnRequest")) throw new LabError("Blocked");
  const parsed=envelope.safeParse(m.getFlag(scope,"combatIntent"));
  if (!parsed.success || parsed.data.epoch!==writerEpoch()) throw new LabError("StaleTurn");
  return {user:author,data:parsed.data};
}
const keyFor=(m:LabMessage)=>`intentReceipts.${m.id}`;
export function authorizeIntent(m:LabMessage) {
  const {user,data}=read(m),turn=requireTurn(data.stamp),c=turn.combat;
  if (pending(c) || c.combatant?.id!==data.source) throw new LabError("StaleTurn");
  const source=member(c,data.source),actor=source.actor,targets=targetsFor(turn,data.targets);
  const {action:choice}=data;
  if (interrupt(c,source.id) && !resolves(choice.kind)) throw new LabError("Blocked");
  if (!resolves(choice.kind) && targets.length) throw new LabError("Invalid");
  if (choice.kind==="strike" && targets.length!==1 || choice.kind==="full" && !targets.length ||
      new Set(targets.map(t=>t.actor.uuid)).size!==targets.length) throw new LabError("Invalid");
  if ((choice.kind==="strike" || choice.kind==="full") && !canSpend(turn,choice.kind==="full"?"full":"standard"))
    throw new LabError("Blocked");
  if (choice.kind==="strike" || choice.kind==="full")
    requireVolleyAmmo(c,source,choice.scheme,choice.kind==="full",m.id);
  const anchor=choice.kind==="delay"?publicMember(turn,choice.after):undefined;
  if (c.getFlag(scope,keyFor(m))!=null) throw new LabError("Duplicate");
  const verify=()=>{
    const live=read(m);
    if (live.user!==user || JSON.stringify(live.data)!==JSON.stringify(data) || game.combat!==c ||
        c.combatant?.id!==source.id || member(c,source.id).token!==turn.token || turn.token.actor!==actor ||
        anchor && publicMember(turn,anchor.id).token!==anchor.token ||
        !owner(source,user,true) || choice.kind!=="end" && disabled(c,source) ||
        targetsFor(turn,data.targets).some((p,i)=>p.token!==targets[i].token || p.actor!==targets[i].actor))
      throw new LabError("StaleTurn");
    if (choice.kind==="technique") {
      const item=actor.items.get(choice.item);
      if (!item || !item.testUserPermission(user,"OBSERVER") || item.system.identified===false) throw new LabError("Blocked");
    }
  };
  verify();
  // Only call under turnWrite, after all cancellable input. A lost reply must not permit replay.
  const claim=async()=>{
    const check=()=>{requireTurn(turn.stamp);verify();if(pending(c))throw new LabError("Pending")};
    check();
    // A lost spell can finish directly after concentration, without creating a card.
    if (choice.kind==="spell" || choice.kind==="technique") {
      await ensureSettled();
      check();
    }
    const key=keyFor(m);
    if (c.getFlag(scope,key)!=null) throw new LabError("Duplicate");
    if (!await c.update({[`flags.${scope}.${key}`]:true}) || c.getFlag(scope,key)!==true) throw new LabError("Uncertain");
    check();
  };
  const manualSight=targets.some(p=>p!==source && (!p.token.object?.isVisible ||
    turn.token.parent.tokenVision && !turn.token.object?.vision?.active));
  return {turn:{...turn,intent:{id:m.id,verify,claim}},choice,source,targets,approval:manualSight || data.flow!=="auto" || flow()!=="auto"};
}

const reviewing=new WeakSet<LabMessage>();
export async function settleIntent(m:LabMessage) {
  if (reviewing.has(m)) throw new LabError("Conflict");
  reviewing.add(m);
  try {await resolveIntent(m);}
  finally {
    reviewing.delete(m);
    if (game.messages.get(m.id)===m && designated()) await ui.chat.updateMessage(m);
  }
}
async function resolveIntent(m:LabMessage) {
  const {turn,source,targets,choice,approval}=authorizeIntent(m),c=turn.combat,a=source.actor;
  const {claim}=turn.intent;
  switch(choice.kind) {
    case "switch":return turnWrite(async()=>{
      const bag=loadout.parse(a.system.loadout);
      if (bag.active===choice.scheme) throw new LabError("Conflict");
      if (!bag.profiles.some(v=>v.id===choice.scheme)) throw new LabError("Invalid");
      const before=JSON.stringify(a.system.loadout);
      const formed=!!a.system.activePolymorph?.mechanics;
      await claim();
      if (JSON.stringify(a.system.loadout)!==before || formed!==!!a.system.activePolymorph?.mechanics) throw new LabError("Conflict");
      const field=formed?`flags.${scope}.formAttack`:"system.loadout.active";
      if (!await writeHealth(source.token,a,{[field]:choice.scheme}) || source.token.actor?.system.loadout.active!==choice.scheme)
        throw new LabError("Uncertain");
    });
    case "stance":
      if (activeStances(c,source.id).includes(choice.key)===choice.enabled) throw new LabError("Conflict");
      return toggle(turn,choice.key);
    case "strike":case "full":{
      const reveal=veil(c,source.id)==="invisible";
      const before=signature(turn);
      if (reveal && !await confirm(say("破隐","Reveal"),game.i18n.localize("Reborn.Battle.breakAttack"))) return;
      return turnWrite(async()=>{
        if (choice.scheme!==a.system.loadout.active || signature(requireTurn(turn.stamp))!==before) throw new LabError("StaleTurn");
        return volley(turn,source,targets,choice.scheme,choice.kind==="full",approval,reveal);
      });
    }
    case "technique":return useTechnique(a,choice.item,approval,{turn,targets});
    case "spell":return castRequested(turn,choice,targets,approval);
    case "pool":{
      const pool=classPools(a,a.system.build?character(a):undefined).find(p=>p.key===choice.key);
      if (!pool) throw new LabError("Blocked");
      const verifyPool=()=>{
        if (!a.items.get(pool.itemId)?.testUserPermission(m.author!,"OBSERVER")) throw new LabError("Blocked");
      };
      verifyPool();
      const control=poolControls(a,pool);
      if (!control?.spend) throw new LabError("Blocked");
      return spendResource(a,pool.key,false,stamp(a),control.round,control.step,async()=>{
        verifyPool();
        await claim();
        verifyPool();
      });
    }
    case "delay":case "ready":return initiative(turn,choice.kind,choice);
    case "end":return turnWrite(async()=>{
      if (interrupt(c,source.id)) throw new LabError("Blocked");
      await claim();
      await c.nextTurn();
      if (activeTurn()?.stamp===turn.stamp) throw new LabError("Uncertain");
    });
  }
}

export async function chooseSpell(actor:Actor,metaOnly=false) {
  const turn=activeTurn();
  if (!turn || turn.actor!==actor) throw new LabError("StaleTurn");
  const spells=spellChoices(turn).filter(v=>!metaOnly || v.choice.meta?.length);
  if (!spells.length) throw new LabError("NoSlots");
  const answer=await input(turnText("Cast"),`<select name="idx">${spells.map((v,i)=>`<option value="${i}">${esc(v.label)}</option>`).join("")}</select>`);
  if (answer) {
    requireTurn(turn.stamp);
    const choice=spells[Number(answer.idx)]?.choice;
    if (!choice) throw new LabError("Invalid");
    await sendIntent(actor,choice);
  }
}
export async function requestSequence(turn:ActiveTurn,kind:"delay"|"ready") {
  const c=turn.combat;
  const data=await input(turnText(kind),kind==="ready"?`<label>${turnText("note")}<input name="note" maxlength="160" required></label>`:
    `<select name="after">${participants(c).filter(p=>c.turns.indexOf(p)>c.turn && publicParticipant(p) && !p.defeated)
      .map(p=>`<option value="${esc(p.id)}">${esc(p.token.object?.isVisible?p.token.name:`#${c.turns.indexOf(p)+1}`)}</option>`).join("")}</select>`);
  if (data) {requireTurn(turn.stamp);await sendIntent(turn.actor,kind==="ready"?{kind,note:String(data.note)}:{kind,after:String(data.after)});}
}
export function initIntents() {
  Hooks.on("createChatMessage",(m,_,sender)=>{
    if (!designated() || m.author?.id!==sender || !m.getFlag(scope,"combatIntent")) return;
    try {
      if (resolves(read(m).data.action.kind)) void settleIntent(m).catch(report);
    } catch(error) {report(error);}
  });
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    if (!designated() || reviewing.has(m) || !m.getFlag(scope,"combatIntent")) return;
    let choice:Declaration;
    try {choice=authorizeIntent(m).choice;} catch(error) {
      if (!(error instanceof LabError)) report(error);
      return;
    }
    const original=read(m);
    const detail=choice.kind==="ready"?choice.note:choice.kind==="delay"?member(game.combat!,choice.after).token.name:
      choice.kind==="switch"?game.combat?.combatant?.actor?.system.loadout.profiles.find(p=>p.id===choice.scheme)?.name:
      choice.kind==="pool"?choice.key:choice.kind==="stance"?choice.enabled?"✓":"—":"";
    button(html,"approveIntent",async()=>{
      const live=read(m);
      if (live.user!==original.user || JSON.stringify(live.data)!==JSON.stringify(original.data)) throw new LabError("StaleTurn");
      await settleIntent(m);
    },true);
    html.lastElementChild!.textContent=[say("核准","Approve"),label(choice),detail].filter(Boolean).join(" · ");
  });
  const views=new Map<object,{actor:Actor;root:HTMLElement}>();
  Hooks.on("renderCreatureSheet",(sheet,html)=>{
    views.delete(sheet);
    const root=html.querySelector<HTMLElement>("[data-dashboard-combat]");
    if (!root || game.user.isGM) return;
    views.set(sheet,{actor:sheet.actor,root});
    intentBar(sheet.actor,root);
  });
  Hooks.on("closeApplicationV2",sheet=>views.delete(sheet));
  for (const hook of ["updateCombat","deleteCombat","updateCombatant","updateUser"] as const) Hooks.on(hook,()=>{
    for (const {actor,root} of views.values()) intentBar(actor,root);
  });
}

export function intentBar(a:Actor,root:HTMLElement) {
  root.querySelector("[data-intent-bar]")?.remove();
  if (game.user.isGM || !a.isOwner) return;
  const turn=activeTurn();
  if (!turn || turn.actor!==a || !turn.combat.combatant) return;
  const current=participants(turn.combat).find(p=>p.id===turn.combat.combatant?.id);
  if (!current || !owner(current,game.user,false)) return;
  const row=root.ownerDocument.createElement("div");
  row.dataset.intentBar="";
  row.className="reborn-actions";
  const add=(name:string,run:()=>Promise<unknown>)=>{
    button(row,"intent",async()=>{
      requireTurn(turn.stamp);
      if (!root.contains(row)) throw new LabError("StaleTurn");
      await run();
    },true);
    row.lastElementChild!.textContent=name;
  };
  const send=(v:Declaration,name=label(v))=>add(name,()=>sendIntent(a,v));
  for(const kind of ["strike","full"] as const) send({kind,scheme:a.system.loadout.active});
  for(const s of a.system.loadout.profiles) if(s.id!==a.system.loadout.active)send({kind:"switch",scheme:s.id},s.name);
  const active=activeStances(turn.combat,current.id);
  for(const key of switches)send({kind:"stance",key,enabled:!active.includes(key)},`${active.includes(key)?"✓ ":""}${turnText(key)}`);
  if(Object.keys(a.system.spellSlots).length)add(turnText("Cast"),()=>chooseSpell(a));
  for(const i of a.items) if(readableItem(i) && i.system.identified!==false && i.system.technique)
    send({kind:"technique",item:i.id},itemView(i).name);
  for(const p of classPools(a,a.system.build?character(a):undefined)) {
    const item=a.items.get(p.itemId);
    if(item && readableItem(item) && p.available && !p.atWill)send({kind:"pool",key:p.key},cn()?p.cn:p.en);
  }
  for(const kind of ["delay","ready"] as const)add(turnText(kind),()=>requestSequence(turn,kind));
  send({kind:"end"});root.append(row);
}
