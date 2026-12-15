import { character, cn, stamp } from "../character/actor";
import { nameOf, switchLoadout } from "../character/loadout";
import { classPools } from "../content/character";
import { poolControls, poolUnit, spendResource } from "../content/panel";
import { itemView, readableItem } from "../content/view";
import { flow } from "../flow";
import { difficulty, displayUsesLeft, useScheme, useTechnique } from "../lab/actions";
import { battleMenu, quickStrike } from "../lab/battle";
import { disabled, member } from "../lab/battle-state";
import { request } from "../lab/foundry";
import { toggle } from "../lab/options";
import { activeStances, committedStances, stance } from "../lab/relations";
import { canSpend, turnText, type ActiveTurn } from "../lab/turn";
import { selected, switches, type Scheme } from "../rules/loadout";
import { technique } from "../rules/technique";
import { available, spontaneous } from "../spells/books";
import { castMenu, checkMenu, spellStats } from "../spells/cast";
import { allSpells, byId } from "../spells/catalog";
import { deviceAction, devices } from "../spells/consumable";
import { deviceMenu } from "../spells/device-panel";
import { text, tr } from "../spells/display";
import { bonuses } from "../spells/effects";
import { assistedFormula, scale } from "../spells/engine";
import { metaAvailable, metaChoices, planSpell, restrictedUsed } from "../spells/metamagic";
import type { Meta } from "../spells/meta-contract";
import { damageProfile } from "../spells/profile";
import { binding, isBook, supportsInnate } from "../spells/schema";
import { battle, label, type Focus, type Tile } from "./turn";

export const tabs=["attacks","spells","items","powers"] as const;
export type Tab=typeof tabs[number];
const signed=(n:number)=>n>=0?`+${n}`:String(n);
const current=(turn:ActiveTurn)=>member(turn.combat,turn.combat.combatant!.id);
const cost=(action:string)=>action==="manual"?tr("manualAction"):turnText(action);

function attackTip(turn:ActiveTurn,scheme:Scheme|undefined,full:boolean) {
  const {actor,combat}=turn;
  const source=scheme && scheme.id!==actor.system.loadout.active?
    actor.clone({"system.loadout.active":scheme.id},{keepId:true}):actor;
  const p=current(turn);
  const from={...p,id:p.id,actor:source,token:p.token};
  const ranged=scheme?.style==="bow" || source.system.magic.bow;
  const profile=damageProfile(source,bonuses(combat,from),ranged);
  const active=stance(combat,from,false,ranged);
  const parts=profile.parts?.map(part=>`${part.count}d${part.faces}${signed(part.flat)} ${nameOf(part.type)}`)??[];
  if (profile.extraD6) parts.push(`${profile.extraD6}d6`);
  const type=scheme?nameOf(scheme.type)+(scheme.also?`/${nameOf(scheme.also)}`:""):nameOf("physical");
  const base=`${profile.count}d${profile.faces}${signed(profile.flat+active.damage)} ${type}`;
  return [`${label("base")} ${signed(source.system.attack.base+active.attack)}`,
    `${label("damage")} ${[base,...parts].join(" + ")}`,`${label("critical")} ${profile.threshold}–20 ×${profile.multiplier}`,
    `${label("cost")} · ${cost(full?"full":"standard")}`,label("pointer")].join("\n");
}
function attacks({actor,gm}:Focus,turn:ActiveTurn):Tile[] {
  const weapon=selected(actor),id=weapon?.id??"";
  const strike=gm?()=>quickStrike(turn,flow()):turn.token.actorLink && !actor.isToken &&
    actor.type==="character" && game.actors.get(actor.id)===actor?()=>request(actor,"normal","physical"):undefined;
  const rows:Tile[]=[{key:"strike",name:`${gm?"":label("request")+" · "}${label("attack")}`,icon:"strike",
    reference:id,hint:()=>attackTip(turn,weapon,false),run:canSpend(turn,"standard")?strike:undefined},
    {key:"full",name:label("full"),icon:"full",reference:id,hint:()=>attackTip(turn,weapon,true),
      run:gm && canSpend(turn,"full")?()=>useScheme(actor,id,true):undefined}];
  for (const s of actor.system.loadout.profiles) {
    const active=s.id===id;
    rows.push({key:`scheme:${s.id}`,name:s.name,icon:s.style==="bow"?"ranged":"scheme",pressed:active,
      hint:()=>`${turnText("Scheme")}\n${attackTip(turn,s,false)}`,
      run:gm && turn.token.actorLink && !active?()=>switchLoadout(actor,s.id):undefined});
    if (gm && !turn.token.actorLink && !active) {
      rows.push({key:`single:${s.id}`,name:`${s.name} · ${label("attack")}`,icon:"strike",hint:()=>attackTip(turn,s,false),
        run:canSpend(turn,"standard")?()=>useScheme(actor,s.id,false):undefined},
      {key:`series:${s.id}`,name:`${s.name} · ${label("full")}`,icon:"full",hint:()=>attackTip(turn,s,true),
        run:canSpend(turn,"full")?()=>useScheme(actor,s.id,true):undefined});
    }
  }
  if (gm) rows.push({key:"check",name:label("check"),icon:"check",hint:turnText("Check"),run:()=>checkMenu(turn)},
    {key:"more",name:label("manual"),icon:"more",hint:turnText("Battle"),run:()=>battleMenu(turn,flow())});
  return rows;
}

export function circles(actor:Focus["actor"]) {
  return Object.entries(actor.system.spellSlots).flatMap(([key,row])=>{
    const [book,n]=key.split("-");
    if (!isBook(book) || !/^\d$/.test(n) || !row.capacity && !row.special) return [];
    const special=Number(restrictedUsed(row));
    const left=Math.max(0,row.capacity-row.spent.length+special)+Number(!!row.special && !special);
    const zero=spontaneous(book)?!row.known || row.known.length:row.prepared.length || row.special;
    return [{key,book,level:Number(n),row,label:`${tr(book)} ${n} · ${n==="0"?(zero?"∞":"—"):`${left}/${row.capacity+Number(!!row.special)}`}`}];
  }).sort((a,b)=>a.book.localeCompare(b.book)||a.level-b.level);
}
function spells({actor,gm}:Focus,turn:ActiveTurn,circle:string):Tile[] {
  const group=circles(actor).find(r=>r.key===circle);
  if (!group) return [];
  const {book,level,row}=group;
  const ids=new Set(spontaneous(book)?row.known??allSpells.filter(s=>s.bindings.some(b=>b.book===book&&b.level===level)).map(s=>s.id):
    [...row.prepared,...(row.special?[row.special]:[])]);
  const rows:Tile[]=[];
  function add(id:string,meta?:Meta[]) {
    const s=byId.get(id);
    if (!s) return;
    const key=`spell:${circle}:${id}:${meta?.join(".")??""}`;
    if (rows.some(r=>r.key===key)) return;
    const base=binding(s,book).level,r=s.rule;
    const left=meta?metaAvailable(actor.system.spellSlots,book,s,meta):available(row,book,s);
    const action=meta?planSpell(s,book,1,meta).action:r.action??"standard";
    const allowed=left>0 && (action==="manual" || canSpend(turn,action));
    const suffix=meta?` · ${meta.map(tr).join(" + ")}`:"";
    rows.push({key,name:text(s).name+suffix,icon:"spells",count:left===Infinity?"∞":String(left),
      hint:()=>{
        const {cl,dc}=spellStats({source:current(turn),book,level:base});
        const lines=[`${s.tier} · CL ${cl} · ${tr(book)} ${level} · ${cost(action)}`];
        if (r.kind==="auto" || r.kind==="assist") {
          if (r.save) lines.push(`${battle(r.save)} · DC ${dc}`);
          if (cl>=1 && cl<=20) {
            if (r.kind==="auto" && r.dice) {
              const n=scale(r.dice.count,cl);
              const formula=r.missiles?`${n}d4 + ${n}`:assistedFormula(r.dice,cl);
              lines.push(`${r.healing?label("healing"):label("damage")} · ${formula} ${r.damage??""}`);
            }
            if (r.kind==="assist" && r.roll) lines.push(`${label("dice")} · ${assistedFormula(r.roll,cl)}`);
          }
        }
        return [...lines,text(s).summary].join("\n");
      },run:gm && allowed?()=>castMenu(turn,flow(),id,false,{book,variant:meta}):undefined});
  }
  for (const id of ids) if (byId.get(id)?.bindings.some(b=>b.book===book && b.level===level)) add(id);
  for (const p of row.metamagic??[]) add(p.spell,p.meta);
  return rows;
}
function items({actor,gm}:Focus,turn:ActiveTurn) {
  const rows:Tile[]=[];
  if (turn.token.actorLink) for (const d of devices(actor)) {
    const item=actor.items.get(d.use.id);
    if (!item || !readableItem(item)) continue;
    const action=deviceAction(d);
    rows.push({key:`device:${d.use.id}`,name:itemView(item).name,icon:"items",count:String(d.left),reference:String(d.use.revision),
      hint:`${gm?"":turnText("Ask")+" · "}${text(d.spell).name}\nCL ${d.use.cl} · DC ${d.use.dc} · ${cost(action)}\n${label("left")} ${d.left}`,
      run:canSpend(turn,action==="full"?"full":"standard")?()=>deviceMenu(turn,d.use.id):undefined});
  }
  for (const item of actor.items) {
    if (!readableItem(item) || !item.system.technique) continue;
    const parsed=technique.safeParse(item.system.technique);
    if (!parsed.success) continue;
    const t=parsed.data,spell=t.spell?byId.get(t.spell):undefined;
    const left=displayUsesLeft(actor,item);
    if (left===null) {
      rows.push({key:`ability:${item.id}`,name:itemView(item).name,icon:"ability",count:"?",hint:label("manual")});
      continue;
    }
    const supported=!t.spell || spell && supportsInnate(spell.rule);
    rows.push({key:`ability:${item.id}`,name:itemView(item).name,icon:"ability",count:left===Infinity?"∞":String(left),reference:String(item._stats.modifiedTime),
      hint:()=>[cost(t.action),t.attack!=="none"?`${label("base")} ${signed(t.bonus)}`:"",
        t.save!=="none" || spell?`${t.save!=="none"?battle(t.save):""} DC ${difficulty(actor,t)}`:"",
        ...t.parts.map(p=>`${p.count}d${p.faces}${signed(p.flat)} ${p.type}`),t.manual || !supported?label("manual"):""].filter(Boolean).join("\n"),
      run:gm && left && supported && canSpend(turn,t.action)?()=>useTechnique(actor,item.id):undefined});
  }
  return rows;
}
function hasMetamagic(turn:ActiveTurn) {
  const books=turn.actor.system.spellSlots;
  return circles(turn.actor).some(({book,row,level})=>{
    if (!spontaneous(book)) return row.metamagic?.some(({spell,meta})=>{
      const s=byId.get(spell);
      if (!s || !metaAvailable(books,book,s,meta)) return false;
      const plan=planSpell(s,book,1,meta);
      return plan.level===level && canSpend(turn,plan.action);
    });
    return row.known?.some(id=>{
      const s=byId.get(id);
      return s?.rule.kind==="auto" && metaChoices(books,book,s).some(meta=>canSpend(turn,planSpell(s,book,1,meta).action));
    });
  });
}
function powers({actor,gm}:Focus,turn:ActiveTurn):Tile[] {
  const c=turn.combat,id=current(turn).id;
  const active=activeStances(c,id),committed=committedStances(c,id);
  const rows:Tile[]=switches.map(key=>({key,name:turnText(key),icon:key,pressed:active.includes(key),
    hint:`${label("switch")} · ${turnText(key)}`,run:gm && !committed.includes(key)?()=>toggle(turn,key):undefined}));
  if (gm && Object.keys(actor.system.spellSlots).length) {
    const available=hasMetamagic(turn);
    rows.push({key:"meta",name:label("meta"),icon:"spells",
      hint:available?["extend","empower","maximize","quicken"].map(tr).join(" · "):label("noMeta"),
      run:available?()=>castMenu(turn,flow(),undefined,false,{metaOnly:true}):undefined});
  }
  const d=actor.system.build?character(actor):undefined;
  for (const p of classPools(actor,d)) {
    const item=actor.items.get(p.itemId),v=actor.system.extensions.pools[p.key];
    if (!item || !readableItem(item) || !p.available || !v && !p.atWill) continue;
    const name=cn()?p.cn:p.en;
    const controls=gm && !actor.isToken && !p.atWill?poolControls(actor,p):undefined;
    if (controls===null) {
      rows.push({key:`pool:${p.key}`,name,icon:"pool",count:"?",hint:label("manual")});
      continue;
    }
    const count=p.atWill?"∞":`${Math.max(0,v.max-v.spent)}/${v.max}`;
    const use=(undo:boolean)=>spendResource(actor,p.key,undo,stamp(actor),controls?.round,controls?.step);
    rows.push({key:`pool:${p.key}`,name,icon:"pool",count,reference:p.itemId,
      hint:`${itemView(item).name} · ${count}\n${label("debit")} ${p.unit==="foot"?5:1} ${poolUnit(p.unit)}`,
      run:controls?.spend?()=>use(false):undefined});
    if (controls?.undo) rows.push({key:`refund:${p.key}`,name:label("refund"),icon:"undo",hint:name,reference:`${p.itemId}:${v.spent}`,run:()=>use(true)});
  }
  return rows;
}
export function tiles(view:Focus,tab:Tab,circle:string):Tile[] {
  const {turn}=view;
  if (!turn) return [];
  const rows=tab==="spells"?spells(view,turn,circle):tab==="items"?items(view,turn):
    tab==="powers"?powers(view,turn):attacks(view,turn);
  if (disabled(turn.combat,current(turn))) for (const row of rows) row.run=undefined;
  return rows;
}
