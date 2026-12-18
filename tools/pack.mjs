import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sizeBuffs, sizeSpells } from "../src/spells/size.ts";
import { checkPublicBundle } from "./public-bundle.mjs";
import { checkPublicData, validated } from "./validate-content.mjs";
import { contentIcon } from "./content-icons.mjs";

const output="dist/pf1-reborn";
const sizeIds=new Set(sizeSpells.map(s=>s.docId));
await checkPublicBundle(output);
const packs={content:[],spells:[],sizes:[]};
for (const item of await validated()) {
  const pack=item.type!=="spell"?"content":sizeIds.has(item._id)?"sizes":"spells";
  packs[pack].push(item);
}
checkPublicData(sizeBuffs);
for (const b of sizeBuffs) packs.sizes.push({_id:b.id,name:b.name+" · Buff",type:"buff",
  system:{contentId:"",summary:b.name,sizeChange:b.change,enabled:false}});
const source = await mkdtemp(join(tmpdir(), "reborn-spells-"));
try {
  await mkdir(join(output,"packs"), { recursive: true });
  for (const [pack,items] of Object.entries(packs)) {
    const folder=join(source,pack);
    await mkdir(folder);
    for (const item of items) {
      if (!/^[a-z0-9]{16}$/i.test(item._id)) throw Error(`Invalid document ID: ${item._id}`);
      await writeFile(join(folder,`${item._id}.json`),JSON.stringify({...item,_key:`!items!${item._id}`,
        img:item.img??contentIcon(item),effects:[],flags:{},folder:null,sort:0}),{flag:"wx"});
    }
    await compilePack(folder,join(output,"packs",pack));
  }
} finally {
  await rm(source, { recursive: true });
}
