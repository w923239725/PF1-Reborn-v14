import { catalogById } from "../content/catalog";
import { names } from "../content/view";
import { spellRange } from "../hud/gestures";
import { text } from "../spells/display";
import type { CastPlan } from "../spells/meta-contract";
import type { SpellDefinition } from "../spells/schema";
import type { Cells, SheetContext } from "./contract";
import facts from "./spell-facts.json";

type Say=SheetContext["say"];
type Facts={school?:string;components?:string;time?:string;range?:number|string;save?:string;sr?:string};
// Stat-block facts matched by English title at https://legacy.aonprd.com/indices/spells.html
// and the catalog's AoN source URLs. Never infer missing tags from target or area.
const reference:Readonly<Record<string,Facts>>=facts;
export const schools:Record<string,string>={abjuration:"防护",conjuration:"咒法",divination:"预言",enchantment:"惑控",
  evocation:"塑能",illusion:"幻术",necromancy:"死灵",transmutation:"变化",universal:"通用"};
const words:Record<string,string>={none:"无",reflex:"反射",will:"意志",fortitude:"强韧",negates:"无效",half:"减半",
  partial:"部分",disbelief:"识破",harmless:"无害",object:"物体",yes:"是",no:"否","see text":"详见原文",
  "standard action":"标准动作","immediate action":"直觉动作","swift action":"迅捷动作",minute:"分钟",round:"轮",hour:"小时"};
const translate=(say:Say,value:string)=>say(value.replace(/see text|[a-z]+ action|[a-z]+/g,w=>words[w]??w),
  value.replace(/^([2-9]|\d{2,}) (round|minute|hour)$/,"$1 $2s"));
export function ranges(cl:number|null) {
  return cl && cl>0?{close:25+5*Math.floor(cl/2),medium:100+10*cl,long:400+40*cl}:null;
}
const feet=(say:Say,n:number)=>`${n} ${say("尺","ft")}`;

function distance(s:SpellDefinition,say:Say,cl:number|null,range?:number|string) {
  if (typeof range==="number") return feet(say,range);
  if (range==="close" || range==="medium" || range==="long") {
    const d=ranges(cl);
    return say({close:"近距",medium:"中距",long:"远距"}[range],range)+(d?` · ${feet(say,d[range])}`:"");
  }
  if (range==="touch") return say("接触","Touch");
  if (range==="personal") return say("自身","Personal");
  if (range==="unlimited") return say("无限","Unlimited");
  const preview=spellRange(s.id,s.rule.en,cl??0);
  if (preview && !preview.reference) return feet(say,preview.rings[0].feet);
}

export function spellFacts(s:SpellDefinition):Facts {
  // The two PRD summon series explicitly inherit these fields from rank I.
  const key=s.id.replace(/^(summon-monster|summon-natures-ally)-(?:3|[ivx]+)$/,"$1-i");
  return Object.hasOwn(reference,key)?reference[key]:{};
}

export function spellTerms(s:SpellDefinition) {
  const entry=catalogById.get(s.id),school=spellFacts(s).school;
  return [...(entry?names(entry):[s.id,s.name,s.cn]),...(school?[school,schools[school]]:[]),
    s.rule.en,s.rule.zh,...(s.rule.kind==="auto" && s.rule.damage?[s.rule.damage]:[])];
}

export function details(s:SpellDefinition,say:Say,cl:number|null,plan?:CastPlan):Cells {
  const ref=spellFacts(s),rule=s.rule,display=text(s);
  const missing=say("查阅","Check"),manual=say("手裁","Manual");
  const checks=rule.kind==="auto" || rule.kind==="assist"?rule:undefined;
  const action=plan?.action??rule.action??"standard";
  const time=!plan && ref.time?translate(say,ref.time):{
    standard:say("标准","Standard"),swift:say("迅捷","Swift"),full:say("整轮","Full-round"),
    immediate:say("直觉","Immediate"),manual
  }[action];
  const save=ref.save?translate(say,ref.save):checks?.save?translate(say,{fort:"fortitude",ref:"reflex",will:"will"}[checks.save]):missing;
  const sr=ref.sr?translate(say,ref.sr):checks?.sr===undefined?missing:translate(say,checks.sr?"yes":"no");
  const summary=display.summary.trim();
  return {
    name:{text:display.name,detail:`${s.name} · ${s.tier}`},
    time:{text:time},components:{text:ref.components?.replaceAll(",",", ")??missing},
    range:{text:distance(s,say,cl,ref.range)??missing},save:{text:save},sr:{text:sr},
    school:{text:ref.school?say(schools[ref.school],ref.school):missing},
    summary:{text:(rule.kind==="manual" || rule.kind==="record"?`${manual} · `:"")+
      (summary.length>96?summary.slice(0,95)+"…":summary),detail:summary}
  };
}
