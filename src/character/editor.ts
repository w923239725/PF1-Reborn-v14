import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { conditions } from "../rules/encounter";
import { confirm, esc, input } from "../spells/display";
import { abilityKeys, bonusTypes, circles, predicates, replacements, rolls, ruleKinds,
  stats, validRule } from "./house";
import type { Rule, Rules, Source } from "./house";
import { activeRules, designated, guard, label as t, protectedPath, stamp } from "./actor";
import { technique } from "../rules/technique";
import { pending } from "../lab/battle-state";
import { control } from "./sheet";
import { numeric } from "./wizard";
import { canEquip } from "../content/crb2/gear";
import { ensureSettled, internalItemWrite, inventoryBlocked } from "../economy/ledger";
import { approval, itemRefs } from "../governance/changes";
import { readableItem } from "../content/view";
import { sealedLocaleItem } from "../content/sealed";
import { features } from "../content/ordering";
import { admit } from "../prereq/admission";
import { context } from "../prereq/context";
import { editingDetails } from "../item/service";
import { detailSchema, matchesItemType } from "../item/details";

type Owner = foundry.documents.Actor | foundry.documents.Item;
function description(r:Rule|Source) {
  const target = r.target.includes("-") || r.target.includes(":") ? r.target :
    conditions.some(k=>k===r.target) ? game.i18n.localize(`Reborn.Battle.${r.target}`) : t(r.target);
  return `${t(r.when)} · ${t(r.kind)} · ${target} ${
    r.kind==="substitute" ? t(r.ability) : ["grant","suppress"].includes(r.kind) ? "" :
      `${r.amount} ${r.type==="trait"?game.i18n.localize("TYPES.Item.trait"):r.kind==="bonus"?t(r.type):""}`} · ${r.reason}`;
}
function options(key:string,values:readonly string[],current?:string) {
  return `<select name="${key}">${values.map(v=>`<option value="${v}" ${current===v?"selected":""}>${esc(
    circles.includes(v) ? v : conditions.some(k=>k===v) ? game.i18n.localize(`Reborn.Battle.${v}`) : t(v))}</option>`).join("")}</select>`;
}
async function edit(owner?:Owner) {
  checkGM();
  if (owner?.type==="gear") await ensureSettled();
  const read = () => owner ? owner.system.house : game.settings.get(scope,"house");
  const prior = read();
  const baseline = JSON.stringify(prior);
  const list = prior.entries;
  const choice = await input(`${t("rules")} · ${owner?.name??t("world")}`,
    `<p>${t("ruleHint")}</p><select name="index"><option value="-1">${t("addRule")}</option>`+
    list.map((r,i)=>`<option value="${i}">${esc(description(r))}</option>`).join("")+
    `</select>${options("kind",ruleKinds)}<label><input type="checkbox" name="remove">${t("removeRule")}</label>`+
    (prior.previous?`<label><input type="checkbox" name="undo">${t("undoRule")}</label>`:""));
  if (!choice) return;
  const entries = list.slice();
  const index = Number(choice.index);
  const old = entries[index];
  if (choice.undo && prior.previous) entries.splice(0,entries.length,...prior.previous);
  else if (choice.remove && old) entries.splice(index,1);
  else {
    const kind = ruleKinds.find(k=>k===choice.kind);
    if (!kind || (choice.remove && !old) || (list.length>=64 && !old)) throw new LabError("Invalid");
    const targets:readonly string[] = kind==="substitute" ? replacements : kind==="bonus" ? rolls :
      ["grant","suppress"].includes(kind) ? conditions : [...stats,...circles,"pool"];
    const pool = old?.target.startsWith("pool:");
    const data = await input(t(kind),options("when",predicates,old?.when)+options("target",targets,pool?"pool":old?.target)+
      (targets.includes("pool")?`<label>${t("poolHint")}<input name="pool" value="${pool?esc(old.target.slice(5)):"focus"}"></label>`:"")+
      (kind==="substitute" ? options("ability",abilityKeys,old?.ability) : "")+
      (kind==="bonus"?options("type",bonusTypes,old?.type):"")+
      (["adjust","set","bonus"].includes(kind)?numeric("amount",old?.amount??1,-999,999):"")+
      `<label>${t("reason")}<input name="reason" required maxlength="120" value="${esc(old?.reason??"")}"></label>`);
    if (!data) return;
    const rule = {kind,when:data.when,target:data.target==="pool"?`pool:${data.pool}`:data.target,
      amount:Number(data.amount??0),type:data.type??"untyped",ability:data.ability??"str",reason:data.reason};
    if (!validRule(rule)) throw new LabError("Invalid");
    if (old) entries[index] = rule; else entries.push(rule);
  }
  if (!entries.every(validRule) || !await confirm(t("rules"),entries.map(description).join("\n")||t("empty"))) return;
  await turnWrite(async()=>{
    checkGM();
    if (owner?.type==="gear") await ensureSettled();
    if ([...game.combats].some(pending)) throw new LabError("Pending");
    if (JSON.stringify(read())!==baseline) throw new LabError("Conflict");
    const next:Rules = {entries,previous:list,gm:game.user.id};
    if (owner) {
      if (!await owner.update({"system.house":next})) throw new LabError("Uncertain");
    } else await game.settings.set(scope,"house",next);
    if (JSON.stringify(read().entries)!==JSON.stringify(entries)) throw new LabError("Uncertain");
  });
}

export function initRules() {
  game.settings.register(scope,"house",{scope:"world",type:Object,config:false,default:{entries:[]},onChange:()=>{
    const actors = new Set(game.actors);
    for (const s of game.scenes) for (const token of s.tokens) if (token.actor && !token.actorLink) actors.add(token.actor);
    for (const a of actors) { a.reset(); a.render(false); }
  }});
  function blocked(item:foundry.documents.Item,options?:{rebornLedger?:boolean}) {
    if (item.type!=="gear" || !item.parent) return false;
    if (!designated()) return true;
    if (internalItemWrite(item,options)) return false;
    if (inventoryBlocked(item.parent)) {
      ui.notifications.warn(game.i18n.localize("Reborn.Economy.Pending"));
      return true;
    }
    return !!item.system.reserved;
  }
  const protectedItem=(item:foundry.documents.Item,data:object,options:{rebornLedger?:boolean})=>{
    if (item.type!=="gear" && !designated() && Object.keys(foundry.utils.flattenObject(data)).some(protectedPath)) return false;
    if (item.system.details!=null && (!designated() || !matchesItemType(item.type,item.system.details.category) ||
        !detailSchema.safeParse(item.system.details).success)) return false;
    if (sealedLocaleItem(item) && !internalItemWrite(item,options)) return false;
    if (item.parent?.system?.venue==="market" && !internalItemWrite(item,options)) {
      ui.notifications.warn(game.i18n.localize("Reborn.Economy.Blocked"));
      return false;
    }
    if (item.parent && !designated() && (item.system.sizeChange || item.system.contentId ||
        ["race","class","skill","trait"].includes(item.type))) return false;
    if (item.system.technique && (!designated() || !technique.safeParse(item.system.technique).success)) return false;
    if (blocked(item,options) || (item.type==="gear" && item.parent && item.system.equipped &&
        !canEquip(item.parent,item.id,item.system))) return false;
    const entries=item.system.house?.entries;
    if (entries!==undefined && (!Array.isArray(entries) || entries.length>64 || !entries.every(validRule) ||
        (entries.length && !designated()))) return false;
  };
  Hooks.on("preCreateItem",protectedItem);
  Hooks.on("preDeleteItem",(item,options)=>{
    if (blocked(item,options) || (!item.parent && item.system.reserved) || (!designated() && (item.system.details || item.system.technique || item.system.sizeChange || item.system.house?.entries?.length ||
        (item.parent && (item.type==="gear" || item.system.contentId || ["race","class","skill","trait"].includes(item.type)))))) return false;
  });
  Hooks.on("preUpdateItem",(item,data,options)=>{
    if (blocked(item,options) || sealedLocaleItem(item) && !internalItemWrite(item,options)) return false;
    const details=editingDetails(item) && designated();
    const fields=foundry.utils.flattenObject(data);
    if (!details && !internalItemWrite(item,options)) {
      const patch=Object.keys(fields).filter(k=>/^system\.(?:==|-=)?details(?:\.|$)/.test(k) || /^(?:==|-=)system(?:\.|$)/.test(k));
      if (patch.length) {
        if (!designated() || !item.system.details ||
            patch.some(k=>!/^system\.details\.(?:(?:-=)?expiresAt|charges|maximum)$/.test(k))) return false;
        const next={...item.system.details};
        for (const k of patch) {
          if (k.endsWith("-=expiresAt")) delete next.expiresAt;
          else Reflect.set(next,k.slice("system.details.".length),fields[k]);
        }
        if (!detailSchema.safeParse(next).success) return false;
      }
    }
    if (item.type==="gear" && !internalItemWrite(item,options) && (
        Object.keys(data).some(k=>/^(?:==|-=)system(?:\.|$)/.test(k)) ||
        Object.keys(fields).some(k=>/^system\.(?:==|-=)?(?:identified|seal|unidentifiedName|identifyDC|identifySkill)$/.test(k)))) return false;
    if (item.type==="gear" && item.parent && !internalItemWrite(item,options)) {
      // Whole replacements and deletion operators cannot be checked as a field patch.
      if (Object.keys(fields).some(k=>/^system\.(?:==|-=|reserved(?:\.|$))/.test(k) &&
          !(details && /^system\.==(details|technique)(?:\.|$)/.test(k)))) return false;
      const change=(key:string)=>fields[`system.${key}`];
      const equipped=change("equipped")===undefined?item.system.equipped:Boolean(change("equipped"));
      if (!details && equipped && ["equipped","kind","contentId","quantity","carried"].some(k=>change(k)!==undefined)) {
        const next={...item.system,...Object.fromEntries(["kind","contentId","quantity","carried"]
          .filter(k=>change(k)!==undefined).map(k=>[k,change(k)]))};
        if (!canEquip(item.parent,item.id,next)) {
          ui.notifications.warn(t("equipConflict"));
          return false;
        }
      }
    }
    if (!designated() && (item.system.details || item.system.technique || (item.parent && item.system.contentId) ||
      item.system.house?.entries?.length || Object.keys(foundry.utils.flattenObject(data)).some(protectedPath))) return false;
  });
  Hooks.on("renderItemDirectory",(_,html)=>{
    if (designated() && !html.querySelector("[data-reborn=worldRules]")) control(html.querySelector(".directory-header")??html,"worldRules",()=>edit());
  });
  for (const hook of ["renderGearSheet","renderSpellSheet"] as const) Hooks.on(hook,({item},html)=>{
    const root = html.querySelector<HTMLElement>(".reborn-card");
    if (root && item.type==="feat" && item.system?.featureKind!==undefined && !item.system.contentId && item.isOwner && designated() && !root.querySelector("[name='system.featureKind']")) {
      const label=html.ownerDocument.createElement("label"),select=html.ownerDocument.createElement("select");
      label.textContent=game.i18n.lang==="cn"?"特性分类":"Feature group";
      select.name="system.featureKind";
      const names=game.i18n.lang==="cn"?["专长","特征","职业特性","种族特性","其他"]:["Feat","Trait","Class feature","Racial feature","Other"];
      features.forEach((key,index)=>{
        const option=html.ownerDocument.createElement("option");
        option.value=key;option.textContent=names[index];select.append(option);
      });
      select.value=item.system.featureKind||"feat";
      label.append(select);root.prepend(label);
    }
    if (root && item.system?.identified!==false && !root.querySelector("[data-reborn=rules]") && ["feat","buff","gear"].includes(item.type) &&
        designated() && item.isOwner) control(root,"rules",()=>edit(item));
  });
  Hooks.on("renderCreatureSheet",({actor},html)=>{
    const root = html.querySelector<HTMLElement>(".reborn-card");
    if (!root || !actor.isOwner) return;
    const active = activeRules(actor).filter(rule=>{
      if (game.user.isGM || rule.source==="actor" || rule.source==="world") return true;
      return [...actor.items].some(item=>readableItem(item) && (rule.source===`item:${item.id}` ||
        (item.type==="trait" && rule.source===`trait:${item.system.contentId}`)));
    });
    if (active.length) {
      const detail = html.ownerDocument.createElement("details");
      detail.dataset.activeRules="";
      const summary = html.ownerDocument.createElement("summary");
      summary.textContent = t("activeRules");
      detail.append(summary);
      for (const rule of active) {
        const p = html.ownerDocument.createElement("div");
        p.textContent = `${actor.items.get(rule.source.slice(5))?.name??rule.source} · ${description(rule)}`;
        detail.append(p);
      }
      (root.querySelector(".reborn-hero")??root).append(detail);
    }
    if (!designated() || actor.isToken) return;
    control(root,"rules",()=>edit(actor));
    control(root,"itemRules",async()=>{
      await ensureSettled();
      const supportsRules=(i:foundry.documents.Item)=>["feat","gear","buff"].includes(i.type);
      const items = [...actor.items].filter(supportsRules);
      const world = [...game.items].filter(supportsRules);
      const pick = await input(t("itemRules"),`<select name="item">${[...items,...world].map((i,n)=>
        `<option value="${n}">${n<items.length?t("rules"):t("attach")} · ${esc(i.name)}</option>`).join("")}</select>`);
      if (!pick) return;
      const index = Number(pick.item);
      if (items[index]) return edit(items[index]);
      const item = world[index-items.length];
      checkGM();
      if (item?.type==="gear") await ensureSettled();
      if (!item || !await confirm(t("attach"),item.name)) return;
      const expected = stamp(actor);
      const image=JSON.stringify(item.toObject().system);
      const refs=itemRefs(item.system);
      const options=await approval(refs);
      if (!options) return;
      await admit(actor,refs.flatMap(r=>r.contentId?[r.contentId]:[]),context(actor),permit=>turnWrite(async()=>{
        if (item.type==="gear") await ensureSettled();
        guard(actor,expected);
        const system=item.toObject().system;
        if (![...game.items].includes(item) || image!==JSON.stringify(system)) throw new LabError("Conflict");
        if (item.type==="gear") Object.assign(system,{equipped:false});
        const [added] = await actor.createEmbeddedDocuments("Item",[{name:item.name,type:item.type,system}],{...options,...permit});
        if (!added) throw new LabError("Uncertain");
      }));
    });
  });
}
