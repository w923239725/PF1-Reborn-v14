import { abilityKeys } from "../character/house";
import { armor, languages, weapons, type Label } from "../character/profile";
import { skills } from "../character/skills";
import { catalogById } from "../content/catalog";
import { decision } from "../governance/policy";
import { currentEntry } from "../governance/registry";
import { report, scope } from "../lab/authority";
import { bindPicker, entryRow, pick, type PickRow } from "../picker";
import { conditions } from "../rules/encounter";
import { physicalTypes, styles } from "../rules/loadout";
import { labels, sizes } from "../rules/size";
import { buffGroups, durationUnits } from "../sheet/buff-duration";
import { say } from "../ux/settings";
import { buffSpells } from "./buff";
import type { ItemCategory } from "./contract";
import { recordKeys, slots, type ItemViewModel } from "./editor";

export function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,text?:string) {
  const el=parent.ownerDocument.createElement(tag);
  if (text!==undefined) el.textContent=text;
  parent.append(el);
  return el;
}
export function button(parent:HTMLElement,key:string,text:string,run:()=>unknown) {
  const el=node(parent,"button",text);
  el.type="button";el.dataset.itemCommand=key;
  el.addEventListener("click",async event=>{
    event.preventDefault();event.stopPropagation();
    if (el.matches(":disabled")) return;
    el.disabled=true;
    try {await run();}
    catch (error) {report(error);}
    finally {el.disabled=false;}
  });
  return el;
}
export function grid(parent:HTMLElement) {
  const el=node(parent,"div");
  el.className="item-grid";
  return el;
}
export function choices(ids:readonly string[],cn="",en=""):PickRow[] {
  const chinese=cn.split("|"),english=en.split("|");
  return ids.map((id,i)=>({id,label:say(chinese[i]||id,english[i]||id),aliases:[id,chinese[i]??"",english[i]??""]}));
}
export const abilities=()=>choices(abilityKeys,"力量|敏捷|体质|智力|感知|魅力","STR|DEX|CON|INT|WIS|CHA");
type Options={bool?:boolean;num?:readonly [number,number,number?];rows?:PickRow[];area?:boolean;wide?:boolean;append?:boolean;
  max?:number;required?:boolean;locked?:boolean;placeholder?:string;change?:()=>void;search?:()=>PickRow[]};
export function field<T extends object>(parent:HTMLElement,target:T,key:Extract<keyof T,string>,title:string,opt:Options={}) {
  const label=node(parent,"label"),value=target[key];
  node(label,"span",title);
  if (opt.wide || opt.area) label.className="item-wide";
  const control=opt.rows?node(label,"select"):opt.area?node(label,"textarea"):node(label,"input");
  control.dataset.itemField=key;
  control.disabled=!!opt.locked || !!parent.closest("[data-item-mode=read]");
  control.required=!!opt.required;
  if ("options" in control) {
    const rows=[...opt.rows??[]];
    if (!opt.required) rows.unshift({id:"",label:"—"});
    if (value && !rows.some(r=>r.id===value)) rows.push({id:String(value),label:String(value)});
    for (const r of rows) node(control,"option",r.label).value=r.id;
    control.value=String(value??"");
    if (rows.length>10) {
      bindPicker(control,rows,title);
      control.nextElementSibling?.setAttribute("data-item-pick",key);
    }
  } else {
    if ("checked" in control && opt.bool) {
      control.type="checkbox";control.checked=!!value;label.className="item-toggle";
    } else {
      if ("checked" in control && opt.num) {
        const [min,max,step=1]=opt.num;
        control.type="number";control.min=String(min);control.max=String(max);control.step=String(step);
      }
      control.value=String(value??"");
      control.placeholder=opt.placeholder??"";
      if (opt.max) control.maxLength=opt.max;
    }
    if (opt.search && !control.disabled) {
      const search=opt.search;
      const select=button(label,"pick",say("⌕ 选择","⌕ Find"),async()=>{
        const result=await pick({title,rows:search(),selected:control.value});
        if (!result || !control.isConnected || control.matches(":disabled")) return;
        if (opt.append) {
          const prior=control.value.split(/[,，]/).map(s=>s.trim()).filter(Boolean);
          control.value=[...new Set([...prior,result.id])].join(", ");
        } else control.value=result.id;
        const NativeEvent=control.ownerDocument.defaultView?.Event??Event;
        control.dispatchEvent(new NativeEvent("change",{bubbles:true}));
      });
      select.dataset.itemPick=key;
    }
  }
  const update=()=>{
    if (control.matches(":disabled")) return;
    // Only the declared slot can be changed. DOM names, paths and extra inputs are not patch data.
    if (opt.bool && "checked" in control) Reflect.set(target,key,control.checked);
    else if (!control.value && !opt.required && key!=="summary" && key!=="notes") Reflect.deleteProperty(target,key);
    else Reflect.set(target,key,opt.num?(control.value?Number(control.value):NaN):control.value);
  };
  control.addEventListener("input",update);
  control.addEventListener("change",()=>{update();opt.change?.();});
  return control;
}
export const gearTypes=["weapon","armor","shield","magic","consumable","container","loot"] as const;
export function categories() {
  return choices(gearTypes,"武器|护甲|盾牌|奇物与衣物|消耗品|容器|战利品与杂物",
    "Weapon|Armor|Shield|Wondrous & clothing|Consumable|Container|Loot & supplies");
}
export function spellRows(buff=false) {
  const pack=game.packs.get(`${scope}.spells`);
  if (!pack?.visible || !pack.testUserPermission(game.user,"OBSERVER")) return [];
  const check=decision(),rows:PickRow[]=[];
  for (const entry of catalogById.values()) {
    if (entry.type!=="spell" || buff && !buffSpells.has(entry.contentId) || check(entry).reason ||
        pack.index?.has(entry.docId)===false || !currentEntry(entry,check)) continue;
    rows.push(entryRow(entry));
  }
  return rows;
}
function subtypes(category:ItemCategory):PickRow[]|undefined {
  switch (category) {
    case "feat":return choices(["classFeat","feat","trait","racial","template","other"],"职业特性|专长|特征|种族特性|模板|其他",
      "Class feature|Feat|Trait|Racial feature|Template|Other");
    case "buff":return buffGroups.map(([id,cn,en])=>({id,label:say(cn,en)}));
    case "weapon":return choices(["simple","martial","exotic","firearm","siege","unarmed"],"简易|军用|异种|火器|攻城|徒手");
    case "armor":return choices(["light","medium","heavy"],"轻甲|中甲|重甲");
    case "shield":return choices(["buckler","light","heavy","tower"],"小圆盾|轻盾|重盾|塔盾");
    case "magic":return choices(["wondrous","clothing","ring"],"奇物|衣物|戒指");
    case "consumable":return choices(["potion","scroll","wand","staff","rod","poison","drug","elixir","alchemical"],
      "药水|卷轴|魔杖|法杖|权杖|毒药|药物|药剂|炼金制品");
    case "loot":return choices(["adventuring","ammunition","trade","tool","food","herb","mount","alchemical","treasure","vehicle",
      "clothing","animal","supply","service","other"],"冒险装备|弹药|商品|工具|食物|草药|坐骑|炼金原料|宝物|载具|衣物|动物|补给|服务|其他");
    case "class":return choices(["base","prestige","npc","racialHD","mythic"],"基础|进阶|NPC|种族生命骰|神话");
  }
}
const records:Record<string,string>={
  hp:"耐久 HP",hardness:"硬度",broken:"破碎",aura:"灵光强度",size:"体型",hands:"所需手数",weaponGroup:"武器组",proficient:"熟练",
  alignment:"阵营",bane:"克制类型",proficiencies:"授出熟练",classSkills:"本职技能",command:"命令词",usesFormula:"次数公式",
  costFormula:"消耗公式",recharge:"恢复规则",magicType:"施法类型",pricePerUse:"每充能价格",excludeValue:"不计总价",
  materialCost:"材料价值 gp",focus:"法器",atWill:"随意施展",domainSlot:"领域位",prepared:"准备数",remaining:"剩余数",
  clOffset:"CL 调整",slOffset:"环级调整",dcOffset:"DC 调整",slotCost:"法术位消耗",pointCost:"法术点消耗",
  template:"测量模板",healing:"治疗公式",abilityType:"能力类型 Ex/Su/Sp",traitType:"特征类别",racialPoints:"种族点 RP",crOffset:"CR 调整",
  tick:"结算时机",conditions:"附带状态",hideToken:"隐藏指示",hitDie:"生命骰",bab:"BAB 成长",fort:"强韧",ref:"反射",
  will:"意志",skillPoints:"每级技能点",wealth:"初始财富",progression:"施法成长",castingAbility:"施法属性",preparation:"准备 / 自发",
  cantrips:"戏法",fcb:"天赋职业奖励",creatureType:"生物类型",quadruped:"四足",land:"陆行 ft",fly:"飞行 ft",swim:"游泳 ft",
  climb:"攀爬 ft",burrow:"掘穴 ft",languages:"初始语言",bonusLanguages:"奖励语言"
};
const list=(entries:Label[])=>entries.map(({cn,en})=>({id:en,label:say(cn,en),aliases:[cn,en]}));
function recordOptions(key:string):Options {
  if (["languages","bonusLanguages"].includes(key)) return {search:()=>list(Object.values(languages)),append:true};
  if (key==="proficiencies") return {search:()=>list([...Object.values(weapons),...Object.values(armor)]),append:true};
  if (key==="classSkills") return {search:()=>list(skills),append:true,wide:true,max:1000};
  if (key==="conditions") return {search:()=>choices(conditions,"倒地|战栗|恶心|震慑|目盲|昏迷"),append:true};
  if (key==="abilityType") return {rows:choices(["Ex","Su","Sp"],"特异 Ex|超自然 Su|类法术 Sp")};
  if (key==="size") return {rows:choices(sizes,labels.join("|"))};
  if (key==="castingAbility") return {rows:abilities()};
  if (key==="hitDie") return {rows:choices(["d6","d8","d10","d12"])};
  if (key==="tick") return {rows:choices(["start","end"],"回合开始|回合结束")};
  if (["atWill","broken","proficient","hideToken","domainSlot","cantrips","quadruped","excludeValue"].includes(key))
    return {rows:choices(["yes","no"],"是|否")};
  return {};
}
export function tagOptions(c:ItemCategory):Options {
  if (c!=="weapon") return {};
  return {append:true,search:()=>choices(["finesse","reach","thrown","trip","sunder","nonlethal","brace","disarm","double",
    "monk","grapple","performance","fragile","deadly","distracting","blocking","braceable","two-handed","light","one-handed",
    "composite","repeating"],"灵巧|长柄|投掷|摔绊|破甲|非致命|架设|卸武|双头|武僧|擒抱|表演|易碎|致命|干扰|格挡|可支撑|双手|轻型|单手|复合|连发")};
}
function buffDuration(box:HTMLElement,vm:ItemViewModel) {
  const d=vm.value.details;
  const input=field(box,d,"duration",say("持续时间","Duration"),{placeholder:"5 rounds",max:24});
  const label=node(box,"label");
  node(label,"span",say("时长单位","Duration unit"));
  const unit=node(label,"select");
  unit.dataset.itemUnit="";
  unit.disabled=input.disabled;
  node(unit,"option","—").value="";
  for (const [id,cn] of durationUnits) node(unit,"option",say(cn,id)).value=id;
  const sync=()=>{
    const match=/^([1-9]\d{0,5}) (round|minute|hour|day)s?$/.exec(input.value);
    unit.value=match?`${match[2]}s`:input.value==="permanent"?"permanent":"";
    input.setCustomValidity(!input.value || unit.value?"":say("请填写正整数与时间单位","Use a positive integer and a time unit"));
  };
  unit.addEventListener("change",()=>{
    if (unit.disabled) return;
    const amount=/^[1-9]\d{0,5}\b/.exec(input.value)?.[0]??"1";
    input.value=unit.value==="permanent"?"permanent":unit.value?`${amount} ${unit.value}`:"";
    const NativeEvent=input.ownerDocument.defaultView?.Event??Event;
    input.dispatchEvent(new NativeEvent("input",{bubbles:true}));
  });
  input.addEventListener("input",sync);
  sync();
}
export function detailFields(parent:HTMLElement,vm:ItemViewModel) {
  const {details:d,gear:g}=vm.value,c=d.category,box=grid(parent);
  const settings:Record<typeof slots[ItemCategory][number],[string,string,Options?]>={
    subType:["子类型","Subtype",{rows:subtypes(c),locked:c==="feat" && !!vm.contentId,max:128}],
    material:["材质","Material",{max:128,search:()=>choices(["mithral","adamantine","coldIron","silver","dragonhide","darkwood"],
      "秘银|精金|寒铁|炼金银|龙皮|暗木")}],
    masterwork:["精工","Masterwork",{bool:true}],enhancement:["增强加值","Enhancement",{num:[0,5]}],
    slot:["槽位","Slot",{rows:choices(["none","belt","body","chest","eyes","feet","hands","head","headband","neck","ring","shoulders","wrists","armor","shield","hand"],
      "无槽|腰|身|胸|眼|足|手|头|额|颈|戒|肩|腕|甲|盾|持握")}],
    level:[c==="spell"?"环级":"等级 / CL",c==="spell"?"Spell level":"Level / CL",{num:[0,c==="spell"?9:20]}],
    school:["学派","School",{max:128}],subSchool:["子学派","Subschool",{max:128}],descriptors:["描述符","Descriptors"],
    bindings:[c==="spell"?"法术书 / 职业环级":"关联职业 / 特性",c==="spell"?"Spellbook / learned at":"Class / features",{wide:true}],
    time:["施法时间","Casting time"],components:["成分","Components",{placeholder:"V, S, M, F, DF",append:true,
      search:()=>choices(["V","S","M","F","DF"],"言语 V|姿势 S|材料 M|法器 F|神术法器 DF")}],distance:["距离","Range"],
    area:["区域","Area"],target:["目标","Target"],duration:["持续时间","Duration",{placeholder:c==="buff"?"5 rounds / 1 minute / permanent":""}],
    save:["豁免","Saving throw"],sr:["法术抗力","SR"],spell:["关联法术","Linked spell",{max:128,search:()=>spellRows(c==="buff")}],
    charges:["剩余充能","Charges",{num:[0,1000000]}],maximum:["充能上限","Maximum",{num:[0,1000000]}],
    failure:["奥术失败 %","ASF %",{num:[0,100]}],capacity:["容量 lb","Capacity lb",{num:[0,1000000,0.01]}],
    weightPercent:["内容计重 %","Contents weight %",{num:[0,100],placeholder:"0 = 0 lb · 100 = 100%"}],
    count:["伤害骰数","Damage dice",{num:[0,10]}],faces:["骰面","Faces",{num:[0,100]}],flat:["固定伤害","Flat damage",{num:[-999,999]}],
    physical:["伤害类型","Physical type",{rows:choices(physicalTypes,"钝击|穿刺|挥砍")}],
    threshold:["重击下限","Threat from",{num:[2,20]}],multiplier:["重击倍率","Multiplier",{num:[0,4]}],
    range:["射程 ft","Range ft",{num:[0,10000]}],reach:["触及 ft","Reach ft",{num:[0,1000]}],
    grip:["持握方式","Grip",{rows:choices(styles,"主手|双手|副手|弓|天生|次要")}],
    ammo:["弹药类型","Ammunition",{max:128,search:()=>choices(["arrows","crossbow-bolts","sling-bullets","blowgun-darts","repeating-crossbow-bolts"],"箭矢|弩矢|投石索弹丸|吹箭|连发弩矢")}],
    tags:["标签","Tags"]
  };
  if (g && (c==="armor" || c==="shield")) {
    field(box,g,"defense",say("基础 AC（不含增强）","Base AC (before enhancement)"),{num:[0,99],required:true});
    field(box,g,"dexCap",say("敏捷上限（−1 无）","Max Dex (−1 none)"),{num:[-1,99],required:true});
    field(box,g,"penalty",say("检定减值 ACP","ACP magnitude"),{num:[0,99],required:true});
    field(box,g,"restrictive",say("限制移动","Restrictive"),{bool:true});
    field(box,g,"heavy",say("重甲","Heavy armor"),{bool:true});
  }
  for (const key of slots[c]) {
    if (key==="duration" && c==="buff") {buffDuration(box,vm);continue;}
    const [cn,en,options]=settings[key];
    const locked=!!vm.product && ["charges","maximum","spell","level","subType"].includes(key);
    field(box,d,key,say(cn,en),{max:512,...options,locked:locked || options?.locked});
  }
  if (d.skill) {
    const skill=d.skill;
    field(box,skill,"ability",say("关键属性","Ability"),{rows:abilities(),required:true});
    field(box,skill,"rank",say("投入等级","Ranks"),{num:[0,100],required:true});
    field(box,skill,"classSkill",say("本职","Class skill"),{bool:true});
    field(box,skill,"trained",say("需受训","Trained only"),{bool:true});
    field(box,skill,"acp",say("护甲减值","ACP"),{bool:true});
    field(box,skill,"background",say("背景技能","Background"),{bool:true});
  }
  if (c==="buff") node(parent,"small",say("时长示例：5 rounds、1 minute、2 hours、3 days、permanent。","Duration: 5 rounds, 1 minute, 2 hours, 3 days or permanent."));
  const keys=recordKeys(c);
  if (keys.length) {
    node(parent,"h4",say("补充记录 · 手动裁定（存入备注）","Reference fields · manual ruling (stored in notes)"));
    const extras=grid(parent);
    for (const key of keys) field(extras,vm.record.entries,key,say(records[key],key.replace(/([A-Z])/g," $1")),{max:256,...recordOptions(key)});
  }
}
