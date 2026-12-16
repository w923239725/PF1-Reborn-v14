import { designated } from "../character/actor";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { byDoc } from "../spells/catalog";
import { spellIndexName } from "../spells/schema";
import { button, confirm, esc, input, text } from "../spells/display";
import { fields, keyOf, parseBlock, type Parsed } from "./parser";
import { accept, attackFields, convert, identity, options, structuredAttack, type Candidate } from "./conversion";
import { flow } from "../flow";
import type { Scheme } from "../rules/loadout";
import type { AbilityEntry } from "./abilities";
import { energyTypes } from "../rules/mitigation";
import { approval, itemRefs } from "../governance/changes";

const t=(k:string)=>game.i18n.localize(`Reborn.SBC.${k}`);
function guard() {
  checkGM();
  if (!game.settings.get(scope,"sbc")) throw new LabError("Blocked");
}
const readable=(p:LabPack)=>p.documentName==="Item" && p.visible && p.testUserPermission(game.user,"OBSERVER");
async function lookup(block:Parsed) {
  guard();
  const candidates:Candidate[]=[];
  const unavailable:string[]=[];
  for (const pack of game.packs) {
    if (!block.requests.some((_,i)=>!block.slaOnly[i]) || !readable(pack)) continue;
    let index;
    try {index=await pack.getIndex({fields:["type"]});}
    catch (error) {
      console.warn("Reborn | SBC index",pack.collection,error);
      unavailable.push(pack.collection);
      continue;
    }
    guard();
    if (!readable(pack)) throw new LabError("Conflict");
    for (const i of index) {
      if (i.type!=="spell" && i.type!=="feat") continue;
      const s=[`${scope}.spells`,`${scope}.sizes`].includes(pack.collection) && i.type==="spell"?byDoc.get(i._id):undefined;
      candidates.push({kind:i.type,name:i.name,uuid:`Compendium.${pack.collection}.Item.${i._id}`,
        aliases:s?[s.name,s.cn,spellIndexName(s),text(s,true).name]:[],contentId:s?.id});
    }
  }
  guard();
  return {choices:options(block,candidates),unavailable};
}
type Lookup=Awaited<ReturnType<typeof lookup>>;
const words=(en:string,cn:string)=>game.i18n.lang==="cn"?cn:en;
const signed=(n:number)=>`${n>=0?"+":""}${n}`;
const dice=(d:{count:number;faces:number;flat:number})=>`${d.count}d${d.faces}${d.flat?signed(d.flat):""}`;
function describe(p:Scheme) {
  const hit=p.routine?.map(n=>signed(p.bonus+p.enhancement+n)).join("/")??signed(p.bonus+p.enhancement);
  const damage=[`${dice({...p,flat:p.flat+p.enhancement})} ${p.type}`,...p.parts.map(d=>`${dice(d)} ${d.type}`)].join(" + ");
  const distance=p.range?`${p.range} ft. ${words("range increment","射程增量")}`:`${p.reach} ft. ${words("reach","触及")}`;
  const enhanced=p.enhancement?` · ${words("before enhancement","不含增强")} ${signed(p.bonus)} / ${signed(p.flat)}; ${words("enhancement","增强")} +${p.enhancement}`:"";
  return `${p.name} ${hit} ⇒ ${damage} (${p.threshold}–20 ×${p.multiplier}) · ${distance}${enhanced}`;
}
function abilityText(e:AbilityEntry) {
  const a=e.value;
  if (!a) return `${e.source} → ${words("manual review; not imported","手裁；不导入")}`;
  if (a.manual) return `${e.source} → ${words("manual only","仅手裁")} · DC ${a.dc}`;
  return `${e.source} → ${a.spell??a.template}${a.spell?` · CL ${a.cl}`:""}${a.save==="none"?"":` · ${a.save} DC ${a.dc} (${a.check})`} · ${a.uses?`${a.uses}/${words("day","日")}`:words("at will","随意")}`;
}
function mechanics(b:Parsed,final?:Awaited<ReturnType<typeof convert>>) {
  const result:{line:string;warn:boolean}[]=[];
  const of=(line:string,warn=false)=>result.push({line,warn});
  const skipped=words("manual review; not imported","手裁；不导入");
  for (const g of b.attacks) {
    const profiles=final?final.system.loadout.profiles.filter(p=>p.group===g.profiles[0]?.group):g.profiles;
    const text=profiles.map(describe).join(" + ");
    const limited=g.limits.length>0 || b.defaultReach && profiles.some(p=>!p.range);
    of(`${g.source} → ${text||skipped}`,!text || limited);
    if (text && g.limits.length) of(`${g.limits.join(", ")}: ${words("only the shown physical type is checked against DR","减伤只检查显示的一种物理类型")}`,true);
  }
  if (b.defaultReach && b.attacks.some(g=>g.profiles.some(p=>!p.range)))
    of(words("No printed reach: the supported adjacent-melee profile uses 5 ft.; confirm this is correct.",
      "原文未注明触及：相邻近战方案使用 5 尺，请核对。"),true);
  if (b.attacks.some(g=>g.profiles.length)) of(words(
    "The first profile starts selected. OR alternatives are separate groups; unprinted critical values use the stat-block convention (20/×2).",
    "首次选中第一个方案。“或”分成独立组合；未写重击按数据块惯例 20/×2。"));
  for (const {source,defense:d} of b.defenses) of(`${source} → ${!d?skipped:d.kind==="dr"?`DR ${d.amount}/${d.bypass}${d.bypassOr?` ${words("or","或")} ${d.bypassOr}`:""}`:
    `${d.type}: ${d.kind==="immune"?words("immune","免疫"):d.amount}`}`,!d);
  for (const e of b.abilities) of(abilityText(e),!e.value || !!e.value.manual);
  return result;
}
function form(b:Parsed,index:Lookup) {
  const lines=b.rows.map(r=>`<div class="${r.manual?"sbc-warning":""}">${t(r.section)} · ${esc(r.line)}</div>`).join("");
  const rows=fields.map(k=>{
    const a=b.source[k],d=b.derived[k];
    const status=a===undefined?"missing":d===undefined?"manual":a!==d?"diff":"equal";
    const unprovenAttack=attackFields.some(f=>f===k) && !b.attacks.some(g=>g.profiles.length);
    return `<tr data-sbc="${k}" class="${status==="diff" || status==="missing"?"sbc-warning":""}">
      <th>${t(k)}</th><td>${a??"—"}</td><td>${d??"—"}</td><td>${t(status)}</td>
      <td><input type="number" step="1" aria-label="${t(k)}" name="${k}" value="${unprovenAttack?"":a??""}"
        ${structuredAttack(b) && attackFields.some(f=>f===k)?"disabled":""}
        ${k==="hp" || k==="ac"?"required":""}></td></tr>`;
  }).join("");
  const refs=b.requests.map((r,i)=>{
    if (b.slaOnly[i]) return "";
    const list=index.choices[i];
    return `<label class="${list.length===1?"":"sbc-warning"}">${esc(r.name)} · ${t(list.length===0?"unmatched":list.length===1?"match":"ambiguous")}
      <select required name="ref${i}"><option value="">${t("choose")}</option>
      ${list.map(c=>`<option value="${esc(c.uuid)}" ${list.length===1?"selected":""}>${esc(c.name)} · ${esc(c.uuid)}</option>`).join("")}
      <option value="skip">${t("skip")}</option></select></label>`;
  }).join("");
  const mechanicsRows=mechanics(b).map(r=>`<div class="${r.warn?"sbc-warning":""}">${esc(r.line)}</div>`).join("");
  return `<div class="sbc-review"><label>${t("name")}<input name="name" maxlength="100" value="${esc(b.name)}" required></label>
    <p>${t("hint")}</p><details open><summary>${t("sections")}</summary>${lines}</details>
    <p>${t("record")}<br>${Object.entries(b.attributes).map(([k,v])=>`${t(k)} ${v??"—"}`).join(" · ")}</p>
    ${b.repeated.length?`<p class="sbc-warning">${t("repeated")}: ${b.repeated.map(t).join(", ")}</p>`:""}
    <table><thead><tr>${["field","printed","derived","status","saved"].map(k=>`<th>${t(k)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
    ${mechanicsRows?`<details open><summary>${words("Combat import preview","战斗导入预览")}</summary>${mechanicsRows}</details>`:""}
    ${index.unavailable.length?`<p class="sbc-warning">${t("unavailable")}: ${esc(index.unavailable.join(", "))}</p>`:""}
    ${refs}<label><input type="checkbox" name="review" required>${t("review")}</label></div>`;
}

function matches(actor:foundry.documents.Actor,data:Awaited<ReturnType<typeof convert>>) {
  if (actor.id!==data._id || actor.name!==data.name || actor.type!=="npc" ||
      actor.getFlag(scope,"sbc.hash")!==data.flags[scope].sbc.hash) return false;
  const compare=(live:unknown,expected:unknown,exact=false):boolean=>{
    if (!expected || typeof expected!=="object") return live===expected;
    if (!live || typeof live!=="object" || Array.isArray(live)!==Array.isArray(expected)) return false;
    if ((exact || Array.isArray(expected)) && Object.keys(expected).length!==Object.keys(live).length) return false;
    return Object.entries(expected).every(([key,value])=>compare(Reflect.get(live,key),value,
      exact || ["loadout","npcScores","technique"].includes(key)));
  };
  const raw=actor.toObject().system;
  if (!compare(raw,data.system) || raw.build!=null || raw.bond!=null) return false;
  // The selected profile replaces the prepared scalars without rewriting the saved baseline.
  const s=data.system,p=s.loadout.profiles.find(p=>p.id===s.loadout.active);
  for (const sys of [raw,actor.system]) {
    if ((sys.dr??0)!==(s.dr??0)) return false;
    for (const key of energyTypes) {
      const value=sys.energy && typeof sys.energy==="object"?Reflect.get(sys.energy,key):undefined;
      if ((value?.immune??false)!==(s.energy[key]?.immune??false) ||
          (value?.resistance??0)!==(s.energy[key]?.resistance??0)) return false;
    }
  }
  const derived=p?{...s,attack:{...s.attack,base:p.bonus+p.enhancement},
    battle:{...s.battle,reach:p.reach,minimum:p.minimum},
    damage:{count:p.count,faces:p.faces,flat:p.flat+p.enhancement,threshold:p.threshold,multiplier:p.multiplier,extraD6:0},
    magic:{enhancement:p.enhancement,bow:p.style==="bow",natural:p.style==="natural" || p.style==="secondary"}}:s;
  const items=[...actor.items];
  return compare(actor.system,derived) && items.length===data.items.length &&
    data.items.every(item=>{
      const i=items.findIndex(live=>{
        const stored=live.toObject().system;
        if (!compare(live,item) || !compare(stored,item.system)) return false;
        return [stored,live.system].every(sys=>(Reflect.get(sys,"contentId")??"")===(Reflect.get(item.system,"contentId")??"") &&
          compare(Reflect.get(sys,"technique")??null,Reflect.get(item.system,"technique")??null,true));
      });
      if (i<0) return false;
      items.splice(i,1);
      return true;
    });
}

export async function wizard() {
  guard();
  const paste=await input(t("title"),`<p>${t("intro")}</p><label>${t("origin")}<input name="origin" maxlength="120"></label>
    <textarea name="raw" required rows="12" maxlength="32000"></textarea>`);
  if (!paste) return;
  guard();
  const block=parseBlock(String(paste.raw??""));
  const source=await identity(block,String(paste.origin??""));
  const index=await lookup(block);
  const compact=flow()!=="manual" && index.unavailable.length===0 && !block.repeated.length &&
    block.source.hp!==undefined && block.source.ac!==undefined &&
    index.choices.every((c,i)=>block.slaOnly[i] || c.length===1) && !mechanics(block).length;
  const answer=await input(t("compare"),form(block,index),compact?t("create"):undefined);
  if (!answer) return;
  guard();
  const review=accept(block,index.choices,answer);
  const data=await convert(block,source,review);
  const existing=()=>[...game.actors].find(a=>a.id===data._id || a.getFlag(scope,"sbc.key")===source.key ||
    a.getFlag(scope,"sbc.content")===source.content);
  const collision=()=>[...game.actors].filter(a=>keyOf(a.name)===keyOf(review.name)).map(a=>a.id).sort().join(", ");
  guard();
  const prior=existing();
  if (prior) {
    await confirm(t("title"),`${prior.name} · ${t(matches(prior,data)?"duplicate":"conflict")}`);
    return;
  }
  const clash=collision();
  const detail=fields.filter(k=>review.values[k]!==undefined || block.source[k]!==undefined)
    .map(k=>`${t(k)}: ${block.source[k]??"—"} → ${review.values[k]??t("skip")}`);
  block.requests.forEach((r,i)=>{if (!block.slaOnly[i]) detail.push(`${r.name} → ${review.refs[i]?.uuid??t("skip")}`);});
  detail.push(...mechanics(block,data).map(r=>`${r.warn?"⚠ ":""}${r.line}`));
  if ((!compact || clash) && !await confirm(t("create"),[review.name,...(clash?[`${t("sameName")}: ${clash}`]:[]),...detail].join("\n"))) return;
  const permit=await approval(data.items.flatMap(item=>itemRefs(item.system)));
  if (!permit) return;
  await turnWrite(async()=>{
    guard();
    const live=await lookup(block);
    if (JSON.stringify(index)!==JSON.stringify(live)) throw new LabError("Conflict");
    guard();
    if (existing() || collision()!==clash) throw new LabError("Conflict");
    const actor=await foundry.documents.Actor.create(data,{keepId:true,...permit});
    if (!actor || actor!==existing() || !matches(actor,data)) throw new LabError("Uncertain");
    await actor.sheet.render({force:true});
  });
}

export function initSbc() {
  Hooks.on("renderActorDirectory",(_,html)=>{
    const root=html.querySelector<HTMLElement>(".directory-header")??html;
    if (designated() && game.settings.get(scope,"sbc") && !root.querySelector("[data-reborn=sbc]")) {
      button(root,"sbc",async()=>{
        try { await wizard(); }
        catch (error) {
          if (error instanceof LabError && error.code==="Blocked") return ui.notifications.warn(t("blocked"));
          throw error;
        }
      });
    }
  });
}
