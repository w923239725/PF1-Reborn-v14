import { character, cn, designated, stamp } from "../character/actor";
import { nameOf, switchLoadout } from "../character/loadout";
import { linkedReach, stature } from "../character/stature";
import { classPools } from "../content/character";
import { poolControls, poolUnit, spendResource } from "../content/panel";
import { itemView } from "../content/view";
import { flow } from "../flow";
import { searchable } from "../library";
import { difficulty, displayUsesLeft, useScheme, useTechnique } from "../lab/actions";
import { writer } from "../lab/authority";
import { battleMenu, quickStrike } from "../lab/battle";
import { disabled, pending } from "../lab/battle-state";
import { chooseSpell, sendIntent } from "../lab/intents";
import { toggle } from "../lab/options";
import { activeStances, committedStances, stance } from "../lab/relations";
import { LabError } from "../lab/settlement";
import { activeTurn, canSpend, turnText, type ActiveTurn } from "../lab/turn";
import { loadout, selected, switches, type Scheme } from "../rules/loadout";
import { technique } from "../rules/technique";
import { available, spontaneous } from "../spells/books";
import { castMenu, checkMenu, spellStats } from "../spells/cast";
import { liveSpells, byId } from "../spells/catalog";
import { device, deviceAction } from "../spells/consumable";
import { deviceMenu } from "../spells/device-panel";
import { text, tr } from "../spells/display";
import { bonuses } from "../spells/effects";
import { assistedFormula, scale } from "../spells/engine";
import { metaAvailable, metaChoices, planSpell, restrictedUsed } from "../spells/metamagic";
import type { Meta } from "../spells/meta-contract";
import { damageProfile } from "../spells/profile";
import { binding, isBook, supportsInnate } from "../spells/schema";
import { spellRange, weaponRange } from "./gestures";
import type { BarReference } from "./bars-state";
import { battle, hudItem, label, undisclosedGear, type Focus, type Tile } from "./turn";

export const tabs=["attacks","spells","items","powers"] as const;
export type Tab=typeof tabs[number];
const signed=(n:number)=>n>=0?`+${n}`:String(n);
function current(turn:ActiveTurn) {
  const p=turn.combat.combatant;
  if (!p || p.hidden || turn.token.hidden || p.actor!==turn.actor || p.token!==turn.token) throw new LabError("StaleTurn");
  return {...p,id:p.id,defeated:p.defeated,actor:turn.actor,token:turn.token};
}
const cost=(action:string)=>action==="manual"?tr("manualAction"):turnText(action);

function previewActor(actor:Focus["actor"]) {
  const all=[...actor.items],items=all.filter(item=>!undisclosedGear(item));
  if (items.length===all.length) return actor;
  const visible=new Map(items.map(item=>[item.id,item]));
  const collection=Object.assign(items,{get:(id:string)=>visible.get(id)});
  // Foundry seals the real EmbeddedCollection; only shadow it on the local preview.
  return new Proxy<Focus["actor"]>(Object.create(actor),{get(_,key) {
    if (key==="items") return collection;
    const value=Reflect.get(actor,key,actor);
    return typeof value==="function"?value.bind(actor):value;
  }});
}

function attackRange(actor:Focus["actor"],scheme?:Scheme) {
  if (scheme?.style==="bow" || !scheme && actor.system.magic.bow) return weaponRange(0,0,scheme?.range);
  if (!scheme) return weaponRange(actor.system.battle.reach??5,actor.system.battle.minimum??5);
  const body=stature(actor);
  if (body.conflict) return weaponRange(0,0,scheme.range);
  const reach=linkedReach(actor,scheme.reach,body);
  const minimum=body.delta && scheme.minimum>body.original.reach?body.current.reach+5:scheme.minimum;
  return weaponRange(reach,minimum,scheme.range);
}

function attackTip(turn:ActiveTurn,scheme:Scheme|undefined,full:boolean) {
  const {actor,combat}=turn;
  const timing=`${label("cost")} · ${cost(full?"full":"standard")}`;
  if ([...actor.items].some(undisclosedGear)) return [timing,label("pointer")].join("\n");
  const source=scheme && scheme.id!==actor.system.loadout.active?
    actor.clone({[actor.system.activePolymorph?.mechanics?"flags.pf1-reborn.formAttack":"system.loadout.active"]:scheme.id},{keepId:true}):actor;
  const p=current(turn);
  const from={...p,id:p.id,actor:source,token:p.token};
  // Keep the initiative indices without giving the tooltip rules private token/actor documents.
  const visible=combat.turns.map(row=>{
    if (row.id===p.id || !row.hidden && row.token && !row.token.hidden && row.token.object?.isVisible) return row;
    return {id:row.id,hidden:true,actor:null,token:null,defeated:false,initiative:null};
  });
  const preview=new Proxy<typeof combat>(Object.create(combat),{get(_,key) {
    if (key==="turns") return visible;
    const value=Reflect.get(combat,key,combat);
    return typeof value==="function"?value.bind(combat):value;
  }});
  const ranged=scheme?.style==="bow" || source.system.magic.bow;
  const profile=damageProfile(source,bonuses(preview,from),ranged);
  const active=stance(preview,from,false,ranged);
  const parts=profile.parts?.map(part=>`${part.count}d${part.faces}${signed(part.flat)} ${nameOf(part.type)}`)??[];
  if (profile.extraD6) parts.push(`${profile.extraD6}d6`);
  const type=scheme?nameOf(scheme.type)+(scheme.also?`/${nameOf(scheme.also)}`:""):nameOf("physical");
  const base=`${profile.count}d${profile.faces}${signed(profile.flat+active.damage)} ${type}`;
  return [`${label("base")} ${signed(source.system.attack.base+active.attack)}`,
    `${label("damage")} ${[base,...parts].join(" + ")}`,`${label("critical")} ${profile.threshold}–20 ×${profile.multiplier}`,
    timing,label("pointer")].join("\n");
}
function attacks({actor,gm}:Focus,turn:ActiveTurn):Tile[] {
  const weapon=selected(actor),id=weapon?.id??"";
  const strike=gm?()=>quickStrike(turn,flow()):()=>sendIntent(actor,{kind:"strike",scheme:id});
  const rows:Tile[]=[{key:"strike",name:`${gm?"":label("request")+" · "}${label("attack")}`,icon:"strike",
    reference:id,hint:()=>attackTip(turn,weapon,false),range:()=>attackRange(actor,weapon),run:canSpend(turn,"standard")?strike:undefined},
    {key:"full",name:label("full"),icon:"full",reference:id,hint:()=>attackTip(turn,weapon,true),
      range:()=>attackRange(actor,weapon),run:canSpend(turn,"full")?()=>useScheme(actor,id,true):undefined}];
  for (const s of actor.system.loadout.profiles) {
    const active=s.id===id,range=()=>attackRange(actor,s);
    rows.push({key:`scheme:${s.id}`,name:s.name,icon:s.style==="bow"?"ranged":"scheme",pressed:active,
      hint:()=>`${turnText("Scheme")}\n${attackTip(turn,s,false)}`,range,
      run:active?undefined:!gm?()=>sendIntent(actor,{kind:"switch",scheme:s.id}):turn.token.actorLink?()=>switchLoadout(actor,s.id):undefined});
    if (gm && !turn.token.actorLink && !active) {
      rows.push({key:`single:${s.id}`,name:`${s.name} · ${label("attack")}`,icon:"strike",hint:()=>attackTip(turn,s,false),range,
        run:canSpend(turn,"standard")?()=>useScheme(actor,s.id,false):undefined},
      {key:`series:${s.id}`,name:`${s.name} · ${label("full")}`,icon:"full",hint:()=>attackTip(turn,s,true),range,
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
function spellIds({book,level,row}:ReturnType<typeof circles>[number]) {
  const ids=spontaneous(book)?row.known??liveSpells().filter(s=>s.bindings.some(b=>b.book===book&&b.level===level)).map(s=>s.id):
    [...row.prepared,...(row.special?[row.special]:[])];
  return [...new Set(ids)].filter(id=>byId.get(id)?.bindings.some(b=>b.book===book && b.level===level));
}
const spellKey=(circle:string,id:string,meta?:Meta[])=>`spell:${circle}:${id}:${meta?.join(".")??""}`;
function spells({actor,gm}:Focus,turn:ActiveTurn,circle:string,onlyKey?:string):Tile[] {
  const group=circles(actor).find(r=>r.key===circle);
  if (!group) return [];
  const {book,level,row}=group;
  const rows:Tile[]=[];
  function add(id:string,meta?:Meta[]) {
    const key=spellKey(circle,id,meta);
    if (onlyKey && key!==onlyKey) return;
    const s=byId.get(id);
    if (!s) return;
    if (rows.some(r=>r.key===key)) return;
    const base=binding(s,book).level,r=s.rule;
    const left=meta?metaAvailable(actor.system.spellSlots,book,s,meta):available(row,book,s);
    const action=meta?planSpell(s,book,1,meta).action:r.action??"standard";
    const allowed=left>0 && (action==="manual" || canSpend(turn,action));
    const suffix=meta?` · ${meta.map(tr).join(" + ")}`:"";
    const stats=()=>spellStats({source:{...current(turn),actor:previewActor(actor)},book,level:base});
    rows.push({key,name:text(s).name+suffix,icon:"spells",count:left===Infinity?"∞":String(left),
      range:()=>spellRange(id,r.en,stats().cl),
      hint:()=>{
        const {cl,dc}=stats();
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
      },run:!allowed?undefined:gm?()=>castMenu(turn,flow(),id,false,{book,variant:meta}):
        ()=>sendIntent(actor,{kind:"spell",spell:id,book,level,meta})});
  }
  for (const id of spellIds(group)) add(id);
  for (const p of row.metamagic??[]) add(p.spell,p.meta);
  return rows;
}
function items({actor,gm}:Focus,turn:ActiveTurn,pinned?:foundry.documents.Item) {
  const rows:Tile[]=[];
  const visible=(pinned?[pinned]:[...actor.items]).filter(hudItem);
  if (turn.token.actorLink) for (const item of visible) {
    let d:ReturnType<typeof device>;
    try {d=device(item);}
    catch (error) {console.warn("Reborn | Invalid consumable",item.id,error);continue;}
    if (!d || d.left<=0 || d.use.charges<=0) continue;
    const action=deviceAction({...d,name:item.name});
    rows.push({key:`device:${d.use.id}`,name:itemView(item).name,icon:"items",count:String(d.left),reference:String(d.use.revision),
      hint:`${gm?"":turnText("Ask")+" · "}${text(d.spell).name}\nCL ${d.use.cl} · DC ${d.use.dc} · ${cost(action)}\n${label("left")} ${d.left}`,
      run:canSpend(turn,action==="full"?"full":"standard")?()=>deviceMenu(turn,d.use.id):undefined});
  }
  for (const item of visible) {
    if (!item.system.technique) continue;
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
        t.save!=="none" || spell?`${t.save!=="none"?battle(t.save):""} DC ${difficulty(previewActor(actor),t)}`:"",
        ...t.parts.map(p=>`${p.count}d${p.faces}${signed(p.flat)} ${p.type}`),t.manual || !supported?label("manual"):""].filter(Boolean).join("\n"),
      run:left && supported && canSpend(turn,t.action)?()=>useTechnique(actor,item.id):undefined});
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
    hint:`${label("switch")} · ${turnText(key)}`,run:committed.includes(key)?undefined:gm?()=>toggle(turn,key):
      ()=>sendIntent(actor,{kind:"stance",key,enabled:!active.includes(key)})}));
  if (Object.keys(actor.system.spellSlots).length) {
    const available=hasMetamagic(turn);
    rows.push({key:"meta",name:label("meta"),icon:"spells",
      hint:available?["extend","empower","maximize","quicken"].map(tr).join(" · "):label("noMeta"),
      run:available?gm?()=>castMenu(turn,flow(),undefined,false,{metaOnly:true}):()=>chooseSpell(actor,true):undefined});
  }
  const preview=previewActor(actor),d=actor.system.build?character(preview):undefined;
  for (const p of classPools(preview,d)) {
    const item=actor.items.get(p.itemId),v=actor.system.extensions.pools[p.key];
    if (!item || !hudItem(item) || !p.available || !v && !p.atWill) continue;
    const name=cn()?p.cn:p.en;
    const controls=!actor.isToken && !p.atWill?poolControls(actor,p):undefined;
    if (controls===null) {
      rows.push({key:`pool:${p.key}`,name,icon:"pool",count:"?",hint:label("manual")});
      continue;
    }
    const count=p.atWill?"∞":`${Math.max(0,v.max-v.spent)}/${v.max}`;
    const use=(undo:boolean)=>spendResource(actor,p.key,undo,stamp(actor),controls?.round,controls?.step);
    rows.push({key:`pool:${p.key}`,name,icon:"pool",count,reference:p.itemId,
      hint:`${itemView(item).name} · ${count}\n${label("debit")} ${p.unit==="foot"?5:1} ${poolUnit(p.unit)}`,
      run:controls?.spend?gm?()=>use(false):()=>sendIntent(actor,{kind:"pool",key:p.key}):undefined});
    if (gm && controls?.undo) rows.push({key:`refund:${p.key}`,name:label("refund"),icon:"undo",hint:name,reference:`${p.itemId}:${v.spent}`,run:()=>use(true)});
  }
  return rows;
}
const blocked=(view:Focus,turn:ActiveTurn)=>disabled(turn.combat,current(turn)) ||
  !view.gm && turn.token.actorLink && turn.actor.type==="npc" && !turn.actor.system.masterLink && !turn.actor.system.bond;

export function tiles(view:Focus,tab:Tab,circle:string):Tile[] {
  const {turn}=view;
  if (!turn) return [];
  const rows=tab==="spells"?spells(view,turn,circle):tab==="items"?items(view,turn):
    tab==="powers"?powers(view,turn):attacks(view,turn);
  if (blocked(view,turn)) for (const row of rows) row.run=undefined;
  return rows;
}

type AttackPin=Extract<BarReference,{kind:"attack"}>;
type SpellPin=Extract<BarReference,{kind:"spell"}>;
type AbilityPin=Extract<BarReference,{kind:"ability"|"device"}>;
export type BarTile=Pick<Tile,"name"|"icon"|"hint"|"count"|"run"|"range"> & {img?:string;token?:LabToken};

function visibleBarToken(token:LabToken,actor:Focus["actor"]) {
  const scene=game.scenes.active,base=game.actors.get(token.actorId);
  return token.actor===actor && token.parent===scene && scene?.tokens.get(token.id)===token &&
    !token.hidden && token.object?.isVisible && !!base && (base===actor || searchable(base));
}

export function barActor(uuid:string) {
  const parts=uuid.split(".");
  const scene=game.scenes.active;
  const token=parts[0]==="Scene" && scene && parts[1]===scene.id?scene.tokens.get(parts[3]):undefined;
  const actor=parts[0]==="Actor"?game.actors.get(parts[1]):token?.actor;
  if (!actor || actor.uuid!==uuid || !["character","npc"].includes(actor.type) ||
      !actor.isOwner || !actor.testUserPermission(game.user,"OWNER") || !searchable(actor) ||
      token && !visibleBarToken(token,actor)) return;
  return actor;
}

function barTurn(actor:Focus["actor"]):Focus|undefined {
  const gm=designated();
  if (game.user.isGM && !gm) return;
  const combat=game.combat, combatant=combat?.combatant;
  if (!combat?.started || !combatant || combatant.actor!==actor || combatant.hidden || pending(combat)) return;
  const turn=activeTurn();
  if (turn?.actor!==actor || !visibleBarToken(turn.token,actor)) return;
  return {actor,gm,turn,token:turn.token,user:game.user};
}

function previewToken(actor:Focus["actor"],view?:Focus) {
  if (view) return view.token;
  // Avoid guessing which pawn to use when multiple linked tokens are controlled.
  const tokens=[...(game.scenes.active?.tokens??[])].filter(t=>t.object?.controlled && visibleBarToken(t,actor));
  return tokens.length===1?tokens[0]:undefined;
}

export function barSpellPins(actor:Focus["actor"],onlyId?:string):{ref:SpellPin;name:string}[] {
  return circles(actor).flatMap(group=>{
    const spells:{id:string;meta?:Meta[]}[]=spellIds(group).map(id=>({id}));
    if (!onlyId) for (const p of group.row.metamagic??[]) spells.push({id:p.spell,meta:p.meta});
    return spells.flatMap(({id,meta})=>{
      if (onlyId && id!==onlyId) return [];
      const s=byId.get(id);
      if (!s || !s.bindings.some(b=>b.book===group.book)) return [];
      const ref:SpellPin={kind:"spell",actor:actor.uuid,circle:group.key,spell:id,...(meta && {meta})};
      const variant=meta?.length?` · ${meta.map(tr).join(" + ")}`:"";
      return [{ref,name:`${text(s).name}${variant} · ${tr(group.book)} ${group.level}`}];
    });
  });
}

export function barAttackPins(actor:Focus["actor"]):{ref:AttackPin;name:string}[] {
  const bag=loadout.safeParse(actor.system.loadout);
  if (!bag.success) return [];
  const profiles=bag.data.profiles;
  return (bag.data.active?profiles:[undefined,...profiles]).flatMap(s=>[false,true].map(full=>({
    ref:{kind:"attack",actor:actor.uuid,scheme:s?.id??"",full},
    name:s?`${s.name} · ${label(full?"full":"attack")}`:label(full?"full":"attack")
  })));
}

export function pinnedTile(ref:AttackPin|SpellPin|AbilityPin,actor:Focus["actor"],item?:foundry.documents.Item):BarTile|undefined {
  const view=barTurn(actor),turn=view?.turn??undefined,token=previewToken(actor,view);
  const allowed=!!view && !!turn && !blocked(view,turn);
  const guard=(run:NonNullable<Tile["run"]>)=>async()=>{
    const now=barActor(actor.uuid)===actor?barTurn(actor):undefined;
    if (!turn || !now?.turn || now.turn.combat!==turn.combat || now.turn.stamp!==turn.stamp || blocked(now,now.turn))
      throw new LabError("StaleTurn");
    writer();
    return run();
  };
  if (ref.kind==="attack") {
    const bag=loadout.safeParse(actor.system.loadout);
    if (!bag.success) return;
    const scheme=bag.data.profiles.find(s=>s.id===ref.scheme);
    if (ref.scheme?!scheme:!!bag.data.active) return;
    const kind=ref.full?"full":"attack",name=scheme?`${scheme.name} · ${label(kind)}`:label(kind);
    return {name,icon:ref.full?"full":scheme?.style==="bow" || !scheme && actor.system.magic.bow?"ranged":"strike",
      hint:turn?()=>attackTip(turn,scheme,ref.full):cost(ref.full?"full":"standard"),
      token,range:()=>attackRange(actor,scheme),
      run:allowed && canSpend(turn!,ref.full?"full":"standard")?guard(()=>useScheme(actor,ref.scheme,ref.full)):undefined};
  }
  if (ref.kind==="spell") {
    const group=circles(actor).find(g=>g.key===ref.circle),s=byId.get(ref.spell);
    if (!group || !s || !s.bindings.some(b=>b.book===group.book) ||
        (ref.meta?!group.row.metamagic?.some(p=>spellKey(ref.circle,p.spell,p.meta)===spellKey(ref.circle,ref.spell,ref.meta)):
          !spellIds(group).includes(ref.spell))) return;
    const row=view && turn?spells(view,turn,ref.circle,spellKey(ref.circle,ref.spell,ref.meta))[0]:undefined;
    const name=`${text(s).name}${ref.meta?` · ${ref.meta.map(tr).join(" + ")}`:""} · ${tr(group.book)} ${group.level}`;
    return {name,icon:"spells",img:item?.img,token,count:row?.count,hint:row?.hint??text(s).summary,
      range:row?.range??(token?()=>spellRange(s.id,s.rule.en,spellStats({
        source:{id:token.id,actor:previewActor(actor),token,hidden:false,defeated:false,initiative:null},
        book:group.book,level:binding(s,group.book).level}).cl):undefined),
      run:allowed && row?.run?guard(row.run):undefined};
  }
  if (!item || item.parent!==actor || actor.items.get(item.id)!==item || !hudItem(item)) return;
  const name=itemView(item).name, row=view && turn?items(view,turn,item).find(t=>t.key===`${ref.kind}:${item.id}`):undefined;
  if (ref.kind==="ability") {
    const parsed=technique.safeParse(item.system.technique);
    if (!parsed.success) return;
    const t=parsed.data,s=t.spell?byId.get(t.spell):undefined;
    return {name,icon:t.template==="weapon"?"strike":"ability",img:item.img,token,count:row?.count,
      hint:row?.hint??cost(t.action),range:s?()=>spellRange(s.id,s.rule.en,t.cl):undefined,
      run:allowed && row?.run?guard(row.run):undefined};
  }
  const d=device(item);
  if (!d) return;
  return {name,icon:"items",img:item.img,token,count:String(d.left),hint:row?.hint??text(d.spell).name,
    range:d.use.kind!=="potion"?()=>spellRange(d.spell.id,d.spell.rule.en,d.use.cl):undefined,
    run:allowed && row?.run?guard(row.run):undefined};
}
