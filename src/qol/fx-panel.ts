import { cn, designated } from "../character/actor";
import { readableItem } from "../content/view";
import { ensureSettled, equal } from "../economy/ledger";
import { itemRefs } from "../governance/changes";
import { decision } from "../governance/policy";
import { resourceId } from "../governance/sources";
import { checkGM } from "../lab/authority";
import { pending } from "../lab/battle-state";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { compatible, deviceOnly, technique } from "../rules/technique";
import { slotKey } from "../spells/books";
import { byId } from "../spells/catalog";
import { button, esc, input, text as spellText } from "../spells/display";
import { planSpell } from "../spells/metamagic";
import type { Meta } from "../spells/meta-contract";
import { isBook, type Book, type SpellDefinition } from "../spells/schema";
import { fxColors, fxPreset, fxStyles, type FxPreset } from "./fx";

type Actor=foundry.documents.Actor;
type Item=foundry.documents.Item;
const text=(zh:string,en:string)=>cn()?zh:en;
const title=()=>text("特效绑定","Effect binding");
const bookTitle=()=>text("法术书特效","Spellbook effects");
const saveLabel=()=>text("保存","Save");
const styles={
  none:["无特效","No effect"],slash:["挥砍","Slash"],thrust:["突刺","Thrust"],
  arrow:["箭矢","Arrow"],beam:["光束","Beam"],burst:["爆发","Burst"],aura:["灵光","Aura"]
} as const;
const colors={
  gold:["金色","Gold"],crimson:["深红","Crimson"],azure:["蔚蓝","Azure"],emerald:["翡翠绿","Emerald"],
  violet:["紫色","Violet"],frost:["冰霜","Frost"],flame:["火焰","Flame"]
} as const;
const option=(value:string,label:string,selected=false)=>
  `<option value="${esc(value)}"${selected?" selected":""}>${esc(label)}</option>`;
const label=(name:string,control:string)=>`<label>${esc(name)}${control}</label>`;
const localized=(pair:readonly [string,string])=>text(...pair);

export function fxFields(value:unknown) {
  const {data:prior}=fxPreset.safeParse(value);
  return `<fieldset data-fx-preset><legend>${esc(title())}</legend>
    ${label(text("样式","Style"),`<select name="fxStyle" data-fx-style>${option("",text("未绑定（清除）","Unbound (clear)"),!prior)}
      ${fxStyles.map(key=>option(key,localized(styles[key]),key===prior?.style)).join("")}</select>`)}
    ${label(text("颜色","Color"),`<select name="fxColor" data-fx-color>
      ${fxColors.map(key=>option(key,localized(colors[key]),key===(prior?.color??fxColors[0]))).join("")}</select>`)}
    ${label(text("可选素材键","Optional asset key"),`<input name="fxAsset" data-fx-asset maxlength="128"
      placeholder="jb2a.xxx" value="${esc(prior?.asset??"")}">`)}
  </fieldset>`;
}

export function parseFxFields(data:Record<string,unknown>):FxPreset|undefined {
  const {fxStyle,fxColor,fxAsset}=data;
  if (typeof fxAsset!=="string") throw new LabError("Invalid");
  const result=fxPreset.safeParse({style:fxStyle===""?"none":fxStyle,color:fxColor,...(fxAsset!=="" && {asset:fxAsset})});
  if (!result.success) throw new LabError("Invalid");
  return fxStyle===""?undefined:result.data;
}

const inPack=(doc:Actor|Item)=>"pack" in doc && !!doc.pack;
const liveActor=(a:Actor)=>a.isOwner && a.visible && !inPack(a) && !a.isToken &&
  (!a.token || a.token.actorLink) && game.actors.get(a.id)===a;
const actorPending=(a:Actor)=>[...game.combats].some(c=>pending(c) && c.turns.some(t=>t.actor?.uuid===a.uuid));
function liveItem(i:Item) {
  if (inPack(i) || !i.isOwner || !readableItem(i)) return false;
  const a=i.parent;
  if (a ? !liveActor(a) || a.items.get(i.id)!==i || a.system.venue==="market" :
    ![...game.items].some(item=>item===i)) return false;
  if (i.type==="gear" && (i.system.identified===false || i.system.reserved)) return false;
  const t=technique.safeParse(i.system.technique);
  if (!(i.type==="spell" || i.type==="gear" && deviceOnly(i) || t.success && compatible(i,t.data.template))) return false;
  const check=decision();
  return itemRefs(i.system).every(ref=>check(ref).availability==="allowed");
}

async function editItem(item:Item) {
  checkGM();
  const parent=item.parent;
  const verify=()=>{
    checkGM();
    if (item.parent!==parent || !liveItem(item)) throw new LabError("Conflict");
    if (parent && actorPending(parent)) throw new LabError("Pending");
  };
  verify();
  const image=()=>JSON.stringify([item.name,item.type,item._stats.modifiedTime,item.toObject().system]);
  const expected=image();
  const prior=item.system.fxPreset;
  const data=await input(title(),`<p>${esc(item.name)}</p>${fxFields(prior)}`,saveLabel());
  if (!data) return;
  const value=parseFxFields(data)??null;
  await turnWrite(async()=>{
    verify();
    if (image()!==expected) throw new LabError("Conflict");
    await ensureSettled();
    verify();
    if (image()!==expected) throw new LabError("Conflict");
    if (equal(prior??null,value)) return;
    if (value && prior!=null && !fxPreset.safeParse(prior).success) throw new LabError("Invalid");
    // The inventory guard rejects top-level item field replacement operators.
    const changes={"system.fxPreset":value && {...value,
      ...(prior?.asset!==undefined && value.asset===undefined && {"-=asset":null})}};
    if (!await item.update(changes)) throw new LabError("Uncertain");
    verify();
    if (!equal(item.system.fxPreset??null,value)) throw new LabError("Uncertain");
  });
}

function bookSpells(a:Actor) {
  const check=decision(), spells=new Map<string,SpellDefinition>();
  const separate=new Set([...a.items].filter(i=>i.type==="spell" && i.parent===a && readableItem(i))
    .map(i=>i.system.contentId));
  const offer=(id:string,book:Book,level:number,meta?:Meta[])=>{
    if (spells.has(id) || separate.has(id) || !resourceId.safeParse(id).success ||
        check({contentId:id}).availability!=="allowed") return;
    const spell=byId.get(id);
    if (!spell) return;
    if (meta===undefined) {
      if (!spell.bindings.some(b=>b.book===book && b.level===level)) return;
    } else {
      try { if (planSpell(spell,book,1,meta).level!==level) return; }
      catch (error) { if (error instanceof RangeError) return; throw error; }
    }
    spells.set(id,spell);
  };
  for (const [key,row] of Object.entries(a.system.spellSlots??{})) {
    const [book,rank]=key.split("-");
    const level=Number(rank);
    if (!row || !isBook(book) || !Number.isInteger(level) || level<0 || level>9 || key!==slotKey(book,level) ||
        check({contentId:`class-${book}`}).availability!=="allowed") continue;
    for (const id of [...(row.known??[]),...(row.prepared??[]),...(row.special?[row.special]:[])]) offer(id,book,level);
    for (const p of row.metamagic??[]) if (p?.meta) offer(p.spell,book,level,p.meta);
  }
  return spells;
}

function storedSpellFx(a:Actor,id:string) {
  const values=a.system.spellFx;
  return values && Object.hasOwn(values,id)?values[id]:undefined;
}

async function editBook(a:Actor) {
  const verify=()=>{
    checkGM();
    if (!liveActor(a)) throw new LabError("Conflict");
    if (actorPending(a)) throw new LabError("Pending");
  };
  verify();
  const choices=bookSpells(a);
  if (!choices.size) return ui.notifications.info(text("没有可绑定的已知或已准备法术。","No known or prepared spell available for binding."));
  const image=()=>JSON.stringify([a.system.spellSlots,a.system.spellFx]);
  const expected=image();
  const picked=await input(bookTitle(),label(text("法术","Spell"),`<select name="fxSpell" data-fx-spell>
    ${[...choices].map(([id,spell])=>option(id,spellText(spell).name)).join("")}</select>`));
  if (!picked) return;
  const spell=typeof picked.fxSpell==="string"?choices.get(picked.fxSpell):undefined;
  if (!spell) throw new LabError("Invalid");
  const recheck=()=>{
    verify();
    if (expected!==image() || bookSpells(a).get(spell.id)!==spell) throw new LabError("Conflict");
  };
  recheck();
  const prior=storedSpellFx(a,spell.id);
  const data=await input(title(),`<p>${esc(spellText(spell).name)}</p>${fxFields(prior)}`,saveLabel());
  if (!data) return;
  const value=parseFxFields(data);
  await turnWrite(async()=>{
    recheck();
    await ensureSettled();
    recheck();
    if (equal(prior,value)) return;
    if (!await a.update({[`system.spellFx.${value?"==":"-="}${spell.id}`]:value??null})) throw new LabError("Uncertain");
    verify();
    if (bookSpells(a).get(spell.id)!==spell || !equal(storedSpellFx(a,spell.id),value)) throw new LabError("Uncertain");
  });
}

export function initFxPanel() {
  for (const hook of ["renderGearSheet","renderSpellSheet"] as const) Hooks.on(hook,({item},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.querySelector("[data-reborn=fxPreset]") || !designated() || !liveItem(item)) return;
    button(root,"fxPreset",()=>editItem(item),true);
    root.lastElementChild!.textContent=title();
  });
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || root.querySelector("[data-reborn=spellFx]") || !designated() || !liveActor(actor)) return;
    const check=decision();
    if (!Object.entries(actor.system.spellSlots??{}).some(([key,r])=>
      (r.known?.length || r.prepared?.length || r.special || r.metamagic?.length) &&
      check({contentId:`class-${key.split("-")[0]}`}).availability==="allowed")) return;
    button(root,"spellFx",()=>editBook(actor),true);
    root.lastElementChild!.textContent=bookTitle();
  });
}
