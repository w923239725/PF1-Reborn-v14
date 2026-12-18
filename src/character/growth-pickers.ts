import { catalog, catalogById, type Entry } from "../content/catalog";
import { decision } from "../governance/policy";
import type { Extension } from "../governance/registry";
import { bindPicker, entryRow, type PickRow } from "../picker";
import type { Facts } from "../prereq/check";
import { requirement, title } from "../prereq/context";
import { label as t } from "./actor";
import { racialReward, variantRef } from "./fcb";
import { say } from "./growth";
import { dice, replacements, type Build, type Job } from "./rules";

const pinyin:Record<Build["race"],string>={human:"renlei",elf:"jingling",dwarf:"airen",
  halfElf:"banjingling",halfOrc:"banshouren",gnome:"zhuru",halfling:"banshenren"};
const points:Record<Job,number>={barbarian:4,bard:6,cleric:2,druid:4,fighter:2,monk:4,paladin:2,ranger:6,rogue:8,sorcerer:2,wizard:2};
const classes=new Map(catalog.flatMap(e=>e.type==="class"?[[e.key,e] as const]:[]));
const races=new Map(catalog.flatMap(e=>e.type==="race"?[[e.key,e] as const]:[]));

export function identityRow(e:Extract<Entry,{type:"race"|"class"}>,prior?:Build):PickRow {
  const base=entryRow(e),id=e.key;
  const status=decision()(e);
  if (e.type==="race") {
    const size=e.size==="small"?say("小型","Small"):say("中型","Medium");
    const tags=[size,`${e.speed} ${say("尺","ft")}`];
    if (e.flexible) tags.push(say("自选属性","Flexible"));
    return {...base,id,tags,aliases:[...base.aliases??[],pinyin[e.key]],detail:[status.reason,base.detail].filter(Boolean).join("\n")};
  }
  if (e.key==="magus") return {...base,id,disabled:true};
  const job=e.key;
  const full=["fighter","barbarian","ranger","paladin"].includes(job);
  const casting=job==="wizard"?say("奥术预备","Prepared arcane"):
    job==="bard" || job==="sorcerer"?say("奥术自发","Spontaneous arcane"):
    ["cleric","druid","paladin","ranger"].includes(job)?say("神术预备","Prepared divine"):say("非施法","Noncaster");
  const role=full || job==="monk"?say("武斗","Martial"):job==="bard" || job==="rogue"?say("技能专长","Skill specialist"):say("施法","Caster");
  const tags=[role,`d${dice[job]}`,`BAB ${full?"1":job==="sorcerer" || job==="wizard"?"1/2":"3/4"}`,
    `${say("技能点","Ranks")} ${points[job]}`,casting];
  const rank=1+(prior?.steps.filter(s=>s.job===job).length??0);
  const next=e.features.find(f=>f.level===rank);
  return {...base,id,tags,detail:[status.reason,tags.join(" · "),base.detail,next && `${rank} · ${say(next.cn,next.en)}`].filter(Boolean).join("\n")};
}

export function bindIdentity(root:HTMLElement,prior?:Build) {
  for (const name of ["race","job"]) {
    const select=root.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
    if (!select) continue;
    const rows=[...select.options].flatMap(o=>{
      const e=name==="race"?races.get(o.value as Build["race"]):classes.get(o.value as Job);
      return e?[identityRow(e,prior)]:[];
    });
    bindPicker(select,rows,t(name));
    const summary=root.ownerDocument.createElement("small");
    summary.dataset.growthIdentity=name;
    select.parentElement!.append(summary);
    const refresh=()=>{summary.textContent=rows.find(r=>r.id===select.value)?.detail??"";};
    select.addEventListener("change",refresh);
    refresh();
  }
}

// Core options already implemented by choiceList and the class feature engine.
const options:Record<string,readonly [string,string,string,string]>={
  animal:["Animal companion","动物伙伴","自然联结选择动物伙伴。","Nature bond: take an animal companion."],
  domain:["Domain","领域","自然联结选择领域；领域能力在职业条目配置。","Nature bond: take a domain; configure its powers on the class item."],
  hunter:["Animal companion","动物伙伴","猎人羁绊选择动物伙伴，有效德鲁伊等级为游侠等级 −3。","Hunter’s bond: companion at ranger level −3."],
  allies:["Allies","队友","猎人羁绊选择与盟友分享宿敌加值。","Hunter’s bond: share the favored enemy bonus with allies."],
  familiar:["Familiar","魔宠","奥术联结选择魔宠。","Arcane bond with a familiar."],
  object:["Bonded object","绑定物品","奥术联结选择物品；在职业条目管理每日次数。","Arcane bond with an object; manage daily uses on the class item."],
  fastStealth:["Fast stealth","快速潜行","通常速度潜行不受移动罚值。","Stealth at normal speed without the movement penalty."],
  bleedingAttack:["Bleeding attack","流血攻击","偷袭可造成持续流血。","Sneak attacks can inflict bleed."],
  combatTrick:["Combat trick","战斗诡计","额外选择一项战斗专长。","Choose an extra combat feat."],
  surpriseAttack:["Surprise attack","突袭","突袭轮中对手视为措手不及。","Treat opponents as flat-footed in the surprise round."],
  resiliency:["Resiliency","坚韧不拔","生命值降至 0 以下时可获得临时生命值。","Gain temporary HP on dropping below zero."],
  slowReactions:["Slow reactions","迟缓反应","偷袭可阻止目标借机攻击。","Sneak attacks can prevent attacks of opportunity."],
  minorMagic:["Minor magic","初级魔法","选择法师／术士列表的戏法；智力至少 10。","Select a sorcerer/wizard cantrip. Requires Int 10."],
  majorMagic:["Major magic","高等魔法","选择法师／术士列表一环法术；需初级魔法和智力 11。","Choose a 1st-level sorcerer/wizard spell; requires minor magic and Int 11."],
  finesseRogue:["Finesse rogue","娴熟游荡者","获得武器娴熟专长。","Grants Weapon Finesse."],
  ledgeWalker:["Ledge walker","窄道行者","在狭窄表面移动时改善平衡。","Improve balance when moving on narrow surfaces."],
  quickDisable:["Quick disable","快速解除","缩短解除陷阱所需时间。","Spend less time disabling traps."],
  standUp:["Stand up","快速起身","可用自由动作起身。","Stand from prone as a free action."],
  trapSpotter:["Trap spotter","陷阱察觉","靠近陷阱时有机会察觉。","Receive a chance to detect nearby traps."],
  defensiveRoll:["Defensive roll","防御翻滚","高级天赋；可用反射豁免减轻致命攻击。","Advanced talent: attempt a Reflex save to lessen a deadly blow."]
};

export function qualifiedRow(row:PickRow,facts:Facts|null,warning=""):PickRow {
  const {missing,manual}=requirement(row.id,facts);
  return {...row,state:missing.length?"missing":warning || manual.length?"review":"met",
    detail:[warning,...missing,...manual,row.detail].filter(Boolean).join("\n")};
}

export function extensionRow(r:Extension,facts:Facts|null) {
  const opt=r.classOption;
  const changes=r.archetype?.replaces.map(title).join(" · ");
  const grants=(r.archetype??opt)?.grants.map(g=>`${g.level} · ${title(g.id)}`).join("\n");
  return qualifiedRow({id:r.contentId,label:say(r.cn.name,r.en.name),aliases:[r.en.name,r.cn.name,r.contentId],
    group:opt?.pool??say("变体","Archetype"),source:[say(r.sourceBook.cn,r.sourceBook.en),r.sourcePage,r.sourcePack].filter(Boolean).join(" · "),
    detail:[opt?.slot==="choice" && say("占用本级职业选择","Uses this level’s class choice"),
      changes && `${say("替换","Replaces")}: ${changes}`,grants,say(r.cn.description,r.en.description)].filter(Boolean).join("\n")},facts);
}

export function bindChoices(root:HTMLElement,current:()=>Facts|null,build:Build) {
  const selects=[...root.querySelectorAll<HTMLSelectElement>("select[data-prereq]")];
  if (!selects.length) return;
  const labels={general:say("通用","General"),combat:say("战斗","Combat"),metamagic:say("超魔","Metamagic"),creation:say("造物","Creation")};
  const rows=new Map<string,PickRow>();
  for (const select of selects) for (const option of select.options) {
    const id=option.value;
    if (!id || rows.has(id)) continue;
    const e=catalogById.get(id);
    if (e?.type==="feat") {
      const row=entryRow(e);
      rows.set(id,{...row,group:labels[e.category],aliases:[...row.aliases??[],e.category]});
    }
    else if (options[id]) {
      const [en,cn,zhDetail,enDetail]=options[id];
      rows.set(id,{id,label:t(id),aliases:[en,cn,id],detail:say(zhDetail,enDetail),source:"CRB"});
    }
  }
  const refresh=()=>{
    const facts=current(),check=decision();
    const updated=[...rows.values()].map(r=>qualifiedRow(r,facts,check({contentId:r.id}).reason));
    const taken=new Set([...build.steps.flatMap(s=>s.feats),...selects.filter(s=>!s.disabled).map(s=>s.value)]);
    for (const select of selects) {
      const available=updated.map(r=>taken.has(r.id) && r.id!==select.value?
        {...r,disabled:true,detail:`${say("已选择","Already selected")}\n${r.detail}`}:r);
      bindPicker(select,available,t(select.name));
    }
  };
  root.addEventListener("change",refresh);
  refresh();
}

export function bindBonuses(root:HTMLElement,b:Build,job:Job) {
  const fcb=root.querySelector<HTMLSelectElement>("[name=fcb]");
  const entry=racialReward(b.race,job);
  if (fcb) {
    const rows:PickRow[]=[{id:"hp",label:"+1 HP",aliases:["生命值","hit point"]},
      {id:"skill",label:say("+1 技能点","+1 skill rank"),aliases:["技能点","skill rank"]},
      {id:"variant",label:say("房规手填 · GM 核对","House rule · GM review"),state:"review",aliases:["房规","house rule"]}];
    if (entry) {
      const status=decision()(entry.ref);
      const count=b.steps.filter(s=>s.fcbId===entry.id).length;
      rows.push({id:entry.id,label:`APG · ${say(entry.cn,entry.en)}`,aliases:[entry.cn,entry.en,t(b.race),t(job)],state:"review",
        source:`APG p. ${entry.page} · ${entry.source}`,
        detail:[status.reason,`${t(b.race)} · ${t(job)} · ${say("已选次数","Prior picks")} ${count}`,
          say("只记录选择，由 GM 核对分数累积、目标和效果。","Recorded only. GM reviews fractions, targets and effects.")].filter(Boolean).join("\n")});
    }
    bindPicker(fcb,rows,say("天赋职业奖励","Favored class bonus"));
  }
  const archetype=root.querySelector<HTMLSelectElement>("[name=archetype]");
  if (archetype) bindPicker(archetype,Object.entries(replacements).map(([id,list]):PickRow=>{
    const ref=variantRef(id)!;
    const status=decision()(ref);
    return {id,label:t(id),aliases:id==="menhir"?["Menhir Savant","巨石贤者"]:["Nature Fang","自然之牙"],
      state:status.reason?"review":"met",source:`${say(ref.sourceBook.cn,ref.sourceBook.en)} ${ref.sourcePage}`,
      detail:[status.reason,...list.map(row=>`${row.at} · ${row.remove.map(t).join(" · ")} → ${t(row.give)}`)].filter(Boolean).join("\n")};
  }),say("德鲁伊变体","Druid archetype"));
}
