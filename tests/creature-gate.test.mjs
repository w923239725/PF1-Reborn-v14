import { describe, expect, it } from "vitest";
import * as gate from "../tools/validate-creatures.mjs";
import {
  parseCreatureJson, requiredSection15, validateCreatureIcons, validateCreaturePacks, validateCreatureSvg
} from "../tools/validate-creatures.mjs";

const row = (contentId = "marsh-cat") => ({
  contentId, name: "Marsh Cat", cn: "沼泽猫", category: "animal", size: "small",
  img: "systems/pf1-reborn/creatures/animal.svg",
  hd: 1, cr: 0.5, hp: 6, ac: 13, touch: 12, flat: 12, fort: 2, ref: 3, will: 0, bab: 0,
  str: 10, dex: 13, con: 12, speed: 30, senses: ["low-light vision"],
  attacks: [{ name: "claw", count: 1, faces: 4, type: "slashing" }]
});
const pack = (...creatures) => ({ version: 1, section15: [...requiredSection15], creatures });
const check = data => validateCreaturePacks([{ source: "sample.json", data }]);
const defense = () => ({ dr: [], energy: [], conceal: 0, trueSight: false, seeInvisible: false });

describe("public creature JSON gate", () => {
  it("P16.5A-R1 checks the distributed notice itself, not just the pack's assertion",()=>{
    expect(()=>gate.validateSection15(`\n15. COPYRIGHT NOTICE\n${requiredSection15.slice(1).join("\n")}\n`)).toThrow(/section15/);
  });
  it("P16.5A-R1 detects Latin PI inside joined labels without matching short abbreviations inside ordinary words",()=>{
    expect(()=>check(pack({...row(),name:"ElderMindFlayerSpawn"}))).toThrow(/Identity/);
    expect(check(pack({...row(),name:"Adder"}))).toBe(1);
  });
  it("accepts generic bilingual mechanics, defaults, and distinct IDs across two packs", () => {
    const first = pack(row(), row("rock-cat"));
    const second = pack({ ...row("highland-cat"), name: "Highland Cat", cn: "高原猫" });
    expect(validateCreaturePacks([
      { source: "one.json", data: parseCreatureJson(JSON.stringify(first)) },
      { source: "two.json", data: second }
    ])).toBe(3);
  });

  it("accepts optional movement, defenses and natural attack annotations", () => {
    const entry = { ...row(), defenseArray: defense(), sr: 8, criticalImmune: true, speeds: { climb: 20 } };
    Object.assign(entry.attacks[0], { trip: true, ability: "dex" });
    expect(check(pack(entry))).toBe(1);
  });

  it.each([
    ["extra package metadata", data => { data.notes = "metadata"; }],
    ["wrong version", data => { data.version = "1"; }],
    ["lore", data => { data.creatures[0].description = "lore"; }],
    ["non-mechanical attack field", data => { data.creatures[0].attacks[0].effect = "stagger"; }],
    ["remote image", data => { data.creatures[0].img = "https://example.invalid/animal.svg"; }],
    ["other category's system icon", data => { data.creatures[0].img = "systems/pf1-reborn/creatures/fey.svg"; }],
    ["long label", data => { data.creatures[0].name = "a".repeat(61); }],
    ["blank label", data => { data.creatures[0].cn = "  "; }],
    ["too many senses", data => { data.creatures[0].senses = Array(9).fill("scent"); }],
    ["unsafe numeric value", data => { data.creatures[0].speed = 301; }],
    ["unknown movement mode", data => { data.creatures[0].speeds = { land: 30 }; }],
    ["out-of-range flight speed", data => { data.creatures[0].speeds = { fly: 301 }; }],
    ["invalid spell resistance", data => { data.creatures[0].sr = -1; }],
    ["invalid critical immunity flag", data => { data.creatures[0].criticalImmune = "true"; }],
    ["extra defense data", data => { data.creatures[0].defenseArray = { ...defense(), note: "extra" }; }],
    ["invalid trip flag", data => { data.creatures[0].attacks[0].trip = "true"; }],
    ["unsupported attack ability", data => { data.creatures[0].attacks[0].ability = "con"; }]
  ])("rejects %s", (_, mutate) => {
    const data = pack(row());
    mutate(data);
    expect(() => check(data)).toThrow(/sample\.json.+invalid|mechanical label/);
  });

  it.each([
    ["a missing source", lines => lines.pop()],
    ["an altered notice", lines => { lines[3] = lines[3].replace("Copyright", "©"); }],
    ["a duplicate notice", lines => lines.push(lines[0])],
    ["an unregistered notice", lines => lines.push("Example. Copyright 2026, Example Contributors.")]
  ])("rejects §15 with %s", (_, mutate) => {
    const data = pack(row());
    mutate(data.section15);
    expect(() => check(data)).toThrow(/section15/);
  });

  it("rejects duplicate IDs in one pack or across packs, locating the first occurrence", () => {
    expect(() => check(pack(row(), row()))).toThrow(/duplicate contentId.+creatures\[0\]/);
    expect(() => validateCreaturePacks([
      { source: "first.json", data: pack(row()) }, { source: "second.json", data: pack(row()) }
    ])).toThrow(/second\.json.+duplicate contentId.+first\.json/);
  });

  it.each([
    ["ID", entry => { entry.contentId = "greater-mind-\u0066layer"; }],
    ["name", entry => { entry.name = "Juvenile ＢＥＨＯＬＤ\uFF25Ｒ"; }],
    ["translated name", entry => { entry.cn = "长老夺\u5FC3魔"; }],
    ["sense", entry => { entry.senses[0] = "Gola\u0072ion vision"; }],
    ["attack name", entry => { entry.attacks[0].name = "Zon-Ku\u0074hon claw"; }]
  ])("blocks normalized Product Identity in %s without echoing the label", (_, mutate) => {
    const entry = row();
    mutate(entry);
    expect(() => check(pack(entry))).toThrow(/restricted Product Identity; use a generic public label$/);
  });

  it("rejects overwritten JSON keys and oversized files before accepting a pack", () => {
    expect(() => parseCreatureJson(String.raw`{"name":"old","na\u006de":"new"}`)).toThrow(/duplicate JSON object key/);
    expect(() => parseCreatureJson(" ".repeat(1024 * 1024 + 1))).toThrow(/exceeds/);
  });
});

describe("public creature SVG gate", () => {
  const badge = shape => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${shape}</svg>`;
  const geometry = '<path d="M10 10L50 50Z" fill="#E9C681"/>';

  it("accepts a passive badge and verifies the shipped category set directly", async () => {
    expect(() => validateCreatureSvg(badge(geometry))).not.toThrow();
    await expect(validateCreatureIcons()).resolves.toBe(14);
  });

  it.each([
    ["script element", badge(`${geometry}<script/>`)],
    ["foreign markup", badge(`${geometry}<foreignObject/>`)],
    ["style element", badge(`${geometry}<style/>`)],
    ["event attribute", badge('<circle cx="64" cy="64" r="8" onclick="event"/>')],
    ["external image reference", badge('<image href="https://example.invalid/image.svg"/>')],
    ["external paint reference", badge('<path d="M1 1L2 2" fill="url(https://example.invalid/paint.svg)"/>')],
    ["inline CSS", badge('<circle cx="64" cy="64" r="8" style="fill:red"/>')],
    ["entity encoding", badge('<path d="M1 1L2 2" fill="&#35;E9C681"/>')],
    ["extra namespace", badge(geometry).replace("viewBox", 'xmlns:extra="https://example.invalid" viewBox')],
    ["XML declaration", `<?xml version="1.0"?>${badge(geometry)}`],
    ["trailing markup", `${badge(geometry)}<svg/>`]
  ])("rejects %s", (_, markup) => {
    expect(() => validateCreatureSvg(markup)).toThrow(/passive SVG badge/);
  });
});
