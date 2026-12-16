import { character, cn } from "../character/actor";
import { casting } from "../character/daily";
import { mod } from "../character/rules";
import { canReact, participants, type Combat, type Participant } from "../lab/battle-state";
import { publicParticipant, readyForPrivate } from "../lab/private-events";
import { grapple, veil } from "../lab/relations";
import { LabError } from "../lab/settlement";
import { evidence, threat } from "../lab/space";
import { input } from "../spells/display";
import type { Book } from "../spells/schema";
import { damagePenalty } from "./rules";

const say=(zh:string,en:string)=>cn()?zh:en;
function observable(c:Combat,source:Participant,p:Participant) {
  if (!publicParticipant(p) || !p.token.object?.isVisible || !readyForPrivate(c) || veil(c,p.id)) return false;
  if (!source.token.parent.tokenVision) return true;
  const vision=source.token.object?.vision;
  const pos=p.token.object.center;
  // A GM need not have the caster selected. Use its actual field of view,
  // never substitute the GM's unrestricted canvas for missing player sight.
  return !!(pos && vision?.fov?.contains(pos.x,pos.y) && evidence(source.token,p.token).kind==="clear");
}
export function concentration(c:Combat,source:Participant,level:number) {
  const hold=grapple(c,source.id);
  const other=hold && participants(c).find(p=>p.id===(hold.source===source.id?hold.targets[0]:hold.source));
  const cmb=other && observable(c,source,other)?other.actor.system.attack.cmb:null;
  const threatened=participants(c).some(p=>p!==source && source.token.disposition*p.token.disposition===-1 &&
    observable(c,source,p) && threat(p.token,source.token) && canReact(c,p));
  const damage=source.actor.system.survival?.bleed??0;
  return {defensive:15+2*level,threatened,held:!!hold,grapple:cmb==null?null:10+cmb+level,
    continuous:10+Math.floor(damage/2)+level,damage};
}
export function focusForm(c:Combat,p:Participant,book:Book,level:number) {
  const v=concentration(c,p,level),a=p.actor,d=a.system.build && character(a);
  const key=d?casting(d,book,level).ability:book==="wizard"?"int":book==="bard" || book==="sorcerer"?"cha":"wis";
  const score=a.system.npcScores?.[key];
  const modifier=d?d.mods[key]:score==null?"":mod(score-(a.system.abilityDrain?.[key]??0))-damagePenalty(a.system,key);
  const initial=v.held?"grapple":v.threatened?"defensive":v.damage?"continuous":"manual";
  const choice=(value:string,text:string)=>`<option value="${value}" ${value===initial?"selected":""}>${text}</option>`;
  return `<fieldset data-concentration><legend>${say("专注检定","Concentration")}</legend>
    ${p.token.parent.tokenVision && !p.token.object?.vision?.active?say("请核实施法者视野；不确定时手动判定。","Verify caster vision; adjudicate manually if uncertain."):""}
    ${v.threatened?say("处于可见威胁范围","Within visible threat range"):""}
    <select name="focusMode">${choice("manual",say("手动裁决 / 不检定","Manual / no check"))}
    ${choice("defensive",`${say("防御施法","Defensive")} · DC ${v.defensive}`)}
    ${v.held?choice("grapple",`${say("擒抱","Grappled")} · DC ${v.grapple??"?"}`):""}
    ${choice("continuous",`${say("持续伤害","Continuous damage")} · DC ${v.continuous}`)}
    ${choice("custom",say("自定 DC","Custom DC"))}</select>
    <label>${say("本轮持续伤害","Continuous damage")}<input type="number" min="0" name="focusDamage" value="${v.damage}"></label>
    <label>${key.toUpperCase()} ${say("调整值","modifier")}<input type="number" name="focusMod" value="${modifier}"></label>
    <label>${say("手填 DC","Manual DC")}<input type="number" min="1" name="focusDC"></label></fieldset>`;
}
export async function resolveFocus(c:Combat,p:Participant,level:number,cl:number,data:Record<string,unknown>) {
  const mode=data.focusMode;
  if (!mode || mode==="manual") return "manual";
  const v=concentration(c,p,level),damage=Number(data.focusDamage),bonus=Number(data.focusMod);
  const dc=mode==="defensive"?v.defensive:mode==="grapple" && v.held?v.grapple??Number(data.focusDC):
    mode==="continuous"?10+level+Math.floor(damage/2):mode==="custom"?Number(data.focusDC):0;
  if (!Number.isSafeInteger(dc) || dc<1 || !Number.isSafeInteger(bonus) || data.focusMod==="" ||
      Math.abs(bonus)>999 || mode==="continuous" && (!Number.isSafeInteger(damage) || damage<0)) throw new LabError("InvalidNumber");
  const {total}=await new foundry.dice.Roll("1d20").evaluate({allowInteractive:false});
  if (!Number.isInteger(total) || total<1 || total>20) throw new LabError("InvalidRoll");
  const result=`d20 ${total} + CL ${cl} + (${bonus}) = ${total+cl+bonus} / DC ${dc}`;
  if (total+cl+bonus>=dc) {
    ui.notifications.info(`${say("专注成功","Concentration passed")} · ${result}`);
    return mode==="defensive"?"defensive":"passed";
  }
  const ruling=await input(say("专注失败","Concentration failed"),`<p>${result}</p>
    <select name="choice"><option value="lose">${say("流失法术并扣除资源","Lose spell and spend resources")}</option>
    <option value="override">${say("GM 改判：继续施法","GM override: continue casting")}</option></select>`);
  if (!ruling) return "cancel";
  if (ruling.choice==="override") return mode==="defensive"?"defensive":"passed";
  if (ruling.choice!=="lose") throw new LabError("Invalid");
  return "lost";
}
