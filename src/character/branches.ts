import samples from "../content/samples.json";
import presets from "../content/crb1/skills.json";
import { skills, type Skill } from "./skills";
import type { Level } from "./rules";

export const groups=["craft","perform","profession","artistry","lore"] as const;
export type Group=typeof groups[number];
export const isGroup=(key:string):key is Group=>groups.some(k=>k===key);
export const family=(key:string)=>key.startsWith("knowledge")?"knowledge":isGroup(key)?key:undefined;
export const normalize=(value:string)=>value.normalize("NFKC").replace(/[‘’]/g,"'").trim().replace(/\s+/g," ").toLowerCase();
const parents=new Map(skills.map(s=>[s.id,s]));
const optional:Skill[]=[
  {id:"artistry",en:"Artistry",cn:"技艺",ability:"int",penalty:0,trained:false,classes:parents.get("perform")!.classes},
  {id:"lore",en:"Lore",cn:"学识",ability:"int",penalty:0,trained:true,classes:["bard","wizard"]}
];
export const backgroundPresets={
  artistry:[["作曲","Composition"],["诗歌","Poetry"],["剧作","Playwriting"]],
  lore:[["地方传说","Local legends"],["家谱","Genealogy"],["纹章","Heraldry"]]
};
for (const skill of optional) parents.set(skill.id,skill);
export const parentSkill=(key:Group)=>parents.get(key)!;

// These three pre-existing document IDs and bare rank keys denote particular
// specialties. They remain valid aliases, not default choices on new builds.
const legacy=new Map(Object.entries({
  craft:{en:"Craft (Pottery)",cn:"工艺（烧制陶器）"},
  perform:{en:"Perform (Sing)",cn:"表演（演唱）"},
  profession:{en:"Profession (Sailor)",cn:"专业（水手）"}
}));
export const catalogSkill=(s:Skill)=>({...s,...legacy.get(s.id)});
type Entry={type:string;key?:string;branch?:string;en:{name:string};cn:{name:string}};
const oldNames=new Map(Object.entries({acrobatics:"杂技",craft:"手艺（制陶）",disableDevice:"拆解机关",
  escapeArtist:"脱逃",handleAnimal:"驯兽",perform:"表演（歌唱）",useMagicDevice:"操控魔法物品"}));
export function oldSkillName(e:Entry) {
  if (e.type!=="skill" || !e.key) return;
  return e.branch?(e.key==="craft"?e.cn.name.replace(/^工艺/,"手艺"):undefined):oldNames.get(e.key);
}
export function branchIndex(rows:readonly Entry[]) {
  const aliases=new Map<string,string>(),labels=new Map<string,{en:string;cn:string}>();
  const suffix=(s:string)=>normalize(s).match(/\(([^()]+)\)$/)?.[1];
  for (const r of rows) {
    if (r.type!=="skill" || !r.key) continue;
    const group=family(r.key);
    if (!group) continue;
    const id=r.branch?`${group}:${normalize(r.branch)}`:r.key;
    const old=oldSkillName(r),names=[r.en.name,r.cn.name,...(old?[old]:[])];
    labels.set(id,{en:r.en.name,cn:r.cn.name});
    for (const alias of [...(r.branch?[r.branch]:[]),...names,...names.flatMap(s=>suffix(s)??[])]) {
      const k=`${group}:${normalize(alias)}`;
      if (aliases.has(k) && aliases.get(k)!==id) throw Error(`Duplicate skill branch ${k}`);
      aliases.set(k,id);
    }
  }
  return {aliases,labels};
}
const standard=branchIndex([...samples.entries,...presets,...skills.map(catalogSkill).map(s=>({
  type:"skill",key:s.id,en:{name:s.en},cn:{name:s.cn}
})),...optional.flatMap(s=>backgroundPresets[s.id as keyof typeof backgroundPresets].map(([cn,en])=>({
  type:"skill",key:s.id,branch:en,en:{name:`${s.en} (${en})`},cn:{name:`${s.cn}（${cn}）`}
})))]);
export function branchId(key:string,branch:string,index=standard) {
  const group=family(key);
  if (!branch || !group) return key;
  const name=`${group}:${normalize(branch)}`;
  return index.aliases.get(name)??name;
}

export function branchName(value:string) {
  if (typeof value!=="string" || value.length>96 || /\p{C}/u.test(value)) throw new RangeError("ranks");
  const name=value.normalize("NFKC").trim().replace(/\s+/g," ");
  if (!name || name.length>48 || /[.:<>[\]@\p{C}]/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) throw new RangeError("ranks");
  return name;
}

export function branchSkill(id:string,label?:string):Skill {
  const [group,suffix]=id.split(":");
  if (!isGroup(group)) throw new RangeError("ranks");
  const base=parentSkill(group),preset=standard.labels.get(id);
  if (label!==undefined && branchId(group,branchName(label))!==id) throw new RangeError("ranks");
  if (preset) return {...base,...preset,id};
  const name=branchName(label??suffix);
  if (branchId(group,name)!==id) throw new RangeError("ranks");
  return {...base,id,en:`${base.en} (${name})`,cn:`${base.cn}（${name}）`};
}

// Older builders sometimes stored a zero for every core skill. A bare zero
// without an explicit branch selection is still an unassigned parent.
export function hasBranch(step:Level,id:string) {
  return Object.hasOwn(step.ranks,id) && (id.includes(":") || step.ranks[id]>0 || !!step.branches?.[id]);
}

export function buildSkills(steps:readonly Level[]) {
  const rows=new Map(skills.map(s=>[s.id,s]));
  for (const step of steps) {
    for (const id of Object.keys(step.ranks)) {
      if (!isGroup(id.split(":")[0]) || !hasBranch(step,id)) continue;
      if (!rows.has(id) || isGroup(id)) rows.set(id,branchSkill(id,step.branches?.[id]));
    }
  }
  return [...rows.values()];
}
