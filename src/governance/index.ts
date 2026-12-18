import { scope } from "../lab/authority";
import { liveSpells } from "../spells/catalog";
import { catalogByDoc, catalogById } from "../content/catalog";
import { readableItem } from "../content/view";
import { catalogArt } from "../content/art";
import { publicTemplate, searchable } from "../library";
import { buildRefs, itemRefs, spellHistory } from "./changes";
import { initGuards } from "./guards";
import { initGovernancePanel } from "./panel";
import { auditButton } from "../prereq/panel";
import { decision, emptyPolicy } from "./policy";
import { extension, initRegistry, packEntry } from "./registry";
import type { Identity } from "./sources";

async function annotate(pack:LabPack,html:HTMLElement) {
  if (!pack.visible || !pack.testUserPermission(game.user,"OBSERVER")) return;
  if (pack.documentName==="Item" || !pack.collection.startsWith(`${scope}.`)) await pack.getIndex({fields:pack.documentName==="Actor"?
    ["system.creature","system.secret","system.bond.master"]:["system.contentId","system.sourceBook","system.sourcePack","system.identified","system.seal"]});
  if (!pack.visible || !pack.testUserPermission(game.user,"OBSERVER")) return;
  const check=decision();
  for (const row of html.querySelectorAll<HTMLElement>("[data-entry-id]")) {
    const id=row.dataset.entryId!;
    const system=pack.index?.get(id)?.system;
    const art=catalogArt(pack,id);
    if (art) {
      const image=row.querySelector<HTMLImageElement>("img");
      if (image) {
        if (image.dataset.src) image.dataset.src=art;
        else if (image.getAttribute("src")!==art) image.src=art;
      }
    }
    const ref=pack.collection.startsWith(`${scope}.`)?catalogByDoc.get(id):
      packEntry(pack.collection,id)??(pack.documentName==="Actor"?system?.creature:system);
    let reason=ref && check(ref).reason;
    if (reason && pack.documentName==="Actor" && !game.user.isGM) {
      const doc=await pack.getDocument(id);
      if (!doc || !("prototypeToken" in doc) || !publicTemplate(doc) || !pack.testUserPermission(game.user,"OBSERVER")) reason="";
    }
    if (reason) {
      row.classList.add("pf1-reborn-restricted");
      row.title=reason;
      row.dataset.tooltipText=reason;
    } else if (row.classList.contains("pf1-reborn-restricted")) {
      row.classList.remove("pf1-reborn-restricted");
      row.removeAttribute("title");
      delete row.dataset.tooltipText;
    }
  }
}
function warnHistory(html:HTMLElement,refs:Identity[]) {
  const card=html.querySelector<HTMLElement>(".reborn-card");
  if (!card || card.dataset.rebornRestricted!==undefined) return;
  card.querySelector(".pf1-reborn-history")?.remove();
  const check=decision(),lines=new Set<string>(),zh=game.i18n.lang==="cn";
  for (const ref of refs) {
    const s=check(ref);
    if (!s.reason) continue;
    const row=s.contentId && (catalogById.get(s.contentId)??extension(s.contentId));
    const label=row?(zh?row.cn:row.en).name:s.contentId??s.sourcePack??s.sourceBook?.id;
    lines.add(`${label} · ${s.reason}`);
  }
  if (!lines.size) return;
  const note=html.ownerDocument.createElement("aside");
  note.className="pf1-reborn-history";
  note.textContent=[zh?"保留原记录，待 GM 核对":"Kept on file · GM review required",...lines].join("\n");
  card.prepend(note);
}
export function initGovernance(refreshHud:()=>void) {
  const refresh=()=>{
    if (!game.ready) return;
    liveSpells();
    const affected=new Set(game.actors);
    for (const scene of game.scenes) for (const t of scene.tokens) if (!t.actorLink && t.actor) affected.add(t.actor);
    for (const a of affected) if (a.visible) {
      if ([...a.items].some(i=>i.system.details?.changes?.length || i.system.details?.spell)) a.reset();
      a.render(false);
    }
    const packs=new Set<unknown>(game.packs);
    for (const app of foundry.applications.instances.values()) if (packs.has(app.collection))
      void app.render({force:true}).catch(error=>console.warn("PF1 Reborn | Compendium refresh",error));
    refreshHud();
  };
  game.settings.register(scope,"governance",{name:"Reborn.Governance",scope:"world",type:Object,config:false,
    default:emptyPolicy(),onChange:refresh});
  initRegistry(refresh);
  initGuards();
  initGovernancePanel();
  Hooks.on("renderCompendium",(app,html)=>{
    if (["Actor","Item"].includes(app.collection.documentName))
      void annotate(app.collection,html).catch(error=>console.warn("PF1 Reborn | Compendium labels",error));
  });
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    if (!searchable(a)) return;
    auditButton(a,html);
    const refs:Identity[]=[a.system.creature??{}];
    if (a.isOwner) refs.push(...buildRefs(a.system.build),...spellHistory(a.system.spellSlots));
    for (const item of a.items) {
      const s=item.system;
      if (s.identified===false || !(s.contentId || s.sourcePack || s.sourceBook || s.technique?.spell || s.product?.recipe.spell)) continue;
      if (readableItem(item)) refs.push(...itemRefs(s));
    }
    warnHistory(html,refs);
  });
  for (const hook of ["renderGearSheet","renderSpellSheet"] as const) Hooks.on(hook,({item},html)=>{
    if (item.system.identified!==false && readableItem(item)) warnHistory(html,itemRefs(item.system));
  });
}
