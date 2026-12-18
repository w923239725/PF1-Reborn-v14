import { classes } from "../spells/schema";

export const abilities=["str","dex","con","int","wis","cha"] as const;
export const jobs=[...classes,"barbarian","fighter","monk","rogue"] as const;
export const races=["human","elf","dwarf","gnome","halfling","halfElf","halfOrc"] as const;
export const choices=["animal","domain","hunter","allies","familiar","object","fastStealth","bleedingAttack",
  "combatTrick","surpriseAttack","resiliency","slowReactions","minorMagic","majorMagic",
  "finesseRogue","ledgeWalker","quickDisable","standUp","trapSpotter","defensiveRoll"] as const;

export function choiceList(job:typeof jobs[number],rank:number) {
  if (job==="druid" && rank===1) return ["animal","domain"];
  if (job==="ranger" && rank===4) return ["hunter","allies"];
  if (job==="wizard" && rank===1) return ["familiar","object"];
  if (job==="rogue" && rank%2===0) return choices.slice(6).filter(v=>v!=="defensiveRoll" || rank>=10);
  return [];
}
