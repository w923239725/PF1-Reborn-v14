import { runnerImport } from "vite";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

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
  if (/\b(?:Cheliax|Wayang\s+Spellhunter|Golarion|Absalom|Varisia)\b/i.test(text))
    throw Error("Private setting name in distributed content; use the public alias and a hashed match key");
}
export async function validated(file) {
  const {module:content}=await runnerImport("./src/content/catalog.ts",{configFile:false});
  const rows=file?content.validateContent(JSON.parse(await readFile(file,"utf8"))):content.catalog;
  checkPublicData(rows);
  checkCore(rows);
  return rows.map(content.packItem);
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const items=await validated(process.argv[2]);
  console.log("PF1 Reborn | verified",items.length,"items",Object.fromEntries(
    Object.entries(Object.groupBy(items,e=>e.type)).map(([type,list])=>[type,list.length])));
}
