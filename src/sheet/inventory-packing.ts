import type { Actor } from "../character/actor";
import { sealedLocaleItem } from "../content/actor-locale";

type Item=foundry.documents.Item;
export const packingKey="personalPacking";
export const packingFlag=(actor:Actor)=>actor.getFlag?.("pf1-reborn",packingKey);
export const movable=(item:Item)=>item.type==="gear" && !sealedLocaleItem(item) && !item.system.reserved &&
  !item.system.equipped && item.system.quantity>0 && !item.getFlag?.("pf1-reborn","locked");

const bags=new Set(["gear-backpack","supply-barrel","supply-basket","supply-bucket","supply-chest-small",
  "supply-belt-pouch","supply-sack","supply-saddlebags","supply-scroll-case","supply-spell-component-pouch"]);
// CRB maximum weights, not a substitute for GM adjudication of volume and individual pockets.
const dimensional=new Map([
  ["magic-bag-of-holding-type-i",250],["magic-bag-of-holding-type-ii",500],
  ["magic-bag-of-holding-type-iii",1000],["magic-bag-of-holding-type-iv",1500],["magic-handy-haversack",120]
]);
export function capacity(item:Item) {
  if (sealedLocaleItem(item) || item.system.kind!=="gear") return;
  const key=item.system.contentId??"";
  return bags.has(key)?Infinity:dimensional.get(key);
}

// The flag stores only embedded IDs. Never accept weights, exemptions or content identities from it.
function links(raw:unknown):Map<string,string> {
  if (typeof raw!=="string" || raw.length>200000) return new Map();
  try {
    const pairs:unknown=JSON.parse(raw);
    if (Array.isArray(pairs) && pairs.every(p=>Array.isArray(p) && p.length===2 &&
      p.every(id=>typeof id==="string" && /^[a-zA-Z0-9]{1,64}$/.test(id)))) {
      const result=new Map<string,string>(pairs);
      if (result.size===pairs.length) return result;
    }
  } catch { /* Invalid or obsolete packing never discounts load. */ }
  return new Map();
}

export function packing(items:readonly Item[],raw:unknown) {
  const index=new Map(items.map(item=>[item.id,item]));
  const parents=links(raw);
  const children=new Map<string,Item[]>(),weightless=new Set<string>(),overloaded=new Set<string>();
  for (const [id,parent] of parents) {
    const item=index.get(id),bag=index.get(parent);
    if (!item || !bag || !movable(item) || !movable(bag) || bag.system.quantity!==1 ||
        capacity(bag)==null || item.system.carried!==bag.system.carried) parents.delete(id);
  }
  // Reject cycles, excessive depth and nested extradimensional spaces before walking the tree.
  for (const id of parents.keys()) {
    let key:string|undefined=id,depth=0,magic=0;
    while (key) {
      if (Number.isFinite(capacity(index.get(key)!))) magic++;
      if (++depth>9 || magic>1) {
        parents.clear();
        break;
      }
      key=parents.get(key);
    }
  }
  for (const item of items) {
    const parent=parents.get(item.id);
    if (!parent) continue;
    const list=children.get(parent)??[];
    list.push(item);
    children.set(parent,list);
  }
  const branch=(item:Item):Item[]=>[item,...(children.get(item.id)??[]).flatMap(branch)];
  for (const id of children.keys()) {
    const bag=index.get(id)!,limit=capacity(bag)!;
    if (!Number.isFinite(limit)) continue;
    const contents=branch(bag).slice(1);
    const weight=contents.reduce((n,i)=>n+Math.round(i.system.weight*100)*i.system.quantity,0);
    if (weight<=limit*100) for (const i of contents) weightless.add(i.id);
    else overloaded.add(id);
  }
  return {parents,children,branch,weightless,overloaded};
}
