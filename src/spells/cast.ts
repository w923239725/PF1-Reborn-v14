import { battleSignal, localDice } from "../lifecycle";
import { canCastInForm, eligibleOrigin, enabled as workbenchEnabled, family } from "../forms/catalog";
import { workbench } from "../forms";
import { cardMode } from "../chronicle/record";
import { liveInput } from "../flow";
import { evidence, levelOf, regionContains, requireLine, spatialLabel } from "../lab/space";
import type { Flow } from "../flow";
import { character, cn, label as heroLabel } from "../character/actor";
import { skills } from "../character/skills";
import { familiarSkills } from "../character/companion";
import { skillLabel, skillLabels, visibleRanks } from "../content/view";
import { casting } from "../character/daily";
import { checkGM } from "../lab/authority";
import { costFor, finish, signature, start } from "../lab/battle";
import { careChange, change } from "../lab/battle-ledger";
import { abilities } from "../character/keys";
import { timers } from "../time/effects";
import { concentration, focusForm, resolveFocus } from "../depth/concentration";
import { applyHealing, levelPenalty, restore, snapshot, warded } from "../depth/rules";
import { healingCap, healthState, lifeLabel, syncCon } from "../depth/health";
import { injuredCL, wounds } from "../depth/wounds";
import { energyPacket, penetrationBonus } from "../defense/guards";
import { authorityDie, effectAttack, intercept, spendFirst } from "../defense/resolution";
import { obscurity, smiteDefense } from "../defense/state";
import { disabled, effects, flatFooted, participants, pending, statuses } from "../lab/battle-state";
import type { Event, Participant } from "../lab/battle-state";
import { LabError, remaining } from "../lab/settlement";
import { requireTurn, turnText, turnWrite } from "../lab/turn";
import type { ActiveTurn } from "../lab/turn";
import { conditions, penalty } from "../rules/encounter";
import { after, dueSwift } from "../lab/clock";
import { grapple, stance, unseen, veil } from "../lab/relations";
import { metaAvailable, metaChoices, planSpell, sameMeta, variableTotal } from "./metamagic";
import type { Meta } from "./meta-contract";
import type { Book } from "./schema";
import { energyTypes } from "../rules/mitigation";
import { available, slotKey } from "./books";
import { allSpells, byId, liveSpells } from "./catalog";
import { confirm, esc, input, text, tr } from "./display";
import { bonuses, liveGrants, pool, pools, saveBonus } from "./effects";
import type { MagicCast } from "./effects";
import { afterTemporary, consume } from "../rules/pools";
import type { Use } from "../rules/pools";
import { assistedFormula, resolveSpell, scale, stacked, type Bonus } from "./engine";
import { defenseModifier, touchModifier } from "./profile";
import { rounds, supportsInnate } from "./schema";
import type { SpellDefinition } from "./schema";
import type { Stat } from "./schema";
import { deviceAction, type Device } from "./consumable";
import { cardStamp, mode as resolution } from "../lab/cards";
import { submitEffects, type TargetRoll } from "../lab/outcomes";
import { charge } from "../lab/capacity";
import { branchGrant, technique, type Technique } from "../rules/technique";
import { drainedLevels, stature } from "../character/stature";

const label = (p: Participant) => `${p.token.name} · ${p.token.id.slice(-4)}`;
const battle = (key: string) => game.i18n.localize(`Reborn.Battle.${key}`);
async function roll(formula="1d20") {
  const result=await new foundry.dice.Roll(formula).evaluate({allowInteractive:false});
  localDice(result);
  return result.total;
}
const field = (key: string, n: number, max: number, min = 0) =>
  `<input type="number" name="${key}" min="${min}" max="${max}" value="${n}" required>`;
function number(value: unknown, max: number, min = 0) {
  const n = Number(value);
  if (value === "" || value == null || !Number.isSafeInteger(n) || n < min || n > max) throw new LabError("InvalidNumber");
  return n;
}

interface Selection {
  focusResult?:Awaited<ReturnType<typeof resolveFocus>>;
  requireApproval?:boolean;
  innate?:foundry.documents.Item;
  source:Participant;spell:SpellDefinition;book:Book;level:number;left:number;
  device?:Device;qualification?:string;meta?:Meta[];
}
function options(turn: ActiveTurn,onlySpell?:string,ownOnly=false):Selection[] {
  const candidates=new Set(liveSpells());
  const pool=onlySpell?allSpells.filter(s=>s.id===onlySpell):allSpells;
  return participants(turn.combat).filter(p=>(!ownOnly || p.id===turn.combat.combatant?.id) && canCastInForm(p.actor)).flatMap(source => pool.flatMap(spell => {
    if (onlySpell && source.actor!==turn.actor) return [];
    if (source.id !== turn.combat.combatant?.id && spell.rule.action !== "immediate") return [];
    return spell.bindings.flatMap(({book,level}) => {
      const books=source.actor.system.spellSlots;
      const row = books[slotKey(book,level)];
      if (!candidates.has(spell) && !row?.known?.includes(spell.id) && !row?.prepared.includes(spell.id) &&
          row?.special!==spell.id) return [];
      const left = available(row,book,spell);
      const entries:Selection[]=left>0?[{source,spell,book,level,left}]:[];
      if (spell.rule.kind==="auto" && source.id===turn.combat.combatant?.id && Object.keys(books).some(k=>k.startsWith(`${book}-`) && Number(k.split("-")[1])>level)) {
        for (const meta of metaChoices(books,book,spell)) {
          entries.push({source,spell,book,level,meta,left:metaAvailable(books,book,spell,meta)});
        }
      }
      return entries;
    });
  }));
}

type SpellIntent=Extract<import("../lab/intents").Declaration,{kind:"spell"}>;
function circle(s:Selection) {
  return s.meta?planSpell(s.spell,s.book,1,s.meta).level:s.level;
}
export function spellChoices(turn:ActiveTurn) {
  return options(turn,undefined,true).map(s=>({
    choice:{kind:"spell" as const,spell:s.spell.id,book:s.book,level:circle(s),meta:s.meta},
    label:`${tr(s.book)} ${circle(s)} · ${text(s.spell).name}${variant(s)}`
  }));
}
export async function castRequested(turn:ActiveTurn,choice:SpellIntent,targets:Participant[],approval:boolean) {
  checkGM();
  const selection=options(turn,choice.spell,true).find(s=>s.book===choice.book && sameMeta(s.meta,choice.meta) &&
    circle(s)===choice.level && s.left>0);
  if (!selection) throw new LabError("NoSlots");
  const {source,spell,level}=selection,r=spell.rule;
  if (!resolution() || !(r.kind==="auto" || r.kind==="assist" && r.onFailedSave) ||
      r.action==="manual" || r.action==="immediate" || family(spell.id) ||
      r.kind==="auto" && (r.body || r.chooseEnergy) || veil(turn.combat,source.id)) throw new LabError("Manual");
  const stats=spellStats(selection),focus=concentration(turn.combat,source,level);
  const expected=signature(turn);
  const data:Record<string,unknown>={...stats};
  if (focus.held || focus.damage || focus.threatened || source.token.parent.tokenVision && !source.token.object?.vision?.active) {
    const ruling=await input(text(spell).name,focusForm(turn.combat,source,choice.book,level));
    if (!ruling) return;
    Object.assign(data,ruling);
    approval=true;
  }
  for (const p of targets) {
    data[`t${p.id}`]=true;
    data[`a${p.id}`]=p.id===source.id || p.token.disposition*source.token.disposition===1;
    if (r.kind==="auto" && r.missiles && r.dice) {
      if (targets.length!==1) throw new LabError("Manual");
      data[`m${p.id}`]=scale(r.dice.count,stats.cl);
    }
  }
  const check=()=>{
    turn.intent?.verify();
    if (expected!==signature(requireTurn(turn.stamp)) || disabled(turn.combat,source)) throw new LabError("StaleTurn");
  };
  check();
  const focusResult=data.focusMode?await resolveFocus(turn.combat,source,level,stats.cl,data):undefined;
  if (focusResult==="cancel") return;
  return turnWrite(async()=>{
    check();
    await resolve(turn,{...selection,focusResult,requireApproval:approval},data,expected);
  });
}

function variant(s:Selection) {
  if (!s.meta) return "";
  const plan=planSpell(s.spell,s.book,1,s.meta);
  return ` · ${plan.meta.map(tr).join(" + ")} · ${plan.base} → ${plan.level} · ${turnText(plan.action)}`;
}

export function spellStats({source,book,level,device}: Pick<Selection,"source"|"book"|"level"|"device">) {
  if (device) return {cl:device.use.cl,dc:device.use.dc};
  const drain=warded(source.actor)?0:drainedLevels(source.actor);
  const formal = source.actor.system.build && casting(character(source.actor),book,level,drain);
  const cl=formal?.cl??injuredCL(source.actor.system.battle.level-levelPenalty(source.actor)-drain,wounds(source.actor).penalty);
  return {cl,dc:formal?.dc??source.actor.system.battle.dc};
}

function fastSelfCast({spell}: Selection) {
  const r = spell.rule;
  return r.kind === "auto" && r.target === "self" && (!r.action || r.action === "standard" || r.action === "swift") &&
    !r.save && !r.sr && !r.touch && !r.dice && !r.successDice && !r.missiles && !r.healing && !r.damage &&
    !r.region && !r.chooseEnergy && !r.undead && !r.cleanse && !r.counter &&
    !r.modifiers?.some(m => m.filter === "ally" || m.filter === "enemy") &&
    r.duration !== "manual" && r.duration !== "concentration";
}

function targetsForm(turn: ActiveTurn, selection: Selection) {
  const {source,spell,book,level} = selection;
  const r = spell.rule;
  const {cl,dc} = spellStats(selection);
  const self = ["mirror-image","see-invisibility"].includes(spell.id) || selection.device?.use.kind==="potion" || r.kind === "auto" && r.target === "self";
  const region = !self && (r.kind === "auto" ? r.region : r.kind === "assist" && (r.aid === "region" || r.radius));
  const area = region ? [...source.token.parent.regions].filter(a => !a.hidden).map(a =>
    `<option value="${a.id}">${esc(a.name)} · ${a.tokens.size}</option>`).join("") : "";
  const recovery=["lesser-restoration","restoration","death-ward"].includes(spell.id);
  const targets = participants(turn.combat).map(p => {
    const blocked=(recovery || r.kind==="auto" && r.healing && !(r.undead && p.actor.system.magic.undead)) &&
      healthState(p.actor)==="dead";
    if (blocked) return `<label><input type="checkbox" name="t${p.id}" disabled>${esc(label(p))} · ${lifeLabel("dead")}</label>`;
    const checked = [...game.user.targets].some(t => t.document === p.token);
    const friendly = p.id === source.id || source.token.disposition * p.token.disposition === 1;
    return `<label><input type="checkbox" name="t${p.id}" ${checked ? "checked" : ""}>${esc(label(p))}
      ${p===source || p.id===source.id?"":`<small>${esc(spatialLabel(source.token,p.token))}</small>`}
      ${r.kind === "auto" && r.modifiers?.some(m => m.filter === "ally") ?
        `<input type="checkbox" name="a${p.id}" ${friendly ? "checked" : ""}>${tr("ally")}` : ""}
      ${r.kind === "auto" && r.missiles ? field(`m${p.id}`,1,5,1) : ""}</label>`;
  }).join("");
  const action=selection.device?deviceAction(selection.device):selection.meta?planSpell(spell,selection.book,cl,selection.meta).action:r.action??"standard";
  return `<strong>${tr(spell.tier)} · ${action==="manual"?tr("manualAction"):turnText(action)}</strong>
    ${r.kind==="assist"?`<p data-assisted-scope>${cn()?"已代算":"Calculated"}: CL ${cl} · DC ${dc} · ${esc(r.save??r.aid)}${r.sr?" · SR":""}
      <br>${cn()?"将写入：确认后的动作、法术位或次数":"Writes on resolution: action, slot or charge"}${r.onFailedSave?` · ${esc(r.onFailedSave)}`:""}
      <br>${cn()?"需手动：核实目标、选择与未列明效果":"Manual: verify targets, choices and unlisted effects"}</p>`:""}
    ${r.kind==="auto" && r.body?`<label><input type="checkbox" name="room" required>${cn()?"已核对人形目标、空间与一轮施法完成时点":"Humanoid, room and one-round casting completion verified"}</label>
      <label><input type="checkbox" name="willing">${cn()?"自愿放弃豁免（法抗另算）":"Voluntarily waive save (SR still applies)"}</label>`:""}
    <p>${esc(text(spell).summary)}</p>${selection.device?`<strong>CL ${cl} · DC ${dc}</strong>`:
    `<label>CL ${field("cl",cl,20,1)} DC ${field("dc",dc,100,1)}</label>`}
    ${esc(variant(selection))}
    ${selection.device?"":focusForm(turn.combat,source,book,level)}
    ${recovery?`<label>${cn()?"GM 核实目标、施法时间与材料后应用":"GM verified target, casting time and components"}
      <select name="recovery"><option value="">${cn()?"仅记录":"Record only"}</option>
      ${spell.id==="death-ward"?`<option value="ward">${cn()?"防死结界":"Death ward"}</option>`:
        abilities.map(k=>`<option value="${k}">${k.toUpperCase()}</option>`).join("")}
      ${spell.id==="restoration"?`<option value="permanent">${cn()?"永久负向等级 −1":"Remove one permanent level"}</option>`:""}</select></label>`:""}
    ${veil(turn.combat,source.id)==="invisible"?`<label>${tr("hostile")}<select name="hostile" required>
      <option value="">—</option><option value="yes">${tr("breakVeil")}</option><option value="no">${tr("safeSpell")}</option></select></label>`:""}
    ${r.kind === "auto" && r.chooseEnergy ? `<select name="energy">${energyTypes.map(e => `<option value="${e}">${game.i18n.localize(`Reborn.Attack.Type.${e}`)}</option>`).join("")}</select>` : ""}
    ${area ? `<label>${tr(r.kind === "auto" ? "aura" : "area")}<select name="region"><option value="">—</option>${area}</select></label>` : ""}
    ${self ? esc(label(source)) : `<p>${tr("targets")}</p>${targets}`}`;
}

async function dice(s: SpellDefinition, cl: number,meta:Meta[]=[]) {
  const r = s.rule;
  if (r.kind === "assist" && r.roll) {
    const formula=assistedFormula(r.roll,cl);
    if (!/^\d+d\d+(?: \+ \d+)*$/.test(formula)) throw new LabError("InvalidRoll");
    return { formula, amount: await roll(formula), partial:0 };
  }
  if (r.kind !== "auto" || !r.dice || r.missiles) return { formula:"",amount:0,partial:0 };
  const n=scale(r.dice.count,cl),bonus=scale(r.dice.bonus??0,cl);
  const formula = `${n}d${r.dice.faces} + ${bonus}`;
  const maximum=n*r.dice.faces+bonus;
  if (meta.includes("maximize") && !meta.includes("empower")) return {formula,amount:maximum,partial:0,maximum};
  const partial = r.successDice ? await roll(`${scale(r.successDice.count,cl)}d${r.successDice.faces}`) : 0;
  return {formula, amount:await roll(formula), partial,maximum};
}

async function resolve(turn: ActiveTurn, selection: Selection, data: Record<string,unknown>, expected: string,
                       singleStep = false,reviewItem?:()=>void) {
  const c = turn.combat;
  const {source,spell,book,level} = selection;
  const r = spell.rule;
  const device=selection.device;
  if (r.kind==="auto" && r.body && data.room!==true) throw new LabError("Manual");
  const innate=selection.innate;
  if (!innate && !device && !canCastInForm(source.actor)) throw new LabError("Blocked");
  const linked=innate && technique.parse(innate.system.technique);
  const automated=!device && !!resolution() && (r.kind==="auto" || r.kind==="assist" && !!r.onFailedSave);
  const cl = number(device?.use.cl??data.cl,20,1);
  const dc = number(device?.use.dc??data.dc,100,1);
  const plan=selection.meta?planSpell(spell,book,cl,selection.meta):undefined;
  if (grapple(c,source.id) && !data.focusMode && data.concentration!==true && !device) throw new LabError("Manual");
  const hidden=veil(c,source.id);
  if (hidden==="invisible" && !["yes","no"].includes(String(data.hostile))) throw new LabError("Manual");
  const region = data.region ? source.token.parent.regions.get(String(data.region)) : undefined;
  if (data.region && (!region || region.hidden)) throw new LabError("Conflict");
  const roster = participants(c);
  const checked = roster.filter(p => data[`t${p.id}`] === true);
  const targets = ["mirror-image","see-invisibility"].includes(spell.id) || device?.use.kind==="potion" || r.kind === "auto" && r.target === "self" ? [source] :
    region ? roster.filter(p => regionContains(region,p.token) &&
      ["clear","cover"].includes(evidence(source.token,p.token).kind) &&
      (r.kind === "assist" || !checked.length || checked.includes(p))) : checked;
  if (region && r.kind === "auto" && checked.some(p => !targets.includes(p))) throw new LabError("Manual");
  if (!targets.length && r.kind !== "auto" && !region && !automated) targets.push(source);
  if (!targets.length || new Set(targets.map(p => p.actor.uuid)).size !== targets.length ||
      (r.kind === "auto" && r.target === "one" || ["true-seeing","blur","displacement"].includes(spell.id)) && targets.length !== 1)
    throw new LabError("Manual");
  if (data.recovery && (targets.length!==1 || !checked.length)) throw new LabError("Manual");
  if (targets.some(p=>(data.recovery || r.kind==="auto" && r.healing && !(r.undead && p.actor.system.magic.undead)) &&
      healthState(p.actor)==="dead")) throw new LabError("Blocked");
  const covered=new Set(targets.filter(p=>requireLine(source.token,p.token)==="cover").map(p=>p.id));
  const missiles = r.kind === "auto" && r.missiles && r.dice ? scale(r.dice.count,cl) : 0;
  if (missiles && targets.reduce((sum,p) => sum + number(data[`m${p.id}`],5,1),0) !== missiles) throw new LabError("Manual");
  const e = start(turn,source,targets,"cast");
  const stamp=automated?cardStamp(turn,source.id,targets.map(p=>p.id)):expected;
  if (innate) e.technique=charge(source.actor,innate);
  const duration = plan?.duration??rounds(r.duration,cl);
  const magic: MagicCast = {
    spell:spell.id, owner:source.actor.uuid, debit:innate?null:{id:e.id,book,level:plan?.level??level,spell:spell.id,
      ...(plan && {meta:plan.meta})}, grants:[],
    ...(device && {item:device.use})
  };
  if (region && r.kind === "auto" && r.region) {
    magic.region=region.id;
    const level=levelOf(source.token);
    if (!level) throw new LabError("Manual");
    magic.plane={level,elevation:source.token.elevation};
  }
  if (duration) magic.end = after(c,duration);
  e.magic = magic;
  const invisibility=spell.id==="invisibility" || spell.id==="greater-invisibility";
  if (hidden || invisibility || targets.some(p=>veil(c,p.id))) e.private=true;
  if (hidden==="invisible" && data.hostile==="yes") e.reveal=true;
  const action = device?deviceAction(device):innate?.system.technique?.action??plan?.action??r.action ?? "standard";
  if (action === "immediate" && flatFooted(c,source)) throw new LabError("NoReaction");
  const cost = action === "manual" ? undefined : costFor(turn,source,e,action,
    action === "immediate" ? dueSwift(c,source.id) : c.round);
  if (!device && !innate && data.focusMode) {
    const focus=selection.focusResult??await resolveFocus(c,source,level,cl,data);
    if (focus==="cancel") return;
    if (focus==="lost") {
      e.private=true;e.concentrationLost=true;e.targets=[];e.summary=cn()?"专注失败 · 法术流失":"Failed concentration · spell lost";
      delete e.reveal;
      await finish(turn,expected,e,cost);
      return;
    }
    if (focus==="defensive") e.defensive=true;
  }
  if (!singleStep) battleSignal(c,e,"actionDeclared");
  const shared = await dice(spell,cl,plan?.meta);
  if (spell.id==="mirror-image") {
    if (!duration || !Number.isInteger(shared.amount) || shared.amount<1 || shared.amount>4) throw new LabError("InvalidRoll");
    e.images={owner:source.actor.uuid,count:Math.min(8,shared.amount+Math.floor(cl/3)),end:after(c,duration)};
  }
  const checks = r.kind === "auto" || r.kind === "assist" ? r : null;
  const pierce=device?0:penetrationBonus(source.actor);
  const rows = [];
  for (const p of targets) {
    const actor = p.actor.system;
    const hostile = r.kind === "auto" && r.undead && actor.magic.undead;
    const save = checks?.save && !(r.kind === "auto" && (r.healing && !hostile || r.body && data.willing===true)) ? checks.save : undefined;
    const attack = r.kind === "auto" && (r.touch || (hostile && r.target==="one"));
    const sr = p.id!==source.id && (hostile || checks?.sr) && actor.battle.sr > 0;
    const n = missiles ? number(data[`m${p.id}`],5,1) : 0;
    const mod = save ? actor.battle[save] : null;
    if ((r.kind === "auto" || automated) && save && mod === null) throw new LabError("MissingSave");
    if (attack && actor.defenses.touch === null) throw new LabError("MissingDefense");
    const list = bonuses(c,p);
    const chance=attack?obscurity(c,source,p,statuses(c,source.id).has("blind")).conceal:0;
    rows.push({ p, save, chance, miss:chance?await authorityDie(100):0,mod: save && mod !== null ? mod + saveBonus(list,save) + penalty(statuses(c,p.id)) +
      (save==="ref" && covered.has(p.id)?2:0) - (save==="ref" && grapple(c,p.id)?2:0) : null,
      die:save ? await roll() : 0, sr:sr ? await authorityDie(20) : 0, attack:attack ? await roll() : 0,
      amount:n ? await roll(`${n}d4`) + n : 0, n });
  }
  if (shared.formula || rows.some(x => x.die || x.sr || x.attack || x.n)) battleSignal(c,e,"actionRolled");
  const title = innate?`${innate.name} · SLA · CL ${cl} · DC ${dc}`:`${text(spell).name} · ${tr(book)} ${level} · ${spell.tier}${variant(selection)}`;
  const review = shared.formula || rows.some(x => x.die || x.sr || x.attack || x.n) || r.kind === "assist";
  const edits:Record<string,unknown>|null = automated ? {amount:shared.amount,partial:shared.partial,
    ...Object.fromEntries(rows.flatMap(x=>Object.entries({die:x.die,sr:x.sr,attack:x.attack,miss:x.miss,amount:x.amount})
      .map(([k,v])=>[k+x.p.id,v])))} : review ? await input(title,
    `<p>${esc(text(spell).summary)}</p>` +
    (e.images?`<p>${cn()?"镜像":"Images"} · ${e.images.count} / 8</p>`:shared.formula ? `<label>${shared.formula} = ${shared.amount}${plan?.meta.includes("maximize") && !plan.meta.includes("empower")?
      tr("maximize"):field("amount",shared.amount,10000)}</label>` : "") +
    (invisibility?`<p>${tr("veilHint")}</p>`:"")+
    (shared.partial ? `<label>5d6 = ${shared.partial}${field("partial",shared.partial,30)}</label>` : "") +
    rows.map(({p,die,sr,attack,n,amount,save,mod,miss,chance}) =>
      `<strong>${esc(label(p))}</strong>` +
      (miss?`<p>${chance}% · d100 ${miss}</p>`:"")+
      (invisibility?`<label><input type="checkbox" name="veil${p.id}">${tr("applyVeil")}</label>`:"")+
      (attack ? `<label>${tr("touch")} ${attack}${field(`attack${p.id}`,attack,20,1)}</label>` : "") +
      (sr ? `<label>SR ${sr} + ${cl} + ${pierce} / ${p.actor.system.battle.sr}<input name="sr${p.id}" value="${sr}" readonly></label>` : "") +
      (save ? `<label>${battle(save)} ${die} + ${mod ?? "?"} / ${dc}${field(`die${p.id}`,die,20,1)}</label>` : "") +
      (n ? `<label>${n}d4 + ${n} = ${amount}${field(`amount${p.id}`,amount,10000)}</label>` : "") +
      (r.kind === "assist" && !e.images ? `<label>${tr("apply")}<select name="condition${p.id}"><option value="">—</option>
        ${conditions.map(k => `<option value="${k}">${battle(k)}</option>`).join("")}</select></label>
        <label>${battle("rounds")}${field(`time${p.id}`,duration || 1,999999,1)}</label>` : "")
    ).join("")) : {};
  if (!edits) return;
  const summary = [`${label(source)} · ${title}`,tr(spell.tier),text(spell).summary,
    `CL ${cl} · ${duration === null ? tr("manualTime") : `${duration} ${battle("rounds")}`}`];
  if (device) summary.unshift(`${action==="manual"?tr("manualAction"):turnText(action)} · ${device.name} · ${device.left} → ${device.left-1} · CL ${cl} · DC ${dc}`,
    selection.qualification??"");
  const fixed=plan?.meta.includes("maximize") && !plan.meta.includes("empower");
  const rolled=shared.formula?(fixed || e.images?shared.amount:number(edits.amount,10000)):0;
  if (e.images) summary.push(`${cn()?"镜像":"Images"} ${e.images.count} / 8`);
  const amount=plan?variableTotal(rolled,shared.maximum??0,plan.meta):rolled;
  if (plan) summary.push(`${variant(selection)} · DC ${dc} · ${tr("metaApproval")}`);
  if (hidden) summary.push(e.reveal?tr("breakVeil"):tr("safeSpell"));
  if (invisibility) {
    const subjects=targets.filter(p=>edits[`veil${p.id}`]===true).map(p=>p.id);
    if (subjects.length) e.veil={subjects,kind:spell.id==="invisibility"?"invisible":"greater",end:magic.end};
    summary.push(`${tr("applyVeil")}: ${subjects.length}`);
  }
  if (shared.formula) summary.push(`${shared.formula}: ${shared.amount}${rolled!==shared.amount && plan?` → ${rolled}`:""} → ${amount}`);
  const uses: Use[] = [];
  e.uses = uses;
  e.cancel = [];
  e.results = {};
  const preview = [];
  const rolls:TargetRoll[]=[];
  for (const row of rows) {
    const startUse=uses.length;
    const {p,save,mod} = row;
    const stats = p.actor.system;
    const id = p.id;
    const die = row.die ? number(edits[`die${id}`],20,1) : 1;
    const penetration=row.sr||1;
    const attackDie = row.attack ? number(edits[`attack${id}`],20,1) : 1;
    const notes = [label(p)];
    if (source.id!==p.id) notes.push(spatialLabel(source.token,p.token));
    if (row.n) notes.push(`${row.n}d4 + ${row.n}: ${row.amount} → ${edits[`amount${id}`]}`);
    if (shared.partial) notes.push(`5d6: ${shared.partial} → ${edits.partial}`);
    if (row.attack) notes.push(`${tr("touch")} ${row.attack}→${attackDie}`);
    const grants = liveGrants(c,id);
    const list = bonuses(c,p);
    const energy = r.kind === "auto" && r.chooseEnergy ? energyTypes.find(v => v === data.energy) :
      r.kind === "auto" ? energyTypes.find(v=>v===r.damage)??"fire" : "fire";
    if (!energy) throw new LabError("Invalid");
    const offense = bonuses(c,source,p);
    const bonus=row.attack?effectAttack(c,source,p,offense):undefined;
    if (bonus) notes.push(...bonus.notes);
    const denied=unseen(c,source.id,id);
    const losesDodge=denied || [...statuses(c,id)].some(k=>["stunned","blind","unconscious"].includes(k));
    const willing=r.kind==="auto" && r.body && data.willing===true;
    const max=r.kind==="auto" && r.healing && !(r.undead && stats.magic.undead)?healingCap(p.actor):stats.hp.max;
    const touch=stats.defenses.touch === null ? null : (denied?stats.defenses.flatTouch??stats.defenses.touch:stats.defenses.touch) +
        defenseModifier(list,p.actor,true,denied)+(covered.has(id)?4:0)+
        (losesDodge?0:stance(c,p).dodge)-(grapple(c,id)?2:0)+(row.attack?smiteDefense(c,source,p):0);
    const attack=row.attack ? touchModifier(source.actor,p.actor,offense,r.kind === "auto" && !!r.touch) + (bonus?.attack??0) +
        penalty(statuses(c,source.id))+(denied?2:0)-(grapple(c,source.id)?(r.kind==="auto" && r.touch?4:2):0) : 0;
    const spellInput = {
      cl,dc,caster:source.id,subject:id,allied:data[`a${id}`] === true,
      hp:stats.hp.value,max,undead:stats.magic.undead,sr:stats.battle.sr,save:mod,touch,attack,
      penetration,penetrationBonus:pierce,saveDie:die,attackDie,attackDamage:bonus?.damage,
      amount:row.n ? number(edits[`amount${id}`],10000) : amount,
      partial:shared.partial ? number(edits.partial,30) : 0, energy, resist:0, immune:false,
      missileImmune:!!stacked(list,"missileImmunity"), favored:source.actor.system.magic.favored
    };
    const out = resolveSpell(willing?{...spell,rule:{...r,save:undefined}}:spell,spellInput);
    const concealed=!!row.miss && row.miss<=row.chance;
    const imageHit=row.attack && touch!==null?await intercept(c,source,p,!!out.hit,attackDie+attack-touch,concealed,attackDie):undefined;
    if (row.miss) notes.push(`${row.chance}% · d100 ${row.miss}`);
    if (imageHit) {
      (e.imageHits??=[]).push(imageHit);
      notes.push(cn()?"镜像消散 −1":"Mirror image destroyed −1");
    }
    if (concealed || imageHit) {
        out.hit=false;
        out.damage=[];out.healing=0;
        delete out.grant;delete out.counter;delete out.cleanse;delete out.saved;delete out.resisted;
    }
    if (plan?.meta.includes("extend") && out.grant) out.grant.rounds=duration;
    if (r.kind === "assist") {
      if (row.sr) out.resisted = penetration + cl + pierce < stats.battle.sr;
      if (save && mod !== null && !out.resisted) out.saved = die === 20 || (die !== 1 && die + mod >= dc);
      if (automated || out.resisted) delete out.grant;
      const condition = automated ? (out.saved===false?r.onFailedSave:undefined) : conditions.find(k => k === edits[`condition${id}`]);
      if (condition && !out.resisted && !e.images) {
        delete magic.end;
        out.grant = {caster:source.id,subject:id,spell:spell.id,rounds:automated?(condition==="prone"?null:duration):number(edits[`time${id}`],999999,1),bonuses:[],condition};
        notes.push(`${battle(condition)} · ${out.grant.rounds??tr("manualTime")}`);
      }
    }
    function attachBranch(out:ReturnType<typeof resolveSpell>) {
      if (!innate || !linked || out.hit===false || out.resisted) return;
      const branch=out.saved?linked.success:linked.fail;
      if (branch) {
        if (out.grant && (out.grant.rounds!==branch.rounds ||
            (out.grant.condition && branch.condition && out.grant.condition!==branch.condition))) throw new LabError("Manual");
        const extra=branchGrant(`technique:${innate.id}`,source.id,id,branch);
        if (out.grant) {
          out.grant.bonuses.push(...extra.bonuses);
          out.grant.condition??=extra.condition;
        } else out.grant=extra;
        return true;
      }
    }
    if (attachBranch(out)) delete magic.end;
    if (out.hit !== undefined) {
      notes.push(out.hit ? tr("hit") : tr("miss"));
      consume(uses,pool(liveGrants(c,source.id),"guidance"),1);
    }
    if (willing) notes.push(cn()?"自愿放弃豁免":"Save waived");
    if (row.sr && out.hit!==false) notes.push(`SR ${penetration} + ${cl} + ${pierce} / ${stats.battle.sr}`);
    if (!row.sr && automated) delete out.resisted;
    if (out.resisted) notes.push(battle("resisted"));
    if (out.saved !== undefined) {
      notes.push(`${battle(save!)} ${die} + ${mod} / DC ${dc}`);
      notes.push(battle(out.saved ? "saved" : "failed"));
      if (r.kind === "auto" || automated) consume(uses,pool(grants,"guidance"),1);
    }
    if (r.kind==="auto" && r.damage==="negative" && warded(p.actor) && !stats.magic.undead) {
      out.damage=[];delete out.grant;
      notes.push(cn()?"防死结界：免疫能量吸取":"Death ward: energy drain prevented");
    }
    if (out.cleanse) {
      const cures = ["blind","sickened","stunned"];
      (e.removed ??= []).push(...effects(c,id).filter(x => cures.includes(x.effect!.kind)).map(x => x.id));
      e.cancel.push(...grants.filter(g => (g.condition && cures.includes(g.condition)) ||
        g.bonuses.some(b => b.stat === "dazed")).map(g => g.key));
    }
    const counters = grants.filter(g => g.spell === out.counter);
    if (counters.length) e.cancel.push(...counters.map(g => g.key));
    else if (out.grant) magic.grants.push({...out.grant,recipient:p.actor.uuid});
    const smiteHit=spendFirst(e,bonus,out,notes);
    for (const packet of out.damage) {
      if (packet.type === energy) {
        const reduced=energyPacket(p.actor,energy,packet.amount,stacked(list,"resist",{energy}),uses,pool(grants,"absorb",energy));
        packet.amount=reduced.net;
        notes.push(reduced.detail);
      }
      notes.push(`${packet.type} −${packet.amount}`);
    }
    const total = out.damage.filter(d => d.type !== "drain").reduce((n,d) => n + d.amount,0);
    const drain = out.damage.filter(d => d.type === "drain").reduce((n,d) => n + d.amount,0);
    const hp = stats.hp;
    const loss = afterTemporary(uses,pools(grants,"temp"),hp.temp,total);
    const after = remaining({hp:hp.value,temp:hp.temp,target:p.actor.uuid,head:null,inherited:false,tempInherited:false},loss);
    after.value += out.healing - drain;
    if (data.recovery && !out.resisted) {
      const before=snapshot(p.actor),v=structuredClone(before),now=Math.floor(game.time.worldTime);
      let removedDrain=0;
      const ability=abilities.find(k=>k===data.recovery);
      if (spell.id==="death-ward" && data.recovery==="ward") {
        v.survival.ward={end:now+cl*60,round:c.round+cl*10,combat:c.id,event:e.id};
      } else if (spell.id==="lesser-restoration" && ability && amount>=1 && amount<=4) {
        restore(v,"lesser",ability,amount,now);
      } else if (spell.id==="restoration" && (ability || data.recovery==="permanent")) {
        restore(v,ability?"restore":"restorePermanent",ability??"con",0,now);
        if (ability) for (const grant of grants) {
          const levels=stacked(grant.bonuses,"negativeLevels");
          if (levels) {e.cancel.push(grant.key);removedDrain+=levels;}
        }
      } else throw new LabError("Invalid");
      syncCon(p.actor,before,v,removedDrain);
      e.changes.push(careChange(p,v));
      notes.push(`${data.recovery} · HP ${hp.value} → ${v.hp}`);
    } else if (out.cleanse && r.kind==="auto" && r.healing) {
      const a=p.actor,before=snapshot(a),v=structuredClone(before);
      const current=timers(a),kept=current.filter(t=>t.kind!=="condition" || !["blind","sickened","stunned"].includes(t.key));
      const damage=abilities.filter(k=>v.abilityDamage[k]);
      for (const key of damage) v.abilityDamage[key]=0;
      v.survival.afflictions=[];
      const restoredMax=syncCon(a,before,v)??max;
      applyHealing(v,r.healing==="dice"?amount:scale(r.healing,cl),restoredMax);
      after.value=v.hp;
      out.healing=v.hp-before.hp;
      if (damage.length || before.survival.afflictions.length || kept.length!==current.length || before.nonlethal || before.survival.bleed) {
        const d=careChange(p,v);
        if (kept.length!==current.length) d.timers={before:current,after:kept};
        e.changes.push(d);
      } else if (after.value!==hp.value) e.changes.push(change(p,after));
      const cleared=`${damage.join(", ")||"—"} · ${before.survival.afflictions.length} · ${current.length-kept.length}`;
      notes.push(cn()?`清除（属性伤害 / 毒病 / 异常计时）：${cleared}；保留属性吸取、负向等级；未建模异常待裁。`:
        `Cleared (ability damage / afflictions / condition timers): ${cleared}; retained drain and negative levels; other conditions need review.`);
    } else if (r.kind==="auto" && r.healing && !out.resisted && out.hit!==false &&
        !(r.undead && stats.magic.undead) && stats.survival && (stats.nonlethal || stats.survival.bleed)) {
      const v=snapshot(p.actor);
      applyHealing(v,r.healing==="dice"?amount:scale(r.healing,cl),max);
      e.changes.push(careChange(p,v));
    } else if (after.value !== hp.value || after.temp !== hp.temp) e.changes.push(change(p,after));
    if (out.healing && !automated) notes.push(`+${out.healing}`);
    if (r.kind === "auto") {
      if (out.grant) notes.push(counters.length ? tr("counter") :
        out.grant.bonuses.map(b => `${b.stat} ${b.value}${b.energy ? ` (${b.energy})` : ""}`).join(", "));
      preview.push(`${label(p)} · HP ${hp.value} → ${after.value} · ${tr("temp")} ${hp.temp} → ${after.temp}`);
    }
    const {hit,saved,resisted,damage,healing} = out;
    e.results[id] = {hit,saved,resisted,damage,healing};
    const replaySave=(saved?:boolean)=>{
      const live=p.actor.system;
      if (!save || live.battle[save]===null || live.magic.undead!==spellInput.undead ||
          (live.battle.sr>0)!==(spellInput.sr>0)) throw new LabError("Manual");
      const cover=requireLine(source.token,p.token)==="cover";
      const modifier=live.battle[save]+saveBonus(bonuses(c,p),save)+penalty(statuses(c,p.id))+
        (save==="ref"?2*(Number(cover)-Number(!!grapple(c,p.id))):0);
      const revised=resolveSpell(spell,{...spellInput,save:modifier,hp:live.hp.value,max:live.hp.max,sr:live.battle.sr},saved);
      if (r.kind==="assist") {
        if (row.sr && penetration+cl+pierce<live.battle.sr) throw new LabError("Manual");
        revised.saved=saved??(die===20 || die!==1 && die+modifier>=dc);
        delete revised.grant;
        if (!revised.saved && r.onFailedSave) revised.grant={caster:source.id,subject:id,spell:spell.id,
          rounds:r.onFailedSave==="prone"?null:duration,bonuses:[],condition:r.onFailedSave};
      }
      if (plan?.meta.includes("extend") && revised.grant) revised.grant.rounds=duration;
      attachBranch(revised);
      return revised;
    };
    rolls.push({p,uses:uses.slice(startUse),detail:notes.join(" · "),imageHit,smiteHit,
      manualRefresh:!!row.attack || !!out.cleanse || !!region || !!data.recovery || !!row.n ||
        r.kind==="auto" && (!!r.body || !!r.modifiers?.some(m=>m.filter==="ally" || m.filter==="enemy")),
      ...(r.kind==="auto" && r.healing && !(r.undead && stats.magic.undead) && out.hit!==false && !out.resisted &&
        {healingRoll:r.healing==="dice"?amount:scale(r.healing,cl),undead:!!stats.magic.undead,cleanse:!!out.cleanse}),
      ...(saved!==undefined && !data.recovery && (r.kind==="assist" || r.kind==="auto" &&
        !r.counter && !r.cleanse && r.damage!=="negative") && {replaySave,facts:`d20 ${die} / DC ${dc} · ${amount}`})});
    summary.push(notes.join(" · "));
  }
  for (const use of uses) summary.push(`${tr(use.stat)} −${use.amount}`);
  e.summary = summary.join("\n");
  if (automated) {
    if (linked?.fail || linked?.success || r.kind==="assist" && r.onFailedSave) delete magic.end;
    if (singleStep) battleSignal(c,e,"actionDeclared");
    return submitEffects(turn,stamp,`${label(source)} · ${title} · ${turnText(action)}${shared.formula?` · ${shared.formula} → ${amount}`:""}`,e,cost,rolls,selection.requireApproval);
  }
  if (!e.private && (e.images || rows.some(r=>r.sr || r.attack) || r.kind==="auto" && r.damage ||
      ["blur","displacement","true-seeing","see-invisibility"].includes(spell.id))) {
    const mode=game.settings.get("core","messageMode");
    cardMode(e,mode);
    if (mode==="public" && !e.defensive) e.publicReaction=true;
    e.private=true;
  }
  if (singleStep) preview.push(`${turnText(action)} · CL ${cl} · DC ${dc}`);
  if (!await confirm(title,[e.summary,...preview,tr(device?"commitDevice":innate?"commitAbility":"commit")].join("\n"))) return;
  reviewItem?.();
  if (singleStep) {
    checkGM();
    const live = requireTurn(turn.stamp);
    if (pending(live.combat) || signature(live) !== expected) throw new LabError("StaleTurn");
    battleSignal(c,e,"actionDeclared");
  }
  await finish(turn,expected,e,cost);
}

export function checkInnate(config:Technique,spell:SpellDefinition,targetCount:number) {
  const r=spell.rule;
  const count=r.kind==="auto" && r.target==="self"?1:targetCount || Number(config.template==="buff");
  if (!supportsInnate(r) || config.attack!=="none" || (config.save!=="none" && config.save!==r.save) ||
      (config.success && !r.save) || !resolution() || !count ||
      (r.kind==="auto" && (r.target==="one" || r.missiles) && count!==1)) throw new LabError("Manual");
  if (config.fail && r.kind==="assist" && (r.onFailedSave==="prone" ||
      config.fail.rounds!==rounds(r.duration,config.cl) ||
      (config.fail.condition && config.fail.condition!==r.onFailedSave))) throw new LabError("Manual");
  if (r.kind==="auto" && (config.fail || config.success) && (r.modifiers || r.counter || r.damage==="negative")) {
    throw new LabError("Manual");
  }
}

export async function innateCast(turn:ActiveTurn,source:Participant,item:foundry.documents.Item,spell:SpellDefinition,
                                 targets:Participant[],cl:number,dc:number,hostile:string,requireApproval=false) {
  checkInnate(technique.parse(item.system.technique),spell,targets.length);
  const r=spell.rule;
  const {book,level}=spell.bindings[0];
  const data:Record<string,unknown>={cl,dc,hostile,concentration:true};
  for (const p of targets) {
    data[`t${p.id}`]=true;
    data[`a${p.id}`]=p.id===source.id || p.token.disposition*source.token.disposition===1;
    if (r.kind==="auto" && r.missiles && r.dice) data[`m${p.id}`]=scale(r.dice.count,cl);
  }
  return resolve(turn,{source,spell,book,level,innate:item,left:1,requireApproval},data,signature(turn));
}

export async function useDevice(turn:ActiveTurn,device:Device,access:string,reviewItem:()=>void) {
  checkGM();
  const source=participants(turn.combat).find(p=>p.id===turn.combat.combatant?.id);
  if (!source || source.actor!==turn.actor || !source.token.actorLink) throw new LabError("Manual");
  if (pending(turn.combat) || disabled(turn.combat,source)) throw new LabError("Blocked");
  const expected=signature(turn);
  const selection:Selection={...device,source,device};
  const potion=device.use.kind==="potion";
  const data=await input(device.name,`${targetsForm(turn,selection)}<p>${esc(access)}</p>
    ${potion?"":`<label>${tr("qualification")}<input required name="qualification" maxlength="160"></label>`}`);
  if (!data) return;
  const reason=potion?tr("drink"):String(data.qualification??"").trim();
  if (!reason || reason.length>160) throw new LabError("Manual");
  selection.qualification=reason;
  await turnWrite(async()=>{
    reviewItem();
    const live=requireTurn(turn.stamp);
    if (pending(live.combat) || disabled(live.combat,source) || signature(live)!==expected) throw new LabError("StaleTurn");
    await resolve(live,selection,data,expected,false,reviewItem);
  });
}

// Callers outside the native tracker retain the step-by-step flow.
export async function castMenu(turn: ActiveTurn, mode: Flow = "manual",onlySpell?:string,requireApproval=false,
  filter?:{book?:Book;metaOnly?:boolean;variant?:Meta[]}) {
  checkGM();
  const choices = options(turn,onlySpell).filter(s=>
    (!filter?.book || s.book===filter.book && sameMeta(s.meta,filter.variant)) &&
    (!filter?.metaOnly || (s.meta && s.source.actor===turn.actor)));
  if (!choices.length) throw new LabError("NoSlots");
  const expected = signature(turn);
  let selected = choices[0];
  const opensWorkbench=()=>!requireApproval && !selected.meta && family(selected.spell.id) && workbenchEnabled() &&
    game.user.role===CONST.USER_ROLES.GAMEMASTER && eligibleOrigin(selected.source.actor,selected.source.token);
  const enter=()=>workbench(selected.source.actor,`${selected.book}:${selected.spell.id}`,selected.source.token);
  if (choices.length===1 && opensWorkbench()) return enter();
  const defaults = mode === "auto" && choices.length === 1 && !selected.meta && fastSelfCast(selected) &&
    (!selected.source.token.parent.tokenVision || !!selected.source.token.object?.vision?.active) &&
    !grapple(turn.combat,selected.source.id) && !veil(turn.combat,selected.source.id) &&
    !selected.source.actor.system.survival?.bleed && !concentration(turn.combat,selected.source,selected.level).threatened?spellStats(selected):undefined;
  const singleStep = !!defaults && Number.isSafeInteger(defaults.cl) && defaults.cl >= 1 && defaults.cl <= 20 &&
    Number.isSafeInteger(defaults.dc) && defaults.dc >= 1 && defaults.dc <= 100;
  let data: Record<string,unknown> | null;
  if (singleStep) data = defaults;
  else {
    const choiceForm = `<select name="choice" required>${choices.map(({source,spell,book,level,left},i) =>
      `<option value="${i}">${esc(label(source))} · ${tr(book)} ${level} · ${esc(text(spell).name)} · ${spell.tier}${esc(variant(choices[i]))} (${left === Infinity ? "∞" : left})</option>`
    ).join("")}</select>`;
    if (mode === "manual") {
      const pick = await input(tr("cast"),choiceForm);
      if (!pick) return;
      selected = choices[number(pick.choice,choices.length-1)];
      if (opensWorkbench()) return enter();
      data = await input(text(selected.spell).name,targetsForm(turn,selected));
    } else {
      data = await liveInput(tr("cast"),`${choiceForm}<div data-reborn-cast-params>${targetsForm(turn,selected)}</div>`,
        tr("next"), node => {
          const choice = node.querySelector<HTMLSelectElement>('[name="choice"]')!;
          const params = node.querySelector<HTMLElement>("[data-reborn-cast-params]")!;
          choice.addEventListener("change", () => {
            const next = choices[Number(choice.value)];
            if (next) params.innerHTML = targetsForm(turn,next);
          });
        });
      if (data) selected = choices[number(data.choice,choices.length-1)];
    }
  }
  if (!data) return;
  if (opensWorkbench()) return enter();
  const params = data;
  await turnWrite(async () => {
    checkGM();
    const live = requireTurn(turn.stamp);
    if (pending(live.combat) || signature(live) !== expected || disabled(live.combat,selected.source)) throw new LabError("StaleTurn");
    await resolve(live,{...selected,requireApproval:requireApproval || mode!=="auto"},params,expected,singleStep);
  });
}

export async function manageEffects(turn: ActiveTurn) {
  checkGM();
  const expected = signature(turn);
  const rows = participants(turn.combat).flatMap(p => liveGrants(turn.combat,p.id).map(g => {
    const s = byId.get(g.spell);
    const mods = g.bonuses.map(b => `${b.stat} ${b.value}`).join(", ");
    return { p, key:g.key, spell:g.spell, name:`${label(p)} · ${s ? text(s).name : g.spell} · ${g.rounds ?? tr("manualTime")} · ${mods} · ${g.key.slice(0,5)}` };
  }));
  if (!rows.length) return ui.notifications.info(tr("none"));
  const choice = await input(tr("effects"),`<select name="which">${rows.map((r,i) =>
    `<option value="${i}">${esc(r.name)}</option>`).join("")}</select>`,tr("end"));
  if (!choice) return;
  const row = rows[number(choice.which,rows.length-1)];
  if (!await confirm(tr("end"),row.name)) return;
  await turnWrite(async () => {
    const e: Event = start(turn,row.p,[row.p],"clear");
    e.cancel = [row.key];
    const ward=row.p.actor.system.survival?.ward;
    if (ward?.combat===turn.combat.id && row.spell==="death-ward" && (!ward.event || row.key===`${ward.event}:${row.p.id}`)) {
      const after=snapshot(row.p.actor);
      after.survival.ward=null;
      e.changes.push(careChange(row.p,after));
    }
    e.summary = row.name;
    await finish(turn,expected,e);
  });
}

const checks: Record<string,Stat[]> = {
  skill:["skill","guidance"], perception:["skill","perception","guidance"],
  strength:["strength"], strengthSkill:["strength","skill","guidance"], fear:["save","fearSave","guidance"]
};
const skillKind=(s:{id:string;ability:string})=>s.id==="perception"?"perception":s.ability==="str"?"strengthSkill":"skill";
export function skillModifier(skill:{id:string;ability:string;rank?:number},list:Bonus[],conditions:Set<string>) {
  const stats=checks[skillKind(skill)];
  if (skill.id.startsWith("knowledge") && skill.rank && list.some(b=>b.source==="heightened-awareness")) {
    list=list.map(b=>b.source==="heightened-awareness" && b.stat==="perception"?{...b,stat:"skill"}:b);
  }
  return stacked(list,stats,{filters:["marked"]})-stacked(list,"negativeLevels")+penalty(conditions);
}

export async function checkMenu(turn: ActiveTurn,selected?:{actor:foundry.documents.Actor;id:string}) {
  checkGM();
  const expected = signature(turn);
  const c = turn.combat;
  const roster = participants(c);
  const options = roster.map(p => `<option value="${p.id}">${esc(label(p))}</option>`).join("");
  const matches=selected?roster.filter(p=>p.actor===selected.actor):[];
  if (selected && matches.length!==1) throw new LabError("Manual");
  const data = selected?{actor:matches[0].id,kind:`auto:${selected.id}`,against:"",base:0}:await input(tr("check"),`<select name="actor">${options}</select>
    <select name="kind">${Object.keys(checks).map(k => `<option value="${k}">${tr(k)}</option>`).join("")}
      ${roster.some(p=>p.actor.system.build || p.actor.system.masterLink?.kind==="familiar") ? skills.map(s=>`<option value="auto:${s.id}">${heroLabel("autoSkill")} · ${esc(skillLabel(s))}</option>`).join("") : ""}
      ${roster.flatMap(p=>{
        if (!p.actor.system.build) return [];
        const name=skillLabels(p.actor);
        return visibleRanks(p.actor,character(p.actor)).filter(s=>s.id.includes(":")).map(s=>
          `<option value="branch:${p.id}:${esc(s.id)}">${esc(label(p))} · ${esc(name(s))}</option>`);
      }).join("")}</select>
    <label>${tr("base")}${field("base",0,999,-999)}</label>
    <label>${tr("against")}<select name="against"><option value="">—</option>${options}</select></label>`);
  if (!data) return;
  const p = roster.find(x => x.id === data.actor);
  const target = roster.find(x => x.id === data.against);
  if (!p) throw new LabError("Invalid");
  if (stature(p.actor).conflict) throw new LabError("Manual");
  const skill = (p.actor.system.build?character(p.actor).ranks:familiarSkills(p.actor.system,wounds(p.actor).penalty))
    .find(s=>`auto:${s.id}`===data.kind || `branch:${p.id}:${s.id}`===data.kind);
  const kind = skill ? skillKind(skill) : String(data.kind);
  if (!Object.hasOwn(checks,kind) || (skill?.trained && !skill.rank)) throw new LabError("Manual");
  const list = bonuses(c,p,target);
  const e = start(turn,p,target ? [target] : [p],"check");
  battleSignal(c,e,"actionDeclared");
  if (kind === "fear" && stacked(list,"fearImmunity")) e.summary = `${label(p)} · ${tr("fearImmunity")}`;
  else {
    const die = await roll();
    battleSignal(c,e,"actionRolled");
    const base = (skill?.total ?? 0)+number(data.base,999,-999);
    const mod = skill?skillModifier(skill,list,statuses(c,p.id)):
      stacked(list,checks[kind],{filters:["marked"]}) - stacked(list,"negativeLevels") - levelPenalty(p.actor) - wounds(p.actor).penalty + penalty(statuses(c,p.id));
    e.uses = [];
    if (checks[kind].includes("guidance")) consume(e.uses,pool(liveGrants(c,p.id),"guidance"),1);
    e.summary = `${label(p)} · ${skill ? skillLabels(p.actor)(skill) : tr(kind)} · ${die} + ${base} + (${mod}) = ${die+base+mod}`;
  }
  if (await confirm(tr("check"),e.summary)) await turnWrite(() => finish(turn,expected,e));
}
