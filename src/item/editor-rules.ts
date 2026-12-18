import { bonusTypes, predicates, rolls, stats } from "../character/house";
import { skills } from "../character/skills";
import { conditions } from "../rules/encounter";
import { energyTypes } from "../rules/mitigation";
import { templates, type Technique } from "../rules/technique";
import { say } from "../ux/settings";
import { formula } from "./changes";
import { changeTypes } from "./contract";
import { firstAction, removeAction, type ItemViewModel } from "./editor";
import { abilities, button, choices, field, grid, node, spellRows } from "./editor-fields";

const rollRows=()=>choices(rolls,"攻击|伤害|防御等级|豁免|技能");
const numericRows=()=>[
  ...choices(stats,"生命值|防御等级|接触 AC|措手不及 AC|措手不及接触 AC|基本攻击加值|战技加值|战技防御|强韧|反射|意志|先攻|攻击|速度"),
  ...abilities(),...skills.map(skill=>({id:`skill:${skill.id}`,label:say(skill.cn,skill.en),
    aliases:[skill.cn,skill.en,skill.id],group:say("技能","Skills")}))
];
const amount={num:[-999,999],required:true} as const;
export function changesPanel(parent:HTMLElement,vm:ItemViewModel,editable:boolean,steps?:readonly {job:string}[]) {
  const d=vm.value.details;
  function draw() {
    parent.replaceChildren();
    node(parent,"small",say("数值 ±999 · 加减乘除、min / max / floor / ceil。按当前等级预览。",
      "Up to ±999 · arithmetic, min / max / floor / ceil. Preview at current levels."));
    node(parent,"code","min(5, floor(@item.level / 3) + 1) · @classes.fighter.level");
    for (const [index,change] of (d.changes??[]).entries()) {
      const row=node(parent,"fieldset");
      row.dataset.itemChange=String(index);
      node(row,"legend",`#${index+1}`);
      const fields=grid(row);
      field(fields,change,"kind",say("操作","Operation"),{required:true,rows:choices(["adjust","set","bonus"],"加减|覆写|掷骰加值"),
        change:()=>{
          const rows=change.kind==="bonus"?rollRows():numericRows();
          if (!rows.some(r=>r.id===change.target)) change.target=rows[0].id;
          draw();
        }});
      field(fields,change,"target",say("目标","Target"),{required:true,rows:change.kind==="bonus"?rollRows():numericRows()});
      field(fields,change,"type",say("加值类型","Bonus type"),{required:true,rows:choices(changeTypes,
        "无类型|士气|幸运|表现|闪避|增强|偏斜|抗力|天生护甲增强|护甲|盾牌|洞察|神圣|亵渎|炼金|环境|种族|特征|体型|内在")});
      field(fields,change,"when",say("条件","When"),{required:true,rows:choices(predicates,"总是|穿甲|受伤|使用弓")});
      const expression=field(fields,change,"formula",say("公式","Formula"),{required:true,max:160,wide:true});
      const preview=node(row,"output");
      const calculate=()=>{
        try {
          preview.textContent=`= ${formula(change.formula,d.level??1,steps)}`;
          expression.setCustomValidity("");
        } catch {
          preview.textContent=say("公式无效或超出范围","Invalid or out of range");
          expression.setCustomValidity(preview.textContent);
        }
      };
      expression.addEventListener("input",calculate);
      calculate();
      field(row,change,"reason",say("原因 / 情境备注","Reason / context"),{required:true,max:120});
      if (editable) {
        const tools=node(row,"footer");
        if (index) button(tools,"up-change",say("↑ 上移","↑ Move up"),()=>{
          d.changes!.splice(index,1);d.changes!.splice(index-1,0,change);draw();
        });
        button(tools,"delete-change",say("移除修正","Remove change"),()=>{d.changes!.splice(index,1);draw();});
      }
    }
    if (editable && (d.changes?.length??0)<32) button(parent,"add-change",say("＋ 添加修正","＋ Add change"),()=>{
      (d.changes??=[]).push({kind:"adjust",target:"ac",formula:"1",type:"untyped",when:"always",reason:""});
      draw();
      parent.querySelector<HTMLInputElement>("[data-item-change]:last-of-type [data-item-field=reason]")?.focus();
    });
    if (vm.legacy.length) {
      node(parent,"h4",say("既有团规 · 只读，不重复添加","Existing rules · read only, do not add twice"));
      for (const r of vm.legacy) node(parent,"p",`${r.kind} · ${r.target} · ${r.amount} (${r.type}, ${r.when}) · ${r.reason}`);
    }
  }
  draw();
  return draw;
}

function branchPanel(parent:HTMLElement,t:Technique,key:"fail"|"success",editable:boolean,draw:()=>void) {
  const b=t[key],title=key==="fail"?say("失败 / 无豁免","Failure / no save"):say("豁免成功","Success");
  if (!b) {
    if (editable && (key==="fail" || t.save!=="none")) button(parent,`add-${key}`,`＋ ${title}`,()=>{
      t[key]={condition:"shaken",rounds:1,rules:[]};draw();
    });
    return;
  }
  const row=node(parent,"fieldset");
  node(row,"legend",title);
  const fields=grid(row);
  field(fields,b,"condition",say("状态","Condition"),{rows:choices(conditions,"倒地|战栗|恶心|震慑|目盲|昏迷")});
  field(fields,b,"rounds",say("轮数","Rounds"),{num:[1,999999],required:true});
  for (const [index,r] of b.rules.entries()) {
    const group=grid(row);
    field(group,r,"target",say("目标","Target"),{required:true,rows:rollRows()});
    field(group,r,"type",say("加值类型","Bonus type"),{required:true,rows:choices(bonusTypes,"士气|幸运|表现|闪避|无类型")});
    field(group,r,"amount",say("修正","Amount"),amount);
    field(group,r,"reason",say("原因","Reason"),{required:true,max:120});
    if (editable) button(group,"delete-rule",say("删修正","Remove bonus"),()=>{b.rules.splice(index,1);draw();});
  }
  if (editable) {
    if (b.rules.length<16) button(row,"add-rule",say("＋ 分支修正","＋ Branch bonus"),()=>{
      b.rules.push({kind:"bonus",when:"always",target:"attack",amount:1,type:"untyped",ability:"str",reason:""});draw();
    });
    button(row,`delete-${key}`,say("移除分支","Remove branch"),()=>{delete t[key];draw();});
  }
}

export function actionsPanel(parent:HTMLElement,vm:ItemViewModel,editable:boolean) {
  const d=vm.value.details;
  let selected=d.activeAction??0;
  function draw() {
    parent.replaceChildren();
    const list=d.actions??[];
    node(parent,"small",say("★ 为当前动作。仅兼容的模板可接入工作台；手动说明优先，关联法术与伤害分段互斥。",
      "★ Active action. Only compatible templates run in the workbench. Manual notes take precedence. Choose a spell or damage, not both."));
    const nav=node(parent,"nav");
    for (const [i,a] of list.entries()) {
      const active=i===(d.activeAction??0);
      const tab=button(nav,"action",`${active?"★ ":""}${a.name||`#${i+1}`}`,()=>{selected=i;draw();});
      tab.dataset.itemAction=String(i);
      tab.setAttribute("aria-pressed",String(selected===i));
    }
    if (editable && list.length<12) button(nav,"add-action",say("＋ 添加动作","＋ Add action"),()=>{
      const a=firstAction(d.category,`${vm.value.name} ${list.length+1}`);
      selected=(d.actions??=[]).push(a)-1;
      draw();
      parent.querySelector<HTMLInputElement>("[data-item-field=name]")?.focus();
    });
    const a=list[selected];
    if (!a) return;
    const t=a.technique,section=node(parent,"section");
    section.dataset.itemActionEditor=String(selected);
    if (editable) {
      const tools=node(section,"footer");
      if ((d.activeAction??0)!==selected) button(tools,"activate-action",say("★ 设为当前动作","★ Make active"),()=>{
        d.activeAction=selected;draw();
      });
      if (list.length<12) button(tools,"copy-action",say("复制动作","Duplicate"),()=>{
        selected=list.push(structuredClone(a))-1;draw();
      });
      button(tools,"delete-action",say("移除动作","Remove action"),()=>{
        removeAction(d,selected);selected=d.activeAction??0;draw();
      });
    }
    const fields=grid(section);
    const name=field(fields,a,"name",say("动作名称","Action name"),{required:true,max:100,wide:true});
    name.addEventListener("input",()=>{
      const tab=nav.querySelector(`[data-item-action="${selected}"]`);
      if (tab) tab.textContent=`${selected===(d.activeAction??0)?"★ ":""}${a.name||`#${selected+1}`}`;
    });
    field(fields,t,"template",say("模板","Template"),{rows:choices(templates,"武器|奇物|防具|类法术|特殊能力|吐息|凝视|增益"),required:true});
    field(fields,t,"action",say("动作消耗","Activation"),{rows:choices(["standard","move","swift","full"],"标准|移动|迅捷|整轮"),required:true});
    field(fields,t,"uses",say("次数（0 不限）","Uses (0 unlimited)"),{num:[0,999],required:true});
    field(fields,t,"attack",say("攻击","Attack"),{rows:choices(["none","normal","touch","rangedTouch"],"无|普通|接触|远程接触"),required:true});
    field(fields,t,"bonus",say("命中修正","Attack bonus"),amount);
    field(fields,t,"ability",say("关键属性","Ability"),{rows:abilities()});
    field(fields,t,"save",say("豁免","Save"),{rows:choices(["none","fort","ref","will"],"无|强韧|反射|意志"),required:true,change:draw});
    field(fields,t,"dc","DC",{num:[0,100],required:true});
    field(fields,t,"check",say("成功效果","On save"),{rows:choices(["half","negate","full"],"减半|无伤害|全额"),required:true});
    field(fields,t,"sr",say("法术抗力","SR"),{bool:true});
    field(fields,t,"cl","CL",{num:[1,20],required:true});
    field(fields,t,"spell",say("关联法术","Spell ID"),{search:spellRows,max:80,locked:!!t.parts.length,change:draw});
    field(fields,t,"manual",say("手动裁定说明","Manual resolution"),{area:true,max:500});
    for (const [i,p] of t.parts.entries()) {
      const parts=grid(section);
      parts.dataset.itemDamage=String(i);
      field(parts,p,"type",say("伤害类型","Damage type"),{rows:choices(["physical","untyped","force",...energyTypes],
        "物理|无类型|力场|酸|寒冷|电击|火焰|音波"),required:true});
      field(parts,p,"count",say("骰数","Dice"),{num:[0,40],required:true});
      field(parts,p,"faces",say("骰面","Faces"),{num:[2,100],required:true});
      field(parts,p,"flat",say("固定值","Flat"),{num:[-999,10000],required:true});
      if (editable) button(parts,"delete-damage",say("移除伤害","Remove damage"),()=>{t.parts.splice(i,1);draw();});
    }
    if (editable && t.parts.length<6 && !t.spell) button(section,"add-damage",say("＋ 伤害分段","＋ Damage part"),()=>{
      const weapon=d.category==="weapon";
      t.parts.push({type:"physical",count:weapon?d.count??1:1,faces:weapon && d.faces?d.faces:6,flat:weapon?d.flat??0:0});draw();
    });
    for (const key of ["fail","success"] as const) branchPanel(section,t,key,editable,draw);
  }
  draw();
}
