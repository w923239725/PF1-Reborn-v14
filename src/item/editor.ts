import { skills } from "../character/skills";
import { dice } from "../character/rules";
import { sealedLocaleItem } from "../content/actor-locale";
import { catalogById } from "../content/catalog";
import { itemView, readableItem } from "../content/view";
import { LabError } from "../lab/settlement";
import { packing, packingFlag } from "../sheet/inventory-packing";
import type { ItemAction, ItemCategory, ItemDetails, ItemEdit } from "./contract";
import { itemDetails, validateDetails } from "./details";

type Item=foundry.documents.Item;
export const tabs=[
  ["description","描述","Description"],["details","详情","Details"],["changes","修正","Changes"],
  ["actions","动作","Actions"],["contents","内容","Contents"],["links","关联","Links"],["advanced","高级","Advanced"]
] as const;
export type Tab=typeof tabs[number][0];
type Field=Exclude<keyof ItemDetails,"actions"|"activeAction"|"changes"|"category"|"skill"|"expiresAt"|"notes"|"prerequisites">;
const aura=["level","school"] as const;
const uses=["charges","maximum"] as const;
const crafted=["material","masterwork","enhancement"] as const;
const armor=["subType","slot",...crafted,"failure",...aura] as const;
const ability=["subType","level","bindings",...uses] as const;
export const slots:Record<ItemCategory,readonly Field[]>={
  weapon:["subType","grip","count","faces","flat","physical","threshold","multiplier","range","reach","ammo",...crafted,...aura],
  armor,shield:armor,magic:["subType","slot",...aura,...uses,"material","spell"],
  consumable:["subType","spell",...aura,...uses,"duration","save","sr"],
  container:["subType","capacity","weightPercent","material",...aura],
  loot:["subType","material","ammo",...uses,"level"],
  spell:["level","bindings","school","subSchool","descriptors","components","time","distance","area","target","duration","save","sr"],
  feat:ability,trait:ability,buff:["subType","duration","spell"],
  class:["subType","level","bindings"],race:["subType","level","bindings"],skill:["subType","level"]
};

// These are descriptive notes, not additional executable rules. Keep the section
// readable outside the editor and only consume complete, well-formed sections.
const common="hp hardness broken aura";
const grants="proficiencies classSkills";
const charges="usesFormula costFormula recharge";
const protection=`${common} size proficient ${grants}`;
const feature=`abilityType traitType racialPoints crOffset ${charges} ${grants}`;
const manual:Record<ItemCategory,string>={
  weapon:`${common} size hands weaponGroup proficient alignment bane`,
  armor:protection,shield:protection,magic:`aura command ${charges} ${grants}`,
  consumable:`aura magicType pricePerUse ${charges}`,container:"aura",loot:"excludeValue",
  spell:"materialCost focus atWill domainSlot prepared remaining clOffset slOffset dcOffset slotCost pointCost template healing",
  feat:feature,trait:feature,buff:`tick conditions hideToken ${grants}`,
  class:`hitDie bab fort ref will skillPoints alignment wealth magicType progression castingAbility preparation domainSlot cantrips fcb ${grants}`,
  race:`creatureType size quadruped land fly swim climb burrow languages bonusLanguages ${grants}`,skill:""
};
export const recordKeys=(category:ItemCategory)=>manual[category].split(" ").filter(Boolean);
const known=new Set(Object.values(manual).flatMap(keys=>keys.split(" ")));
const marker="[PF1 · Details]\n";
export function splitNotes(notes="") {
  const index=notes.lastIndexOf(marker);
  const entries:Record<string,string>={};
  if (index<0 || index && !notes.slice(0,index).endsWith("\n\n")) return {notes,entries};
  for (const line of notes.slice(index+marker.length).split("\n")) {
    const match=/^([a-zA-Z]+): (.+)$/.exec(line);
    if (!match || !known.has(match[1]) || Object.hasOwn(entries,match[1])) return {notes,entries:{} as Record<string,string>};
    entries[match[1]]=match[2];
  }
  return {notes:notes.slice(0,Math.max(0,index-2)),entries};
}
export function joinNotes(notes:string,entries:Record<string,string>) {
  const lines=Object.entries(entries).filter(([key,v])=>known.has(key) && v).map(([key,v])=>`${key}: ${v}`);
  return lines.length?`${notes?notes+"\n\n":""}${marker}${lines.join("\n")}`:notes;
}

export function firstAction(category:ItemCategory,name:string):ItemAction {
  const weapon=category==="weapon",armor=category==="armor" || category==="shield";
  const template=weapon?"weapon":armor?"armor":category==="buff"?"buff":
    ["magic","consumable","container","loot"].includes(category)?"wondrous":"special";
  return {name:name.slice(0,100),technique:{template,action:"standard",attack:weapon?"normal":"none",bonus:0,
    save:"none",check:"negate",dc:10,sr:false,cl:1,uses:0,parts:[]}};
}
export function removeAction(d:ItemDetails,index:number) {
  if (!d.actions?.[index]) return;
  const active=d.activeAction??0;
  d.actions.splice(index,1);
  if (!d.actions.length) delete d.activeAction;
  else d.activeAction=Math.min(d.actions.length-1,active>index?active-1:active);
}

export function buildItemViewModel(item:Item) {
  if (sealedLocaleItem(item)) throw new LabError("Blocked");
  const s=item.system,d=structuredClone(itemDetails(item));
  const v:ItemEdit={name:item.name,summary:s.summary??"",details:d};
  if (item.type==="gear") {
    const {quantity,weight,price,carried,equipped,defense,dexCap,penalty,restrictive,heavy}=s;
    v.gear={quantity,weight,price,carried,equipped,defense,dexCap,penalty,restrictive,heavy};
  } else v.enabled=s.enabled!==false;
  const entry=catalogById.get(s.contentId??"");
  if (d.category==="skill" && !d.skill) {
    const skill=entry?.type==="skill"?skills.find(row=>row.id===entry.key):undefined;
    d.skill={rank:s.rank??0,ability:skill?.ability??"int",classSkill:false,trained:!!skill?.trained,acp:!!skill?.penalty,background:false};
  }
  const record=splitNotes(d.notes);
  if (d.category==="race" && entry?.type==="race") {
    record.entries.land??=String(entry.speed);
    record.entries.size??=entry.size;
  }
  if (d.category==="class" && entry?.type==="class" && entry.key!=="magus") {
    record.entries.hitDie??=`d${dice[entry.key]}`;
    record.entries.classSkills??=skills.filter(skill=>skill.classes.includes(entry.key)).map(skill=>skill.en).join(", ");
  }
  const cached=new Map<ItemCategory,Partial<ItemDetails>>();
  return {value:v,record,product:s.product,contentId:s.contentId,legacy:s.house?.entries??[],
    changeCategory(category:ItemCategory) {
      if (category===d.category) return;
      cached.set(d.category,{...d});
      for (const key of slots[d.category]) {
        if (key==="subType" || !slots[category].includes(key)) delete d[key];
      }
      d.category=category;
      const previous=cached.get(category);
      if (previous) for (const key of slots[category]) {
        if (d[key]===undefined && previous[key]!==undefined) Reflect.set(d,key,previous[key]);
      }
    },
    result():ItemEdit {
      const notes=joinNotes(record.notes,record.entries);
      return {...v,details:validateDetails({...d,...(notes || d.notes!==undefined?{notes}:{})})};
    }
  };
}
export type ItemViewModel=ReturnType<typeof buildItemViewModel>;

export function containerRows(item:Item) {
  const actor=item.parent;
  if (!actor || !actor.isOwner || !actor.testUserPermission(game.user,"OWNER") || actor.items.get(item.id)!==item) return [];
  const allowed=(i:Item)=>i.parent===actor && actor.items.get(i.id)===i && i.type==="gear" &&
    !sealedLocaleItem(i) && readableItem(i) && !Reflect.get(i.system,"private") && !Reflect.get(i.system,"secret");
  const bags=packing([...actor.items].filter(allowed),packingFlag(actor));
  return bags.branch(item).slice(1).map(i=>{
    const {quantity,price,weight}=i.system;
    return {id:i.id,label:itemView(i).name,quantity,price:price*quantity,weight:weight*quantity,
      carried:(bags.weights.get(i.id)??weight)*quantity,
      async open() {
        if (!allowed(i) || !allowed(item) || !actor.isOwner) throw new LabError("Conflict");
        await i.sheet.render({force:true});
      }};
  });
}
