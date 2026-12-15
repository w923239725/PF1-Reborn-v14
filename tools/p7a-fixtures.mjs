// Development only. Write synthetic translations into an isolated Foundry system directory.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
const dir=process.argv[2];
if (!dir?.endsWith("/p7a-lab/Data/systems/pf1-reborn")) throw Error("Use the isolated p7a-lab copy only");
const json=value=>strToU8(JSON.stringify(value));
const cn={entries:{
  "race-human":{name:"人类 · 样译"},
  "class-bard":{name:"吟游诗人 · 样译",description:"<b>表演</b><script>discard</script>[[1d20]]",level:99},
  "Reactionary":{name:"应变者 · 样译"},
  "Metamagic Master":{name:"区域特征 · 样译"},
  "skill-perform-dance":{name:"表演（舞蹈）· 样译"},
  "Uuiu3p982omhMEPj":{name:"精通先攻 · 样译"},
  "Leather armor":{name:"皮甲 · 样译"},
  s9amdo5398alb5p0:{name:"加速术 · 样译",description:"一轮每级。",displayName:"加速 · 样译"},
  Fly:{name:"无类型，同名待审"},
  Unmapped:{name:"未知"}
}};
const zip=zipSync({"module.json":json({id:"demo"}),"packs/cn/items.json":json(cn),
  "packs/ja/spells.json":json({language:"ja",entries:{haste:{name:"ヘイスト"}}}),
  "packs/tw/items.json":json({language:"zh-TW",entries:{"class-bard":{name:"吟遊詩人"}}})});
await writeFile(join(dir,"p7a.zip"),zip);
await writeFile(join(dir,"refresh.json"),json({entries:{haste:{name:"加速术 · 二版",displayName:"加速 · 二版"}}}));
