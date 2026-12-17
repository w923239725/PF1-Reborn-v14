import { creature } from "./contract";
import samples from "./samples.json";

export const examples=samples.creatures.map(row=>creature.parse(row));
export const samplePack="pf1-reborn-forms";
export const sampleBook={id:"bestiary",en:"Bestiary",cn:"怪物图鉴"};
export const sampleRefs=examples.map(c=>({contentId:c.contentId,sourcePack:samplePack,sourceBook:sampleBook,
  type:"npc",cn:{name:c.cn},en:{name:c.name}}));
