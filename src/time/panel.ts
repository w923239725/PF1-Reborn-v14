import { character, designated, guard, invalidateHealth, stamp, type Actor } from "../character/actor";
import { casting, dailyReset, manualCastingLevel, manualHD, manualRestActor } from "../character/daily";
import { drainedLevels } from "../character/stature";
import { healthState, lifeLabel, linkConHP, requireManualHD, restAfterExpiry, restVitals, requireSafeParty, requireSettledAbilities, timerUpdate, verifyHDLabel } from "../depth/health";
import { image, restedImage, type Care } from "../depth/receipt";
import { restPatch, restored, savedDaily, undoManualRest, undoManualRestLabel } from "../character/sheet";
import { elapsed, rested } from "../chronicle/record";
import { expireSeconds, expiringSummons, type Summon } from "../character/lifecycle";
import { commitInTurn, ensureSettled, equal, interrupted, invalidateStableGuard, jobs, ledger } from "../economy/ledger";
import { progress } from "../economy/crafting";
import { checkGM, report, requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { conditions } from "../rules/encounter";
import { button, esc, text, tr } from "../spells/display";
import { panelForm } from "../ux/tool-panel";
import { available, slotKey, spendSlot } from "../spells/books";
import { energyTypes } from "../rules/mitigation";
import { durationSeconds, timers, timedSpells, visibleTimers, timerAbilityBonus, timerLabel, type Timed } from "./effects";
import { issuedSummon, settleBatches, timedBatches } from "../forms/batches";
import { writeHealth } from "../lab/health-write";
import { pending } from "../lab/battle-state";
import { jumps, workPlan } from "./plan";
import { initTimeControls } from "./controls";
import { timeMode } from "./narrative";
import { fullGM } from "../ux/settings";
import { canCastInForm } from "../forms/catalog";
import { occupied } from "../core/followers";
import { passiveConditions } from "../spells/effects";

const t=(k:string)=>game.i18n.localize(`Reborn.Time.${k}`);
const {input,confirm}=panelForm("strict-time");
const actors=()=>[...game.actors].filter(a=>!a.isToken);
const title=(r:Timed)=>r.kind==="spell"?text(timedSpells.find(s=>s.id===r.key)!).name+
  (r.energy?` · ${game.i18n.localize(`Reborn.Attack.Type.${r.energy}`)}`:""):
  game.i18n.localize(`Reborn.Battle.${r.key}`);
const check=(name:string,label:string,disabled=false)=>`<label><input type="checkbox" name="${name}"${disabled?" disabled":""}>${esc(label)}</label>`;
const option=(key:string,label:string)=>`<option value="${esc(key)}">${esc(label)}</option>`;
const auditKey=()=>`${scope}.clock:${game.world.id}:${game.user.id}`;
function history():string[] {
  const raw=localStorage.getItem(auditKey());
  if (!raw) return [];
  try {
    const values=JSON.parse(raw);
    if (Array.isArray(values) && values.every(v=>typeof v==="string")) return values;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  localStorage.setItem(`${auditKey()}:corrupt`,raw);
  localStorage.removeItem(auditKey());
  ui.notifications.warn(t("auditError"));
  return [];
}
async function timerMenu(a:Actor) {
  checkGM();
  const prior=stamp(a),current=timers(a),now=game.time.worldTime;
  const manual=a.type==="character" && !a.system.build;
  if (manual) guard(a,prior);
  const unverified=manual && manualHD(a.system)===null;
  const supported=timedSpells.filter(s=>!unverified || s.id!=="bears-endurance");
  const canCastManually=()=>manualRestActor(a) && !occupied(a) && canCastInForm(a) &&
    !["dead","dying","stable","unconscious"].includes(healthState(a)) &&
    ![...passiveConditions(a)].some(c=>c==="stunned" || c==="unconscious");
  const casts=manual && !canCastManually()?[]:supported.flatMap(spell=>spell.bindings.flatMap(({book,level})=>{
    const key=slotKey(book,level);
    const row=a.system.spellSlots[key];
    if (!available(row,book,spell)) return [];
    const cl=a.system.build?casting(character(a),book,level).cl:manual?manualCastingLevel(a,book):a.system.battle.level;
    return cl===null?[]:[{spell,key,book,level,cl,row}];
  }));
  const data=await input(t("timer"),`<p>${t("timeHint")}</p>${unverified?`<p>${esc(verifyHDLabel())}</p>`:""}<select name="choice">
    ${casts.map((c,i)=>option(`cast${i}`,`${t("cast")} · ${text(c.spell).name} · ${tr(c.book)} ${c.level} · CL ${c.cl}`)).join("")}
    ${supported.map(s=>option(s.id,`${t("received")} · ${text(s).name}`)).join("")}
    ${conditions.map(k=>option(k,game.i18n.localize(`Reborn.Battle.${k}`))).join("")}
    ${current.map(r=>option(r.id,`${t("remove")} · ${title(r)} · ${r.end}s`)).join("")}</select>
    <label>${game.i18n.lang==="cn"?"抵抗能量类型":"Resistance energy"}<select name="energy">${energyTypes.map(k=>option(k,game.i18n.localize(`Reborn.Attack.Type.${k}`))).join("")}</select></label>
    <label>CL<input type="number" name="level" min="1" max="20" value="1" required></label>
    <label>${t("seconds")}<input type="number" min="1" max="31536000" name="duration"></label>`);
  if (!data) return;
  const removed=current.find(v=>v.id===data.choice);
  const cast=casts.find((_,i)=>`cast${i}`===data.choice);
  const spell=cast?.spell??supported.find(s=>s.id===data.choice);
  const condition=conditions.find(k=>k===data.choice);
  const level=cast?.cl??Number(data.level);
  const seconds=data.duration==null || data.duration==="" ? (spell?durationSeconds(spell,level):0) : Number(data.duration);
  const energy=energyTypes.find(k=>k===data.energy);
  if (spell?.id==="resist-energy" && !energy) throw new LabError("Invalid");
  if (!removed && ((!spell && !condition) || !Number.isSafeInteger(level) || level<1 || level>20 ||
      !Number.isSafeInteger(seconds) || seconds<=0 || seconds>31536000 || current.length>=100)) throw new LabError("InvalidNumber");
  const row:Timed=removed??{id:foundry.utils.randomID(),end:Math.floor(now)+seconds,kind:spell?"spell":"condition",
    key:spell?.id??condition!,level,...(spell?.id==="resist-energy" && {energy})};
  const entries=removed?current.filter(v=>v.id!==removed.id):[...current,linkConHP(a,row,current)];
  const action=removed?t("remove"):cast?`${t("cast")} ${tr(cast.book)} ${cast.level}`:t("received");
  if (!await confirm(t("timer"),`${a.name} · ${action} · ${title(row)} · CL ${row.level} → ${row.end}s`)) return;
  await turnWrite(async()=>{
    if (cast?.level) await ensureSettled();
    guard(a,prior);
    if (game.time.worldTime!==now) throw new LabError("Conflict");
    if (cast && manual && (!canCastManually() || manualCastingLevel(a,cast.book)!==cast.cl))
      throw new LabError("Conflict");
    const {patch,verified}=timerUpdate(a,entries);
    if (cast && cast.level) {
      patch[`system.spellSlots.${cast.key}.spent`]=spendSlot(cast.row,{id:row.id,book:cast.book,level:cast.level,spell:cast.spell.id}).spent;
    }
    if (!await a.update(patch) || !equal(timers(a),entries) || !verified(a) ||
        (cast && cast.level && !a.system.spellSlots[cast.key]?.spent.some(s=>s.id===row.id))) throw new LabError("Uncertain");
  });
}

type Selection={effects:boolean;summons:boolean;craft:boolean;rest:string[]};
type RestPlan={id:string;name:string;tooSoon:boolean;natural:number;hp:number;before:number;stamp:string;spent:number;
  entries?:Timed[];after?:ReturnType<typeof restVitals>;manual?:{before:Care;after:Care}};
function eligible(row:Summon) {
  const token=game.scenes.get(row.scene)?.tokens.get(row.token);
  return token && !token.actorLink && token.actorId===row.template && token.getFlag(scope,"summon")===row.key &&
    ![...game.combats].some(c=>c.turns.some(p=>p.token===token));
}
function controlledToken(a:Actor) {
  return a.isToken && a.token?.actor===a && (!a.hasPlayerOwner || issuedSummon(a.token));
}
function dueEffects(to:number,from=-Infinity) {
  const within=(end:number)=>end>from && end<=to;
  const tokens=game.combat?.turns.flatMap(p=>p.token?.actor && controlledToken(p.token.actor)?[p.token.actor]:[])??[];
  return [...actors(),...new Set(tokens)].flatMap(a=>{
    const expired=a.isToken?[]:(from===-Infinity?timers(a):visibleTimers(a)).filter(r=>within(r.end));
    const w=a.system.survival?.ward;
    const ward=w && within(w.end)?structuredClone(w):undefined;
    return expired.length || ward?[{actor:a.id,name:a.name,expired,ward,token:a.isToken?a.token?.id:undefined}]:[];
  });
}
type Expiry=ReturnType<typeof dueEffects>[number];
function effectActor(entry:Expiry) {
  const a=entry.token?game.combat?.turns.find(p=>p.token?.id===entry.token && p.actor?.id===entry.actor)?.actor:
    game.actors.get(entry.actor);
  if (!a || entry.token && (!controlledToken(a) || a.token?.id!==entry.token)) throw new LabError("Conflict");
  if (!entry.token) guard(a,stamp(a));
  else if (game.combat && pending(game.combat)) throw new LabError("Pending");
  return a;
}
function effectNames(entry:Expiry) {
  const names=entry.expired.map(title);
  if (entry.ward) names.push(text(timedSpells.find(s=>s.id==="death-ward")!).name);
  return names.join(", ");
}
export async function plan(from:number,to:number,selection:Selection) {
  checkGM();
  if (!Number.isFinite(from) || !Number.isSafeInteger(to) || to<0 || to>1e12 || to===from) throw new LabError("InvalidNumber");
  if (to<from) selection={effects:false,summons:false,craft:false,rest:[]};
  if (new Set(selection.rest).size!==selection.rest.length) throw new LabError("Invalid");
  const {ready:batches,blocked:protectedBatches}=selection.summons || selection.effects?
    await timedBatches(to,-Infinity,selection):{ready:[],blocked:0};
  const effects=selection.effects?dueEffects(to):[];
  for (const e of effects) effectActor(e);
  const due=selection.summons?expiringSummons(to):[];
  const summons=due.filter(eligible);
  const blocked=due.length-summons.length+protectedBatches;
  const selected=selection.rest.map(id=>{
    const a=game.actors.get(id);
    if (!a || a.isToken || a.type!=="character" || !a.system.build && (!a.isOwner || !manualRestActor(a))) throw new LabError("Invalid");
    return a;
  });
  for (const a of selected.filter(manualRestActor)) {
    requireDirector();
    requireManualHD(a);
    if (occupied(a)) throw new LabError("Blocked");
  }
  requireSafeParty(selected.filter(a=>a.system.survival && (a.system.lastRest===null || to-a.system.lastRest>=86400)),to);
  const rests=selected.map<RestPlan>(a=>{
    const id=a.id;
    const s=a.system;
    const tooSoon=s.lastRest!=null && to-s.lastRest<86400;
    if (!tooSoon && !selection.effects) requireSettledAbilities(a,to);
    const spent=Object.values(savedDaily(a).slots).reduce((sum,r)=>sum+(r.spent?.length??0),0);
    if (!s.build) {
      const base={id,name:a.name,tooSoon,before:s.hp.value,stamp:stamp(a),spent};
      if (tooSoon) return {...base,natural:s.hp.value,hp:s.hp.value};
      const before=image(a,true),after=restedImage(a,before,to,false,selection.effects);
      if (effects.some(e=>!e.token && e.actor===id && e.ward)) after.vitals.survival.ward=null;
      return {...base,natural:after.vitals.hp,hp:after.vitals.hp,manual:{before,after}};
    }
    const due=!tooSoon && s.survival && effects.find(e=>!e.token && e.actor===id && e.expired.some(timerAbilityBonus));
    const entries=due?timers(a).filter(t=>t.end>to):undefined;
    const result=entries && restAfterExpiry(a,entries,false);
    if (result && due && due.ward) result.after.survival.ward=null;
    const natural=result?.natural??(tooSoon?s.hp.value:dailyReset(to,s.lastRest,s.hp.value,character(a),s.spellSlots,s.extensions,drainedLevels(a)).hp);
    const hp=result?.after.hp??(tooSoon || !s.survival?natural:restVitals(a,natural).hp);
    return {id,name:a.name,tooSoon,natural,hp,before:s.hp.value,stamp:stamp(a),entries,after:result?.after,spent};
  });
  if (selection.craft && !game.settings.get(scope,"crafting")) throw new LabError("Blocked");
  if (!selection.craft && rests.some(r=>!r.tooSoon)) await ensureSettled();
  const log=selection.craft?await ledger():[];
  if (interrupted(log)) throw new LabError("Pending");
  const queue=jobs(log);
  const work=workPlan(from,to,queue);
  if (work.reduce((n,w)=>n+w.days.length,0)>100) throw new LabError("InvalidNumber");
  const writing=[...rests.filter(r=>!r.tooSoon).map(r=>r.id),
    ...work.filter(w=>w.days.length).map(w=>w.actor)];
  for (const id of new Set(writing)) {
    const a=game.actors.get(id);
    if (!a) throw new LabError("Conflict");
    guard(a,stamp(a));
  }
  const last=log.filter(e=>e.phase!=="undone").at(-1);
  return {from,to,selection,effects,summons,batches,blocked,rests,work,revision:[log.length,last?.id,last?.phase]};
}
type Plan=Awaited<ReturnType<typeof plan>>;
function describe(p:Plan) {
  const names=p.summons.map(s=>game.scenes.get(s.scene)?.tokens.get(s.token)?.name);
  return [`${p.from}s → ${p.to}s`,p.to<p.from?t("rewind"):t("independent"),
    ...(["effects","summons","craft"] as const).map(k=>`${p.selection[k]?"✓":"—"} ${t(k)}`),
    ...p.effects.map(e=>`${e.name}: ${effectNames(e)}`),
    ...(names.length?[`${t("summons")}: ${names.join(", ")}`]:[]),
    ...p.batches.map(b=>b.template?`${t("summons")}: ${game.actors.get(b.template)?.name??b.id} × ${b.tokens.length}`:
      `${t("effects")}: ${game.actors.get(b.actor)?.name??b.id} · ${game.actors.get(b.actor)?.system.activePolymorph?.name??"—"}`),
    ...(p.blocked?[`${t("protected")}: ${p.blocked}`]:[]),
    ...p.work.map(w=>`${game.actors.get(w.actor)?.name} · ${w.name}: +${w.days.length*8}h${w.stop?` · ${t(w.stop)}`:""}`),
    ...p.rests.map(r=>`${t("rest")} · ${r.name}: ${r.tooSoon?t("early"):`HP ${r.before} → ${r.hp}, ${t("slots")} ${r.spent}`}`)
  ].join("\n");
}
async function expireEffects(items:Plan["effects"]) {
  for (const e of items) {
    const a=effectActor(e);
    const live=timers(a);
    if (e.expired.some(r=>r.end>game.time.worldTime || !live.some(v=>equal(v,r)))) throw new LabError("Conflict");
    const entries=live.filter(r=>!e.expired.some(v=>v.id===r.id));
    if (e.ward && (e.ward.end>game.time.worldTime || !equal(a.system.survival.ward,e.ward))) throw new LabError("Conflict");
    const update=e.expired.length?timerUpdate(a,entries):undefined;
    const patch={...update?.patch,...(e.ward && {"system.survival.ward":null})};
    const saved=a.isToken && a.token?await writeHealth(a.token,a,patch):await a.update(patch);
    const current=effectActor(e);
    if (!saved || !equal(timers(current),entries) || update && !update.verified(current) ||
        e.ward && current.system.survival.ward!==null) throw new LabError("Uncertain");
  }
}
export async function advance(p:Plan) {
  await turnWrite(async()=>{
    checkGM();
    if (!equal(p,await plan(p.from,p.to,p.selection)) || game.time.worldTime!==p.from) throw new LabError("Conflict");
    const previous=history().slice(-49);
    const note=`${new Date().toISOString()} · ${describe(p)}`;
    const audit=(stage:string)=>localStorage.setItem(auditKey(),JSON.stringify([...previous,`${note}\n${stage}`]));
    const finishAudit=(stage:string)=>{
      try {audit(stage);}
      catch (error) {
        console.error("Reborn | Clock audit",error);
        ui.notifications.error(t("auditError"));
      }
    };
    const verify=()=>{
      checkGM();
      if (game.time.worldTime!==p.to) throw new LabError("Conflict");
    };
    audit(t("pending"));
    let count=0;
    try {
      await game.time.advance(p.to-p.from,{rebornClock:true});
      verify();
      elapsed(p.to-p.from);
      const manual=p.rests.flatMap(r=>r.manual?[{...r,...r.manual}]:[]);
      if (manual.length) {
        await commitInTurn("depth",undefined,()=>{
          const targets=manual.map(r=>{
            const a=game.actors.get(r.id);
            if (!a) throw new LabError("Conflict");
            guard(a,r.stamp);
            return a;
          });
          return {summary:manual.map(r=>`${r.name} · HP ${r.before.vitals.hp} → ${r.hp}`).join("\n"),
            steps:manual.map(r=>({kind:"care" as const,actor:r.id,before:r.before,after:r.after})),
            validateStep:()=>{
              verify();
              if (targets.some(a=>!a.isOwner || game.actors.get(a.id)!==a || !manualRestActor(a) || occupied(a)))
                throw new LabError("Conflict");
            }};
        });
        for (const r of manual) rested(game.actors.get(r.id)!);
        count+=manual.length;verify();
      }
      for (const r of p.rests) {
        if (r.tooSoon || r.manual) continue;
        const a=game.actors.get(r.id);
        if (!a) throw new LabError("Conflict");
        guard(a,r.stamp);
        const patch=restPatch(a,p.to,r.natural,r.after);
        if (r.entries) patch["system.timed.entries"]=r.entries;
        if (!await a.update({...patch,...invalidateHealth}) || !restored(a,p.to,r.hp) ||
            r.entries && !equal(timers(a),r.entries) || r.after && !equal(a.system.survival,r.after.survival))
          throw new LabError("Uncertain");
        rested(a);
        count++;verify();
      }
      for (const e of p.effects) {
        if (!e.token && p.rests.some(r=>r.id===e.actor && (r.entries || r.manual))) continue;
        await expireEffects([e]);count++;verify();
      }
      for (const s of p.summons) {await expireSeconds([s]);count++;verify();}
      if (p.batches.length) {await settleBatches(p.batches);count+=p.batches.length;verify();}
      for (const w of p.work) for (const day of w.days) {
        await commitInTurn("craft",undefined,log=>{
          verify();
          const job=jobs(log).find(j=>j.id===w.id);
          const a=game.actors.get(w.actor);
          if (!job || !a || job.actor!==w.actor) throw new LabError("Conflict");
          guard(a,stamp(a));
          return progress(a,job,log,"work",8,undefined,day);
        });
        count++;verify();
      }
      finishAudit(`${t("done")} · ${count}`);
    } catch (error) {
      finishAudit(`${t("interrupted")} · ${count} · ${game.time.worldTime}s`);
      ui.notifications.error(t("interrupted"));
      throw error;
    }
  });
}
let scheduled:ReturnType<typeof setTimeout>|undefined;
const intervals:{from:number;to:number;attempt?:number}[]=[];
let generation=0;
let draining=false;
async function settleWindow(window:typeof intervals[number]) {
  const {from,to}=window;
  const current=()=>window.to===to && game.time.worldTime>=to;
  const done:string[]=[];
  let failed=false;
  async function attempt(write:()=>Promise<void>,label:string) {
    if (!current()) return;
    try {await write();done.push(label);}
    catch (error) {failed=true;report(error);}
  }
  let ready:Awaited<ReturnType<typeof timedBatches>>["ready"]=[];
  try {({ready}=await timedBatches(to,from,{effects:true,summons:true}));}
  catch (error) {failed=true;report(error);}
  for (const e of dueEffects(to,from))
    await attempt(()=>expireEffects([e]),`${e.name}: ${effectNames(e)}`);
  for (const s of expiringSummons(to)) {
    if (s.expiry.mode==="seconds" && s.expiry.time>from && eligible(s))
      await attempt(()=>expireSeconds([s]),`${t("summons")}: ${s.token}`);
  }
  for (const b of ready)
    await attempt(()=>settleBatches([b]),`${t(b.template?"summons":"effects")}: ${b.id}`);
  if (done.length) {
    try {localStorage.setItem(auditKey(),JSON.stringify([...history().slice(-49),
      `${new Date().toISOString()} · ${to}s · ${done.join("; ")}`]));}
    catch (error) {report(error);}
  }
  return !failed;
}
async function drainClock() {
  scheduled=undefined;
  if (draining || !intervals.length || !designated() || !game.ready || !game.socket.connected) return;
  let acquired=false;
  try {
    await turnWrite(async()=>{
      acquired=draining=true;
      // Freeze the work list, not the clock. A rewind may remove or replace
      // any entry while a document write is awaiting acknowledgement.
      const batch=intervals.filter(w=>w.attempt!==generation).slice(0,8);
      for (const window of batch) {
        if (!intervals.includes(window)) continue;
        window.attempt=generation;
        window.to=Math.min(window.to,game.time.worldTime);
        const to=window.to;
        const settled=to<=window.from || await settleWindow(window);
        const i=intervals.indexOf(window);
        if (i<0 || window.to!==to) continue;
        intervals.splice(i,1);
        // A stream of new ticks cannot let the same failed windows monopolize the next batch.
        if (!settled) intervals.push(window);
      }
    });
  } catch(error) {
    if (!acquired && error instanceof LabError && error.code==="Conflict") scheduled=setTimeout(drainClock,100);
    else report(error);
  } finally {
    draining=false;
    if (acquired && intervals.some(w=>w.attempt!==generation)) scheduled=setTimeout(drainClock,1);
  }
}
export function tick(time:number,delta:number,options?:{rebornClock?:boolean}) {
  if (!designated() || !game.ready || !game.socket.connected) return;
  if (!Number.isFinite(time) || time<0 || !Number.isFinite(delta)) return;
  // Do not merge into an in-flight window or bridge a panel/camp jump.
  if (delta<0) {
    for (let i=intervals.length-1;i>=0;i--) {
      const w=intervals[i];
      if (w.to<=time) continue;
      w.to=time;
      if (w.from>=time) intervals.splice(i,1);
      else intervals[i]={from:w.from,to:time,...(w.attempt!==undefined && {attempt:-1})};
    }
  } else if (!options?.rebornClock && delta>0) {
    generation++;
    const last=intervals.at(-1);
    if (last?.to===time-delta && last.attempt===undefined) last.to=time;
    else intervals.push({from:time-delta,to:time});
  }
  if (!draining && intervals.length && scheduled===undefined) scheduled=setTimeout(drainClock,80);
}
async function strictPanel() {
  requireDirector();
  if (timeMode()!=="strict") throw new LabError("Blocked");
  const from=game.time.worldTime;
  const targets=actors().filter(a=>a.type==="character" && (a.system.build || a.isOwner && manualRestActor(a)));
  const data=await input(`${t("title")} · ${from}s`,
    `<label>${t("title")}<select name="jump">${jumps.map((n,i)=>option(String(n),t(`jump${i}`))).join("")}${option("set",t("set"))}
      ${option("undoManualRest",`${undoManualRestLabel()} · ${game.i18n.lang==="cn"?"不回拨时钟":"Clock unchanged"}`)}</select></label>
     <label>${t("absolute")}<input name="absolute" type="number" min="0" step="1"></label>
     <fieldset><legend>${t("independent")}</legend>${check("effects",t("effects"))}${check("summons",t("summons"))}
     ${check("craft",t("craft"))}${check("rest",t("rest"))}</fieldset>
     <details><summary>${t("party")}</summary>${targets.map(a=>{
       const dead=healthState(a)==="dead";
       const unverified=manualRestActor(a) && manualHD(a.system)===null;
       return check(`a${a.id}`,dead?`${a.name} · ${lifeLabel("dead")}`:unverified?`${a.name} · ${verifyHDLabel()}`:a.name,dead || unverified);
     }).join("")}</details>
     <details><summary>${t("audit")}</summary>${history().reverse().map(v=>`<p>${esc(v)}</p>`).join("")}</details>`,t("preview"));
  if (!data) return;
  requireDirector();
  if (timeMode()!=="strict") throw new LabError("Conflict");
  if (data.jump==="undoManualRest") return undoManualRest();
  const delta=jumps.find(n=>String(n)===data.jump);
  const to=delta?Math.floor(from)+delta:data.jump==="set" && data.absolute!=="" && data.absolute!=null?Number(data.absolute):NaN;
  const rest=data.rest===true?targets.filter(a=>data[`a${a.id}`]===true).map(a=>a.id):[];
  if (data.rest && !rest.length && to>=from) throw new LabError("Invalid");
  const p=await plan(from,to,{effects:data.effects===true,summons:data.summons===true,craft:data.craft===true,rest});
  if (!await confirm(t("preview"),describe(p))) return;
  requireDirector();
  if (timeMode()!=="strict") throw new LabError("Conflict");
  await advance(p);
  const held=p.work.filter(w=>w.stop);
  if (held.length) ui.notifications.warn(`${t("hold")} · ${esc(held.map(w=>w.name).join(", "))}`);
  else ui.notifications.info(t("done"));
}
export function initClock() {
  const panel=initTimeControls(strictPanel);
  Hooks.on("preUpdateActor",invalidateStableGuard);
  Hooks.on("renderActorDirectory",(_,html)=>{
    html.querySelector("[data-reborn=clock]")?.remove();
    if (designated() && fullGM()) button(html.querySelector(".directory-header")??html,"clock",panel);
  });
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !a.isOwner || a.isToken || root.querySelector("[data-reborn=timer]")) return;
    if (designated()) button(root,"timer",()=>timerMenu(a));
    for (const r of visibleTimers(a)) {
      const item=html.ownerDocument.createElement("small");
      item.textContent=`${title(r)} · CL ${r.level} · ${timerLabel(r,"s")}`;
      root.append(item);
    }
  });
  Hooks.on("updateWorldTime",tick);
}
