import { classes } from "../spells/schema";

export const abilities=["str","dex","con","int","wis","cha"] as const;
export const jobs=[...classes,"barbarian","fighter","monk","rogue"] as const;
export const races=["human","elf","dwarf","gnome","halfling","halfElf","halfOrc"] as const;
export const choices=["animal","domain","hunter","allies","familiar","object","fastStealth","bleedingAttack",
  "combatTrick","surpriseAttack","resiliency","slowReactions","minorMagic","majorMagic",
  "finesseRogue","ledgeWalker","quickDisable","standUp","trapSpotter","defensiveRoll"] as const;
