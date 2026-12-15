import { strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import { catalog, nameHash } from "../src/content/catalog";
import { names, itemView } from "../src/content/view";
import { language, localeText, localizeEntry, validLocales } from "../src/content/locale";
import { searchCatalog } from "../src/content/search";
import { chooseLanguage, exportLocales, previewLocales, readLocaleFile, translate } from "../src/content/translator";

const spell = (name) => catalog.find(row => row.type === "spell" && row.en.name === name);
const sample = (id) => catalog.find(row => row.contentId === id);
const source = value => ({ path: "legacy.json", value });
const legacyHaste = "s9amdo5398alb5p0";
it("recognizes actual PF1 11.11 non-spell IDs but never guesses an unsupported document type",()=>{
  const p=previewLocales([source({entries:[
    {type:"class",id:"6GjOjO6r3R06fLwE",name:"吟游"},
    {type:"equipment",id:"6YCQkebsf4vR508H",name:"皮甲"},
    {type:"npc",originalName:"Human",name:"not a race"}
  ]})],{},"cn");
  expect(p.next.cn).toEqual({"class-bard":{name:"吟游"},"gear-leather":{name:"皮甲"}});
  expect(p.counts.ignored).toBe(1);
});

function setup(values = {}, { isGM = true, lang = "en" } = {}) {
  const user = { id: isGM ? "gm" : "player", isGM, active: true };
  const state = { labGM: "gm", locales: {}, translations: {}, contentLanguage: "", ...values };
  const set = vi.fn(async (_scope, key, value) => { state[key] = value; });
  const api = { input: vi.fn(), confirm: vi.fn() };
  const notifications = { info: vi.fn(), error: vi.fn() };
  vi.stubGlobal("game", { user, users: new Map([["gm", { id: "gm", isGM: true, active: true }]]),
    socket: { connected: true }, i18n: { lang }, settings: { get: (_scope, key) => state[key], set } });
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: api } },
    utils: { escapeHTML: text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;") } });
  vi.stubGlobal("ui", { notifications });
  return { state, set, api, notifications, user };
}

afterEach(() => vi.unstubAllGlobals());

it("uses the client's preference with per-field fallback and isolates old CN translations", () => {
  const haste = spell("Haste");
  const { state } = setup({
    translations: { [haste.docId]: { name: "旧版加速", description: "<i>旧版说明</i>" } },
    locales: { cn: { [haste.contentId]: { name: "新版加速" } },
      "zh-TW": { [haste.contentId]: { displayName: "自訂顯示" } },
      ja: { [haste.contentId]: { name: "ヘイスト" } } }
  }, { lang: "cn" });
  expect(language()).toBe("cn");
  expect(localizeEntry(haste)).toEqual({ name: "新版加速", description: "旧版说明" });
  state.contentLanguage = "  ZH-tw ";
  expect(language()).toBe("zh-TW");
  expect(localizeEntry(haste)).toEqual({ ...haste.cn, displayName: "自訂顯示" });
  expect(localizeEntry(haste, "zh-CN")).toEqual(haste.cn);
  expect(localizeEntry(haste, "ja")).toEqual({ ...haste.en, name: "ヘイスト" });
  expect(localizeEntry(haste, "de")).toEqual(haste.en);
  state.contentLanguage = " ";
  expect(language()).toBe("cn");
});

it("upgrades old Babele rows via four tiers and merges display fields without touching rules", () => {
  const haste = spell("Haste"), slow = spell("Slow"), trait = sample("trait-metamagic-master");
  const leather = sample("gear-leather"), bard = sample("class-bard");
  const current = { cn: { [haste.contentId]: { name: "旧覆盖", description: "保留这段说明" } },
    ja: { [leather.contentId]: { name: "革鎧" } } };
  const preview = previewLocales([source({ entries: [
    { contentId: haste.contentId, id: "jcr72piqo6g549e1", originalName: "Slow", name: "<b>新版加速</b>", speed: 99 },
    { id: "jcr72piqo6g549e1", originalName: "Haste", name: "缓速" },
    { docId: leather.docId, originalName: "Bard", description: "皮甲说明", price: 1 },
    { id: "  WAYANG    SPELLHUNTER  ", name: "选项原名" },
    { id: "Metamagic Master", displayName: "词条别称" },
    { id: "Bard", description: "职业说明", system: { performance: 999 } }
  ] })], current);
  expect(preview.next.cn).toEqual({
    [haste.contentId]: { name: "新版加速", description: "保留这段说明" },
    [slow.contentId]: { name: "缓速" }, [leather.contentId]: { description: "皮甲说明" },
    [trait.contentId]: { name: "选项原名", displayName: "词条别称" }, [bard.contentId]: { description: "职业说明" }
  });
  expect(preview.next.ja).toEqual(current.ja);
  expect(current.cn[haste.contentId].name).toBe("旧覆盖");
  expect(preview).toMatchObject({ added: 4, counts: { cleaned: 1, ignored: 3, conflict: 1 } });
  expect(validLocales(preview.next)).toBe(true);
});

it("never guesses an ambiguous row or creates a new catalog ID and skips only conflicted fields", () => {
  const haste = spell("Haste"), slow = spell("Slow");
  const entries = JSON.parse(`{
    "__proto__": {"id":"${legacyHaste}","name":"bad"},
    "Haste": {"name":"甲","description":"  "},
    "${legacyHaste}": {"name":"乙","displayName":"可保留"},
    "未知": {"name":"Slow"},
    "${slow.docId}": {"id":"${legacyHaste}","name":"两个旧 ID"},
    "missing": {"id":"${slow.docId}","description":42},
    "encoded": {"id":"${slow.docId}","description":"<p>减速</p>&amp;lt;script&amp;gt;BAD&amp;lt;/script&amp;gt; [[/r 1d20]] @Macro[bad]"}
  }`);
  const current = { cn: { [haste.contentId]: { name: "保留旧名" } } };
  const preview = previewLocales([source({ entries })], current);
  expect(preview.next.cn).toEqual({ [haste.contentId]: { name: "保留旧名", displayName: "可保留" },
    [slow.contentId]: { description: "减速" } });
  expect(preview.counts).toMatchObject({ ambiguous: 1, unknown: 1, conflict: 1, missing: 2, ignored: 1 });
  expect(validLocales({ cn: { [haste.contentId]: { description: "[[/r 1d6]]" } } })).toBe(false);
  expect(validLocales({ cn: { [haste.contentId]: { name: "可用", system: {} } } })).toBe(false);
  expect(validLocales(JSON.parse('{"ja":{"__proto__":{"name":"bad"}}}'))).toBe(false);
  const readName = vi.fn(() => "Accessor");
  const unsafe = Object.defineProperty({}, "name", { get: readName, enumerable: true });
  expect(validLocales({ cn: { [haste.contentId]: unsafe } })).toBe(false);
  expect(readName).not.toHaveBeenCalled();
});

it("disambiguates genuine spell/skill homonyms only with exact content IDs or type hints and shows named translation gaps", () => {
  const fly = spell("Fly"), flySkill = sample("skill-fly");
  const heal = spell("Heal"), healSkill = sample("skill-heal");
  const rows = [fly, flySkill, heal, healSkill];
  const { next, counts, coverage } = previewLocales([
    source({ entries: [
      { id: "Fly", name: "不能猜" },
      { id: "fly", description: "法术的精确 ID" },
      { id: "Fly", type: "skill", name: "飞行技能" },
      { id: "Heal", type: "spell", name: "治疗法术" }
    ] }),
    { path: "pack/pf1.skills.json", value: { entries: { Heal: { description: "治疗技能说明" } } } }
  ], {}, "cn", rows);
  expect(next.cn).toEqual({ [fly.contentId]: { description: "法术的精确 ID" },
    [flySkill.contentId]: { name: "飞行技能" }, [heal.contentId]: { name: "治疗法术" },
    [healSkill.contentId]: { description: "治疗技能说明" } });
  expect(counts.ambiguous).toBe(1);
  expect(coverage).toEqual([{ code: "cn", missingNames: 2, missingDescriptions: 2, entries: [
    { id: fly.contentId, name: "Fly", fields: ["name"] },
    { id: flySkill.contentId, name: "Fly", fields: ["description"] },
    { id: heal.contentId, name: "Heal", fields: ["description"] },
    { id: healSkill.contentId, name: "Heal", fields: ["name"] }
  ] }]);
});

it("uses an internal key for a legacy original without echoing it in issues, public aliases or display names",()=>{
  setup({},{lang:"en"});
  const entry=sample("trait-metamagic-master"),original="Wayang Spellhunter";
  const p=previewLocales([source({entries:{[original]:{name:original,bonus:999}}})],{});
  expect(p.next.cn[entry.contentId].name).toBe("Metamagic Master");
  const view=itemView({name:original,type:"trait",system:{contentId:entry.contentId}});
  expect([view.name,...names(entry)]).toContain("Metamagic Master");
  expect(JSON.stringify([p,view,names(entry)])).not.toContain(original);
});
it("accepts a 0.16.0 slot unchanged but projects only the public name on display, preview and export",async()=>{
  const e=sample("trait-metamagic-master"),original="Wayang Spellhunter";
  const old={name:original,description:original,displayName:original};
  const locales={cn:{[e.contentId]:old}};
  setup({locales,contentLanguage:"cn"});
  const saved=structuredClone(locales);
  expect(localeText(original,"name")).toBe(original);
  expect(validLocales(locales)).toBe(true);
  expect(validLocales({cn:{haste:{name:`\u202e${original}`}}})).toBe(false);
  const preview=previewLocales([source({entries:{haste:{name:"新译"}}})],locales);
  expect(preview.next.cn).toEqual({...saved.cn,haste:{name:"新译"}});
  const update=previewLocales([source({entries:{[original]:{name:"新译"}}})],locales);
  expect(update.changes[0].before).toBe(e.en.name);
  const {sources}=await readLocaleFile("export.zip",exportLocales(locales));
  expect(previewLocales(sources,locales)).toMatchObject({changes:[],added:0});
  const item={type:"trait",id:"old",uuid:"Item.old",name:original,visible:true,testUserPermission:()=>true,
    system:{contentId:e.contentId,summary:original}};
  Object.assign(game,{ready:true,actors:[],items:[item]});
  const hits=await searchCatalog("Metamagic Master",{source:"world"});
  expect(hits).toHaveLength(1);
  expect(localizeEntry(e)).toEqual({name:e.en.name,displayName:e.en.name,description:e.en.name});
  expect(JSON.stringify([hits,names(e),itemView(item),update.changes,sources])).not.toContain(original);
  expect(locales).toEqual(saved);
});
it("keeps every candidate when an original hash collides with an earlier English key",()=>{
  const first=sample("race-human"),second={...sample("race-elf"),originalHash:nameHash(first.en.name)};
  const result=previewLocales([source({entries:{Human:{name:"待审"}}})],{},"cn",[first,second]);
  expect(result.counts.ambiguous).toBe(1);
  expect(result.changes).toEqual([]);
});
it("does not promote a same-world fallback to an override but imports it in a new world",async()=>{
  const haste=spell("Haste"),current={cn:{haste:{name:"新名"}}};
  const legacy={[haste.docId]:{description:"<p>旧说明</p>"},[spell("Slow").docId]:{name:"旧缓慢"}};
  const {sources}=await readLocaleFile("same.zip",exportLocales(current,catalog,legacy));
  const same=previewLocales(sources,current,"cn",catalog,[],legacy);
  expect(same).toMatchObject({added:0,changes:[],next:current});
  expect(same.next).toEqual(current);
  expect(previewLocales(sources,{}).next.cn).toEqual({haste:{name:"新名",description:"旧说明"},slow:{name:"旧缓慢"}});
});
it("filters unrelated ZIP paths and round-trips canonical overrides and recognized old CN fallbacks", async () => {
  const haste = spell("Haste");
  const current = { ja: { [haste.contentId]: { name: "ヘイスト" } } };
  const { sources, ignored } = await readLocaleFile("old.zip", zipSync({
    "pack/manifest.json": strToU8("malformed metadata is never read"),
    "../traversal.json": strToU8("malformed traversal is never read"),
    "/absolute.json": strToU8("malformed absolute path is never read"),
    "__MACOSX/._entry.json": strToU8("ignored"),
    "pack/image.png": Uint8Array.of(0, 3),
    "pack/lang/pf1.spells.json": strToU8(JSON.stringify({ entries: { [legacyHaste]: { name: "加速" } } }))
  }));
  expect(sources.map(s => s.path)).toEqual(["pack/lang/pf1.spells.json"]);
  expect(ignored).toHaveLength(5);
  const { next } = previewLocales(sources, current, "zh-TW");
  const archive = exportLocales(next, catalog, {
    [haste.docId]: { name: "<b>旧版加速</b>", damage: 123 },
    invalidDoc: { name: "不导出" }
  });
  const clean = JSON.parse(new TextDecoder().decode(unzipSync(archive)["locales.json"]));
  expect(clean).toEqual({ format: "pf1-reborn-locales", version: 1,
    locales: { cn: { [haste.contentId]: { name: "旧版加速" } }, ja: current.ja, "zh-TW": next["zh-TW"] } });
  const roundTrip = previewLocales((await readLocaleFile("export.zip", archive)).sources, {});
  expect(roundTrip.next).toEqual(clean.locales);
  expect(roundTrip.counts).toEqual({ ambiguous: 0, unknown: 0, conflict: 0, missing: 0, ignored: 0, cleaned: 0 });
});

it("rejects malformed, oversized, and under-declared ZIP payloads", async () => {
  await expect(readLocaleFile("input.json", new Uint8Array(8 * 1024 * 1024 + 1))).rejects.toThrow("8 MiB");
  await expect(readLocaleFile("input.zip", zipSync({ "data.json": strToU8("invalid json") }))).rejects.toThrow("Invalid UTF-8 JSON");
  const archive = zipSync({ "data.json": new Uint8Array(256 * 1024) });
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const central = view.getUint32(archive.length - 6, true);
  view.setUint32(central + 24, 1, true);
  view.setUint32(22, 1, true);
  await expect(readLocaleFile("input.zip", archive)).rejects.toThrow("Expanded ZIP size mismatch");
});

function pick(api) {
  api.input.mockImplementation(async ({ render }) => {
    const file = new File([JSON.stringify({ entries: { [legacyHaste]: { name: "新版" } } })], "input.json");
    render(null, { element: { querySelector: selector => selector === "[name=archive]" ?
      { files: [file], addEventListener: (_event, select) => select() } : null } });
    return { language: "cn" };
  });
}

it("writes only the locale setting after confirmation, never on cancellation, stale state, or lost permission", async () => {
  const haste = spell("Haste");
  const { state, set, api, notifications, user } = setup();
  pick(api);
  api.confirm.mockResolvedValueOnce(false)
    .mockImplementationOnce(async () => { state.locales = { ja: { [haste.contentId]: { name: "競合" } } }; return true; })
    .mockImplementationOnce(async () => { user.isGM = false; return true; })
    .mockResolvedValueOnce(true);
  await translate();
  await translate();
  expect(notifications.error).toHaveBeenCalledWith(expect.stringContaining("preview again"));
  await translate();
  expect(set).not.toHaveBeenCalled();
  user.isGM = true;
  await translate();
  expect(set).toHaveBeenCalledExactlyOnceWith("pf1-reborn", "locales",
    { ja: state.locales.ja, cn: { [haste.contentId]: { name: "新版" } } });
  expect(api.confirm).toHaveBeenCalledTimes(4);
});

it("does not announce a merge when Foundry accepts the call but retains the old slot",async()=>{
  const {api,set,notifications}=setup();
  pick(api);
  api.confirm.mockResolvedValue(true);
  set.mockResolvedValueOnce(true);
  await translate();
  expect(notifications.info).not.toHaveBeenCalled();
  expect(notifications.error).toHaveBeenCalledWith(expect.stringContaining("Locale write verification failed"));
});

it("lets players switch only their client language and return to Foundry's language", async () => {
  const { set, api } = setup({}, { isGM: false, lang: "cn" });
  api.input.mockResolvedValueOnce({ language: "ja" }).mockResolvedValueOnce({ language: "" });
  await chooseLanguage();
  expect(language()).toBe("ja");
  await chooseLanguage();
  expect(language()).toBe("cn");
  expect(set.mock.calls).toEqual([["pf1-reborn", "contentLanguage", "ja"], ["pf1-reborn", "contentLanguage", ""]]);
});
