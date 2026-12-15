import { attackScheme, type Scheme } from "../rules/loadout";
import type { EnergyType } from "../rules/mitigation";

export function splitOutside(text:string,separator:RegExp) {
  const parts:string[]=[];
  let start=0,depth=0;
  for (const match of text.matchAll(new RegExp(`[()]|${separator.source}`,"gi"))) {
    if (match[0]==="(") depth++;
    else if (match[0]===")") { if (--depth<0) return []; }
    else if (!depth) {
      parts.push(text.slice(start,match.index).trim());
      start=match.index!+match[0].length;
    }
  }
  return depth?[]:[...parts,text.slice(start).trim()];
}

const aliases={
  acid:"acid|强酸|酸蚀|酸",cold:"cold|寒冷|寒冰|冰冷",electricity:"electricity|electric|电击|闪电|雷电|电",
  fire:"fire|火焰|火",sonic:"sonic|sound|音波|声波"
} satisfies Record<EnergyType,string>;
const types={
  bludgeoning:"bludgeoning|钝击|钝器",piercing:"piercing|穿刺",slashing:"slashing|挥砍|斩击|劈砍"
} as const;
const tags={
  magic:"magic|魔法",silver:"silver|alchemical silver|银|银质|炼银|镀银",coldIron:"cold[- ]?iron|寒铁|冷铁",
  adamantine:"adamantine|精金",good:"good|善良|善",evil:"evil|邪恶|恶",
  lawful:"lawful|守序|秩序",chaotic:"chaotic|混乱"
} as const;
const exact=<T extends string>(terms:Record<T,string>,name:string)=>
  (Object.keys(terms) as T[]).find(k=>new RegExp(`^(?:${terms[k]})$`,"i").test(name.trim()));
export const energyOf=(name:string)=>exact(aliases,name.replace(/伤害$/,""));
export const physicalOf=(name:string)=>exact(types,name);
export const tagOf=(name:string)=>exact(tags,name);

const weapons:[RegExp,Scheme["type"],Scheme["style"],number?,boolean?][]=[
  [/^(?:bites?|咬(?:抓|击|噬)?|啮咬)$/i,"piercing","natural",0,true],
  [/^(?:claws?|talons?|爪(?:抓|击)?|利爪)$/i,"slashing","natural",0,true],
  [/^(?:gore|horns?|角击|顶撞)$/i,"piercing","natural"],
  [/^(?:slams?|tail slaps?|tentacles?|挥击|猛击|重击|尾击|尾扫|尾拍|触手)$/i,"bludgeoning","natural"],
  [/^(?:stings?|螫刺|蜇刺|刺击|尾刺)$/i,"piercing","natural"],
  [/^(?:pincers?|螯击|钳击)$/i,"bludgeoning","natural"],
  [/^(?:wings?|hooves?|wing buffets?|翼击|翅击|翼拍|蹄击)$/i,"bludgeoning","secondary"],
  [/^(?:longsword|scimitar|battleaxe|handaxe|kukri|长剑|弯刀|战斧|手斧|反曲刀)$/i,"slashing","main"],
  [/^(?:greatsword|greataxe|falchion|巨剑|巨斧|双手剑)$/i,"slashing","twoHanded"],
  [/^(?:scythe|halberd|巨镰|长戟)$/i,"slashing","twoHanded",0,true],
  [/^(?:rapier|short sword|shortsword|trident|shortspear|细剑|刺剑|短剑|三叉戟|短矛)$/i,"piercing","main"],
  [/^(?:mace|light mace|heavy mace|club|warhammer|flail|硬头锤|轻型硬头锤|重型硬头锤|短棍|木棒|战锤|连枷)$/i,"bludgeoning","main"],
  [/^(?:greatclub|巨棍)$/i,"bludgeoning","twoHanded"],
  [/^(?:morningstar|晨星锤)$/i,"piercing","main",0,true],
  [/^(?:longbow|长弓)$/i,"piercing","bow",100],
  [/^(?:composite longbow|复合长弓)$/i,"piercing","bow",110],
  [/^(?:shortbow|短弓)$/i,"piercing","bow",60],
  [/^(?:composite shortbow|复合短弓)$/i,"piercing","bow",70],
  [/^(?:light crossbow|轻弩)$/i,"piercing","bow",80],
  [/^(?:heavy crossbow|重弩)$/i,"piercing","bow",120],
  [/^(?:dagger|匕首)$/i,"piercing","main",0,true],
  [/^(?:spear|长矛|矛)$/i,"piercing","twoHanded"],
];
const dice=/^(\d+)\s*d\s*(\d+)(?:\s*([+-])\s*(\d+))?\s*(.*)$/i;
export function readDice(text:string) {
  const m=text.match(dice);
  return m?{count:+m[1],faces:+m[2],flat:m[3]==="-"?-Number(m[4]):Number(m[4]??0),rest:m[5].trim()}:null;
}
const damageWord=(s:string)=>s.replace(/(?:\s+damage|伤害)$/i,"").trim().toLowerCase();
export function typedDice(text:string) {
  const forward=readDice(text);
  if (forward) return {...forward,rest:damageWord(forward.rest)};
  const reverse=text.match(/^(.+?)\s*(\d+\s*d.+)$/i);
  const roll=reverse && readDice(reverse[2]);
  return roll && !roll.rest?{...roll,rest:damageWord(reverse![1])}:null;
}
export const splitDamage=(text:string)=>splitOutside(text,
  /\bplus\b|附加|外加|另加|额外(?:造成)?|加上|(?:\band\b|[+,、加与和及])(?=\s*\d+\s*d)/);

const properties={flaming:"fire",frost:"cold",shock:"electricity",corrosive:"acid",火焰:"fire",冰霜:"cold",电击:"electricity",腐蚀:"acid"} as const;
const repeats={"一":1,"二":2,"两":2,"双":2,"三":3,"四":4,"五":5,"六":6,"七":7,"八":8,"九":9,"十":10} as const;

function strike(text:string,ranged:boolean,reach:5|10,id:string,group:string) {
  const attack=text.match(/^(.*?)\s*([+-]\s*\d+(?:\s*\/\s*[+-]?\s*\d+)*)\s*\((.*)\)$/);
  if (!attack) return;
  const prefix=attack[1].match(/^(?:(\d+|[一二两双三四五六七八九十](?=\s*(?:次|个|只|把|爪|利爪|翼|翅|蹄|触手|钳|螯|啮咬|咬)))\s*(?:次|个|只|把)?\s*)?(.*)$/)!;
  const repeat=prefix[1]?(repeats[prefix[1] as keyof typeof repeats]??Number(prefix[1])):1;
  const weapon=prefix[2].match(/^(?:\+(\d+)\s*)?(.+?)$/);
  if (!weapon) return;
  let enhancement=Number(weapon[1]??0),name=weapon[2].trim();
  const suffix=name.match(/^(.*?)(?:\s+)?\+(\d+)$/);
  if (suffix) {
    if (weapon[1]) return;
    name=suffix[1].trim();enhancement=+suffix[2];
  }
  const nameParts=name.match(/^(?:(?:alchemical silver|cold[- ]iron|silver|adamantine)\s+|炼银|镀银|银制|寒铁|冷铁|精金)\s*/i);
  const material=nameParts?tagOf(nameParts[0].trim().replace(/制$/,"")):undefined;
  const property=name.slice(nameParts?.[0].length??0).match(/^(?:(flaming|frost|shock|corrosive)\s+|(火焰|冰霜|电击|腐蚀)\s*)/i);
  const weaponName=name.slice((nameParts?.[0].length??0)+(property?.[0].length??0));
  if (/\b(?:touch|incorporeal|swarm)\b|接触|虚体|集群/i.test(weaponName)) return;
  const split=splitDamage(attack[3]);
  if (!split.length) return;
  const rolled=readDice(split[0]);
  if (!rolled) return;
  const crit=rolled.rest.match(/^(.*?)(?:\s*\/\s*(?:(\d+)\s*-\s*20(?:\s*\/?\s*[×x]\s*(\d+))?|[×x]\s*(\d+)|20(?:\s*\/?\s*[×x]\s*(\d+))?))?$/i)!;
  const kind=physicalOf(damageWord(crit[1]));
  if (crit[1] && !kind) return;
  const known=weapons.find(([re])=>re.test(weaponName));
  if (!known || (ranged ? !known[3] : known[2]==="bow")) return;
  const [,type,style,range,multiple]=known;
  const baseType=kind??type;
  const parts:Scheme["parts"]=[];
  for (const part of split.slice(1)) {
    const extra=typedDice(part);
    if (!extra) return;
    const label=damageWord(extra.rest);
    const type=energyOf(label) ?? (physicalOf(label)===baseType?"physical":
      /^(?:precision|精准|精确)$/.test(label)?"precision":undefined);
    if (!type) return;
    const {count,faces,flat}=extra;
    parts.push({type,count,faces,flat});
  }
  if (property && !parts.some(p=>p.type===properties[(property[1]??property[2]).toLowerCase() as keyof typeof properties])) return;
  const hits=attack[2].split("/").map(n=>Number(n.replace(/\s+/g,"")));
  if (repeat<1 || repeat>12 || (repeat>1 && hits.length!==1 && hits.length!==repeat)) return;
  const tags:Scheme["tags"]=material?[material]:[];
  if (enhancement) tags.push("magic");
  const profile=attackScheme.safeParse({id,name,group,ability:"manual",style:ranged?"bow":style,
    bonus:hits[0]-enhancement,count:rolled.count,faces:rolled.faces,flat:rolled.flat-enhancement,
    threshold:Number(crit[2]??20),multiplier:Number(crit[3]??crit[4]??crit[5]??2),
    reach,minimum:5,range:ranged?range:0,type:baseType,enhancement,tags,parts,
    routine:repeat>1 && hits.length===1?Array<number>(repeat).fill(0):hits.map(n=>n-hits[0])});
  if (!profile.success) return;
  return {profile:profile.data,physicalLimit:!kind && !!multiple};
}

export const attackLine=/^(?:melee\b|ranged\b|近战(?:攻击)?|远程(?:攻击)?)/i;
export function attackGroups(line:string,row:number,reach:5|10|null) {
  const ranged=/^(?:ranged\b|远程)/i.test(line);
  const alternatives=splitOutside(line.replace(attackLine,"").replace(/^\s*:\s*/,""),/(?:[,、;]\s*)?(?:\bor\b|或者|或)/);
  return (alternatives.length?alternatives:[line]).map((source,i)=>{
    const group=`sbc-${row}-${i+1}`;
    const entries=splitOutside(source,/(?:[,、;]\s*)?(?:\band\b|及|与|和)|[,、;]/);
    const parsed=entries.map((entry,j)=>ranged || reach!==null
      ? strike(entry,ranged,ranged?5:reach!,`SBC${String(row).padStart(3,"0")}${String(i).padStart(3,"0")}${String(j).padStart(7,"0")}`,group)
      : undefined);
    if (!entries.length || parsed.some(p=>!p)) return {source,profiles:[],manual:true,limits:[]};
    const profiles=parsed.map(p=>p!.profile);
    if (profiles.reduce((n,p)=>n+(p.routine?.length??1),0)>24) return {source,profiles:[],manual:true,limits:[]};
    const limits=parsed.flatMap((p,j)=>p!.physicalLimit?[profiles[j].name]:[]);
    return {source,profiles,manual:false,limits};
  });
}
