import { nameOf } from "../character/loadout";
import { useScheme } from "../lab/actions";
import { report } from "../lab/authority";
import { runCommand } from "../lab/battle";
import { participants } from "../lab/battle-state";
import { sendIntent } from "../lab/intents";
import { toggle } from "../lab/options";
import { LabError } from "../lab/settlement";
import { canSpend, turnWrite } from "../lab/turn";
import { bindPicker } from "../picker";
import { switches, type Scheme, type Switch } from "../rules/loadout";
import { applyAppearance } from "../sdk/skin";
import { esc } from "../spells/display";
import { stacked } from "../spells/engine";
import { ammunition, weaponStock } from "./attack-ammo";
import { grips, prepareAttack } from "./attack-setup";
import type { CombatState } from "./combat-state";

export const stances=[
  ["power","猛力攻击","Power Attack"],["aim","致命瞄准","Deadly Aim"],
  ["expertise","寓守于攻","Combat Expertise"],["defensive","防御式战斗","Fighting Defensively"]
] as const;
const situations=[
  ["flank","夹击","Flanking"],["charge","冲锋","Charge"],["higher","高地","Higher ground"],
  ["haste","加速","Haste"],["rapid","速射","Rapid Shot"],["many","多射","Manyshot"]
] as const;
type Hit={total:number;name:string;damage:string;critical:string;style:Scheme["style"];automatic:boolean};
type Options={keys:Switch[];grip:Scheme["style"];ammo?:string;flank:boolean;charge:boolean;higher:boolean;
  haste:boolean;rapid:boolean;many:boolean};
type Attack={
  state:CombatState;scheme?:Scheme;stock:ReturnType<typeof weaponStock>;initial:Hit;
  hits:(full:boolean,keys:Switch[],grip:Scheme["style"],extra:boolean)=>Hit[];
};
const signed=(n:number)=>n>=0?`+${n}`:String(n);

export function testModifiers(rows:Hit[],full:boolean,options:Options,haste:boolean) {
  const {rapid,charge,higher,flank}=options;
  const hits=rows.map(h=>({...h,total:h.total+(h.style==="bow"?full && rapid?-2:0:
    2*Number(charge && !full)+Number(higher)+2*Number(flank))+
    Number(options.haste && !haste)}));
  if (rapid && full && hits[0]?.style==="bow") hits.splice(1,0,{...hits[0]});
  return hits;
}

export async function confirmAttack(attack:Attack,full:boolean,quick=false) {
  const {state,scheme,stock,initial}=attack,{ctx:{actor:a,say,viewer,gm,mode},ready}=state;
  const free=mode==="free",ranged=initial.style==="bow",id=scheme?.id??"";
  const active=id===a.system.loadout?.active;
  const haste=stacked(state.mods.list,"extraAttack")>0;
  const canSetup=!!scheme && !a.system.activePolymorph?.mechanics && (free || active && !a.isToken);
  const canGrip=canSetup && grips.some(g=>g===initial.style);
  const options:Options={keys:[...state.keys],grip:initial.style,ammo:stock.selected?.id,
    haste,charge:false,flank:false,higher:false,rapid:false,many:false};
  const rows=(all:boolean)=>{
    const hits=attack.hits(all,options.keys,options.grip,haste || free && options.haste);
    return free?testModifiers(hits,all,options,haste):hits;
  };
  const changes=()=>switches.filter(k=>state.keys.includes(k)!==options.keys.includes(k));
  const prepare=()=>!free && (changes().length>0 || options.grip!==initial.style || options.ammo!==stock.selected?.id);
  const permitted=(all:boolean,hits:Hit[])=>{
    if (options.charge && (ranged || all)) return false;
    if (free) return true;
    const action=options.charge?"charge":all?"full":"standard";
    return !!ready && canSpend(ready,action) && (gm || active) && hits.every(h=>h.automatic) &&
      (!options.charge || gm && active) && (!stock.kind || !a.isToken &&
        (stock.rows.find(r=>r.id===options.ammo)?.total??0)>=hits.length);
  };
  const targets=[...viewer.targets].map(t=>t.document);
  if (!quick && typeof document!=="undefined") {
    const box=(k:string,label:string,on:boolean,disabled:boolean)=>`<label><input type="checkbox" name="${k}"${
      on?" checked":""}${disabled?" disabled":""}>${esc(label)}</label>`;
    const check=(key:typeof situations[number][0])=>{
      if (key==="haste") return !free || haste;
      if (key==="charge") return ranged || !free && (!gm || !active || !ready || !canSpend(ready,"charge"));
      return !free || (key==="rapid" || key==="many"?!ranged:ranged);
    };
    const manual=say("手裁","Manual");
    const labels=stances.map(([k,cn,en])=>box(k,say(cn,en),options.keys.includes(k),!state.validBab ||
      state.locked.includes(k) || !free && !active)).join("");
    const conditions=situations.map(([k,cn,en])=>{
      const hint=free?"":k==="flank" || k==="haste"?say("自动核验","Automatic"):
        k==="charge"?say("GM 移动核验","GM movement"):manual;
      return box(k,[say(cn,en),hint].filter(Boolean).join(" · "),options[k],check(k));
    }).join("");
    const ammo=stock.kind?`<label>${say("弹药","Ammunition")} · ${esc(stock.kind)}
      ${stock.rows.length?`<select name="ammo"${canSetup?"":" disabled"}>${stock.rows.map(r=>
        `<option value="${esc(r.id)}"${r.id===options.ammo?" selected":""}>${esc(r.label)}</option>`).join("")}</select>`:
        say("不足","Empty")}</label>`:ranged?`<p>${say("无弹种绑定，弹药由 GM 手裁。","No ammo type bound; GM tracks ammunition.")}</p>`:"";
    const caption=free?say("试投命中，不改角色或库存；多射共用首击，伤害手裁。","To-hit tests only; no writes. Manyshot shares the first roll; resolve damage manually."):
      say("情境以战斗结算为准。持握、弹药或姿态变更先单独核准，再发起攻击。","The battle verifies conditions. Approve grip, ammo or stance changes separately before attacking.");
    const content=`<section data-attack-confirm class="reborn-battle"><strong>${esc(initial.name)}</strong>
      <p>${caption}</p><fieldset><legend>${say("姿态","Stances")}</legend>${labels}</fieldset>
      <fieldset><legend>${say("情境","Circumstances")}</legend>${conditions}</fieldset>
      <label>${say("持握","Grip")}${canGrip?`<select name="grip">${grips.map(g=>
        `<option value="${g}"${options.grip===g?" selected":""}>${esc(nameOf(g))}</option>`).join("")}</select>`:
        esc(nameOf(initial.style))}</label>${ammo}
      <output data-attack-preview aria-live="polite"></output>
      <div data-attack-buttons><button type="button" data-attack-roll="single">${say("单次攻击","Single attack")}</button>
      <button type="button" data-attack-roll="full">${say("全力攻击","Full attack")}</button>
      <button type="button" data-attack-prepare>${gm?say("保存设置","Save setup"):say("提交设置申请","Request setup")}</button></div></section>`;
    const dialog=new foundry.applications.api.DialogV2({window:{title:say("攻击确认","Confirm attack"),resizable:true},
      content,modal:true,position:{width:Math.min(540,window.innerWidth-32)},
      buttons:[{action:"close",label:say("取消","Cancel"),type:"button"}]});
    const closed=new Promise<void>(resolve=>dialog.addEventListener("close",()=>resolve(),{once:true}));
    await dialog.render({force:true});
    const root=dialog.element.querySelector<HTMLElement>("[data-attack-confirm]")!;
    applyAppearance(root);
    const grip=root.querySelector<HTMLSelectElement>("[name=grip]");
    const stockField=root.querySelector<HTMLSelectElement>("[name=ammo]");
    if (stockField) bindPicker(stockField,stock.rows,say("选择弹药","Choose ammunition"));
    const output=root.querySelector<HTMLOutputElement>("output")!;
    const save=root.querySelector<HTMLButtonElement>("[data-attack-prepare]")!;
    const buttons=[...root.querySelectorAll<HTMLButtonElement>("[data-attack-roll]")];
    let result:"single"|"full"|"setup"|undefined;
    const finish=(value:typeof result)=>{
      if (result) return;
      result=value;
      void dialog.close({animate:false}).catch(error=>{result=undefined;report(error);});
    };
    const checked=(key:string)=>root.querySelector<HTMLInputElement>(`input[name="${key}"]`)!.checked;
    const update=()=>{
      options.keys=switches.filter(checked);
      options.grip=grips.find(g=>g===grip?.value)??initial.style;
      for (const [k] of situations) options[k]=!check(k)?checked(k):k==="haste" && haste;
      options.ammo=stockField?.value||stock.selected?.id;
      const setup=prepare();
      save.hidden=!setup;
      save.disabled=changes().length+Number(options.grip!==initial.style)+Number(options.ammo!==stock.selected?.id)!==1;
      const lines:string[]=[];
      for (const button of buttons) {
        const all=button.dataset.attackRoll==="full";
        button.hidden=setup;
        button.disabled=true;
        if (options.charge && all) continue;
        try {
          const hits=rows(all);
          button.disabled=!permitted(all,hits);
          lines.push(`${button.textContent} · ${hits.map(h=>signed(h.total)).join(" / ")}`,
            ...hits.map((h,i)=>`${i+1}. ${h.name} ${signed(h.total)} · ${h.damage} · ${h.critical}${
              free && all && options.many && !i?` · ×2 ${manual}`:""}`));
          if (stock.kind) {
            const shots=hits.length+Number(free && all && options.many);
            const total=stock.rows.find(r=>r.id===options.ammo)?.total??0;
            lines.push(`${say("弹药","Ammo")} × ${shots} / ${total}${shots>total?` · ${say("不足","Insufficient")}`:""}`);
          }
        } catch {lines.push(`${button.textContent} · ${manual}`);}
      }
      if (setup && save.disabled) lines.push(say("每次只修改一项。","Change one setting at a time."));
      output.textContent=lines.join("\n");
    };
    root.addEventListener("change",update);
    save.addEventListener("click",()=>finish("setup"));
    for (const button of buttons) button.addEventListener("click",()=>finish(button.dataset.attackRoll==="full"?"full":"single"));
    update();
    buttons[Number(full)]?.focus();
    await closed;
    if (!result) return;
    state.verify();
    if (result==="setup") {
      const changed=changes();
      if (!ready || free || !active || save.disabled) throw new LabError("Blocked");
      if (changed.length) {
        const key=changed[0];
        if (state.locked.includes(key) || !state.validBab) throw new LabError("Blocked");
        return gm?toggle(ready,key):sendIntent(a,{kind:"stance",key,enabled:options.keys.includes(key)});
      }
      if (!scheme || !canSetup) throw new LabError("Blocked");
      const value=grips.find(g=>g===options.grip);
      if (value && canGrip && value!==initial.style) return prepareAttack(state,scheme,{kind:"grip",value});
      if (options.ammo && stock.rows.some(r=>r.id===options.ammo)) return prepareAttack(state,scheme,{kind:"ammo",value:options.ammo});
      throw new LabError("Invalid");
    }
    full=result==="full";
  }
  state.verify();
  const hits=rows(full);
  if (!state.canAct || prepare() || !permitted(full,hits)) throw new LabError("Blocked");
  if (free) {
    for (const [index,h] of hits.entries()) {
      state.verify();
      await state.ctx.roll(`${h.name} · ${index+1}/${hits.length}`,h.total,
        `${h.damage} · ${h.critical} · ${say("仅试投命中，不结算","Attack test only; no settlement")}`);
    }
    return;
  }
  if (!ready || targets.length!==viewer.targets.size || [...viewer.targets].some((t,i)=>t.document!==targets[i]))
    throw new LabError("StaleTurn");
  if (stock.weapon) {
    const live=weaponStock(a,scheme,ammunition(a,state.visible,viewer),viewer);
    if (live.weapon!==stock.weapon || live.kind!==stock.kind ||
        stock.kind && (live.selected?.id!==options.ammo || !live.selected || live.selected.total<hits.length))
      throw new LabError("Conflict");
  }
  if (options.charge) {
    const target=participants(ready.combat).find(p=>p.token===targets[0]);
    if (!gm || !target || targets.length!==1 || !state.battle) throw new LabError("Manual");
    const source=state.battle.p.id;
    return turnWrite(()=>runCommand(ready,"rush",source,[target.id],"prone",1));
  }
  return useScheme(a,id,full);
}
