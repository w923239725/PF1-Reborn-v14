import type { CoreImport } from "../core/types";

type Affliction=NonNullable<CoreImport["afflictions"]>[number];
const poison=String.raw`(?:poison\b|中毒|毒素|毒)`;
const disease=String.raw`(?:disease\b|疾病|病)`;
const kindPattern=`(?:${poison}|${disease})`;
const active=String.raw`(?:(?:active|current)\s+afflictions?\b|currently afflicted(?: by)?\b|(?:当前|活动|已患|生效中)(?:的)?折磨)`;
const activeKind=String.raw`(?:(?:active|current)\s+|(?:当前|活动|已患|生效中)(?:的)?)${kindPattern}`;
export const afflictionLabel=`(?:${active}|${activeKind})`;
const label=new RegExp(`^${afflictionLabel}\\s*:\\s*`,"i");
const namedKind=new RegExp(`^${activeKind}\\s*:`,"i");
const explicitKind=new RegExp(`^(${kindPattern})(?:\\s*:\\s*|\\s+)`,"i");
const poisonKind=new RegExp(`${poison}$`,"i");
const unitPattern=String.raw`rounds?|minutes?|days?|轮|分钟|分|日|天`;
const onsetTime=new RegExp(`^(\\d+)\\s*(${unitPattern})$`,"i");
const frequencyTime=new RegExp(`^(?:(\\d+)\\s*/\\s*(${unitPattern})|(?:every\\s+|每\\s*)(\\d+)\\s*(${unitPattern}))$`,"i");
const oneUnit=new RegExp(`^(?:every\\s+|每\\s*)(${unitPattern})$`,"i");
function unit(s:string):Affliction["unit"] {
  return /^(?:round|轮)/i.test(s)?"round":/^(?:minute|分)/i.test(s)?"minute":"day";
}
const saves=[
  ["fort",/^(?:fort(?:itude)?|强韧)$/i],["ref",/^(?:ref(?:lex)?|反射)$/i],["will",/^(?:will|意志)$/i]
] as const;
const targets=[
  ["hp",String.raw`hp\b|hit points?\b|生命(?:值)?`],["str",String.raw`str(?:ength)?\b|力量`],
  ["dex",String.raw`dex(?:terity)?\b|敏捷`],["con",String.raw`con(?:stitution)?\b|体质`],
  ["int",String.raw`int(?:elligence)?\b|智力`],["wis",String.raw`wis(?:dom)?\b|感知`],
  ["cha",String.raw`cha(?:risma)?\b|魅力`]
] as const;
const targetPattern=targets.map(([,pattern])=>pattern).join("|");
const effectAmount=new RegExp(`^(\\d+)\\s*(?:points? of\\s+|点\\s*)?(${targetPattern})(?:\\s+damage|\\s*(?:伤害|损伤))$`,"i");
const effectReverse=new RegExp(`^(${targetPattern})\\s*(?:伤害|损伤)\\s*(\\d+)\\s*点?$`,"i");
const targetOf=(s:string)=>targets.find(([,pattern])=>new RegExp(`^(?:${pattern})$`,"i").test(s))?.[0];
const bounded=(n:number,min:number,max:number)=>Number.isInteger(n) && n>=min && n<=max;

export function activeAffliction(clause:string):Affliction|undefined {
  const head=clause.match(label);
  if (!head) return;
  const body=clause.slice(head[0].length);
  const printedKind=explicitKind.exec(body);
  const marker=namedKind.test(head[0])?head[0].replace(/\s*:\s*$/,""):"";
  // The explicit activity marker is mandatory; an attack's poison recipe is not a current injury.
  if (!marker && !printedKind || marker && printedKind) return;
  const kind=poisonKind.test(marker||printedKind![1])?"poison":"disease";
  const item=body.slice(printedKind?.[0].length??0).match(/^([^()]+?)\s*\(([^()]*)\)$/);
  const name=item?.[1].trim();
  if (!item || !name || name.length>60 || /[<>\p{C}]/u.test(name)) return;
  const parts=item[2].split(/[;,、]/).map(s=>s.trim());
  if (parts.length!==5) return;
  let onset:number|undefined,onsetUnit:Affliction["unit"]|undefined;
  let interval:number|undefined,frequencyUnit:Affliction["unit"]|undefined;
  let save:Affliction["save"]|undefined,dc:number|undefined,cures:number|undefined;
  let target:Affliction["target"]|undefined,amount:number|undefined;
  for (const part of parts) {
    const saving=part.match(/^(?:(?:save\b|豁免)\s*:?\s*)?(fort(?:itude)?|ref(?:lex)?|will|强韧|反射|意志)\s*(?:DC\b|难度)\s*:?\s*(\d+)$/i);
    if (saving && save===undefined) {
      save=saves.find(([,re])=>re.test(saving[1]))?.[0];dc=+saving[2];continue;
    }
    const start=part.match(/^(?:onset\b|潜伏期?)\s*:?\s*(.+)$/i);
    if (start && onset===undefined) {
      if (/^(?:0|immediate(?:ly)?|立即|即刻)$/i.test(start[1])) {onset=0;continue;}
      const m=start[1].match(onsetTime);
      if (!m) return;
      onset=+m[1];onsetUnit=unit(m[2]);continue;
    }
    const cycle=part.match(/^(?:frequency\b|interval\b|频率|间隔)\s*:?\s*(.+)$/i);
    if (cycle && interval===undefined) {
      const m=cycle[1].match(frequencyTime),single=cycle[1].match(oneUnit);
      if (!m && !single || m?.[1]!==undefined && Number(m[1])!==1) return;
      interval=m?Number(m[1]??m[3]):1;frequencyUnit=unit(m?(m[2]??m[4]):single![1]);continue;
    }
    const effect=part.match(/^(?:effect\b|效果|发作)\s*:?\s*(.+)$/i);
    if (effect && target===undefined) {
      const m=effect[1].match(effectAmount),reverse=effect[1].match(effectReverse);
      if (!m && !reverse) return;
      target=targetOf(m?m[2]:reverse![1]);amount=Number(m?m[1]:reverse![2]);continue;
    }
    const cure=part.match(/^(?:cure\b|治愈|痊愈)\s*:?\s*(.+)$/i);
    if (cure && cures===undefined) {
      const m=cure[1].match(/^(\d+)\s+(?:consecutive\s+)?(?:successful\s+)?saves?$/i);
      const cn=cure[1].match(/^(?:(连续)\s*)?(\d+)\s*次\s*(?:(连续)\s*)?(?:成功(?:的)?\s*)?豁免$/);
      if (m && (+m[1]===1 || /\bconsecutive\b/i.test(m[0]))) {cures=+m[1];continue;}
      if (cn && (+cn[2]===1 || cn[1] || cn[3])) {cures=+cn[2];continue;}
    }
    return;
  }
  if (onset===undefined || !bounded(onset,0,999) || onset>0 && onsetUnit!==frequencyUnit ||
      !frequencyUnit || interval===undefined || !bounded(interval,1,999) ||
      !save || dc===undefined || !bounded(dc,1,99) || cures===undefined || !bounded(cures,1,999) ||
      !target || amount===undefined || !bounded(amount,1,999)) return;
  return {kind,name,onset,unit:frequencyUnit,interval,save,dc,cures,target,amount};
}
