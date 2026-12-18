import { z } from "zod";
import type { Gear } from "../../character/rules";
import type { Bonus } from "../../spells/engine";
import magicItems from "./magic.json";
import weaponItems from "./weapons.json";
import { byOrder } from "../order";
import { sealedLocaleItem } from "../sealed";

export const subtypes=["gear","armor","shield","accessory","weapon","magic"] as const;
const amount=z.int().min(1).max(10);
const effect=z.discriminatedUnion("target",[
  z.strictObject({target:z.enum(["str","dex","con","int","wis","cha"]),type:z.literal("enhancement"),value:z.union([z.literal(2),z.literal(4),z.literal(6)])}),
  z.strictObject({target:z.literal("ac"),type:z.enum(["armor","naturalEnhancement","deflection"]),value:amount}),
  z.strictObject({target:z.literal("save"),type:z.literal("resistance"),value:amount}),
  z.strictObject({target:z.literal("speed"),type:z.literal("enhancement"),value:z.literal(10)})
]);
const magic=z.strictObject({
  cl:z.int().min(1).max(20),
  slot:z.enum(["shoulders","ring","neck","belt","headband","feet","head","wrists","none","eyes","hands","body","chest"]),
  effects:z.array(effect).max(3)
}).refine(m=>new Set(m.effects.map(e=>e.target)).size===m.effects.length && m.effects.every(e=>{
  if (e.target==="ac") return m.slot===({armor:"wrists",naturalEnhancement:"neck",deflection:"ring"})[e.type] &&
    e.value<=(e.type==="armor"?8:5);
  if (e.target==="save") return m.slot==="shoulders" && e.value<=5;
  if (e.target==="speed") return m.slot==="feet";
  return m.slot===(["str","dex","con"].includes(e.target)?"belt":"headband");
}),"Invalid equipment effect or slot");
const armor=z.strictObject({
  category:z.enum(["light","medium","heavy","shield","accessory"]),
  failure:z.int().min(0).max(100),speed30:z.int().min(0).max(30),speed20:z.int().min(0).max(20)
});
const damage={
  count:z.int().min(0).max(2),faces:z.union([z.literal(0),z.literal(2),z.literal(3),z.literal(4),
    z.literal(6),z.literal(8),z.literal(10),z.literal(12)]),
  types:z.array(z.enum(["B","P","S"])).max(3),combine:z.enum(["single","or","and","none"]),
  threshold:z.int().min(18).max(20),multiplier:z.union([z.literal(0),z.literal(2),z.literal(3),z.literal(4)])
};
const end=z.strictObject(damage);
function validEnd(d:z.infer<typeof end>) {
  const n=d.types.length;
  if (!d.count) return !d.faces && !n && d.combine==="none" && !d.multiplier && d.threshold===20;
  return d.faces>0 && d.multiplier>=2 && n>0 && new Set(d.types).size===n &&
    (n===1?d.combine==="single":d.combine==="or" || d.combine==="and");
}
const weapon=z.strictObject({...damage,
  category:z.enum(["simple","martial","exotic","ammunition","unarmed"]),
  mode:z.enum(["melee","ranged","ammunition"]),
  physical:z.enum(["bludgeoning","piercing","slashing","none"]),
  range:z.int().min(0).max(200).multipleOf(5),maximumRange:z.int().positive().max(200).optional(),
  tags:z.array(z.string().max(40).regex(/^[a-z][a-z0-9-]*$/)).max(20),
  second:end.refine(validEnd).optional()
}).refine(w=>validEnd(w) && (w.types[0]===undefined?w.physical==="none":
  w.physical===({B:"bludgeoning",P:"piercing",S:"slashing"})[w.types[0]]) &&
  (w.category==="ammunition")===(w.mode==="ammunition") && new Set(w.tags).size===w.tags.length &&
  w.tags.includes("double")===!!w.second && (!w.second || w.second.count>0) &&
  w.tags.includes("maximum-range")===(w.maximumRange!==undefined) && !(w.range && w.maximumRange) &&
  (w.mode!=="ranged" || !!w.range || !!w.maximumRange) &&
  (w.mode!=="ammunition" || (!w.count && !w.range && !w.maximumRange)),
  "Invalid weapon profile");
export const equipmentFields={
  subtype:z.enum(subtypes),price:z.int().min(0).max(1e11),weight:z.number().min(0).max(1e6),
  bundle:z.int().min(1).max(10000).optional(),manual:z.literal(true).optional(),
  category:z.enum(["adventuring","alchemical","tool","clothing","supply"]).optional(),
  defense:z.int().min(0).max(9).optional(),dexCap:z.int().min(-1).max(10).optional(),
  penalty:z.int().min(0).max(10).optional(),armor:armor.optional(),weapon:weapon.optional(),magic:magic.optional()
};
const equipment=z.object(equipmentFields);
export type Equipment=z.infer<typeof equipment>;
type InventoryStats=Partial<Pick<Equipment,"price"|"weight"|"defense"|"dexCap"|"penalty">>;
export function gearDescription(e:Equipment,zh:boolean,current:InventoryStats=e) {
  const {price,weight,defense,dexCap,penalty}=gearFacts(e,current);
  const lines=[`${price} cp · ${weight} lb${e.bundle?` · ×${e.bundle}`:""}`];
  if (e.weapon) {
    const profile=(end:NonNullable<typeof e.weapon.second>)=>[
      end.count?`${end.count}d${end.faces}`:"—",
      end.types.join(end.combine==="or"?"/":"+"),
      end.multiplier?`${end.threshold===20?"20":`${end.threshold}–20`}/×${end.multiplier}`:"—"
    ].join(" ");
    lines.push(profile(e.weapon),...(e.weapon.second?[profile(e.weapon.second)]:[]));
    if (e.weapon.range) lines.push(`${e.weapon.range} ft`);
    if (e.weapon.maximumRange) lines.push(`≤ ${e.weapon.maximumRange} ft`);
    lines.push(...e.weapon.tags);
  }
  if (e.armor) lines.push(`AC +${defense} · Dex ${dexCap===-1?"—":dexCap} · ACP ${-(penalty??0)} · ASF ${e.armor.failure}%`,
    `${e.armor.speed30}/${e.armor.speed20} ft`);
  if (e.magic) {
    lines.push(e.magic.slot,...e.magic.effects.map(m=>`${m.target} +${m.value} (${m.type})`));
    if (e.magic.effects.length) lines.push(zh?"穿戴生效，同类取高":"Equipped · highest of each type");
  }
  if (e.manual) lines.push(zh?"特殊效果手裁":"GM adjudication");
  return lines.join(" · ");
}
export function gearFacts(e:Equipment,current?:InventoryStats) {
  return {subtype:e.subtype,category:e.category??e.weapon?.category??e.armor?.category??e.magic?.slot,
    price:current?.price??e.price,weight:current?.weight??e.weight,bundle:e.bundle,manual:e.manual,weapon:e.weapon,magic:e.magic,
    ...(e.armor && {armor:e.armor,defense:current?.defense??e.defense,dexCap:current?.dexCap??e.dexCap,
      penalty:current?.penalty??e.penalty})};
}
export function validEquipment(e:Equipment) {
  const protective=["armor","shield","accessory"].includes(e.subtype);
  if ([e.defense,e.dexCap,e.penalty,e.armor].some(x=>(x!==undefined)!==protective) ||
      (e.subtype==="gear")!==!!e.category || (e.subtype==="weapon")!==!!e.weapon ||
      (e.subtype==="magic")!==!!e.magic) return false;
  if (e.armor) {
    const category=e.armor.category;
    if (e.subtype!==(category==="shield" || category==="accessory"?category:"armor")) return false;
    if (category==="accessory"?e.defense!==0:!e.defense) return false;
    const slow=category==="medium" || category==="heavy";
    if (e.armor.speed30!==(slow?20:30) || e.armor.speed20!==(slow?15:20)) return false;
  }
  if (e.weapon?.mode==="ammunition" && !e.bundle) return false;
  if (e.weapon && !e.weapon.count && !e.manual) return false;
  if (e.magic && !e.magic.effects.length && !e.manual) return false;
  return true;
}

// Select effects by a registered ID, never by instructions from an actor or an imported document.
const registry=new Map(magicItems.map(row=>[row.contentId,magic.parse(row.magic)]));
export function magicSlot(id?:string) {
  return registry.get(id??"")?.slot;
}
const weapons=new Set(weaponItems.filter(e=>e.weapon.mode!=="ammunition").map(e=>e.contentId));
export function gearSlot(g:Gear):string|undefined {
  if (g.kind!=="gear") return g.kind;
  if (g.details?.category==="weapon" || weapons.has(g.contentId??"")) return "weapon";
  return g.details?.slot || magicSlot(g.contentId);
}
const capacity=(target:string)=>target==="weapon"?Infinity:target==="ring"?2:1;
// A batch can contain competing items before any one pre-update sees the rest.
export function wornGear<T extends Gear>(gear:readonly T[]) {
  const counts=new Map<string,number>();
  return gear.filter(g=>g.carried && g.equipped && g.quantity>0 && !g.reserved && !sealedLocaleItem({system:g})).sort(byOrder).filter(g=>{
    const target=gearSlot(g);
    if (!target || target==="none") return false;
    const count=counts.get(target)??0;
    counts.set(target,count+1);
    return count<capacity(target);
  });
}
export function orderedGear(actor:foundry.documents.Actor) {
  return [...actor.items].filter(i=>i.type==="gear").sort(byOrder).map(i=>i.system);
}
export function canEquip(actor:foundry.documents.Actor,id:string|undefined,g:Gear) {
  const target=gearSlot(g);
  if (sealedLocaleItem({system:g}) || !g.carried || !g.quantity || g.reserved || !target || target==="none") return false;
  const others=[...actor.items].filter(i=>i.id!==id && i.type==="gear" && i.system.equipped &&
    i.system.carried && i.system.quantity>0 && !sealedLocaleItem(i) && gearSlot(i.system)===target);
  return others.length<capacity(target);
}
export function wornBonuses(gear:readonly Gear[]) {
  const best={str:0,dex:0,con:0,int:0,wis:0,cha:0,deflection:0,naturalEnhancement:0,armor:0,save:0,speed:0};
  for (const g of wornGear(gear)) {
    if (g.kind!=="gear") continue;
    for (const e of registry.get(g.contentId??"")?.effects??[]) {
      const key=e.target==="ac"?e.type:e.target;
      best[key]=Math.max(best[key],e.value);
    }
  }
  return best;
}

export type Pace={base:number;enhancement:number;slowed:boolean};
export function paceAt(p:Pace,enhancement=p.enhancement) {
  if (!p.base) return 0;
  const normal=p.base+enhancement;
  return p.slowed?Math.ceil(normal*2/15)*5:normal;
}

// Compare speeds after applying load to both candidates, not to their difference.
// The existing double-speed ceiling must use the pace without enhancement.
function extraSpeed(p:Pace,value:number) {
  if (value<=p.enhancement) return 0;
  return Math.max(0,Math.min(2*paceAt(p,0),paceAt(p,value))-paceAt(p));
}

// AC and saves already include worn values. Temporary sources add only the excess.
// Armor (including bracers) and shields are handled by defenseModifier.
export function aboveWorn(list:Bonus[],{worn,pace,bonusFloors={},weaponEnhancement=0}:{
  worn:ReturnType<typeof wornBonuses>;pace:Pace;bonusFloors?:Readonly<Record<string,number>>;weaponEnhancement?:number
}) {
  return list.map(b=>{
    if (b.value<=0) return b;
    if (b.stat==="speed" && b.type==="enhancement") return {...b,value:extraSpeed(pace,b.value)};
    if (b.stat==="ac" && ["armor","shield","armorEnhancement"].includes(b.type)) return b;
    const included=b.stat==="ac" && (b.type==="deflection" || b.type==="naturalEnhancement")?worn[b.type]:
      (b.stat==="save" || b.stat==="ref" || b.stat==="fearSave") && b.type==="resistance"?worn.save:0;
    const net=(target:string)=>{
      const floor=Math.max(included,bonusFloors[`${target}:${b.type}`]??0);
      // Both the attack preview and settlement subtract the permanent weapon
      // separately. Only the static excess over it is deductible here.
      const weapon=target==="attack" && b.type==="enhancement"?weaponEnhancement:0;
      return Math.max(0,b.value-Math.max(0,floor-weapon));
    };
    // A shared effect may already be included for just one of its targets.
    const value=net(b.stat==="fearSave"?"will":b.stat);
    const targets=b.stat==="save"?["fort","ref","will"]:b.stat==="ac"?["flat","flatTouch","touch","cmd"]:
      b.stat==="attack"?["cmb","touchAttack"]:b.stat==="guidance"?["attack","cmb","fort","ref","will"]:[];
    if (["skill","perception","strength","guidance"].includes(b.stat)) for (const k of Object.keys(bonusFloors))
      if (k.startsWith("skill:") && k.endsWith(`:${b.type}`)) targets.push(k.slice(0,k.lastIndexOf(":")));
    const perTarget:Record<string,number>={};
    if (b.stat==="attack" && b.type==="enhancement") {
      if (value!==b.value) perTarget.weaponMagic=b.value;
      targets.push("genericAttack");
    }
    for (const target of targets) {
      const amount=net(target);
      if (amount!==value) perTarget[target]=amount;
    }
    if (Object.keys(perTarget).length) return {...b,value,perTarget};
    return value===b.value?b:{...b,value};
  });
}
