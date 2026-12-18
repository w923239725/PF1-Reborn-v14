import { runnerImport } from "vite";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { contentIcon } from "./content-icons.mjs";

// https://aonprd.com/SourceDisplay.aspx?FixedSource=PRPG%20Core%20Rulebook
// Independently read all 176 detail headings, counting Combat/Critical as Combat.
const featIndex="c02ff4b0d3e39e90f5201625ba403ce2960f9b223d29b1b2723b1991fd76c3e7";
export function checkCore(rows) {
  const of=type=>rows.filter(r=>r.type===type);
  const feats=of("feat"),skills=of("skill"),traits=of("trait");
  const names=feats.map(r=>`${r.category}:${r.en.name}`).sort().join("\n");
  if (createHash("sha256").update(names).digest("hex")!==featIndex) throw Error("CRB feat roster or category mismatch");
  const automatic=new Set(["dodge","combatReflexes","greatFortitude","improvedInitiative","ironWill","lightningReflexes","toughness"]);
  const assisted=new Set(["powerAttack","deadlyAim","combatExpertise","craftArms","craftWand","craftWondrous","forgeRing",
    "scribeScroll","brewPotion","empowerSpell","extendSpell","quickenSpell","maximizeSpell"]);
  const adjudicated=new Set(["augmentSummoning","blindingCritical","commandUndead","diehard","improvedFamiliar",
    "leadership","masterCraftsman"]);
  const legacyKeys=new Map([["Craft Magic Arms and Armor","craftArms"],["Craft Wondrous Item","craftWondrous"]]);
  for (const f of feats) {
    if (!f.prerequisites) throw Error(`Missing CRB prerequisites: ${f.contentId}`);
    const key=legacyKeys.get(f.en.name)??f.en.name.replaceAll("'","").toLowerCase().replace(/[^a-z0-9]+(.)/g,(_,c)=>c.toUpperCase());
    const tier=automatic.has(key)?"L1":assisted.has(key)?"L2":adjudicated.has(key)?"L4":"L3";
    if (f.key!==key || f.tier!==tier)
      throw Error(`Unverified automation tier: ${f.key}`);
  }
  if (of("race").length!==7 || of("class").filter(c=>c.key!=="magus").length!==11 ||
      skills.filter(s=>!s.branch).length!==35 || skills.filter(s=>s.key==="perform").length!==9 ||
      skills.filter(s=>s.key==="craft").length!==21 || skills.filter(s=>s.key==="profession").length!==30 ||
      ["combat","faith","magic","social"].some(c=>traits.filter(t=>t.category===c).length!==10))
    throw Error("Incomplete CRB-1 catalog");
  for (const [job,n] of Object.entries({cleric:33,druid:7,wizard:9,sorcerer:10})) {
    if (of("class").find(c=>c.key===job)?.options.length!==n) throw Error(`Incomplete paths: ${job}`);
  }
  for (const [job,level,en,cn] of [
    ["ranger",9,/Evasion.*light, medium, or no armor.*helpless/i,/反射闪避.*轻甲、中甲或无甲.*无助/],
    ["cleric",9,/Channel Energy 5d6/i,/引导能量\s*5d6/],
    ["paladin",4,/Smite Evil 2\/day/i,/制裁邪恶每日\s*2\s*次/],
    ["rogue",10,/advanced talents/i,/高级绝技/],
    ["druid",20,/wild shape at will/i,/自然变身.*随意/]
  ]) {
    const feature=of("class").find(r=>r.key===job)?.features[level-1];
    if (feature?.level!==level || !en.test(feature.en) || !cn.test(feature.cn))
      throw Error(`CRB class feature mismatch: ${job} ${level}`);
  }
  const pages={race:"RacesDisplay",class:"ClassDisplay",trait:"TraitDisplay",feat:"FeatDisplay",skill:"Skills"};
  for (const r of rows) {
    if (!Object.hasOwn(pages,r.type)) continue;
    const url=new URL(r.source);
    if (r.contentId==="trait-metamagic-master" && r.originalHash &&
        r.source==="https://aonprd.com/Traits.aspx?Type=Region#MainContent_DataListTypes_LabelType_433") continue;
    const title=r.type==="skill"?r.en.name.split(" (")[0]:r.en.name;
    if (url.pathname!==`/${pages[r.type]}.aspx` || url.searchParams.size!==1 || url.searchParams.get("ItemName")!==title)
      throw Error(`Missing or mismatched AoN detail page: ${r.contentId}`);
  }
}

export function checkPublicData(rows) {
  const text=JSON.stringify(rows).replace(/https?:\/\/[^"\\\s]+/gi,url=>decodeURIComponent(url))
    .normalize("NFKC").replace(/%20|[+_-]/gi," ");
  if (/\b(?:Cheliax|Wayang\s+Spellhunter|Golarion|Absalom|Varisia|Sarenrae|Desna|Iomedae|Pharasma|Gozreh|Calistria|Norgorber|Rovagug|Cayden\s+Cailean|Zon\s+Kuthon|Aroden|Shelyn|Urgathoa|Abadar|Gorum|Torag|Lamashtu|Irori)\b|莎伦莱|莎伦瑞|格拉利昂|阿布萨罗姆/i.test(text))
    throw Error("Private setting name in distributed content; use the public alias and a hashed match key");
}

// Sorted AoN detail keys: CRB weapons (deduplicated), armor, selected Goods and Services and iconic sets.
const equipmentRosters={
  weapon:"13211db87b564c16f5428d32bf88ed1bbf493283bbca0b8860ad577d847569c1",
  armor:"3f58703ad14c11e98568e77fdcf32f03507eca4036e9742aefe4b449ec3d3f0a",
  gear:"624ee5c9d69ffe6de566988e1578d9d5df08b74cd74a2d3a31a0d5c1e47b8b22",
  magic:"c14610127ab039bf6b72233a0a2df1a2a4fcbf3d90562905888d2eb64e2f8c1b"
};
const fixedEffects=new Map([
  ["Cloak of Resistance","save:resistance"],["Ring of Protection","ac:deflection"],
  ["Amulet of Natural Armor","ac:naturalEnhancement"],["Bracers of Armor","ac:armor"],
  ["Belt of Giant Strength","str"],["Belt of Incredible Dexterity","dex"],["Belt of Mighty Constitution","con"],
  ["Headband of Vast Intelligence","int"],["Headband of Inspired Wisdom","wis"],["Headband of Alluring Charisma","cha"],
  ["Belt of Physical Perfection","con,dex,str"],["Headband of Mental Superiority","cha,int,wis"],
  ["Boots of Striding and Springing","speed"]
]);
export function checkEquipment(rows) {
  const keys={weapon:[],armor:[],gear:[],magic:[]};
  const pages={weapon:["EquipmentWeapons"],armor:["EquipmentArmor"],gear:["EquipmentMisc"],
    magic:["MagicWondrous","MagicRings","MagicRods"]};
  const previous=new Map([["gear-club","GearClub00000001"],["gear-leather","GearLeather00001"],
    ["gear-backpack","GearBackpack0001"],["gear-pearl-one","GearPearl0000001"]]);
  for (const r of rows.filter(r=>r.type==="gear")) {
    const group=["shield","accessory"].includes(r.subtype)?"armor":r.subtype;
    const url=new URL(r.source);
    const id=url.searchParams.get(group==="magic"?"FinalName":"ItemName");
    if (!id || url.searchParams.size!==1 || url.hash || !pages[group]?.some(p=>url.pathname===`/${p}Display.aspx`))
      throw Error(`Invalid AoN equipment detail: ${r.contentId}`);
    keys[group].push(id);
    if (previous.get(r.contentId)===r.docId) previous.delete(r.contentId);
    if (!Number.isSafeInteger(r.price) || r.price<0 || !Number.isFinite(r.weight) || r.weight<0 ||
        Math.abs(r.weight*100-Math.round(r.weight*100))>1e-9) throw Error(`Invalid equipment price/weight: ${r.contentId}`);
    if (r.magic) {
      const expected=fixedEffects.get(id.replace(/\d+$/,""))??"";
      const targets=r.magic.effects.map(e=>e.type==="enhancement"?e.target:`${e.target}:${e.type}`).sort().join(",");
      if (targets!==expected) throw Error(`Magic item target mismatch: ${r.contentId}`);
      const bonus=expected==="speed"?10:Number(id.at(-1));
      if (r.magic.effects.some(e=>e.value!==bonus))
        throw Error(`Magic item tier mismatch: ${r.contentId}`);
    }
  }
  if (previous.size) throw Error(`Lost legacy equipment keys: ${[...previous.keys()]}`);
  for (const [group,ids] of Object.entries(keys)) {
    if (createHash("sha256").update(ids.sort().join("\n")).digest("hex")!==equipmentRosters[group])
      throw Error(`CRB equipment roster mismatch: ${group}`);
  }
}
// Derived independently from the 623 AoN source links and each of the seven class lists.
const coreList="a818a081cf38cdf882e5a562be9a1a252d9291e9ab69f95a3b37aefe3596fd58";
const supplementalKeys="93267c1db432f3a2c63dab96020552bba6626e7d7e1a81c34c56a6a514815191";
export function checkSpells(rows,definitions) {
  const byId=new Map(definitions.map(d=>[d.id,d]));
  const all=rows.filter(r=>r.type==="spell");
  const unique=new Set(),docs=new Set(),core=[],added=[];
  for (const r of all) {
    const d=byId.get(r.contentId);
    if (!d || unique.has(r.contentId) || docs.has(r.docId) || r.docId!==d.docId ||
        r.tier!==d.tier || r.tier!==({auto:"L1",assist:"L2",record:"L3",manual:"L4"})[d.rule.kind] ||
        !r.bindings.length || new Set(r.bindings.map(b=>b.book)).size!==r.bindings.length)
      throw Error(`Invalid spell registry: ${r.contentId}`);
    unique.add(r.contentId);docs.add(r.docId);
    const url=new URL(r.source),name=url.searchParams.get("ItemName");
    if (!name || url.origin!=="https://aonprd.com" || url.pathname!=="/SpellDisplay.aspx" ||
        url.searchParams.size!==1 || url.hash) throw Error(`Invalid spell detail: ${r.contentId}`);
    const key=`${name}|${r.bindings.map(b=>`${b.book}:${b.level}`).sort().join(",")}`;
    if (d.source.startsWith("https://")) added.push(`${r.contentId}|${r.docId}|${key}`);
    if (d.source.startsWith("CRB") || d.source.startsWith("https://")) core.push(key);
  }
  const digest=values=>createHash("sha256").update(values.sort().join("\n")).digest("hex");
  if (all.length!==656 || byId.size!==definitions.length || byId.size!==all.length ||
      core.length!==623 || added.length!==526 || digest(core)!==coreList || digest(added)!==supplementalKeys)
    throw Error("CRB spell roster, identity or class levels differ from AoN");
}
export async function validated(file) {
  const {module:content}=await runnerImport("./src/content/catalog.ts",{configFile:false});
  const rows=file?content.validateContent(JSON.parse(await readFile(file,"utf8"))):content.catalog;
  checkPublicData(rows);
  checkCore(rows);
  checkEquipment(rows);
  checkSpells(rows,content.spellDefinitions);
  return rows.map(row=>({...content.packItem(row),img:contentIcon({type:row.type,name:row.en.name,subtype:row.subtype})}));
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const items=await validated(process.argv[2]);
  console.log("PF1 Reborn | verified",items.length,"items",Object.fromEntries(
    Object.entries(Object.groupBy(items,e=>e.type)).map(([type,list])=>[type,list.length])));
}
