import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runnerImport } from "vite";
import { firstCircle, naturalName } from "../src/content/natural.ts";
import { sizeBuffs, sizeSpells } from "../src/spells/size.ts";
import { checkPublicBundle } from "./public-bundle.mjs";
import { checkPublicData, validated } from "./validate-content.mjs";
import { contentIcon } from "./content-icons.mjs";

const output="dist/pf1-reborn";
const sizeIds=new Set(sizeSpells.map(s=>s.docId));
const titles={
  race:"Races / 种族",class:"Classes / 职业",feat:"Feats / 专长",trait:"Traits / 特征",skill:"Skills / 技能",
  gear:"Equipment / 装备与物资",buff:"Size Buffs / 体型增益",spell:"Size Spells / 体型法术",
  general:"General / 通用",combat:"Combat / 战斗",metamagic:"Metamagic / 超魔",creation:"Item Creation / 造物",
  faith:"Faith / 信仰",magic:"Magic / 魔法",social:"Social / 社交",regional:"Regional / 地区",
  core:"Core skills / 基础技能",craft:"Craft / 工艺",profession:"Profession / 专业",perform:"Perform / 表演",
  weapon:"Weapons & Ammunition / 武器与弹药",armor:"Armor / 护甲",shield:"Shields / 盾牌",accessory:"Armor Accessories / 护甲配件",
  magicItems:"Magic Items / 奇物与魔法装备",adventuring:"Adventuring Gear & Containers / 冒险装备与容器",
  tool:"Tools / 工具",clothing:"Clothing / 衣物",supply:"Supplies / 补给",alchemical:"Alchemical Consumables / 炼金消耗品"
};
function pathFor(pack,item,entry) {
  if (pack==="sizes") return [item.type];
  switch (entry.type) {
    case "spell": return [`circle-${firstCircle(entry.bindings)}`];
    case "gear": return ["gear",entry.subtype==="magic"?"magicItems":entry.category??entry.subtype];
    case "feat": case "trait": return [entry.type,entry.category];
    case "skill": return ["skill",entry.branch?entry.key:"core"];
    case "class": case "race": return [entry.type];
    default: throw Error(`Missing pack directory: ${item._id}`);
  }
}
function documents(pack,items,byDoc) {
  const folders=new Map(),rows=[];
  function folderFor(path) {
    let parent=null;
    for (const key of path) {
      const id=createHash("sha256").update(`pf1-reborn.${pack}:${parent}:${key}`).digest("hex").slice(0,16);
      if (!folders.has(id)) {
        const level=/^circle-([0-9])$/.exec(key)?.[1];
        const name=level?`Circle ${level} / ${level} 环`:titles[key];
        if (!name) throw Error(`Unknown folder: ${key}`);
        folders.set(id,{_id:id,_key:`!folders!${id}`,name,type:"Item",folder:parent,sorting:"m",flags:{},color:null});
      }
      parent=id;
    }
    return parent;
  }
  const ordered=[...items].sort((a,b)=>naturalName(a.name,b.name));
  for (const item of ordered) {
    const folder=folderFor(pathFor(pack,item,byDoc.get(item._id)));
    rows.push({...item,_key:`!items!${item._id}`,img:item.img??contentIcon(item),effects:[],flags:{},folder,sort:(rows.length+1)*100000});
  }
  const dirs=[...folders.values()].sort((a,b)=>naturalName(a.name,b.name));
  return [...dirs.map((f,i)=>({...f,sort:(i+1)*100000})),...rows];
}
await checkPublicBundle(output);
const packs={content:[],spells:[],sizes:[]};
const items=await validated();
// Read the validated catalog's metadata without embedding it in Item.system.
const byDoc=items.length?(await runnerImport("./src/content/catalog.ts",{configFile:false})).module.catalogByDoc:new Map();
for (const item of items) {
  const pack=item.type!=="spell"?"content":sizeIds.has(item._id)?"sizes":"spells";
  packs[pack].push(item);
}
checkPublicData(sizeBuffs);
for (const b of sizeBuffs) packs.sizes.push({_id:b.id,name:b.name+" · Buff",type:"buff",
  system:{contentId:"",summary:b.name,sizeChange:b.change,enabled:false}});
const source = await mkdtemp(join("dist", ".reborn-packs-"));
try {
  await mkdir(join(output,"packs"), { recursive: true });
  for (const [pack,items] of Object.entries(packs)) {
    const folder=join(source,pack);
    await mkdir(folder);
    for (const doc of documents(pack,items,byDoc)) {
      if (!/^[a-z0-9]{16}$/i.test(doc._id)) throw Error(`Invalid document ID: ${doc._id}`);
      await writeFile(join(folder,`${doc._id}.json`),JSON.stringify(doc),{flag:"wx"});
    }
    await compilePack(folder,join(output,"packs",pack));
  }
} finally {
  await rm(source, { recursive: true });
}
