import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import rows from "../src/spells/frozen.json" with { type: "json" };
import { pilot } from "../src/spells/pilot.ts";
import { automatic } from "../src/spells/automatic.ts";
import { assisted } from "../src/spells/assisted.ts";
import { reference } from "../src/spells/reference.ts";
import { sizeBuffs, sizeSpells } from "../src/spells/size.ts";
import { validated } from "./validate-content.mjs";

const content=(await validated()).filter(e=>e.type!=="spell");
const recipes = { ...pilot, ...automatic, ...assisted, ...reference };
const source = await mkdtemp(join(tmpdir(), "reborn-spells-"));
try {
  await mkdir("dist/pf1-reborn/packs", { recursive: true });
  for (const { id, docId, name } of rows) {
    const entry = {
      _key: `!items!${docId}`, _id: docId, name, type: "spell", img: "icons/svg/book.svg",
      system: { contentId: id, summary: recipes[id].en }, effects: [], flags: {}, folder: null, sort: 0
    };
    await writeFile(join(source, `${docId}.json`), JSON.stringify(entry), { flag: "wx" });
  }
  await compilePack(source, "dist/pf1-reborn/packs/spells");
  const sizes=join(source,"sizes");
  await mkdir(sizes);
  const entries=[
    ...sizeSpells.map(s=>({_id:s.docId,name:s.name,type:"spell",system:{contentId:s.id,summary:s.rule.en}})),
    ...sizeBuffs.map(b=>({_id:b.id,name:b.name+" · Buff",type:"buff",system:{
      contentId:"",summary:b.name,sizeChange:b.change,enabled:false}}))
  ];
  for (const e of entries) {
    if (e._id.length!==16) throw new Error(`Invalid size entry: ${e._id}`);
    await writeFile(join(sizes,`${e._id}.json`),JSON.stringify({...e,_key:`!items!${e._id}`,
      img:"icons/svg/upgrade.svg",effects:[],flags:{},folder:null,sort:0}),{flag:"wx"});
  }
  await compilePack(sizes,"dist/pf1-reborn/packs/sizes");
  const templates=join(source,"content");
  await mkdir(templates);
  for (const e of content) {
    await writeFile(join(templates,`${e._id}.json`),JSON.stringify({...e,_key:`!items!${e._id}`,
      img:"icons/svg/book.svg",effects:[],flags:{},folder:null,sort:0}),{flag:"wx"});
  }
  await compilePack(templates,"dist/pf1-reborn/packs/content");
} finally {
  await rm(source, { recursive: true });
}
