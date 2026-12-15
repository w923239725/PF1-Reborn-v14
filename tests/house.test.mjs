import { expect, it } from "vitest";
import { ruleBonuses, ruleValue, sourceRules, validRule } from "../src/character/house";
import { stacked } from "../src/spells/engine";
import { available } from "../src/spells/books";
import { byId } from "../src/spells/catalog";
import { deriveBooks } from "../src/character/daily";
import { derive,emptyBag } from "../src/character/rules";

const one={kind:"adjust",when:"always",target:"ac",amount:2,type:"untyped",ability:"wis",reason:"test"};
const facts={armored:false,light:true,wounded:false,bow:false};
const cleric = {version:1,race:"human",flexible:"wis",scores:{str:10,dex:12,con:10,int:10,wis:16,cha:10},
  steps:[{job:"cleric",die:8,ranks:{},variants:[],feats:[],choice:""}]};

it("allows only typed data, isolated sources, and non-reserved pool names",()=>{
  expect(validRule(one)).toBe(true);
  for (const patch of [{script:"not supported"},{target:"unknown"},{target:"pool:constructor"},{amount:NaN},{kind:"macro"},{when:"function"}]) {
    expect(validRule({...one,...patch})).toBe(false);
  }
  const bonus={...one,kind:"bonus",target:"attack"};
  const sources=sourceRules({entries:[bonus,{...bonus,amount:1},{...bonus,when:"bow"},
    {...bonus,type:"morale",amount:3},{...bonus,type:"morale",amount:1}]},"actor",facts);
  expect(stacked(ruleBonuses(sources),"attack")).toBe(6);
});

it("applies substitution and deltas once and fixed GM totals last",()=>{
  const rules=sourceRules({entries:[one,{...one,kind:"substitute",target:"initiative"}]},"actor",facts);
  const bag={...emptyBag(),rules,ruling:{values:{ac:18},adjustments:{initiative:2}}};
  const hero=derive(cleric,bag);
  expect(hero.values.ac).toBe(18);
  expect(hero.values.initiative).toBe(6);
  expect(ruleValue(10,"ac",rules)).toBe(12);
  expect(derive(cleric).values.ac).toBe(11);
});

it("never lends a restricted slot to ordinary spells when a capacity reduction hides a used copy",()=>{
  const stored={"cleric-1":{known:[],prepared:["cure-light-wounds","shield-of-faith"],special:"bless",spent:[{id:"x",spell:"shield-of-faith"}]}};
  const book=n=>deriveBooks(derive(cleric,{...emptyBag(),ruling:{values:{},slots:{"cleric-1":{mode:"set",amount:n}}}}),stored)["cleric-1"];
  const left=(row,id)=>available(row,"cleric",byId.get(id));
  expect(left(book(1),"cure-light-wounds")).toBe(0);
  expect(left(book(1),"bless")).toBe(1);
  expect(left(book(0),"bless")).toBe(0);
  expect(book(2).prepared).toEqual(["cure-light-wounds","shield-of-faith"]);
  stored["cleric-1"].spent[0].spell="bless";
  expect(left(book(1),"cure-light-wounds")).toBe(1);
  expect(left(book(1),"bless")).toBe(0);
});
