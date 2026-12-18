import type { Actor } from "../character/actor";
import { catalogById } from "../content/catalog";
import { itemView } from "../content/view";
import { sealedLocaleItem } from "../content/sealed";
import { decision } from "../governance/policy";
import { visibleSource } from "../governance/registry";
import type { ItemDetails } from "../item/contract";
import { itemDetails } from "../item/details";
import { scope } from "./authority";
import { LabError } from "./settlement";
import type { Scheme } from "../rules/loadout";

type Item=foundry.documents.Item;
export const ammoKey="attackAmmo";
export function readable(actor:Actor,item:Item,user:LabUser,check=decision(undefined,undefined,user)) {
  return item.parent===actor && actor.items.get(item.id)===item && item.visible &&
    item.testUserPermission(user,"OBSERVER") && !sealedLocaleItem(item) &&
    !Reflect.get(item.system,"private") && !Reflect.get(item.system,"secret") && visibleSource(item.system,check,user);
}
function carried(a:Actor,i:Item,user:LabUser,policy=decision(undefined,undefined,user)) {
  const s=i.system;
  if (i.type!=="gear" || !s.carried || !Number.isSafeInteger(s.quantity) || s.quantity<1 ||
      s.reserved || s.identified===false || i.getFlag?.(scope,"locked")) return false;
  return readable(a,i,user,policy) && policy(s).availability==="allowed";
}

export function equippedWeapon(a:Actor,i:Item,user:LabUser) {
  if (!i.system.equipped || !carried(a,i,user)) return;
  try {
    const d=itemDetails(i);
    if (d.category==="weapon") return d;
  } catch {return;}
}

export function ammoType(item:Item,d:ItemDetails) {
  const key=d.ammo?.normalize("NFKC").trim().toLowerCase().replace(/^weapon-/,"");
  if (key) {
    if (["arrow","arrows","箭","箭矢"].includes(key)) return "arrows";
    if (["bolt","bolts","弩矢","弩箭"].includes(key)) return "crossbow-bolts";
    if (["bullet","bullets","弹丸","投石索弹丸"].includes(key)) return "sling-bullets";
    return key;
  }
  const content=item.system.contentId??"";
  if (/^weapon-(composite-)?(long|short)bow$/.test(content)) return "arrows";
  if (/^weapon-(repeating-)?(heavy|light|hand)-crossbow$/.test(content))
    return content.includes("repeating")?"repeating-crossbow-bolts":"crossbow-bolts";
  if (content==="weapon-blowgun") return "blowgun-darts";
  if (content==="weapon-sling" || content==="weapon-halfling-sling-staff") return "sling-bullets";
  const entry=catalogById.get(content);
  if (entry?.type==="gear" && entry.weapon?.mode==="ammunition") return content.slice("weapon-".length);
  return "";
}

export function ammunition(a:Actor,items:readonly Item[],user:LabUser) {
  const policy=decision(undefined,undefined,user);
  return items.flatMap(item=>{
    const s=item.system;
    if (s.equipped || s.technique || s.product || !carried(a,item,user,policy)) return [];
    let d:ItemDetails;
    try {d=itemDetails(item);} catch {return [];}
    const kind=ammoType(item,d);
    if (d.category!=="loot" || !kind) return [];
    const entry=catalogById.get(s.contentId??"");
    const bundle=entry?.type==="gear" && entry.weapon?.mode==="ammunition"?entry.bundle??1:1;
    // Quantity is the number of packs. Charges describe only the open pack;
    // unopened packs stay intact and fractional quantities never enter inventory.
    const open=d.charges??bundle;
    if (open<1 || open>bundle || d.maximum!=null && d.maximum!==bundle) return [];
    const total=(s.quantity-1)*bundle+open;
    const view=itemView(item);
    return [{item,kind,bundle,total,id:item.id,aliases:view.aliases,label:`${view.name} × ${s.quantity} (${total})`}];
  }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export type Stock=ReturnType<typeof ammunition>;

export function weaponStock(a:Actor,scheme:Scheme|undefined,stock:Stock,user:LabUser) {
  if (!scheme || scheme.group!==`weapon_${scheme.id}`) return {rows:stock,kind:"",weapon:undefined,selected:undefined};
  const weapon=a.items.get(scheme.id),d=weapon && equippedWeapon(a,weapon,user);
  if (!weapon || !d) throw new LabError("Conflict");
  const kind=ammoType(weapon,d);
  const rows=stock.filter(r=>r.kind===kind);
  const preferred=weapon.getFlag?.(scope,ammoKey);
  const selected=preferred?rows.find(r=>r.id===preferred):rows[0];
  return {weapon,rows,kind,selected};
}

export function requireAmmo(a:Actor,id:string,shots:number,request?:string) {
  const scheme=a.system.loadout?.profiles.find(s=>s.id===id);
  if (!scheme || scheme.group!==`weapon_${scheme.id}`) return;
  const author=request?game.messages.get(request)?.author:game.user;
  if (!author || !a.testUserPermission(author,"OWNER")) throw new LabError("Blocked");
  const {kind,selected}=weaponStock(a,scheme,ammunition(a,[...a.items],author),author);
  if (kind && (a.isToken || !selected || !Number.isSafeInteger(shots) || shots<1 || selected.total<shots))
    throw new LabError("Blocked");
  return selected?.id;
}

export function remainingStock(total:number,bundle:number,shots:number) {
  if (![total,bundle,shots].every(Number.isSafeInteger) || shots<1 || shots>24 || bundle<1 || total<shots)
    throw new LabError("Blocked");
  const remaining=total-shots;
  return {quantity:Math.ceil(remaining/bundle),open:remaining%bundle||bundle};
}
