import { z } from "zod";
import { catalog, nameHash, normalize } from "../content/catalog";
import { derive, mod, type Build } from "./rules";
import languages from "./languages.json";

export { languages };
export type Language = keyof typeof languages;
export type Label = {cn:string; en:string};
export const profileLabel = (label:Label) =>
  typeof game!=="undefined" && /^(cn|zh)(-|$)/i.test(game.i18n?.lang) ? label.cn : label.en;

export const weapons = {
  simple:{cn:"简易武器",en:"Simple weapons"}, martial:{cn:"军用武器",en:"Martial weapons"},
  firearms:{cn:"火器",en:"Firearms"}, siege:{cn:"攻城武器",en:"Siege weapons"}, heavy:{cn:"重型武器",en:"Heavy weapons"}
};
export const armor = {
  light:{cn:"轻甲",en:"Light armor"}, medium:{cn:"中甲",en:"Medium armor"}, heavy:{cn:"重甲",en:"Heavy armor"},
  shields:{cn:"盾牌",en:"Shields"}, tower:{cn:"塔盾",en:"Tower shields"}
};
export const alignments = {
  LG:{cn:"守序善良",en:"Lawful good"}, NG:{cn:"中立善良",en:"Neutral good"}, CG:{cn:"混乱善良",en:"Chaotic good"},
  LN:{cn:"守序中立",en:"Lawful neutral"}, N:{cn:"绝对中立",en:"True neutral"}, CN:{cn:"混乱中立",en:"Chaotic neutral"},
  LE:{cn:"守序邪恶",en:"Lawful evil"}, NE:{cn:"中立邪恶",en:"Neutral evil"}, CE:{cn:"混乱邪恶",en:"Chaotic evil"}
};
export const ages = {
  young:{cn:"幼年",en:"Young"}, adult:{cn:"成年",en:"Adult"}, middle:{cn:"中年",en:"Middle-aged"},
  old:{cn:"老年",en:"Old"}, venerable:{cn:"暮年",en:"Venerable"}
};
export const maneuverability = {
  clumsy:{cn:"笨拙",en:"Clumsy"}, poor:{cn:"拙劣",en:"Poor"}, average:{cn:"普通",en:"Average"},
  good:{cn:"良好",en:"Good"}, perfect:{cn:"完美",en:"Perfect"}
};
export const speeds = {
  fly:{cn:"飞行",en:"Fly"}, swim:{cn:"游泳",en:"Swim"}, climb:{cn:"攀爬",en:"Climb"}, burrow:{cn:"掘地",en:"Burrow"}
};
export const rangedSenses = {
  darkvision:{cn:"黑暗视觉",en:"Darkvision"}, tremorsense:{cn:"震颤感知",en:"Tremorsense"},
  blindsense:{cn:"盲感",en:"Blindsense"}, blindsight:{cn:"盲视",en:"Blindsight"}, scent:{cn:"灵敏嗅觉",en:"Scent"},
  trueSeeing:{cn:"真知视觉",en:"True seeing"}, lifesense:{cn:"生命感知",en:"Lifesense"}
};
export const senseFlags = {
  seeInvisible:{cn:"识破隐形",en:"See invisibility"}, seeInDarkness:{cn:"黑暗穿透",en:"See in darkness"}
};
export const lowLight = {cn:"昏暗视觉",en:"Low-light vision"};

export const profileKeys = <K extends string>(labels:Record<K,Label>) => Object.keys(labels) as K[];
const names = new Map<string,Language>();
const hashedNames = new Map<string,Language>();
for (const id of profileKeys(languages)) {
  const row = languages[id];
  for (const name of [row.cn,row.en,id]) names.set(normalize(name),id);
  if ("originalHash" in row) hashedNames.set(row.originalHash,id);
}
export const matchLanguage = (name:string) => names.get(normalize(name)) ?? hashedNames.get(nameHash(name));

const unique = <T extends string>(values:T[]) => [...new Map(values.map(v=>[normalize(v),v])).values()];
const preset = <K extends string>(rows:Record<K,Label>) =>
  z.array(z.enum(profileKeys(rows))).max(Object.keys(rows).length).default([]).transform(values=>[...new Set(values)]);
const short = z.string().trim().max(120).regex(/^[^<>\p{Cc}\p{Bidi_Control}]*$/u);
const tag = short.regex(/^[^,，;；、]*$/);
const tags = z.array(tag.min(1)).max(128).default([]).transform(values=>unique(values));
const feet = z.int().min(0).max(100000).default(0);
const multiplier = z.int().min(1).max(100).default(2);
export const profileTextSchema = z.string().max(32000).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);

export const profileSchema = z.strictObject({
  quadruped:z.boolean().optional(),
  defenseNotes:z.strictObject({ac:short,cmd:short,saves:short,sr:short}).optional(),
  alignment:z.enum(profileKeys(alignments)).nullable().default(null),
  ageCategory:z.enum(profileKeys(ages)).nullable().default(null),
  faith:short.default(""), gender:short.default(""), age:short.default(""), height:short.default(""), weight:short.default(""),
  languages:preset(languages), customLanguages:tags, ethnicLanguage:tag.default(""),
  weapons:preset(weapons), customWeapons:tags, armor:preset(armor), customArmor:tags,
  senses:z.strictObject({
    inherit:z.boolean().default(true), lowLight:z.boolean().default(false), bright:multiplier, dim:multiplier,
    darkvision:feet, tremorsense:feet, blindsense:feet, blindsight:feet, scent:feet, trueSeeing:feet, lifesense:feet,
    seeInvisible:z.boolean().default(false), seeInDarkness:z.boolean().default(false), custom:tags
  }).prefault({}),
  speeds:z.strictObject({
    fly:feet, swim:feet, climb:feet, burrow:feet,
    maneuverability:z.enum(profileKeys(maneuverability)).default("average")
  }).prefault({})
}).transform(p=>{
  const ids = new Set(p.languages);
  const customLanguages = p.customLanguages.filter(name=>{
    const key = matchLanguage(name);
    if (key) ids.add(key);
    return !key;
  });
  const ethnic = p.ethnicLanguage && matchLanguage(p.ethnicLanguage);
  return {...p,languages:[...ids],customLanguages,ethnicLanguage:ethnic?languages[ethnic].en:p.ethnicLanguage};
});
export type Profile = z.infer<typeof profileSchema>;
export const profileFields = z.strictObject({profile:profileSchema,biography:profileTextSchema,notes:profileTextSchema});
export const splitTags = (value:string) => value.split(/[,，;；、\r\n]+/).map(v=>v.trim()).filter(Boolean);

// AoN: Rules.aspx?ID=350, Skills.aspx?ItemName=Linguistics and the core race/class entries.
const starting:Record<Build["race"],Language[]> = {
  human:["common"], dwarf:["common","dwarven"], elf:["common","elven"], gnome:["common","gnome","sylvan"],
  halfling:["common","halfling"], halfElf:["common","elven"], halfOrc:["common","orc"]
};
const raceSenses = new Map(catalog.flatMap(row=>row.type==="race"?[[row.key,row.senses] as const]:[]));
type Actor = foundry.documents.Actor;

function budgetFor(s:Actor["system"]) {
  const build = s.build;
  // Deliberately derive without gear, active effects, drains or skill check modifiers.
  const base = build ? derive(build) : null;
  const permanentInt = base?.permanentInt ?? s.npcScores?.int;
  const ranks = base ? base.ranks.find(r=>r.id==="linguistics")?.rank :
    s.manualSkills?.find(r=>r.key==="linguistics")?.rank;
  const racial = build && permanentInt!==undefined && permanentInt>=3 ? starting[build.race] : [];
  const free:Language[] = base?.levels.druid ? ["druidic"] : [];
  const intelligence = permanentInt===undefined ? 0 : Math.max(0,mod(permanentInt));
  const linguistics = ranks ?? 0;
  return {racial,free,permanentInt,intelligence,linguistics,manual:!build || (permanentInt??0)<3,
    human:build?.race==="human" && racial.length>0};
}

export function languageView(p:Profile,budget:ReturnType<typeof budgetFor>) {
  const ethnic = budget.human && p.ethnicLanguage ? p.ethnicLanguage : "";
  const key = ethnic ? matchLanguage(ethnic) : undefined;
  const extra = !!ethnic && key!=="common" && key!=="imperial" && key!=="druidic";
  const ids = [...new Set([...budget.racial,...(extra && key?[key]:[]),...budget.free,...p.languages])];
  const labels = unique([...ids.map(id=>profileLabel(languages[id])),...(extra && !key?[ethnic]:[]),...p.customLanguages]);
  const initial = budget.racial.length+Number(extra);
  const total = initial+budget.free.length+budget.intelligence+budget.linguistics;
  return {...budget,initial,total,ids,labels,used:labels.length,remaining:total-labels.length};
}

function senseView(p:Profile,build:Build|null) {
  const s = {...p.senses};
  const inherited = build && s.inherit ? raceSenses.get(build.race) : undefined;
  if (inherited?.includes("lowLight")) s.lowLight = true;
  if (inherited?.includes("darkvision60")) s.darkvision = Math.max(s.darkvision,60);
  const labels:string[] = [];
  if (s.lowLight) labels.push(`${profileLabel(lowLight)} ×${s.bright}/×${s.dim}`);
  for (const key of profileKeys(rangedSenses)) if (s[key]) labels.push(`${profileLabel(rangedSenses[key])} ${s[key]} ft`);
  for (const key of profileKeys(senseFlags)) if (s[key]) labels.push(profileLabel(senseFlags[key]));
  return {senses:s,sensesText:unique([...labels,...s.custom]).join(", ")};
}

export function profileView(a:foundry.documents.Actor) {
  const s = a.system;
  // Adopt the old text on first edit only. Clearing an adopted value must not resurrect it.
  const legacy = () => profileSchema.safeParse({
    customLanguages:splitTags(s.survival?.languages??""), senses:{custom:splitTags(s.survival?.senses??"")}
  });
  const stored = s.profile==null ? legacy() : profileSchema.safeParse(s.profile);
  const profile = stored.data ?? profileSchema.parse({});
  const budget = languageView(profile,budgetFor(s));
  const biography = profileTextSchema.safeParse(s.biography??"");
  const notes = profileTextSchema.safeParse(s.notes??"");
  return {
    profile, valid:stored.success && biography.success && notes.success,
    biography:biography.data??"", notes:notes.data??"",
    speeds:{land:s.speed,...profile.speeds},
    budget,languagesText:budget.labels.join(", "),...senseView(profile,s.build),
    weaponsText:[...profile.weapons.map(k=>profileLabel(weapons[k])),...profile.customWeapons].join(", "),
    armorText:[...profile.armor.map(k=>profileLabel(armor[k])),...profile.customArmor].join(", ")
  };
}
