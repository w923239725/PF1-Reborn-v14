import { cn, designated, stamp, write } from "./actor";
import { labels, sizeChange, sizes, type SizeChange } from "../rules/size";
import { canReadLoadout, drainedLevels, needsRuling, replaceCombatSizes, sizeExplanation, stature, type CombatSize } from "./stature";
import { byId } from "../spells/catalog";
import { checkGM, report } from "../lab/authority";
import { readyForPrivate } from "../lab/private-events";
import { pending } from "../lab/battle-state";
import { turnWrite } from "../lab/turn";
import { LabError } from "../lab/settlement";
import { liveGrants } from "../spells/effects";
import { button, input } from "../spells/display";
import { equal } from "../economy/ledger";

const text=(zh:string,en:string)=>cn()?zh:en;
const label=(n:number)=>cn()?labels[n]:sizes[n];
const linked=new Map<string,foundry.documents.Actor>();

// Combat-only changes do not update the Actor. Refresh affected sheets without persisting derived values.
export function syncSizes() {
  const next=new Map<string,CombatSize[]|null>();
  const levels=new Map<string,number>();
  const c=game.combat;
  if (c?.active && c.started && readyForPrivate(c)) {
    const seen=new Set<string>();
    for (const p of c.turns) {
      if (!p.actor || !p.token || !canReadLoadout(p.actor) || (!game.user.isGM && (p.hidden || p.token.hidden))) continue;
      const id=p.actor.uuid;
      const changes:CombatSize[]=[];
      let drained=0;
      for (const g of liveGrants(c,p.id)) {
        const spell=game.user.isGM && g.spell?byId.get(g.spell):undefined;
        const label=spell && text(spell.cn,spell.name);
        if (g.body) changes.push({kind:"actual",steps:g.body,person:true,label});
        for (const m of g.bonuses) if (m.stat==="negativeLevels") drained+=m.value;
        for (const m of g.bonuses) if (m.stat==="size" && m.value>0 &&
            (!m.filter || m.filter==="bow" || m.filter==="natural" || m.filter==="melee")) {
          changes.push({kind:"effective",steps:m.value,filter:m.filter??"all",label});
        }
      }
      if (seen.has(id) && (changes.length || next.has(id) || drained || levels.has(id))) {
        linked.set(id,p.actor);
        next.set(id,null);
        levels.delete(id);
        continue;
      }
      seen.add(id);
      if (drained) {linked.set(id,p.actor);levels.set(id,drained);}
      if (changes.length) {
        linked.set(id,p.actor);
        next.set(id,changes);
      }
    }
  }
  for (const id of replaceCombatSizes(next,levels)) {
    const actor=linked.get(id);
    if (!next.has(id) && !levels.has(id)) linked.delete(id);
    if (!actor) continue;
    actor.reset();
    actor.render(false);
  }
}

async function configure(actor:foundry.documents.Actor) {
  const s=actor.system.stature;
  const expected=stamp(actor);
  const v=await input(text("基础体型","Base size"),`<select name="base"><option value="auto">${text("按种族","From race")}</option>
    ${sizes.map((k,i)=>`<option value="${k}" ${s.base===k?"selected":""}>${label(i)}</option>`).join("")}</select>
    <select name="shape"><option value="tall">${text("直立","Tall")}</option>
    <option value="long" ${s.shape==="long"?"selected":""}>${text("长身","Long")}</option></select>`);
  if (!v) return;
  const base=["auto",...sizes].find(k=>k===v.base),shape=v.shape;
  if (!base || shape!=="tall" && shape!=="long") throw new LabError("Invalid");
  await write(actor,expected,{"system.stature":{base,shape}},()=>equal(actor.system.stature,{base,shape}));
}
async function edit(item:foundry.documents.Item) {
  checkGM();
  const prev=item.system.sizeChange,version=item._stats.modifiedTime;
  const d=await input(text("体型效果","Size effect"),`<select name="kind">
    <option value="">${text("移除体型联动","Remove size effect")}</option>
    <option value="actual" ${prev?.kind==="actual"?"selected":""}>${text("实际体型","Actual size")}</option>
    <option value="effective" ${prev?.kind==="effective"?"selected":""}>${text("有效武器体型","Effective weapon size")}</option></select>
    <label>${text("档数（实际可负，有效仅正）","Steps (effective: positive only)")}<input type="number" name="steps" min="-8" max="8" value="${prev?.steps??1}"></label>
    <label><input type="checkbox" name="person" ${prev?.kind==="actual" && prev.person?"checked":""}>${text("变巨/缩小的力量与敏捷调整（仅 ±1 档）","Person spell STR/DEX changes (±1 only)")}</label>
    <select name="filter">${["all","melee","bow","natural"].map((k,i)=>`<option value="${k}" ${prev?.kind==="effective" && prev.filter===k?"selected":""}>${cn()?["全部","近战","弓","天生"][i]:k}</option>`).join("")}</select>`);
  if (!d) return;
  const value=d.kind===""?null:sizeChange.parse({kind:d.kind,steps:Number(d.steps),
    ...(d.kind==="actual"?{person:d.person===true}:{filter:d.filter})});
  await turnWrite(async()=>{
    checkGM();
    if (!item.isOwner || item.type!=="buff" || item._stats.modifiedTime!==version ||
      (item.parent && (item.parent.items.get(item.id)!==item || [...game.combats].some(c=>pending(c) &&
        c.turns.some(t=>t.actor===item.parent))))) throw new LabError("Conflict");
    if (!await item.update({"system.==sizeChange":value}) || !equal(item.system.sizeChange,value)) throw new LabError("Uncertain");
  });
}
export function initSizes() {
  const schedule=()=>setTimeout(()=>{try {syncSizes();} catch(error){report(error);}},0);
  for (const hook of ["ready","canvasReady","updateCombat","deleteCombat","updateCombatant","deleteCombatant","createCombatant","deleteToken"] as const) Hooks.on(hook,schedule);
  Hooks.on("updateToken",(_,changes)=>{if ("hidden" in changes || "actorId" in changes || "actorLink" in changes) schedule();});
  Hooks.on("updateJournalEntry",j=>{if (j.pack==="world.rebornledger") schedule();});
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !actor.isOwner || !canReadLoadout(actor) || root.querySelector("[data-stature]")) return;
    const s=actor.system,b=stature(actor);
    for (const el of root.querySelectorAll<HTMLInputElement>("[name^='system.']")) {
      const shifted=b.delta!==0 && /^system\.(ac|initiative|attack\.(base|cmb)|defenses\.|battle\.(ref|threatens|minimum))/.test(el.name);
      if (shifted || (drainedLevels(actor) && el.name==="system.hp.max") ||
          ((b.delta || b.effective.length) && el.name.startsWith("system.damage.")) ||
          ((b.delta || s.stature?.base!=="auto") && el.name==="system.battle.reach")) {
        el.disabled=true;
        el.removeAttribute("name");
      }
    }
    if (actor.type!=="character") return;
    const row=html.ownerDocument.createElement("div");
    row.dataset.stature="";
    row.className="reborn-actions";
    row.textContent=`${label(b.original.index)} → ${label(b.current.index)} · ${text("占地","Space")} ${b.current.space} ft · `+
      `${text("触及","Reach")} ${s.battle.reach} ft · `+
      (sizeExplanation(actor,s.magic.bow)??(needsRuling(actor)?text("须手裁","Manual ruling required"):
        `${text("伤害档","Dice size")} ${label(b.original.index)} · `+
        (s.damage.count?`${s.damage.count}d${s.damage.faces}`:text("手填伤害","Manual damage"))));
    if (designated() && !actor.isToken) {
      button(row,"stature",()=>configure(actor));
      row.lastElementChild!.textContent=text("体型","Size");
    }
    root.prepend(row);
  });
  Hooks.on("renderSpellSheet",({item},html)=>{
    const root=html.querySelector<HTMLElement>(".reborn-card");
    if (!root || item.type!=="buff" || !designated() || !item.isOwner || root.querySelector("[data-reborn=sizeBuff]")) return;
    button(root,"sizeBuff",()=>edit(item));
    root.lastElementChild!.textContent=text("体型效果","Size effect");
  });
}
