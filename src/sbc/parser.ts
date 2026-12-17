import { mod } from "../character/rules";
import type { LegacyActor } from "../exchange/contract";
import { attackGroups } from "./strikes";
import { defenseEntries, uniqueDefenses } from "./defenses";
import { slaEntries, slaHeader, specialEntries, specialHeader, spellEntries, uniqueSla, type AbilityEntry } from "./abilities";
import { parseCoreText } from "./core";
import { attackLine, headers, keyOf, narrative, normalize } from "./text";

export { keyOf, normalize } from "./text";

export const fields=["hp","ac","touch","flat","fort","ref","will","init","speed","bab","cmb","cmd","sr","cl","attack","count","faces","flatDamage","threshold","multiplier"] as const;
export type Field=typeof fields[number];
export type Values=Partial<Record<Field,number>>;
export type Request={kind:"spell"|"feat";name:string};
const labels:Record<string,string>={
  init:"Init|先攻(?:权)?",hp:"hp|生命值?|生命点数",ac:"AC|防御等级|防御值|护甲等级|护甲值",
  touch:"touch|接触",flat:"flat[- ]footed|措手不及|措手不防",
  fort:"Fort(?:itude)?|强韧",ref:"Ref(?:lex)?|反射",will:"Will|意志",speed:"Speed|移动速度|速度|移速",
  bab:"Base Atk|Base Attack(?: Bonus)?|BAB|基本攻击(?:加值)?|基础攻击(?:加值)?",
  cmb:"CMB|战技(?:加值|攻击)",cmd:"CMD|战技防御(?:值|等级)?",cl:"CL|施法者等级",
  str:"Str|力量",dex:"Dex|敏捷",con:"Con|体质",int:"Int|智力",wis:"Wis|感知",cha:"Cha|魅力"
};
const spellHeader=/^(?:(?:[\w ]+ )?spells(?: known| prepared)?\b|spell-like abilities\b|(?:[\u4e00-\u9fff ]{0,12})(?:已知法术|准备法术|法术列表|类法术能力)|法术(?!抗力))\s*:?\s*(.*)/i;
const spellTier=/^(?:\d+(?:st|nd|rd|th|[环级])?|[零一二三四五六七八九][环级]|constant|at[- ]will|常驻|随意(?:施展)?|每日\d+次|\d+次?\/(?:day|日|天))\s*(?:\([^)]*\))?\s*[-—:]+\s*(.+)/i;
const reachLabel=/(?:^|[;,、])\s*(?:reach\b|(?:天生|自然)?触及(?:范围)?)/i;
const continuation=/^(?:(?:or|and)\b|或者|或|以及|及|与|和)/i;
const sizes=[
  ["fine","超微型",8],["diminutive","微型",4],["tiny","超小型",2],["small","小型",1],
  ["medium","中型",0],["large","大型",-1],["huge","超大型",-2],["gargantuan","巨型",-4],["colossal","超巨型",-8]
] as const;
export function validValue(field:Field,n:number) {
  const limits:Partial<Record<Field,[number,number]>>={hp:[1,1000000],sr:[0,100],cl:[1,20],speed:[0,10000],bab:[0,50],
    count:[0,10],faces:[2,100],flatDamage:[-10000,10000],threshold:[2,20],multiplier:[2,4]};
  const [min,max]=limits[field]??[-10000,10000];
  return Number.isSafeInteger(n) && n>=min && n<=max;
}

function armorParts(line:string) {
  const body=line.match(/(?:flat[- ]footed|措手不及|措手不防)[^(]*\(([^)]+)\)/i)?.[1];
  if (!body) return {};
  let ac=10,touch=10,flat=10;
  for (const part of body.split(/[,、;]/)) {
    const pair=part.trim().match(/^([+-]?\d+) *(.*)$/)??part.trim().match(/^(.+?) *([+-]\d+)$/);
    if (!pair) return {};
    const first=Number.isFinite(Number(pair[1]));
    const n=Number(first?pair[1]:pair[2]);
    const name=keyOf(first?pair[2]:pair[1]);
    const physical=/^(?:armor|shield|natural(?: armor)?|盔甲|护甲|盾牌?|天生(?:防御|护甲)?|天然护甲)$/.test(name);
    const lost=/^(?:dex(?:terity)?|dodge|敏捷|闪避)$/.test(name);
    if (!Number.isInteger(n) || !(physical || lost || /^(?:size|deflection|体型|偏斜)$/.test(name))) return {};
    ac+=n;
    if (!physical) touch+=n;
    if (!lost || n<0) flat+=n;
  }
  return {ac,touch,flat};
}

export function parseBlock(raw:string) {
  if (!raw.trim() || raw.length>32000) throw new RangeError("block");
  const lines=raw.split(/\r\n?|\n/).map(normalize).filter(Boolean);
  if (lines.length>300 || lines.some(l=>l.length>1500)) throw new RangeError("lines");
  const title=lines[0].split(/(?:\bCR\b|挑战等级|挑战级别)\s*:?\s*\d/i)[0].trim();
  const name=title.replace(/^(?:名称|name)\s*:\s*/i,"").replace(/[\s([—\-:,|]+$/,"").trim();
  const {core,notes:coreNotes}=parseCoreText(raw.replace(/^([ \t\r\n]*)[^\r\n]+/,"$1"));
  const source:Values={}, derived:Values={};
  const attributes:LegacyActor["attributes"]={str:null,dex:null,con:null,int:null,wis:null,cha:null};
  const requests:Request[]=[];
  const ordinary=new Set<Request>();
  const abilities:AbilityEntry[]=[];
  const strikes:{line:string;row:number}[]=[];
  const reaches:(5|10|null)[]=[];
  const defenses:ReturnType<typeof defenseEntries>=[];
  const repeated=new Set<string>();
  let section="header",casting=false,hd="",size:number|undefined,sla:string|undefined;
  function reference(kind:Request["kind"],name:string,isOrdinary:boolean) {
    if (!name) return;
    let ref=requests.find(r=>r.kind===kind && keyOf(r.name)===keyOf(name));
    if (!ref) {ref={kind,name};requests.push(ref);}
    if (isOrdinary) ordinary.add(ref);
  }
  const rows=lines.map((line,i)=>{
    const header=Object.entries(headers).find(([,re])=>re.test(line));
    if (header) {section=header[0];casting=false;sla=undefined;}
    let manual=i!==0 && !(header && !line.replace(header[1],"").replace(/[: ]/g,""));
    const found:string[]=[];
    if (!i || section==="other") return {line,section,manual,found};
    const special=line.match(specialHeader);
    if (special) {
      if (special[1]) abilities.push(...specialEntries(special[1]));
      casting=false;sla=undefined;
      return {line,section,manual,found};
    }
    if (narrative.test(line)) {casting=false;sla=undefined;return {line,section,manual,found};}
    const previous=strikes.at(-1);
    if (previous?.row===i-1 && !attackLine.test(line) && /[+-]\s*\d+(?:\s*\/\s*[+-]?\s*\d+)*\s*\(/.test(line) &&
      (continuation.test(line) || /[,、;]$/.test(previous.line))) {
      previous.line+=` ${line}`;previous.row=i;
      return {line,section,manual,found};
    }
    const newSla=line.match(slaHeader);
    if (newSla) {
      sla=newSla[1];casting=false;
      const inline=sla.match(/^\s*(\([^()]*\))\s*:?\s*(.+)$/);
      const entries=slaEntries(inline?.[2]??sla,inline?.[1]??"");
      if (entries) {
        sla=inline?.[1]??"";
        abilities.push(...entries);
        for (const e of entries) reference("spell",e.name,false);
        return {line,section,manual:entries.some(e=>!e.value),found};
      }
    } else if (sla!==undefined) {
      const entries=slaEntries(line,sla);
      if (entries) {
        abilities.push(...entries);
        for (const e of entries) reference("spell",e.name,false);
        return {line,section,manual:entries.some(e=>!e.value),found};
      }
      sla=undefined;
    }
    const feat=line.match(/^(?:feats?\b|专长)\s*:?\s*(.+)/i);
    const spell=line.match(spellHeader);
    if (spell && !newSla) casting=true;
    const tier=casting?line.match(spellTier):null;
    if (!spell && !tier) casting=false;
    const attack=attackLine.test(line);
    const reach=reachLabel.test(line);
    if (reach) {
      const printed=line.match(/(?:^|[;,、])\s*(?:reach\b|(?:天生|自然)?触及(?:范围)?)\s*:?\s*(5|10)\s*(?:ft\.?|feet|尺)\s*\.?$/i);
      reaches.push(printed?Number(printed[1]) as 5|10:null);
    }
    if (section==="defense" || section==="header")
      defenses.push(...defenseEntries(line));
    const main=line.replace(/\([^()]*\)/g," ").replace(/(touch|flat[- ]footed|接触|措手不及|措手不防)\s*(?:AC|防御等级|防御值|护甲等级|护甲值)/gi,"$1");
    for (const [key,label] of Object.entries(labels)) {
      if (attack || feat || tier || (key==="cl" ? !spell : spell)) continue;
      const re=new RegExp(String.raw`(?:^|[\s,;(/、])(?:${label})\s*:?\s*([+-]?\d+)(?!\d|[./d]\d)`,"gi");
      const scan=key==="cl"?line:main;
      for (const m of scan.matchAll(re)) {
        const value=Number(m[1]);
        if (key==="speed" && /^\s*(?:m\b|米)/i.test(scan.slice(m.index!+m[0].length))) continue;
        const attr=Object.hasOwn(attributes,key);
        const field=key as Field;
        if (attr ? value<1 || value>200 : !validValue(field,value)) continue;
        if (found.includes(key) || (attr?attributes[key as keyof typeof attributes]!==null:source[field]!==undefined)) {
          repeated.add(key);
        }
        if (repeated.has(key)) {
          if (attr) attributes[key as keyof typeof attributes]=null;
          else delete source[field];
          continue;
        }
        if (attr) attributes[key as keyof typeof attributes]=value;
        else source[field]=value;
        found.push(key);
      }
    }
    if (found.includes("ac")) Object.assign(derived,armorParts(line));
    if (found.includes("hp")) hd=line;
    if (i && section==="header") {
      const match=sizes.filter(([en,cn])=>new RegExp(`\\b${en}\\b`,"i").test(line) || line.includes(cn))
        .sort((a,b)=>b[1].length-a[1].length)[0];
      if (match) size=match[2];
    }
    if (found.length) manual=/(?:;(?!\s*(?:CMB|CMD|战技))|\b(?:senses|vs|fly|swim|climb|DR|immune|resist|regeneration|fast healing)\b|感官|飞行|游泳|攀爬|对抗|免疫|再生|减免)/i.test(line);
    if (attack) {
      strikes.push({line,row:i});
      manual=true;
    }
    const entries=feat?.[1]??tier?.[1]??(!newSla?spell?.[1]?.replace(/^\(.*?\)\s*/,""):undefined);
    if (entries) {
      const list=feat?entries:entries.replace(/\((?:\d+|DC\s*\d+|难度\s*\d+)\)/gi,"");
      for (const entry of feat?list.split(/[,、;，]/):spellEntries(list)) {
        const value=entry.replace(/[*†]+$/g,"").trim();
        reference(feat?"feat":"spell",value,true);
      }
      manual=true;
    }
    return {line,section,manual,found};
  });
  if (core.sr!==undefined) source.sr=core.sr;
  if (requests.length>100) throw new RangeError("references");
  if (strikes.length===1) {
    const {line,row}=strikes[0];
    const hit=line.match(/([+-]\d+)\s*\((\d+)d(\d+)\s*([+-]\s*\d+)?(?:\/(?:(\d+)-20)?(?:\/?[×x](\d+))?)?\)$/i);
    if (hit && !/[,、;]|\b(?:or|and)\b|[或和与]|\).+\(/i.test(line) && !/[+-]\d+\s*\//.test(line.split("(")[0])) {
      const v={attack:+hit[1],count:+hit[2],faces:+hit[3],flatDamage:Number(hit[4]?.replace(/\s/g,"")??0),
        threshold:Number(hit[5]??20),multiplier:Number(hit[6]??2)};
      if (Object.entries(v).every(([k,n])=>validValue(k as Field,n))) {
        Object.assign(source,v);rows[row].found.push("attack");
      }
    }
  }
  const reach=reaches.length===1?reaches[0]:reaches.length || (size!==undefined && (size<0 || size>=2))?null:5;
  const attacks=strikes.flatMap(({line,row})=>attackGroups(line,row,reach));
  if (attacks.reduce((n,g)=>n+g.profiles.length,0)>20)
    for (const group of attacks) {group.profiles=[];group.manual=true;}
  const dice=hd.match(/\((?:\d+\s*HD\s*;\s*)?(\d+)d(\d+)(?:\s*([+-]\s*\d+))?\s*\)/i);
  if (dice && +dice[1]>0 && +dice[2]>1) derived.hp=Math.floor(+dice[1]*(+dice[2]+1)/2)+Number(dice[3]?.replace(/\s/g,"")??0);
  const printedHD=hd.match(/\((\d+)\s*(?:HD\b|生命骰)\s*(?:[;,)])/i);
  const rolledHD=dice && +dice[2]>1?Number(dice[1]):undefined;
  const count=printedHD?Number(printedHD[1]):rolledHD;
  const hitDice=source.hp!==undefined && count!==undefined && count>0 && count<=30 &&
    (rolledHD===undefined || rolledHD===count)?count:undefined;
  const {dex,str}=attributes;
  if (dex!==null) derived.init=mod(dex);
  if (size!==undefined && source.bab!==undefined && str!==null) {
    if (size<2 || dex!==null) derived.cmb=source.bab+(size>=2 && dex!==null?mod(dex):mod(str))-size;
    if (dex!==null) derived.cmd=10+source.bab+mod(str)+mod(dex)-size;
  }
  for (const k of fields) if (repeated.has(k) || derived[k]!==undefined && !validValue(k,derived[k])) delete derived[k];
  return {name,source,derived,attributes,requests,rows,repeated:[...repeated],attacks,core,coreNotes,hitDice,
    defenses:uniqueDefenses(defenses),abilities:uniqueSla(abilities),slaOnly:requests.map(r=>!ordinary.has(r)),
    defaultReach:reaches.length===0 && reach===5};
}
export type Parsed=ReturnType<typeof parseBlock>;
