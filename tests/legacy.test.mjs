import { expect, it } from "vitest";
import { inspectLegacyActor } from "../src/legacy/inspect";
import { confirmedHP, inspectSource, mapSource } from "../src/legacy/import";

// Synthetic 13.351 PC: the live sheet showed 8/12, but the saved record has only an offset.
const sample = {
  type: "character",
  _stats: { systemId: "pf1", systemVersion: "11.11", coreVersion: "13.351" },
  system: { attributes: { hp: { offset: -4, temp: 3, nonlethal: 2 } } }
};

it("binds the import to its world and source actor, using only confirmed totals and safe fields", () => {
  const data = {...sample,name:"PC",items:[],_id:"If24HQiymQcKX4bG",flags:{macro:"ignore"},ownership:{default:3}};
  const source = inspectSource(data,"world-one");
  expect(inspectSource(data," WORLD-ONE ").key).toBe(source.key);
  expect(source.key).not.toBe(inspectSource(data,"world-two").key);
  expect(mapSource(source,8,12)).toEqual({name:"PC",type:"character",ownership:{default:0},
    system:{hp:{value:8,max:12,temp:3},speed:null}});
  expect(() => mapSource(source,9,8)).toThrow();
  const exported = {...data,_id:undefined,_stats:{exportSource:{...data._stats,worldId:"world-one",uuid:`Actor.${data._id}`}}};
  expect(inspectSource(exported,"world-one").key).toBe(source.key);
  expect(() => inspectSource(exported,"world-two")).toThrow();
  expect(() => inspectSource({...exported,_id:"zzzzzzzzzzzzzzzz"},"world-one")).toThrow();
  expect(() => inspectSource({...data,_stats:{...data._stats,exportSource:{...exported._stats.exportSource,systemVersion:"11.10"}}},"world-one")).toThrow();
  expect(() => inspectSource({...data,_stats:{...data._stats,exportSource:{uuid:`Scene.Scene01.Token.T1.Actor.${data._id}`}}},"world-one")).toThrow();
  for (const v of [""," ",null,undefined,false]) expect(() => confirmedHP(v)).toThrow();
  expect(confirmedHP("0")).toBe(0);
});

it("keeps offsets separate from totals and excludes unrelated private fields", () => {
  const report = inspectLegacyActor({ ...sample, name: "private", flags: { notes: "private" } });
  expect(report).toMatchObject({ 生命值偏移: -4, 临时生命值: 3, 非致命伤害: 2 });
  expect(report.待核对[0]).toContain("不能把偏移量当成当前生命");
  expect(JSON.stringify(report)).not.toContain("private");
});

it("does not substitute zero for missing data or guess a different version", () => {
  expect(() => inspectLegacyActor({ ...sample, _stats: { ...sample._stats, systemVersion: "10.8" } }))
    .toThrow("来源");
  expect(() => inspectLegacyActor({ ...sample, system: { attributes: { hp: { offset: 0 } } } }))
    .toThrow("hp.temp");
});
