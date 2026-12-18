import { buffSpells } from "../item/buff";
import { LabError } from "../lab/settlement";
import { byId } from "../spells/catalog";
import { timerAbilityBonus, timerBonuses, type Timed } from "../time/effects";
import { say } from "../ux/settings";

export const buffGroups=[
  ["temp","临时","Temporary"],["spell","法术","Spell"],["feat","特性","Feature"],
  ["perm","永久","Permanent"],["item","物品","Item"],["misc","杂项","Miscellaneous"]
] as const;
export const durationUnits=[
  ["rounds","轮",6],["minutes","分钟",60],["hours","小时",3600],["days","天",86400],["permanent","永久",0]
] as const;

export function buffEnd(duration?:string) {
  if (!duration || duration==="permanent") return;
  const match=/^([1-9]\d{0,5}) (round|minute|hour|day)s?$/.exec(duration);
  const unit=match && durationUnits.find(([key])=>key===match[2]+"s");
  if (!match || !unit) throw new LabError("Invalid");
  const end=Math.floor(game.time.worldTime)+Number(match[1])*unit[2];
  if (!Number.isSafeInteger(end)) throw new LabError("Invalid");
  return end;
}

export function buffPreset(id:string,cl?:number) {
  if (!buffSpells.has(id) || !byId.has(id)) throw new LabError("Invalid");
  const level=cl??(["haste","heroism","prayer"].includes(id)?5:
    ["mage-armor","shield","bless","resistance"].includes(id)?1:3);
  const unit=id==="mage-armor"?"hours":["haste","prayer"].includes(id)?"rounds":"minutes";
  const amount=id==="resistance"?1:(id==="barkskin" || id==="heroism"?10:1)*level;
  const timer:Timed={kind:"spell",key:id,level,id:"",end:0};
  const ability=timerAbilityBonus(timer);
  const summary=ability?`${ability.ability.toUpperCase()} +${ability.value} ${say("增强","enhancement")}`:
    timerBonuses(timer).filter(b=>id!=="prayer" || b.value>0)
      .map(b=>`${b.stat} ${b.value>=0?"+":""}${b.value} (${b.type})`).join(" · ");
  return {level,unit,amount,summary:summary||say("效果由 GM 裁定","Resolve effect manually"),duration:`${amount} ${unit}`};
}
