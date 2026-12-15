import { expect, it } from "vitest";
import { skills } from "../src/character/skills";

const ids = list => list.trim().split(/\s+/);
const knowledge = `
  knowledgeArcana knowledgeDungeoneering knowledgeEngineering knowledgeGeography knowledgeHistory
  knowledgeLocal knowledgeNature knowledgeNobility knowledgePlanes knowledgeReligion
`;

it("lists every core skill once under its stable ID and key ability", () => {
  const byAbility = {
    str: "climb swim",
    dex: "acrobatics disableDevice escapeArtist fly ride sleightOfHand stealth",
    int: `appraise craft ${knowledge} linguistics spellcraft`,
    wis: "heal perception profession senseMotive survival",
    cha: "bluff diplomacy disguise handleAnimal intimidate perform useMagicDevice"
  };
  const expected = Object.fromEntries(Object.entries(byAbility)
    .flatMap(([ability, list]) => ids(list).map(id => [id, ability])));
  expect(skills).toHaveLength(Object.keys(expected).length);
  expect(Object.fromEntries(skills.map(({ id, ability }) => [id, ability]))).toEqual(expected);

  for (const { id, en, cn } of skills) {
    expect(en, id).toMatch(/[A-Za-z]/);
    expect(cn, id).toMatch(/\p{Script=Han}/u);
  }
});

it("applies one armor check penalty to the affected skills, including Swim", () => {
  for (const { id, penalty } of skills) {
    expect([0, 1], id).toContain(penalty);
  }
  expect(skills.filter(skill => skill.penalty === 1).map(skill => skill.id).sort()).toEqual(
    ids("acrobatics climb disableDevice escapeArtist fly ride sleightOfHand stealth swim").sort()
  );
});

it("marks the complete set of baseline trained-only skills", () => {
  for (const { id, trained } of skills) {
    expect(typeof trained, id).toBe("boolean");
  }
  expect(skills.filter(skill => skill.trained).map(skill => skill.id).sort()).toEqual(
    ids(`disableDevice handleAnimal ${knowledge} linguistics profession sleightOfHand spellcraft useMagicDevice`).sort()
  );
});

// Class entries in the Core Rulebook, independently grouped by class.
const classSkills = {
  barbarian: "acrobatics climb craft handleAnimal intimidate knowledgeNature perception ride survival swim",
  bard: `
    acrobatics appraise bluff climb craft diplomacy disguise escapeArtist intimidate ${knowledge}
    linguistics perception perform profession senseMotive sleightOfHand spellcraft stealth useMagicDevice
  `,
  cleric: `
    appraise craft diplomacy heal knowledgeArcana knowledgeHistory knowledgeNobility knowledgePlanes
    knowledgeReligion linguistics profession senseMotive spellcraft
  `,
  druid: `
    climb craft fly handleAnimal heal knowledgeGeography knowledgeNature
    perception profession ride spellcraft survival swim
  `,
  fighter: "climb craft handleAnimal intimidate knowledgeDungeoneering knowledgeEngineering profession ride survival swim",
  monk: `
    acrobatics climb craft escapeArtist intimidate knowledgeHistory knowledgeReligion
    perception perform profession ride senseMotive stealth swim
  `,
  paladin: "craft diplomacy handleAnimal heal knowledgeNobility knowledgeReligion profession ride senseMotive spellcraft",
  ranger: `
    climb craft handleAnimal heal intimidate knowledgeDungeoneering knowledgeGeography knowledgeNature
    perception profession ride spellcraft stealth survival swim
  `,
  rogue: `
    acrobatics appraise bluff climb craft diplomacy disableDevice disguise escapeArtist intimidate
    knowledgeDungeoneering knowledgeLocal linguistics perception perform profession senseMotive
    sleightOfHand stealth swim useMagicDevice
  `,
  sorcerer: "appraise bluff craft fly intimidate knowledgeArcana profession spellcraft useMagicDevice",
  wizard: `appraise craft fly ${knowledge} linguistics profession spellcraft`
};

it("uses only the core class IDs without duplicate memberships", () => {
  expect(new Set(skills.flatMap(skill => skill.classes))).toEqual(new Set(Object.keys(classSkills)));
  for (const { id, classes } of skills) {
    expect(new Set(classes).size, id).toBe(classes.length);
  }
});

it.each(Object.entries(classSkills))("matches the base class skills for %s", (classId, list) => {
  expect(skills.filter(skill => skill.classes.includes(classId)).map(skill => skill.id).sort())
    .toEqual(ids(list).sort());
});
