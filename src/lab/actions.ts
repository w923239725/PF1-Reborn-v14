import { energyPacket, guards, penetrationBonus } from "../defense/guards";
import { authorityDie, effectAttack, intercept, spendFirst } from "../defense/resolution";
import { obscurity, smiteDefense } from "../defense/state";
import { physicalDR } from "../rules/components";
import { character, designated, type Actor } from "../character/actor";
import { mod } from "../character/rules";
import { penalty, type Condition } from "../rules/encounter";
import { selected } from "../rules/loadout";
import { energyTypes } from "../rules/mitigation";
import { afterTemporary, consume, type Use } from "../rules/pools";
import { resolveTechnique, technique, type Technique } from "../rules/technique";
import { battleSignal, localDice } from "../lifecycle";
import { byId } from "../spells/catalog";
import { innateCast } from "../spells/cast";
import { button, confirm, esc, input } from "../spells/display";
import { bonuses, liveGrants, pool, pools, saveBonus } from "../spells/effects";
import { stacked } from "../spells/engine";
import { defenseModifier } from "../spells/profile";
import { checkGM, scope } from "./authority";
import { issuedSummon } from "../forms/batches";
import { sendIntent } from "./intents";
import { costFor, runCommand, signature, start } from "./battle";
import { change } from "./battle-ledger";
import { disabled, member, participants, pending, statuses, type Participant } from "./battle-state";
import { cardStamp, mode, say } from "./cards";
import { charge, usesLeft } from "./capacity";
import { submitEffects, type TargetRoll } from "./outcomes";
import { dexLoss, grapple, stance, unseen, veil } from "./relations";
import { LabError, remaining } from "./settlement";
import { inReach, requireLine } from "./space";
import { activeTurn, requireTurn, turnText, turnWrite, type ActiveTurn } from "./turn";
import { routine, volley } from "./volley";
import { requireAmmo } from "./ammunition";
import { workbench } from "../character/workbench";
import { writeHealth } from "./health-write";
import { injuredCL, wounds } from "../depth/wounds";
import { explore, playMode } from "../ux/exploration";
import { damagePenalty, levelPenalty, warded } from "../depth/rules";
import { drainedLevels, stature } from "../character/stature";
export {usesLeft};

export function displayUsesLeft(actor:Actor,item:foundry.documents.Item) {
  try {return usesLeft(actor,item);}
  catch (error) {
    if (!(error instanceof LabError && error.code==="Conflict")) throw error;
    console.warn("Reborn | Unreadable ability counter",item.id,error);
    return null;
  }
}

function current(actor:Actor) {
  checkGM();
  const turn=activeTurn();
  if (!turn || turn.actor!==actor || !turn.combat.combatant || pending(turn.combat)) throw new LabError("StaleTurn");
  const source=member(turn.combat,turn.combat.combatant.id);
  if (disabled(turn.combat,source) || (!source.token.actorLink && actor.hasPlayerOwner && !issuedSummon(source.token))) throw new LabError("Blocked");
  return {turn,source};
}
function picked(turn:ActiveTurn) {
  const list=participants(turn.combat);
  const targets=[...game.user.targets].map(t=>{
    const p=list.find(v=>v.token===t.document);
    if (!t.isVisible || !p || p.defeated) throw new LabError("Manual");
    return p;
  });
  if (new Set(targets.map(p=>p.actor.uuid)).size!==targets.length) throw new LabError("Manual");
  return targets;
}
export async function useScheme(actor:Actor,id:string,full:boolean) {
  const linked=actor.system.loadout?.profiles.find(s=>s.id===id && s.group===`weapon_${id}`);
  if (linked) {
    const strikes=full?linked.routine?.length??actor.system.battle.strikes:1;
    requireAmmo(actor,id,strikes);
  }
  if (!game.user.isGM) {
    return sendIntent(actor,{kind:full?"full":"strike",scheme:id});
  }
  const {turn,source}=current(actor);
  const before=signature(turn);
  let targets=picked(turn);
  if (!targets.length) throw new LabError("Manual");
  if (full && targets.length>1) {
    const rows=routine(source,id,true,stacked(bonuses(turn.combat,source),"extraAttack")>0);
    requireAmmo(actor,id,rows.length);
    const form=await input(turnText("FullAttack"),rows.map((s,i)=>`<label>${i+1}. ${esc(s.scheme?.name??"")} ${s.offset}
      <select name="hit${i}">${targets.map((p,j)=>`<option value="${p.id}" ${j===i%targets.length?"selected":""}>${esc(p.token.name)} · ${p.token.id.slice(-4)}</option>`).join("")}</select></label>`).join(""));
    if (!form) return;
    targets=rows.map((_,i)=>{
      const p=targets.find(v=>v.id===form[`hit${i}`]);
      if (!p) throw new LabError("Invalid");
      return p;
    });
  }
  await turnWrite(()=>{
    const live=requireTurn(turn.stamp);
    if (before!==signature(live)) throw new LabError("StaleTurn");
    return volley(live,source,targets,id,full);
  });
}
export async function toggleCondition(actor:Actor,condition:Condition) {
  checkGM();
  const turn=activeTurn();
  if (!turn) throw new LabError("StaleTurn");
  const matches=participants(turn.combat).filter(p=>p.actor===actor);
  if (matches.length!==1) throw new LabError("Manual");
  const id=matches[0].id;
  await turnWrite(()=>runCommand(turn,statuses(turn.combat,id).has(condition)?"clear":"status",id,[id],condition,1));
}
async function refreshDaily(actor:Actor) {
  checkGM();
  if (!await confirm(turnText("Workbench"),say("确认手填角色已休息？只恢复原创能力和类法术次数，先前消耗不再可退。",
    "Confirm this manual actor rested? Refresh only custom and spell-like uses. Earlier uses cannot be undone."))) return;
  await turnWrite(async()=>{
    checkGM();
    const token=actor.token;
    if (actor.system.build || (actor.isToken?(!token || token.actor!==actor || token.actorLink || actor.hasPlayerOwner ||
        game.scenes.get(token.parent.id)?.tokens.get(token.id)!==token):game.actors.get(actor.id)!==actor) ||
        [...game.combats].some(c=>pending(c) && c.turns.some(t=>t.actor===actor))) throw new LabError("Conflict");
    const reset=Object.fromEntries([...actor.items].filter(i=>i.type==="gear" && i.getFlag(scope,"techniqueUses"))
      .map(i=>[i.id,{rest:actor.system.lastRest??null,ids:[]}]));
    const patch={[`flags.${scope}.==techniqueUses`]:reset};
    const saved=token && actor.isToken?await writeHealth(token,actor,patch):await actor.update(patch);
    if (!saved || JSON.stringify((token?.actor??actor).getFlag(scope,"techniqueUses"))!==JSON.stringify(reset)) throw new LabError("Uncertain");
    actor.render(false);
    ui.combat?.render();
  });
}
async function dice(formula="1d20") {
  const d=await new foundry.dice.Roll(formula).evaluate({allowInteractive:false});
  localDice(d);
  return d.total;
}
export function difficulty(actor:Actor,t:Technique) {
  if (t.save==="none" && !t.spell) return 1;
  const score=t.ability && actor.system.npcScores?.[t.ability];
  const modifier=!t.ability?0:actor.system.build?character(actor).mods[t.ability]:
    typeof score==="number"?mod(Math.max(0,score-(actor.system.abilityDrain?.[t.ability]??0)))-damagePenalty(actor.system,t.ability):NaN;
  const dc=t.dc+modifier;
  if (!Number.isSafeInteger(dc) || dc<1 || dc>100) throw new LabError("Manual");
  return dc;
}
export async function useTechnique(actor:Actor,itemId:string,requireApproval=false,requested?:{turn:ActiveTurn;targets:Participant[]}) {
  if (!requested && !requireApproval && playMode(actor)==="free") return explore(actor,{kind:"technique",item:itemId});
  if (!game.user.isGM) {
    return sendIntent(actor,{kind:"technique",item:itemId});
  }
  const {turn:live,source}=current(actor),turn=requested?.turn??live,c=turn.combat;
  if (turn.stamp!==live.stamp) throw new LabError("StaleTurn");
  const item=actor.items.get(itemId);
  if (!item || item.parent!==actor || !usesLeft(actor,item)) throw new LabError("NoSlots");
  const t=technique.parse(item.system.technique);
  if (t.manual) {
    ui.notifications.warn(say("仅手裁，不会自动结算","Manual resolution only"));
    await input(item.name,`<p>${esc(t.manual)}</p>`,say("关闭","Close"));
    return;
  }
  const spell=t.spell?byId.get(t.spell):undefined;
  if (t.spell && !spell) throw new LabError("Manual");
  const dc=difficulty(actor,t),expected=signature(turn);
  const self=spell?.rule.kind==="auto" && spell.rule.target==="self";
  const targets=self?[source]:requested?.targets.slice()??picked(turn);
  if (!targets.length && t.template==="buff") targets.push(source);
  const stamp=cardStamp(turn,source.id,targets.map(p=>p.id));
  if (!targets.length || targets.some(p=>p.actor===actor && t.attack!=="none")) throw new LabError("Manual");
  if (grapple(c,source.id) && !await confirm(item.name,say("确认擒抱中可发动且已通过必要的专注检定？","Confirm eligibility and concentration while grappled?"))) return;
  const hidden=veil(c,source.id)==="invisible";
  let hostile=t.template!=="buff";
  if (hidden) {
    const choice=await input(item.name,`<select name="hostile"><option value="yes">${say("敌对，解除普通隐形","Hostile: reveal")}</option>
      <option value="no">${say("非敌对，保留隐形","Harmless: stay invisible")}</option></select>`);
    if (!choice) return;
    hostile=choice.hostile==="yes";
  }
  await turnWrite(async()=>{
    checkGM();
    turn.intent?.verify();
    if (signature(requireTurn(turn.stamp))!==expected || actor.items.get(itemId)!==item ||
        JSON.stringify(technique.parse(item.system.technique))!==JSON.stringify(t)) throw new LabError("StaleTurn");
    const cl=injuredCL(t.cl-levelPenalty(actor)-(warded(actor)?0:drainedLevels(actor)),wounds(actor).penalty);
    if ((spell || t.sr) && cl<1) throw new LabError("Manual");
    if (spell) return innateCast(turn,source,item,spell,targets,cl,dc,hostile?"yes":"no",requireApproval);
    const e=start(turn,source,targets,"cast");
    e.technique=charge(actor,item);
    const key=`technique:${item.id}`;
    e.magic={owner:actor.uuid,spell:key,debit:null,grants:[]};
    if (hidden && hostile) e.reveal=true;
    const cost=costFor(turn,source,e,t.action);
    const checks=targets.map(p=>{
      if (t.attack!=="none" && (stature(source.actor).conflict || stature(p.actor).conflict)) throw new LabError("Manual");
      const stats=p.actor.system;
      const cover=requireLine(source.token,p.token)==="cover";
      const list=bonuses(c,p),conditions=statuses(c,p.id);
      const save=t.save==="none"?null:stats.battle[t.save];
      if (t.save!=="none" && save==null) throw new LabError("MissingSave");
      const held=grapple(c,p.id),denied=unseen(c,source.id,p.id);
      const flat=denied || conditions.has("blind") || conditions.has("unconscious") || conditions.has("stunned");
      const touch=t.attack==="touch" || t.attack==="rangedTouch";
      if (t.attack==="touch" && !inReach(source.token,p.token)) throw new LabError("Manual");
      const defense=touch?(flat?stats.defenses.flatTouch:stats.defenses.touch):flat?stats.defenses.flat:stats.ac;
      if (t.attack!=="none" && defense==null) throw new LabError("MissingDefense");
      const ac=defense===null?null:defense+defenseModifier(list,p.actor,touch,flat)+(cover?4:0)+
        (flat?0:stance(c,p).dodge)+(held?dexLoss(p,flat):0)+smiteDefense(c,source,p,
          touch?(flat?"flatTouch":"touch"):flat?"flat":"normal");
      const mod=save===null?null:save+saveBonus(list,t.save)+penalty(conditions)+(t.save==="ref"?2*(Number(cover)-Number(!!held)):0);
      return {p,list,stats,mod,ac,denied};
    });
    battleSignal(c,e,"actionDeclared");
    const amounts:number[]=[];
    for (const part of t.parts) amounts.push(Math.max(0,part.flat+(part.count?await dice(`${part.count}d${part.faces}`):0)));
    const rows:TargetRoll[]=[];
    e.results={};
    for (const {p,list,stats,mod,ac,denied} of checks) {
      const uses:Use[]=[],grants=liveGrants(c,p.id);
      const attackDie=t.attack==="none"?1:await dice();
      const offense=bonuses(c,source,p);
      const bonus=t.attack==="none"?undefined:effectAttack(c,source,p,offense);
      const attack=t.bonus+(bonus?.attack??0)-levelPenalty(actor)-wounds(actor).penalty+penalty(statuses(c,source.id))+(denied?2:0)+stacked(offense,"attack",
        {filters:[t.attack==="rangedTouch"?"ranged":"melee","marked"],target:"touchAttack"})-stacked(offense,"negativeLevels")-
        (grapple(c,source.id)?(t.attack==="rangedTouch"?4:2):0);
      const chance=t.attack!=="none"?obscurity(c,source,p,statuses(c,source.id).has("blind")).conceal:0;
      const miss=chance?await authorityDie(100):0;
      const penetration=t.sr && p.id!==source.id && stats.battle.sr?await authorityDie(20):1;
      const pierce=penetrationBonus(actor);
      const saveDie=t.save==="none"?1:await dice();
      const concealed=!!miss && miss<=chance;
      const primary=Math.max(0,t.parts.findIndex(part=>part.type==="physical"));
      const adjusted=bonus?amounts.map((n,i)=>i===primary?Math.max(0,n+bonus.damage):n):amounts;
      const replay=(saved?:boolean)=>{
        const live=p.actor.system;
        const held=grapple(c,p.id),cover=requireLine(source.token,p.token)==="cover";
        const base=t.save==="none"?null:live.battle[t.save];
        const save=base===null?null:base+saveBonus(bonuses(c,p),t.save)+penalty(statuses(c,p.id))+
          (t.save==="ref"?2*(Number(cover)-Number(!!held)):0);
        if (t.sr && (live.battle.sr>0)!==(sr>0)) throw new LabError("Manual");
        const out=resolveTechnique({...t,cl},{key,caster:source.id,subject:p.id,amounts:adjusted,dc,attackDie,attack,ac,miss:concealed,
          sr:live.battle.sr,penetration,penetrationBonus:pierce,saveDie,save},saved);
        if (!bonus?.smite && !["touch","rangedTouch"].includes(t.attack))
          for (const d of out.damage) if (d.type==="physical") d.amount=Math.max(0,d.amount-physicalDR(live.dr,guards(p.actor).dr).amount);
        return out;
      };
      const sr=stats.battle.sr;
      const out=replay();
      const notes=bonus?.notes??[];
      const imageHit=out.hit!==undefined && ac!==null?await intercept(c,source,p,out.hit,attackDie+attack-ac,concealed,attackDie):undefined;
      if (imageHit) {
        (e.imageHits??=[]).push(imageHit);
        out.hit=false;out.damage=[];delete out.grant;delete out.saved;delete out.resisted;
        notes.push(say("镜像消散 −1","Mirror image destroyed −1"));
      }
      if (out.hit!==undefined) notes.push(`d20 ${attackDie} + ${attack} / AC ${ac}${miss?` · d100 ${miss} / ${chance}`:""}`);
      if (out.resisted!==undefined) notes.push(`SR ${penetration} + ${cl} + ${pierce} / ${stats.battle.sr}`);
      if (out.saved!==undefined) {
        notes.push(`${game.i18n.localize(`Reborn.Battle.${t.save}`)} ${saveDie} + ${mod} / DC ${dc} · ${t.check}`);
        consume(uses,pool(grants,"guidance"),1);
      }
      if (out.grant) e.magic.grants.push({...out.grant,recipient:p.actor.uuid});
      const smiteHit=spendFirst(e,bonus,out,notes);
      for (const damage of out.damage) {
        const energy=energyTypes.find(v=>v===damage.type),raw=damage.amount;
        if (energy) {
          const reduced=energyPacket(p.actor,energy,raw,stacked(list,"resist",{energy}),uses,pool(grants,"absorb",energy));
          damage.amount=reduced.net;notes.push(reduced.detail);
        }
        notes.push(`${damage.type} ${raw} → ${damage.amount}`);
      }
      const loss=afterTemporary(uses,pools(grants,"temp"),stats.hp.temp,out.damage.reduce((n,d)=>n+d.amount,0));
      if (loss) e.changes.push(change(p,remaining({hp:stats.hp.value,temp:stats.hp.temp,target:p.actor.uuid,
        inherited:false,tempInherited:false,head:null},loss)));
      e.results[p.id]={hit:out.hit,saved:out.saved,resisted:out.resisted,damage:out.damage};
      rows.push({p,detail:notes.join(" · "),uses,imageHit,smiteHit,
        manualRefresh:t.attack!=="none",
        ...(out.saved!==undefined && {replaySave:replay,facts:`d20 ${saveDie} / DC ${dc} · ${t.check}`})});
    }
    battleSignal(c,e,"actionRolled");
    const values=t.parts.map((v,i)=>`${v.type} ${v.count}d${v.faces} ${v.flat>=0?"+":""}${v.flat} = ${amounts[i]}`);
    const left=usesLeft(actor,item);
    const title=[source.token.name,item.name,turnText(t.action),...values,...(t.uses?[`${left} → ${left-1}`]:[])].join(" · ");
    await submitEffects(turn,stamp,title,e,cost,rows,requireApproval);
  });
}

export function actionBar(root:HTMLElement,actor:Actor,hud=false) {
  if (!designated() || !actor.isOwner) return;
  const row=root.ownerDocument.createElement("div");
  row.className="reborn-actions";
  function add(key:string,label:string,run:()=>Promise<unknown>) {
    button(row,key,run);
    row.lastElementChild!.textContent=label;
  }
  add("workbench",turnText("Workbench"),()=>workbench(actor));
  if (!hud && !actor.system.build && [...actor.items].some(i=>i.system.technique?.uses)) {
    add("dailyUses",say("恢复能力次数","Refresh daily uses"),()=>refreshDaily(actor));
  }
  if (hud) {
    add("fullAttack",turnText("FullAttack"),()=>useScheme(actor,selected(actor)?.id??"",true));
    add("mode",`${turnText(mode()==="auto"?"autoResolve":"chatResolve")} ↔`,async()=>{
      checkGM();
      await game.settings.set(scope,"settlement",mode()==="auto"?"chat":"auto");
    });
  }
  for (const item of actor.items) if (item.system.identified!==false && item.system.technique) {
    const n=displayUsesLeft(actor,item);
    if (n===null) {
      const warning=root.ownerDocument.createElement("span");
      warning.textContent=`${item.name} · ${game.i18n.localize("Reborn.Dock.manual")}`;
      row.append(warning);
      continue;
    }
    add("technique",`${item.name}${n===Infinity?"":` (${n})`}`,()=>useTechnique(actor,item.id));
    if (!n) row.lastElementChild!.setAttribute("disabled","");
    if (!hud && !item.system.technique.spell && !item.system.technique.manual) {
      add("editTechnique",say("编辑","Edit"),()=>workbench(actor,item));
    }
  }
  root.append(row);
}
export function initActions() {
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (root && !root.querySelector('[data-reborn="workbench"]')) actionBar(root,actor);
  });
}
