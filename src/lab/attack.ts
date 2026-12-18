import { resolveAttack, validDie } from "../rules/attack";
import { wounds } from "../depth/wounds";
import type { AttackFacts, AttackMode, AttackResult, Ruling } from "../rules/attack";
import { LabError, remaining } from "./settlement";
import type { Snapshot } from "./settlement";
import { readRolls } from "./rolls";
import { isDamageType } from "../rules/mitigation";
import type { DamageType } from "../rules/mitigation";
import { profileFor } from "../spells/profile";
import { cn } from "../character/actor";
import { selected } from "../rules/loadout";
import { energyTypes } from "../rules/mitigation";
import { guards, protection, unprofiledDR } from "../defense/guards";
import { scope } from "./authority";
import type { Event as BattleEvent } from "./battle-state";
import { sizeExplanation } from "../character/stature";

const localReports=new WeakMap<LabMessage,string>();
export function localReport(message:LabMessage) {
  return localReports.get(message);
}
export async function publishAttack(event:Pick<BattleEvent,"id"|"private">,source:string,target:string,result:AttackResult) {
  if (!result.mixed || !foundry.documents?.ChatMessage) return;
  const esc=foundry.utils.escapeHTML;
  const {kind,title,rest}=headline(result);
  const [, ...detail]=[...breakdown(result).children];
  // Foundry may replicate whispered message data. Keep the new defense trace
  // in the restricted event; only its GM renderer can reattach it.
  const restricted=event.private || !!(result.mixed.checks || result.mixed.energy.length || result.mixed.dr ||
    result.mixed.bypass || result.mixed.required && result.mixed.required!=="none");
  const rows=restricted?"":detail.map(n=>`<div>${esc(n.textContent??"")}</div>`).join("");
  try {
    const card=await foundry.documents.ChatMessage.create({whisper:[game.user.id],content:restricted?
      `<p class="reborn-private-attack">${esc(title+rest)}</p>`:
      `<details class="reborn-breakdown"><summary class="reborn-result-${kind}">${esc(source)} → ${esc(target)} · `+
      `${esc(result.mixed.name)} · ${esc(title+rest)}</summary>${rows}</details>`,
      flags:{[scope]:{attackReport:event.id}}});
    if (!card) throw new LabError("Uncertain");
    if (restricted && !event.private) {
      localReports.set(card,detail.map(n=>n.textContent).join("\n"));
      await ui.chat.updateMessage(card);
    }
  } catch (error) {
    console.error("Reborn | Attack already settled; card unavailable",error);
    ui.notifications.warn(cn()?"已结算，聊天回执失败，请看战斗记录，勿重投。":"Settled. Card unavailable; check combat history. Do not reroll.");
  }
}

const label = (key: string) => game.i18n.localize(`Reborn.Attack.${key}`);
const signed = (value: number) => value >= 0 ? `+${value}` : String(value);

export function attackFacts(message: Pick<LabMessage, "rolls">, source: foundry.documents.Actor,
                            target: foundry.documents.Actor, mode?: AttackMode, damageType?: DamageType,
                            token = target.token,profile?:import("../rules/attack").DamageProfile): AttackFacts {
  const { morale, markedMorale } = source.system.attack;
  const base = mode === "maneuver" ? source.system.attack.cmb : source.system.attack.base;
  const ac = !mode || mode === "normal" ? target.system.ac : target.system.defenses[mode];
  if (base == null) throw new LabError("MissingCMB");
  if (ac == null) throw new LabError("MissingDefense");
  if (mode && mode !== "maneuver" && !isDamageType(damageType)) throw new LabError("InvalidRoll");
  const damage=profile??profileFor(source,token??undefined);
  const facts: AttackFacts = {
    ...readRolls(message.rolls, mode, damage),
    mode, base, morale, markedMorale, ac,
    marked: source.getFlag("pf1-reborn", "attackMark") === target.uuid
  };
  if (target.system.loadout?.criticalImmune) facts.criticalImmune=true;
  const scheme=selected(source);
  const array=guards(target);
  const sizeNote=mode!=="maneuver" && sizeExplanation(source,damage.ranged??!!source.system.magic?.bow,damage.effectiveSteps);
  if (sizeNote) facts.notes=[sizeNote];
  const injury=wounds(source);
  if (injury.penalty) (facts.notes??=[]).push(`${game.i18n.lang==="cn"?"伤势":"Wounds"} ${injury.level} · −${injury.penalty}`);
  if (scheme && mode!=="maneuver" && facts.pool) {
    if (damageType!=="physical") throw new LabError("Manual");
    facts.components={scheme,bypass:target.system.loadout?.bypass??"none",bypassOr:target.system.loadout?.bypassOr,
      precisionImmune:target.system.loadout?.precisionImmune,enhancement:scheme.enhancement,
      dr:target.system.dr,reductions:array.dr,
      energy:Object.fromEntries(energyTypes.map(k=>[k,protection(target,k,array)])) as Record<typeof energyTypes[number],ReturnType<typeof protection>>};
  } else if (damageType) {
    if (damageType === "physical") {
      facts.guard = { type: damageType, amount: unprofiledDR(target,source.system.magic?.enhancement??0,array), immune: false };
    } else {
      const energy=protection(target,damageType,array);
      facts.guard = { type: damageType, amount: energy.resistance, immune: energy.immune,vulnerable:energy.vulnerable };
    }
  }
  try {
    resolveAttack(facts, { die: facts.die, adjustment: 0, damage: 0 });
  } catch (error) {
    if (error instanceof RangeError) throw new LabError("InvalidNumber");
    throw error;
  }
  return facts;
}

function headline(result:AttackResult) {
  const maneuver = result.mode === "maneuver";
  const outcome = maneuver ? (result.hit ? "Success" : "Failure") :
    result.confirmation?.hit ? "Critical" : result.hit ? "Hit" : "Miss";
  const minimum = result.minimumNonlethal && result.override == null;
  const loss = minimum ? label("Nonlethal") : `${label("Loss")} ${result.loss}`;
  return {kind:outcome.toLowerCase(),title:label(outcome),rest:` · ${result.total}`+(maneuver?"":` · ${loss}`),maneuver,minimum};
}

export function breakdown(result: AttackResult, open = false, showDefense=true) {
  const details = document.createElement("details");
  details.className = "reborn-breakdown";
  details.open = open;
  const summary = document.createElement("summary");
  const {kind,title,rest,maneuver,minimum}=headline(result);
  summary.className=`reborn-result-${kind}`;
  summary.textContent=title+rest;
  details.append(summary);
  if (!showDefense) return details;
  const line = (text: string) => {
    const row = document.createElement("div");
    row.textContent = text;
    details.append(row);
  };
  line(label(`Mode.${result.mode ?? "normal"}`));
  for (const note of result.notes??[]) line(note);
  if (result.imageRoll) line(`${cn()?"镜影":"Images"} · 1d${result.imageRoll.faces} → ${result.imageRoll.die}`);
  if (result.imageHit) line(cn()?"镜像消散 −1":"Mirror image destroyed −1");
  if (result.smiteHit) line(cn()?"制裁邪恶：首击双倍等级":"Smite evil: double level on first hit");
  if (result.grappleCheck) line(label("GrappleCheck"));
  if (result.rolled !== result.die) line(`${label("Original")}: ${result.rolled} → ${result.die}`);
  const mods = result.mods;
  const formula = `${signed(result.base)} ${signed(result.bonus)} ${signed(result.adjustment)}` +
    (mods ? ` ${signed(mods.attack)}` : "");
  line(`${result.die} ${formula} = ${result.total}`);
  if (result.tactics && mods) {
    const t = result.tactics;
    const info = (key: string) => game.i18n.localize(`Reborn.Battle.${key}`);
    if (t.charge) line(`${info("rush")} +2`);
    if (t.flank && !t.ranged) line(`${info("flank")} +2`);
    if (t.index) line(`${info("series")} ${-5 * t.index}`);
    if (t.attackPenalty || (t.sourceProne && !t.ranged)) line(`${info("status")} ${t.attackPenalty - (t.sourceProne && !t.ranged ? 4 : 0)}`);
    if (mods.defense) line(`${info("defense")} ${signed(mods.defense)}`);
    if (t.conceal) line(`${info("conceal")} ${t.conceal}% · d100 ${t.percentile}${result.concealed ? ` · ${label("Miss")}` : ""}`);
  }
  line(`${label(maneuver ? "CMB" : "Base")}: ${signed(result.base)}`);
  line(`${label("Morale")} ${signed(result.morale)} · ${label(result.generalReason)}`);
  line(`${label("Marked")} ${signed(result.markedMorale)} · ${label(result.markedReason)}`);
  line(`${label("Adjustment")}: ${signed(result.adjustment)}`);
  if (result.die === 1 || result.die === 20) line(label(result.die === 1 ? "NaturalOne" : "NaturalTwenty"));
  const check = result.confirmation;
  if (check) {
    const original = check.rolled !== check.die ? `${check.rolled} → ` : "";
    const confirmed=result.confirmed??check.hit;
    line(`${label("Confirm")}: ${original}${check.die} ${formula} = ${check.total} · ${label(confirmed ? "Success" : "Failure")}`);
    if (result.criticalImmune) line(cn()?"目标免疫重击，按普通命中结算":"Critical immunity: normal hit");
  }
  if (result.parts) {
    const { groups, flat, extra } = result.parts;
    const base = groups.map(g => `(${g.join(" + ")} ${signed(flat)})`).join(" + ");
    line(`${label("DamageRoll")}: ${base}${extra.length ? ` + [${extra.join(" + ")}]` : ""}`);
    if (extra.length) line(label("ExtraOnce"));
    if (minimum) line(label("Minimum"));
    const net = result.minimumNonlethal ? 1 : result.automatic;
    if (result.mixed) {
      const m=result.mixed;
      for(const part of m.rows) line(`${part.type} · [${part.dice.join(" + ")}] + ${part.flat}${part.immune?` · ${label("Immune")} → `:" = "}${part.amount} · ${label("ExtraOnce")}`);
      const alt=m.alternative && m.alternative!=="none"?`${cn()?" 或 ":" or "}${m.alternative}`:"";
      if (m.checks) {
        if (m.baseDR) line(`DR ${m.baseDR}/${m.required}${alt} · ${m.legacy?"✓":"−"}`);
        for (const row of m.checks) line(`DR ${row.amount}/${row.requires.join(row.match==="all"?" & ":" | ")||"—"} · ${row.bypass?(cn()?"绕过":"bypassed"):(cn()?"适用":"applies")}`);
      }
      line(`${m.name} · ${label("Type.physical")} ${m.physical} · DR${m.checks?"":`/${m.required}${alt}`} ${m.bypass?(cn()?"绕过":"bypassed"):`−${m.dr}`} → ${m.physical-m.dr}`);
      for (const r of m.energy) line(`${label(`Type.${r.type}`)} ${r.raw}${!r.immune && r.adjusted!==undefined?` ×1.5 → ${r.adjusted}`:""} · ${r.immune?label("Immune"):
        `${game.i18n.localize("Reborn.Magic.absorb")} −${r.absorbed} · ${label("Resistance")} −${r.resisted}`} → ${r.net}`);
      line(`${label("Suggested")}: ${net}`);
    } else if (result.damageType) {
      line(`${label(`Type.${result.damageType}`)} · ${label("Raw")}: ${result.beforeMitigation} → ${net}`);
    } else line(`${label("Suggested")}: ${net}`);
  }
  if (result.override != null) line(`${label("Override")}: ${result.override}`);
  for (const use of result.uses ?? []) line(`${game.i18n.localize(`Reborn.Magic.${use.stat}`)}: ${use.amount}`);
  if (maneuver && result.hit) line(label("ManeuverManual"));
  return details;
}

export async function adjudicate(facts: AttackFacts, state: Snapshot, names: {
  player: string; source: string; target: string; token: string;
}, compact = false): Promise<Ruling | null> {
  const { guard } = facts;
  let defense = "";
  if (guard?.type === "physical") {
    defense = facts.mode === "touch" || facts.mode === "flatTouch"
      ? label("Bypass") : `${label("DR")}: ${guard.amount}`;
  } else if (guard) {
    defense = `${label(`Type.${guard.type}`)} · ` +
      (guard.immune ? label("Immune") : `${label("Resistance")}: ${guard.amount}`);
  }
  const content = await foundry.applications.handlebars.renderTemplate(
    "systems/pf1-reborn/templates/attack.hbs", {
      ...names, die: facts.die, ac: facts.ac, modeLabel: label(`Mode.${facts.mode ?? "normal"}`),
      confirmation: facts.pool?.confirmation, autoDamage: Boolean(facts.pool?.profile.count),
      maneuver: facts.mode === "maneuver", heldManeuver:facts.heldManeuver, defense, tactics: facts.tactics,space:facts.tactics?.space??facts.space
    }
  );
  let ruling: Ruling | null = null;
  const confirmed = await foundry.applications.api.DialogV2.confirm({
    window: { title: label("Title") }, content, rejectClose: false,
    yes: { label: "Reborn.Attack.Apply", disabled: true },
    no: { label: "Reborn.Attack.Later" },
    render: (_event, dialog) => {
      const root = dialog.element;
      const submit = root.querySelector<HTMLButtonElement>('button[data-action="yes"]')!;
      const die = root.querySelector<HTMLInputElement>('input[name="die"]')!;
      const adjustment = root.querySelector<HTMLInputElement>('input[name="adjustment"]')!;
      const damage = root.querySelector<HTMLInputElement>('input[name="damage"]');
      const confirmation = root.querySelector<HTMLInputElement>('input[name="confirmation"]');
      const output = root.querySelector<HTMLElement>(".reborn-hp")!;
      const trace = root.querySelector<HTMLElement>(".reborn-trace")!;
      if (compact) {
        const advanced = root.ownerDocument.createElement("details");
        const summary = root.ownerDocument.createElement("summary");
        summary.textContent = cn() ? "复核或修改掷骰与伤害" : "Review or adjust rolls and damage";
        const dice = root.querySelector(".reborn-inputs")!;
        dice.before(advanced);
        advanced.append(summary, dice);
        const loss = damage?.closest("label");
        if (loss) advanced.append(loss);
      }
      const refresh = () => {
        submit.disabled = true;
        ruling = null;
        trace.replaceChildren();
        output.textContent = label("Invalid");
        const choice: Ruling = { die: die.valueAsNumber, adjustment: adjustment.valueAsNumber, damage: null };
        if (facts.heldManeuver) choice.grappleCheck=root.querySelector<HTMLInputElement>('[name="grappleCheck"]')?.checked;
        if (facts.tactics) {
          const field = (name: string) => root.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
          if (field("totalCover").checked) {
            output.textContent = game.i18n.localize("Reborn.Lab.Manual");
            return;
          }
          choice.tactics = {
            ...facts.tactics, ranged: field("ranged").checked, flank: field("flank").checked,
            cover: field("cover").checked, conceal: Number(field("conceal").value),
            percentile: field("percentile").valueAsNumber
          };
        }
        if (!validDie(choice.die) || !Number.isSafeInteger(choice.adjustment)) return;
        try {
          const preview = resolveAttack(facts, choice);
          if (confirmation) {
            confirmation.disabled = !preview.confirmation;
            if (preview.confirmation) {
              choice.confirmation = confirmation.valueAsNumber;
              if (!validDie(choice.confirmation)) return;
            }
          }
          if (damage) {
            damage.disabled = !preview.hit;
            if (preview.hit && (damage.value !== "" || damage.validity.badInput)) {
              choice.damage = damage.valueAsNumber;
            }
          }
          const result = resolveAttack(facts, choice);
          const after = remaining(state, result.loss);
          trace.append(breakdown(result, true));
          output.textContent = `AC/CMD ${facts.ac + (result.mods?.defense ?? 0)} · ` +
            `${game.i18n.localize("Reborn.TempHP")}: ${state.temp} → ${after.temp} · ` +
            `${game.i18n.localize("Reborn.HP")}: ${state.hp} → ${after.value}`;
          ruling = choice;
          submit.disabled = false;
          dialog.setPosition({ height: "auto" });
        } catch (error) {
          if (error instanceof RangeError || (error instanceof LabError && error.code === "InvalidNumber")) return;
          throw error;
        }
      };
      root.addEventListener("input", refresh);
      root.addEventListener("change", refresh);
      refresh();
    }
  });
  return confirmed === true ? ruling : null;
}
