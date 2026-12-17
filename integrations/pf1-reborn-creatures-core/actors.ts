import { baseCreature, routes } from "../../src/forms/bestiary";
import { summonStats } from "../../src/forms/mechanics";
import { shapeFor } from "../../src/forms/shapes";
import { roles, typeRules, type CoreTemplate } from "../../src/forms/statblock";
import { loadout } from "../../src/rules/loadout";
import { arraySchema } from "../../src/defense/model";
import { creatureSchema } from "../../src/content/character";

export function nativeActor(t:CoreTemplate) {
  const {registration:{coreId},uses}=t,r=typeRules(t.record);
  const c=baseCreature(r,coreId);
  const stats=summonStats({...c,entry:{record:r,mode:"monster",level:0}},false,undefined,true);
  const width=r.space/5;
  const traits=[...r.subtypes,...roles.filter(k=>uses[k].length),
    ...uses.familiar.map(v=>`familiar-${v.tier}`),...uses.companion.map(v=>`companion-${v.tier}`)];
  const creature=creatureSchema.parse({contentId:coreId,sourcePack:"pf1-reborn-creatures-core",sourceBook:r.sourceBook,
    level:r.hd,challengeRating:r.cr,creatureType:r.creatureType,traits:[...new Set(traits)]});
  loadout.parse(stats.loadout);
  arraySchema.parse(stats.defenseArray);
  const options=routes(t);
  if (new Set(options.map(o=>o.key)).size!==options.length) throw Error(`Duplicate option: ${coreId}`);
  for (const {c:option} of options) {
    const {mode,level}=option.entry!;
    if (mode==="monster" || mode==="ally") {
      const value=summonStats(option,false);
      loadout.parse(value.loadout);
      arraySchema.parse(value.defenseArray);
    } else if (!shapeFor(option,mode,level)) throw Error(`Unsupported mapped form: ${coreId} ${mode} ${level}`);
  }
  return {_id:coreId.slice(-16),_key:`!actors!${coreId.slice(-16)}`,name:r.name,type:"npc",img:c.img,
    flags:{"pf1-reborn":{formTemplate:t}},prototypeToken:{actorLink:false,width,height:width,texture:{src:c.img}},
    system:{...stats,creature,secret:false,venue:"none",summary:[stats.summary,...traits].filter(Boolean).join(" · ")},
    items:[],effects:[],folder:null,sort:0};
}
