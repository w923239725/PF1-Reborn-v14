import { cn, designated, type Actor } from "../character/actor";
import { attends } from "../quarter/state";
import { readableItem } from "../content/view";
import { liveInput } from "../flow";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { prereqModes } from "../preferences";
import { button, confirm, esc, input, tr } from "../spells/display";
import { audit, canAudit, markFinding, party, type Finding } from "./audit";
import { readReceipt } from "./records";

const say=(zh:string,en:string)=>cn()?zh:en;
const t=(key:string)=>game.i18n.localize(`Reborn.Audit.${key}`);
const decision={review:()=>say("已读（不消项）","Read (still active)"),waive:()=>say("特批豁免","Waived"),admit:()=>say("准入特批","Admission granted")};
const total=(result:ReturnType<typeof audit>)=>`🔴 ${result.red} · 🟡 ${result.yellow} · 🟢 ${result.green.length} · ${decision.review()} ${result.reviewed} · ${decision.waive()} ${result.waived} · ${decision.admit()} ${result.admitted}`;

function action(root:HTMLElement,id:string,text:string,run:()=>Promise<unknown>) {
  button(root,id,run,true);
  root.lastElementChild!.textContent=text;
}

async function expand(detail:HTMLElement) {
  if (detail.hasAttribute("open") && detail.querySelector(".reborn-disclosure-body")) return;
  await new Promise<void>(resolve=>{
    detail.addEventListener("toggle",()=>resolve(),{once:true});
    detail.setAttribute("open","");
  });
}

async function locate(a:Actor,f:Finding) {
  if (!canAudit(a)) throw new LabError("Unavailable");
  if (f.item) {
    const item=a.items.get(f.item);
    if (!item || !game.user.isGM && !readableItem(item)) throw new LabError("Unavailable");
    return item.sheet.render({force:true});
  }
  await a.sheet.render({force:true});
  if (!canAudit(a)) throw new LabError("Unavailable");
  const root=a.sheet.element;
  const tab=f.category==="exceptions"?"buffs":f.category==="load"?"inventory":
    f.category==="skills" || f.category==="spellbook"?f.category:"features";
  const legacy=root?.querySelector<HTMLButtonElement>(`[data-legacy-tab="${tab}"]`);
  legacy?.click();
  const target=legacy?root?.querySelector<HTMLElement>(`[data-legacy-page="${tab}"]`):
    root?.querySelector<HTMLDetailsElement>(`[data-dashboard-panel="${tab==="spellbook"?"spell":"hero"}"]`);
  if (!target) {
    const form=root?.querySelector<HTMLDetailsElement>("[data-dashboard-edit]");
    if (!form) throw new LabError("Unavailable");
    form.open=true;
    form.scrollIntoView({block:"nearest"});
    return;
  }
  if (!legacy) await expand(target);
  const sub=tab==="skills" || tab==="features"?target.querySelector<HTMLDetailsElement>(`[data-hero-section="${tab}"]`):null;
  if (sub) await expand(sub);
  if (!canAudit(a)) throw new LabError("Unavailable");
  const area=sub??target;
  const row=f.target && [...area.querySelectorAll<HTMLElement>("[data-audit-target],[data-legacy-skill]")]
    .find(el=>(el.dataset.auditTarget??el.dataset.legacySkill)===f.target);
  const focus=row||area;
  focus.scrollIntoView({block:"nearest"});
  focus.classList.add("reborn-audit-focus");
  setTimeout(()=>focus.classList.remove("reborn-audit-focus"),1800);
}

export function auditSheet(a:Actor,partyDialog?:HTMLElement) {
  if (!canAudit(a)) throw new LabError("Unavailable");
  return liveInput(t("sheet"),`<section class="reborn-audit"></section>`,tr("close"),dialog=>{
    const root=dialog.querySelector<HTMLElement>(".reborn-audit")!;
    function draw() {
      root.replaceChildren();
      const result=audit(a);
      root.innerHTML=`<strong>${esc(a.name)}</strong><p>${total(result)}</p><small>${t("passed")}: ${result.green.map(t).join(" · ")||"—"}</small>`;
      for (const row of result.rows) {
        const line=root.ownerDocument.createElement("section");
        const marked=row.mark && row.mark!=="revoke";
        line.className="reborn-audit-line";
        const message=root.ownerDocument.createElement("p");
        message.textContent=`${row.severity==="red"?"🔴":"🟡"}${row.mark && row.mark!=="revoke"?` · ${decision[row.mark]()}`:""} · ${row.message}`;
        line.append(message);
        action(line,"locate",t("locate"),async()=>{
          dialog.querySelector<HTMLButtonElement>('[data-action="ok"]')?.click();
          partyDialog?.querySelector<HTMLButtonElement>('[data-action="ok"]')?.click();
          await locate(a,row);
        });
        const ref=row.ref;
        if (designated() && ref) action(line,"receipt",t("reason"),async()=>{
          const entry=await readReceipt(ref,a.uuid);
          checkGM();
          if (!audit(a).rows.some(r=>r.key===row.key && r.ref===ref)) throw new LabError("Conflict");
          await confirm(t("reason"),`${new Date(entry.at).toLocaleString()} · ${entry.gm}\n${entry.reason}`);
        });
        if (designated()) action(line,marked?"revoke":"review",marked?t("revoke"):t("review"),async()=>{
          checkGM();
          const answer=await input(t("review"),`<p>${esc(row.message)}</p>${marked?"":`<select name="mode">
            <option value="review">${t("review")}</option><option value="waive">${t("waive")}</option></select>`}
            <label>${t("reason")}<input name="reason" maxlength="160" required></label>`);
          if (!answer) return;
          const mode=marked?"revoke":answer.mode;
          if (typeof answer.reason!=="string" || mode!=="review" && mode!=="waive" && mode!=="revoke") throw new LabError("Invalid");
          await markFinding(a,row,mode,answer.reason);
          draw();
        });
        root.append(line);
      }
    }
    draw();
  });
}

async function auditParty() {
  checkGM();
  await liveInput(t("party"),`<section class="reborn-audit"></section>`,tr("close"),dialog=>{
    const root=dialog.querySelector<HTMLElement>(".reborn-audit")!;
    const rows=party();
    if (!rows.length) root.textContent=say("没有分配给玩家的角色。","No player-owned characters.");
    for (const {actor,result} of rows) action(root,"detail",`${actor.name} · ${total(result)}`,async()=>{
      checkGM();
      if (!actor.hasPlayerOwner || !attends(actor)) throw new LabError("Conflict");
      await auditSheet(actor,dialog);
      if (!root.isConnected) return;
      if (!designated()) return root.replaceChildren();
      const refreshed=audit(actor);
      const index=rows.findIndex(r=>r.actor===actor);
      if (root.children[index]) root.children[index].textContent=`${actor.name} · ${total(refreshed)}`;
    });
  });
}

// The render hook only installs an entry point. Never derive, inspect or fetch a ledger here.
export function auditButton(a:Actor,html:HTMLElement) {
  if (a.type!=="character" || a.isToken || !a.isOwner) return;
  const head=html.querySelector<HTMLElement>("[data-dashboard-overview]");
  if (head && !head.querySelector("[data-reborn=auditSheet]")) action(head,"auditSheet",t("sheet"),async()=>{
    if (!canAudit(a)) throw new LabError("Unavailable");
    await auditSheet(a);
  });
}
export function initAudit() {
  game.settings.register(scope,"prerequisiteMode",{name:"Reborn.Audit.mode",hint:"Reborn.Audit.hint",
    scope:"world",type:String,config:true,default:prereqModes[0],
    choices:Object.fromEntries(prereqModes.map(k=>[k,`Reborn.Audit.${k}`]))});
  Hooks.on("renderActorDirectory",(_,html)=>{
    const head=html.querySelector<HTMLElement>(".directory-header")??html;
    if (designated() && !head.querySelector("[data-reborn=auditParty]")) action(head,"auditParty",t("party"),auditParty);
  });
}
