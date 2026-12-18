import { cn } from "../character/actor";
import { chain, requirement, title } from "./context";
import type { Facts } from "./check";

export function filterControl() {
  return `<label class="reborn-prereq"><input type="checkbox" data-qualified>${cn()?"仅显示当前满足前置":"Only show qualified choices"}</label>`;
}

export function filterChoices(root:HTMLElement,current:()=>Facts|null) {
  const toggle=root.querySelector<HTMLInputElement>("[data-qualified]");
  if (!toggle) return;
  const choices=[...root.querySelectorAll<HTMLSelectElement>("select[data-prereq]")];
  const details=choices.map(select=>{
    const detail=root.ownerDocument.createElement("details");
    detail.className="reborn-prereq";
    const summary=root.ownerDocument.createElement("summary");
    summary.textContent=cn()?"前置依赖链":"Prerequisite chain";
    detail.append(summary);
    (select.closest("label")??select).after(detail);
    return detail;
  });
  const refresh=(f:Facts|null)=>{
    let changed=false;
    for (const select of choices) {
      for (const option of select.options) {
        const id=option.dataset.contentId;
        if (!id) continue;
        const {missing,manual}=requirement(id,f);
        const banned=option.classList.contains("pf1-reborn-restricted");
        const unavailable=!!(missing.length || manual.length || banned);
        if (!banned) option.title=[...missing,...manual].join(" · ");
        option.classList.toggle("reborn-unqualified",unavailable);
        option.hidden=toggle.checked && unavailable;
      }
      if (select.selectedOptions[0]?.hidden) {
        select.selectedIndex=[...select.options].findIndex(o=>!o.hidden);
        changed=true;
      }
    }
    return changed;
  };
  const draw=()=>{
    let f=current();
    // Clearing one slot can invalidate an earlier selection in the same draft.
    for (let pass=0;refresh(f);pass++) {
      if (pass>=choices.length) throw Error("Prerequisite selections did not stabilize");
      f=current();
    }
    for (const [index,select] of choices.entries()) {
      const id=select.disabled?undefined:select.selectedOptions[0]?.dataset.contentId;
      const detail=details[index];
      detail.hidden=!id;
      detail.querySelectorAll("div").forEach(e=>e.remove());
      if (!id) continue;
      for (const row of chain(id,f)) {
        const line=root.ownerDocument.createElement("div");
        const status=row.depth?(row.held?"✓":row.any?"○":"✗"):(row.status.missing.length?"✗":row.status.manual.length?"?":"✓");
        line.textContent=`${"↳ ".repeat(row.depth)}${status} ${row.any?(cn()?"任选 · ":"OR · "):""}${title(row.id)}`;
        for (const [key,entries] of [["missing",row.status.missing],["manual",row.status.manual]] as const)
          for (const message of entries) {
            const gap=root.ownerDocument.createElement("p");
            gap.dataset.prereqStatus=key;
            gap.textContent=`${key==="missing"?(cn()?"缺":"Missing"):(cn()?"需核对":"Review")}: ${message}`;
            line.append(gap);
          }
        detail.append(line);
      }
    }
  };
  root.addEventListener("change",draw);
  draw();
}
