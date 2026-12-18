import { checkGM, report, requireDirector, scope } from "../lab/authority";
import { openCamp } from "../depth/camp-panel";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { button, confirm, esc, input } from "../spells/display";
import { character, cn, designated, guard, invalidateHealth, label as t, protectedPath, stamp, write } from "./actor";
import { vitalPatch } from "../depth/rules";
import { healthState, lifeLabel, requireManualHD, restVitals, requireSafeParty, requireSettledAbilities, verifyHDLabel } from "../depth/health";
import { image, restedImage } from "../depth/receipt";
import type { Actor } from "./actor";
import { dailyReset, manualHD, manualRestActor } from "./daily";
import { drainedLevels } from "./stature";
import { abilities, coins, jobs, totals } from "./rules";
import { integer, numeric, overrideStats, revert, select, wizard } from "./wizard";
import { animal, animalStats } from "./companion";
import { bind, summon } from "./lifecycle";
import { assertInventory, commit, ensureSettled, internalPackWrite, internalStockWrite, internalWalletWrite, inventoryBlocked, ledger, undo } from "../economy/ledger";
import { growthLabel, itemView, readableItem, skillLabels, visiblePools, visibleRanks } from "../content/view";
import { circles } from "./house";
import { canEquip } from "../content/crb2/gear";
import { additions, approval, itemRefs } from "../governance/changes";
import { rested } from "../chronicle/record";
import { occupied } from "../core/followers";

export function control(node:HTMLElement,key:string,action:()=>Promise<unknown>) {
  button(node,key,action);
  node.lastElementChild!.textContent = t(key);
}

export async function gear(a:Actor,id?:string) {
  assertInventory(a);
  await ensureSettled();
  const expected = stamp(a);
  const item = id && a.items.get(id);
  const row = item ? item.system : null;
  if (row?.reserved || row?.identified===false) throw new LabError("Blocked");
  const types = ["gear","armor","shield"];
  const data = await input(t("inventory"),`<label>${t("name")}<input name="name" required maxlength="100" value="${item?esc(item.name):""}"></label>
    ${select("kind",types.sort((x,y)=>Number(y===row?.kind)-Number(x===row?.kind)))}
    <label>${t("quantity")}${numeric("quantity",row?.quantity??1)}</label>
    <label>${t("weight")}<input type="number" min="0" max="1000000" step="0.01" name="weight" value="${row?.weight??0}" required></label>
    <label>${t("price")}${numeric("price",row?.price??0,0,100000000000)}</label>
    ${row?.product?`<p>${esc(row.product.recipe.kind)} · CL ${row.product.recipe.cl} · ${esc(row.product.recipe.slot)} · ${t("charges")} ${row.product.charges}</p>`:""}
    ${(["carried","equipped","restrictive","heavy"] as const).map(k=>`<label><input type="checkbox" name="${k}" ${(row?.[k]??(k==="carried"))?"checked":""}>${t(k==="heavy"?"heavyArmor":k)}</label>`).join("")}
    ${(["defense","dexCap","penalty"] as const).map(k=>`<label>${t(k)}${numeric(k,row?.[k]??(k==="dexCap"?-1:0),k==="dexCap"?-1:0,99)}</label>`).join("")}
    ${item ? `<label><input type="checkbox" name="remove">${t("remove")}</label>` : ""}`);
  if (!data) return;
  if (item && data.remove===true) {
    if (!await confirm(t("remove"),item.name)) return;
    return turnWrite(async()=>{
      await ensureSettled();
      guard(a,expected);
      await a.deleteEmbeddedDocuments("Item",[item.id]);
      if (a.items.get(item.id)) throw new LabError("Uncertain");
    });
  }
  const name = String(data.name??"").trim();
  const weight = Number(data.weight);
  const kind = types.find(k=>k===data.kind);
  if (!name || !kind || data.weight==="" || !Number.isFinite(weight) || weight<0 || weight>1000000) throw new LabError("Invalid");
  const system = {quantity:integer(data.quantity,0,1000000),kind,weight:Math.round(weight*100)/100,price:integer(data.price,0,100000000000),
    carried:data.carried===true,equipped:data.equipped===true,restrictive:data.restrictive===true,heavy:data.heavy===true,
    defense:integer(data.defense,0,99),dexCap:integer(data.dexCap,-1,99),penalty:integer(data.penalty,0,99)};
  if (row?.product?.recipe.kind==="wand" && system.quantity>1) throw new LabError("InvalidNumber");
  if (system.equipped && !canEquip(a,id,{...system,contentId:row?.contentId})) {
    return ui.notifications.warn(t("equipConflict"));
  }
  const options=await approval(row?additions(itemRefs(row),itemRefs({...row,...system})):[]);
  if (!options) return;
  await turnWrite(async()=>{
    await ensureSettled();
    guard(a,expected);
    const saved = item ? await item.update({name,system},options) :
      (await a.createEmbeddedDocuments("Item",[{type:"gear",name,system}]))[0];
    if (!saved || !a.items.get(saved.id) || saved.name!==name ||
        Object.entries(system).some(([key,v])=>Reflect.get(saved.system,key)!==v)) throw new LabError("Uncertain");
  });
}

export async function wallet(a:Actor) {
  assertInventory(a);
  await ensureSettled();
  const expected = stamp(a);
  const data = await input(t("money"),coins.map(k=>`<label>${k}${numeric(k,a.system.wallet[k],0,100000000)}</label>`).join(""));
  if (!data) return;
  const values = Object.fromEntries(coins.map(k=>[k,integer(data[k],0,100000000)]));
  await turnWrite(async()=>{
    await ensureSettled();
    guard(a,expected);
    if (!await a.update({"system.wallet":values}) || !coins.every(k=>a.system.wallet[k]===values[k]))
      throw new LabError("Uncertain");
  });
}

function checkSheetRest(a:Actor) {
  const until=game.time.worldTime+28800;
  requireSafeParty([a],until);
  requireSettledAbilities(a,until);
}
export async function rest(a:Actor) {
  requireDirector();
  checkSheetRest(a);
  const expected = stamp(a);
  const s = a.system;
  const time = Math.floor(game.time.worldTime);
  if (s.lastRest!==null && time-s.lastRest<86400) return ui.notifications.warn(t("tooSoon"));
  const reset = dailyReset(time,s.lastRest,s.hp.value,character(a),s.spellSlots,s.extensions,drainedLevels(a));
  const hp=restVitals(a,reset.hp).hp;
  if (!await confirm(t("rest"),`${t("restHint")}\nHP ${s.hp.value} → ${hp}`)) return;
  await turnWrite(async()=>{
    await ensureSettled();
    requireDirector();
    guard(a,expected);
    if (Math.floor(game.time.worldTime)!==time) throw new LabError("Conflict");
    checkSheetRest(a);
    if (!await a.update({...restPatch(a,time,reset.hp),...invalidateHealth}) || !restored(a,time,hp)) throw new LabError("Uncertain");
    rested(a);
  });
}

export async function restManual(a:Actor) {
  requireDirector();
  const expected=stamp(a),now=game.time.worldTime,time=Math.floor(now);
  guard(a,expected);
  if (!a.isOwner || !manualRestActor(a) || occupied(a)) throw new LabError("Blocked");
  requireManualHD(a);
  checkSheetRest(a);
  if (a.system.lastRest!=null && time-a.system.lastRest<86400) return ui.notifications.warn(t("tooSoon"));
  const before=image(a,true),after=restedImage(a,before,time,false,false);
  const summary=`${a.name} · HP ${before.vitals.hp} → ${after.vitals.hp}`;
  if (!await confirm(t("rest"),`${t("restHint")}\n${summary}`)) return;
  await commit("depth",undefined,()=>{
    guard(a,expected);
    if (game.time.worldTime!==now) throw new LabError("Conflict");
    checkSheetRest(a);
    return {summary,steps:[{kind:"care",actor:a.id,before,after}],validateStep:()=>{
      if (game.time.worldTime!==now || !a.isOwner || game.actors.get(a.id)!==a || !manualRestActor(a) || occupied(a))
        throw new LabError("Conflict");
    }};
  });
  rested(a);
}

export const undoManualRestLabel=()=>cn()?"撤回手填角色休息":"Undo manual character rest";
export async function undoManualRest(a?:Actor) {
  requireDirector();
  if (a && (!a.isOwner || !manualRestActor(a) || game.actors.get(a.id)!==a)) throw new LabError("Blocked");
  const entry=(await ledger()).filter(row=>row.phase!=="undone").at(-1);
  if (entry?.purpose!=="depth" || !entry.steps.length ||
      entry.steps.some(s=>s.kind!=="care" || !s.before.daily || !s.after.daily) ||
      a && (entry.steps.length!==1 || entry.steps[0].actor!==a.id)) throw new LabError("Conflict");
  const check=()=>{
    for (const {actor} of entry.steps) {
      const current=game.actors.get(actor);
      if (!current?.isOwner || !manualRestActor(current) || occupied(current)) throw new LabError("Blocked");
      requireManualHD(current);
    }
  };
  check();
  if (await confirm(undoManualRestLabel(),entry.summary)) {
    check();
    await undo(entry.id);
  }
}

async function editManualHD(a:Actor) {
  requireDirector();
  if (!a.isOwner || !manualRestActor(a)) throw new LabError("Blocked");
  const expected=stamp(a);
  guard(a,expected);
  const title=cn()?"核定生命骰（HD）":"Verify Hit Dice (HD)";
  const hint=cn()?"填 1–100；留空沿用可靠导入值，否则保持未核定。施法者等级不计作生命骰。":
    "Enter 1–100; leave blank to use reliable imported Hit Dice, if any. Caster level is not Hit Dice.";
  const data=await input(title,`<p>${hint}</p><label>HD <input type="number" name="hd" min="1" max="100" step="1" value="${a.system.manualHD??""}"></label>`);
  if (!data) return;
  const hd=data.hd==="" || data.hd==null?null:integer(data.hd,1,100);
  await write(a,expected,()=>{
    requireDirector();
    if (!a.isOwner || !manualRestActor(a)) throw new LabError("Blocked");
    return {"system.manualHD":hd,...invalidateHealth};
  },()=>a.system.manualHD===hd);
}

function manualRestControls(a:Actor,card:HTMLElement) {
  if (!a.isOwner || !manualRestActor(a) || card.querySelector("[data-reborn=rest]")) return;
  const hd=manualHD(a.system);
  if (!designated()) {
    const note=card.ownerDocument.createElement("small");
    note.textContent=hd===null?verifyHDLabel():`HD ${hd}`;
    card.append(note);
    return;
  }
  button(card,"manualHD",()=>editManualHD(a));
  card.lastElementChild!.textContent=hd===null?verifyHDLabel():`HD ${hd} · ${cn()?"核定":"Verify"}`;
  control(card,"rest",()=>restManual(a));
  const dead=healthState(a)==="dead";
  if (hd===null || dead) {
    const restButton=card.lastElementChild!;
    restButton.setAttribute("disabled","");
    restButton.textContent=`${t("rest")} · ${dead?lifeLabel("dead"):verifyHDLabel()}`;
  }
  button(card,"undoManualRest",()=>undoManualRest(a));
  card.lastElementChild!.textContent=undoManualRestLabel();
}

export function savedDaily(a:Actor) {
  const raw=a.toObject().system;
  return {extensions:raw.extensions as typeof a.system.extensions,
    slots:(raw.spellSlots??{}) as typeof a.system.spellSlots};
}
export function restPatch(a:Actor,time:number,hp:number,projected?:ReturnType<typeof restVitals>) {
  const patch:Record<string,unknown> = {"system.lastRest":time,"system.hp.value":hp,[`flags.${scope}.-=classUsage`]:null};
  if (a.system.survival) Object.assign(patch,vitalPatch(projected??restVitals(a,hp)));
  const {extensions,slots}=savedDaily(a);
  for (const [key,pool] of Object.entries(extensions.pools)) {
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(key) || key in Object.prototype) throw new LabError("Invalid");
    if (pool.refresh==="rest" && pool.spent) patch[`system.extensions.pools.${key}.spent`] = 0;
  }
  for (const [key,row] of Object.entries(slots)) {
    if (!circles.includes(key)) throw new LabError("Invalid");
    if (row.spent?.length) patch[`system.spellSlots.${key}.spent`] = [];
  }
  return patch;
}

export function restored(a:Actor,time:number,hp:number) {
  const {extensions,slots}=savedDaily(a);
  return a.system.lastRest===time && a.system.hp.value===hp && a.getFlag(scope,"classUsage")==null &&
    Object.values(extensions.pools).every(p=>p.refresh!=="rest" || p.spent===0) &&
    Object.values(slots).every(r=>!r.spent?.length) &&
    Object.values(a.system.spellSlots).every(r=>!r.spent.length);
}

function privacy(node:HTMLElement,a:Actor) {
  control(node,"secret",async()=>{
    const prior = a.system.secret;
    const expected = stamp(a);
    if (await confirm(t("secret"),t(prior?"unhide":"hide"))) {
      await write(a,expected,{"system.secret":!prior},()=>a.system.secret!==prior);
    }
  });
}

export function lazyDetails(parent:HTMLElement,label:string,fill:(body:HTMLElement)=>void,
                            open=false,onToggle?:(open:boolean)=>void) {
  const doc = parent.ownerDocument;
  const detail = doc.createElement("details");
  const summary = doc.createElement("summary");
  summary.textContent = label;
  detail.append(summary);
  parent.append(detail);
  let body:HTMLElement|undefined;
  function sync() {
    if (detail.open && !body) {
      body = doc.createElement("div");
      body.className = "reborn-disclosure-body";
      fill(body);
      detail.append(body);
    } else if (!detail.open && body) {
      body.remove();
      body = undefined;
    }
    onToggle?.(detail.open);
  }
  detail.addEventListener("toggle",sync);
  detail.open = open;
  if (open) sync();
  return detail;
}

export function gearLabel(item:foundry.documents.Item,name=itemView(item).name) {
  const g = item.system;
  if (g.identified===false) return `${itemView(item).name} · ${g.weight} lb · ${cn()?"未鉴定":"Unidentified"}`;
  return `${g.equipped?"✓ ":!g.carried?"○ ":""}${name} ×${g.quantity} · ${g.weight} lb`+
    (g.product?.recipe.kind==="wand"?` · ${t("charges")} ${g.product.charges}/50`:"");
}

export function fillHero(a:Actor,root:HTMLElement,withGear=true,derived?:ReturnType<typeof character>) {
  const s = a.system;
  const build = s.build;
  if (!build) return;
  const d = derived??character(a);
  const e = d.enc;
  const header = jobs.filter(k=>d.levels[k]).map(k=>`${t(k)} ${d.levels[k]}`).join(" / ");
  root.innerHTML = `<strong>${t(build.race)} · ${header}</strong>
    <div class="reborn-abilities">${abilities.map(k=>`<span>${t(k)} ${d.score[k]} (${d.mods[k]>=0?"+":""}${d.mods[k]})</span>`).join("")}</div>
    <div class="reborn-abilities">${totals.map(k=>`<span>${t(k)} ${d.values[k]}${s.rulings?.values[k]!=null?" *=":
      s.rulings?.adjustments?.[k]!=null?` *Δ${s.rulings.adjustments[k]}`:""}</span>`).join("")}</div>
    ${s.rulings && game.user.isGM?`<small data-hero-ruling>* GM ${esc(s.rulings.gm)}: ${esc(s.rulings.reason)} · ${Object.entries(s.rulings.slots??{}).map(([k,v])=>
      `${esc(k)} ${t(v.mode)} ${v.amount} → ${s.spellSlots[k]?.capacity??"—"}`).join(" · ")}</small>`:""}
    <small data-hero-pools>${visiblePools(a,d).map(([key,p])=>`${esc(key)} ${Math.max(0,p.max-p.spent)}/${p.max}`).join(" · ")}</small>
    <div class="reborn-actions" data-controls></div>
    <strong data-hero-load>${t(e.category)} · ${e.weight} lb · ${e.limits.join(" / ")}</strong>
    <small data-hero-load>${t("cap")} ${Number.isFinite(e.cap)?e.cap:"∞"} · <abbr>ACP</abbr> ${-e.penalty} · ${t("speed")} ${d.values.speed} ft</small>
    <small data-hero-wallet>${coins.map(k=>`${s.wallet[k]} ${k}`).join(" · ")} = ${e.money} cp</small>
    <small data-hero-time>${t("lastRest")} ${s.lastRest??"—"} · ${t("time")} ${Math.floor(game.time.worldTime)} s</small>`;
  const zh = cn();
  const taken=game.user.isGM?d.taken:d.taken.filter(key=>build.steps.some(step=>step.feats.includes(key)) ||
    [...a.items].some(i=>i.type==="feat" && i.system.contentId===key && readableItem(i)));
  lazyDetails(root,`${zh?"职业特性与专长":"Class features & feats"} (${d.features.length+taken.length})`,body=>{
    const list = body.ownerDocument.createElement("ul");
    for (const key of [...d.features,...taken]) {
      const row = body.ownerDocument.createElement("li");
      row.dataset.auditTarget=key;
      row.textContent = growthLabel(key);
      list.append(row);
    }
    body.append(list);
  }).dataset.heroSection = "features";
  lazyDetails(root,`${t("history")} (${build.steps.length})`,body=>{
    body.innerHTML = `<ol>${build.steps.map((step,i)=>{
      const chosen = [...step.variants,...(step.specializations??[]).map(s=>s.contentId),...step.feats,step.choice].filter(Boolean).map(k=>esc(growthLabel(k)));
      if (step.fcb) chosen.push(`FCB: ${step.fcb==="hp"?"+1 HP":step.fcb==="skill"?(zh?"+1 技能点":"+1 skill rank"):
        esc(step.fcbNote || (zh?"变体（手裁）":"Variant (manual)"))}`);
      const approval = game.user.isGM && step.exception;
      return `<li>${i+1} · ${t(step.job)} · ${step.die} HP · ${chosen.join(" / ")}
        ${approval ? `<br><strong>${t("exception")}</strong> ${esc(approval.gm)} · ${esc(approval.missing.join(", "))} · ${esc(approval.reason)}`:""}</li>`;
    }).join("")}</ol>`;
  }).dataset.heroSection = "history";
  const ranks=visibleRanks(a,d);
  lazyDetails(root,`${t("skills")} (${ranks.length})`,body=>{
    const name=skillLabels(a);
    body.innerHTML = ranks.map(r=>`<div data-audit-target="${esc(r.id)}">${esc(name(r))} ${r.classSkill?"★":""} · ${r.rank} → ${r.trained && !r.rank ? "—":r.total}</div>`).join("");
  }).dataset.heroSection = "skills";
  const controls = root.querySelector<HTMLElement>("[data-controls]")!;
  const editable = designated() && !a.isToken;
  if (editable) {
    if (d.level<20) control(controls,"upgrade",()=>wizard(a));
    if (d.level>1) control(controls,"revert",()=>revert(a));
    control(controls,"override",()=>overrideStats(a));
    if (s.rulings) control(controls,"clearRulings",()=>write(a,stamp(a),{"system.rulings":null},()=>a.system.rulings===null));
    control(controls,"inventory",()=>gear(a));
    control(controls,"money",()=>wallet(a));
    control(controls,"rest",()=>rest(a));
    if (healthState(a)==="dead") {
      const restButton=controls.lastElementChild!;
      restButton.setAttribute("disabled","");
      restButton.textContent=`${t("rest")} · ${lifeLabel("dead")}`;
    }
    if (d.companion || d.features.includes("familiar")) {
      control(controls,"companion",()=>bind(a));
      if (d.features.includes("familiar")) controls.lastElementChild!.textContent=zh?"伙伴 / 魔宠":"Companion / familiar";
    }
    if (game.settings.get(scope,"formsSummons")===true) {
      lazyDetails(controls,zh?"其他投放工具":"Other placement tools",box=>{
        control(box,"summon",()=>summon(a));
        box.lastElementChild!.textContent=zh?"手动投放临时棋子（免耗位）":"Place temporary token manually (no slot)";
      });
    } else control(controls,"summon",()=>summon(a));
    privacy(controls,a);
  }
  if (!withGear) return;
  lazyDetails(root,t("inventory"),items=>{
    items.dataset.gear = "";
    for (const item of a.items) {
      if (item.type!=="gear" || !readableItem(item)) continue;
      const row = root.ownerDocument.createElement(editable?"button":"div");
      row.textContent = gearLabel(item);
      if (editable) {
        row.setAttribute("type","button");
        row.addEventListener("click",()=>void gear(a,item.id).catch(report));
      }
      items.append(row);
    }
  }).dataset.heroSection = "gear";
}

export function initCharacter({deferGrowth=false}={}) {
  const protectedChange = (changes:object) => {
    if (designated()) return;
    const keys = Object.keys(foundry.utils.flattenObject(changes));
    if (keys.some(protectedPath)) {
      ui.notifications.warn(t("protected"));
      return false;
    }
  };
  Hooks.on("preUpdateActor",(a,changes)=>{
    if (!designated()) return protectedChange(changes);
    const fields=foundry.utils.flattenObject(changes);
    const paths=Object.keys(fields);
    if (paths.some(k=>/^flags\.pf1-reborn\.(?:packing|packDrops)(?:\.|$)/.test(k.replace(/(^|\.)(?:==|-=)/g,"$1")) ||
        a.type==="loot" && /^(?:(?:==|-=)?flags|flags\.(?:==|-=)?pf1-reborn)$/.test(k)) && !internalPackWrite(a,fields)) {
      ui.notifications.warn(t("protected"));
      return false;
    }
    const inventory=paths.some(k=>/^(?:(?:==|-=)system|system\.(?:==|-=)?wallet|(?:==|-=)?items)(?:\.|$)/.test(k)) &&
      !internalWalletWrite(a,fields[`flags.${scope}.financeStep`]);
    if (inventory && a.system.venue==="market") {
      ui.notifications.warn(game.i18n.localize("Reborn.Economy.Blocked"));
      return false;
    }
    const stock=paths.some(k=>k==="flags" || k===`flags.${scope}` ||
      /^(?:(?:==|-=)flags|flags\.(?:==|-=)pf1-reborn|flags\.pf1-reborn\.(?:==|-=)?virtualSold)(?:\.|$)/.test(k)) &&
      !internalStockWrite(a,fields);
    if ((inventory || stock) && inventoryBlocked(a)) {
      ui.notifications.warn(game.i18n.localize("Reborn.Economy.Pending"));
      return false;
    }
  });
  Hooks.on("preUpdateToken",(_,changes)=>protectedChange(changes));
  Hooks.on("preUpdateActorDelta",(_,changes)=>protectedChange(changes));
  Hooks.on("renderActorDirectory",(_,html)=>{
    const parent = html.querySelector<HTMLElement>(".directory-header") ?? html;
    if ((!game.user.isGM || designated()) && !parent.querySelector("[data-reborn=create]")) control(parent,"create",()=>wizard());
  });
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    const card = html.querySelector<HTMLElement>(".reborn-card");
    if (!card || card.querySelector(".reborn-hero")) return;
    if (a.type==="character" && a.isOwner && !a.isToken && !card.querySelector("[data-reborn=camp]")) {
      control(card,"camp",()=>openCamp(a));
      card.lastElementChild!.textContent=cn()?"扎营 / 长休":"Camp / long rest";
    }
    if (a.system.loadout?.active) {
      for (const el of card.querySelectorAll<HTMLInputElement>("[name^='system.']")) {
        if (/^system\.(damage\.|attack\.base$|magic\.(bow|natural|enhancement)$|battle\.(reach|minimum)$)/.test(el.name)) {
          el.disabled=true;
          el.removeAttribute("name");
        }
      }
    }
    if (!a.system.build && designated() && !a.isToken && !card.querySelector("[data-reborn=secret]")) privacy(card,a);
    manualRestControls(a,card);
    const pet=animal(a.system);
    if (a.system.masterLink?.kind==="familiar") {
      const max=card.querySelector<HTMLInputElement>('[name="system.hp.max"]');
      if (max) {max.disabled=true;max.removeAttribute("name");}
    }
    if (!a.system.build && !pet) return;
    const root = html.ownerDocument.createElement("section");
    root.className = "reborn-hero";
    card.prepend(root);
    if (a.system.build) {
      if (deferGrowth && a.type==="character" && !a.system.bond) root.dataset.deferredGrowth="";
      else fillHero(a,root);
    }
    if (pet) {
      const w = animalStats(pet);
      root.textContent = pet.suspended ? t("suspended") :
        `${t("companion")} ${pet.rank} · HD ${w.hd} · BAB ${w.values.bab} · ${t("str")} ${w.score.str} · ${t("dex")} ${w.score.dex}`;
    }
    for (const el of card.querySelectorAll<HTMLInputElement>("[name^='system.']")) {
      if (/^system\.(hp\.max|ac|speed|initiative|attack\.(base|cmb)|defenses\..+|magic\.(armor|shield)|battle\.(level|dc|fort|ref|will|reflexes|opportunities|strikes|threatens))$/.test(el.name) ||
          (el.name==="system.damage.flat" && a.system.damage.flat!==a.system._source.damage.flat) ||
          (pet && el.name.startsWith("system.damage."))) {
        el.disabled = true;
        el.removeAttribute("name");
      }
    }
  });
}
