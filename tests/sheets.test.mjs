import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8");
const manifest = JSON.parse(read("system.json"));

it("loads only locally scoped parchment styling, including every selector in grouped rules",()=>{
  expect(manifest.styles).toContain("legacy.css");
  const css=read("legacy.css").replace(/\/\*[\s\S]*?\*\//g,"");
  expect(css).not.toMatch(/@import|@font-face|url\s*\(|https?:/i);
  for(const [,selector] of css.matchAll(/([^{}]+)\{/g)){
    if(selector.trim().startsWith("@container ")) continue;
    let depth=0,start=0;
    for(let i=0;i<=selector.length;i++) {
      if(selector[i]==="(") depth++;
      if(selector[i]===")") depth--;
      if(!depth && (selector[i]==="," || i===selector.length)) {
        expect(selector.slice(start,i).trim()).toMatch(/^\.(?:reborn-(?:card|resolution|review|breakdown|owner-result)|pf1-reborn-dock)\[data-pf1-theme="legacy"\]/);
        start=i+1;
      }
    }
  }
});

for (const { lang, path } of manifest.languages) {
  describe(lang, () => {
    const strings = JSON.parse(read(path));
    const hbs = Handlebars.create();
    hbs.registerHelper("eq", (a, b) => a === b);
    hbs.registerHelper("concat", (a, b) => a + b);
    hbs.registerHelper("checked", value => value ? "checked" : "");
    hbs.registerHelper("localize", (key) => {
      const label = key.split(".").reduce((obj, key) => obj?.[key], strings);
      if (!label) throw new Error(`Missing ${lang} translation: ${key}`);
      return label;
    });
    const actor = hbs.compile(read("templates/actor.hbs"));
    const item = hbs.compile(read("templates/item.hbs"));
    const attack = hbs.compile(read("templates/attack.hbs"));

    it("renders the original roll and escaped token name for GM review", () => {
      const html = attack({ player: "PC", target: "NPC <test>", die: 11, ac: 18 });
      expect(html).toContain("NPC &lt;test&gt;");
      expect(html).toContain('name="die" min="1" max="20" step="1" required value="11"');
      expect(html).toContain(lang === "cn" ? "防御等级 AC: 18" : "Armor Class: 18");
      const maneuver = attack({ player: "PC", target: "Demo", die: 11, maneuver: true, modeLabel: "CMD", ac: 15 });
      expect(maneuver).toContain("CMD: 15");
      expect(maneuver).not.toMatch(/name="(damage|confirmation)"/);
    });

    it("renders a synthetic actor without losing negative or zero HP", () => {
      for (const value of [-2, 0, 8]) {
        const document = { name: "Rin <demo>", type: "character",
          system: { hp: { value, max: 12 }, ac: 18, attack: { base: 5, morale: 1, markedMorale: 2 },
            energy: { fire: { resistance: 5, immune: true } } } };
        const html = actor({ document, editable: true });
        expect(html).toContain("Rin &lt;demo&gt;");
        expect(html).toContain(`name="system.hp.value" value="${value}"`);
        expect(html).toContain('name="system.hp.max" value="12"');
        expect(html).toContain('name="system.attack.base" value="5"');
        expect(html).toContain('name="system.ac" value="18"');
        expect(html).toContain('name="system.energy.fire.immune" checked');
        expect(html).toContain(lang === "cn" ? ">火焰</option>" : ">Fire</option>");
        expect(html).toContain(lang === "cn" ? "保存" : "Save");
        expect(actor({ document, editable: false })).not.toContain('type="submit"');
      }
    });

    it("displays an empty stack and translates every creatable type", () => {
      const document = { name: "Chalk", system: { quantity: 0 } };
      expect(item({ document, editable: true })).toContain('name="system.quantity" value="0"');
      for (const [kind, types] of Object.entries(manifest.documentTypes)) {
        for (const type of Object.keys(types)) {
          expect(strings.TYPES[kind][type]).toBeTruthy();
        }
      }
    });
  });
}
