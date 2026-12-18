import icons from "./icons.json";
import { lookupArt } from "../sdk/display";
import { catalogByDoc } from "./catalog";
import { packEntry } from "../governance/registry";

const builtin = new Set<string>(Object.values(icons));
const systemPacks = new Set(["pf1-reborn.content","pf1-reborn.spells","pf1-reborn.sizes"]);

export function builtinIcon(value:unknown) {
  return typeof value==="string" && builtin.has(value) ? value : undefined;
}

// Resolve only visible catalog rows. A local art provider never changes the saved document.
export function catalogArt(pack:LabPack, id:string) {
  if (pack.documentName!=="Item" || !pack.visible || !pack.testUserPermission(game.user,"OBSERVER")) return;
  const row=pack.index?.get(id);
  if (!row || row.system?.identified===false || row.system && Reflect.get(row.system,"seal")) return;
  const entry=systemPacks.has(pack.collection)?catalogByDoc.get(id):packEntry(pack.collection,id);
  if (!entry || entry.contentId!==row.system?.contentId) return;
  const fallback=builtinIcon(row.img);
  if (!fallback) return;
  const art=lookupArt({contentId:entry.contentId,name:entry.en.name});
  return art?.portrait??art?.token??fallback;
}
