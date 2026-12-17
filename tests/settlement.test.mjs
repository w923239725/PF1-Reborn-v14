import { expect, it } from "vitest";
import { plan, remaining, requireWriter, singleWriter, undoValue } from "../src/lab/settlement";
import { resolveAttack } from "../src/rules/attack";

const initial = { target: "Scene.A.Token.one.Actor.npc", hp: 10, temp: 0, tempInherited: true, head: null, inherited: true };
const applied = { ...initial, hp: 8, head: "request1", inherited: false };

function strike(flat) {
  return resolveAttack({
    die: 14, base: 5, ac: 12, morale: 0, markedMorale: 0, marked: false, mode: "normal",
    pool: {
      profile: { count: 1, faces: 6, flat, extraD6: 0, threshold: 20, multiplier: 2 },
      confirmation: 11, groups: [[4], [3]], extra: []
    }
  }, { die: 14, adjustment: 0, damage: null });
}

it("does not plan a new receipt without an adjudicated attack", () => {
  expect(() => plan("request1", "gm", "pc", initial, initial)).toThrow();
});

it("plans an undoable receipt for the minimum nonlethal hit even with zero HP loss", () => {
  const saved = plan("strike", "gm", "pc", initial, initial, strike(-4));
  expect(saved).toMatchObject({
    status: "applied", loss: 0, absorbed: 0, attack: { hit: true, minimumNonlethal: true }
  });
});

it("does not classify a new death seal without HP loss as a no-op",()=>{
  const result={...strike(0),loss:0,uses:[]};
  const saved=plan("seal","gm","pc",initial,initial,result,true);
  expect(saved.status).toBe("applied");
  const after=undoValue(saved,"gm",{...initial,head:"seal",dead:true,deadInherited:false});
  expect(after.dead).toBeUndefined();expect(after.value).toBe(initial.hp);
});
it("checks the saved post-attack HP after reload while keeping pre-change attack receipts undoable", () => {
  const attack = strike(-2);
  const legacy = {
    id: "request1", gm: "gm", player: "pc", target: initial.target,
    status: "applied", inherited: true, loss: 2, attack
  };
  expect(undoValue(legacy, "gm", applied)).toMatchObject({ value: 10, temp: 0 });

  const saved = JSON.parse(JSON.stringify(plan("request1", "gm", "pc", initial, initial, attack)));
  expect(undoValue(saved, "gm", applied)).toMatchObject({ value: 10, temp: 0 });
  expect(() => undoValue(saved, "gm", { ...applied, hp: 9 })).toThrow("Conflict");
});

it("does not copy GM-only notes, resource keys or tactics into shared receipts",()=>{
  const attack={...strike(-2),notes:["hidden source"],confirmed:true,criticalImmune:true,
    uses:[{key:"secret:target",amount:1,stat:"temp"}],tactics:{space:"hidden"},mods:{attack:3},concealed:true};
  const receipt=plan("request1","gm","pc",initial,initial,attack);
  expect(receipt).not.toHaveProperty("uses");
  expect(receipt.attack).toMatchObject({rolled:14,loss:2,hit:true});
  for (const key of ["notes","confirmed","criticalImmune","uses","tactics","mods","concealed"]) {
    expect(receipt.attack).not.toHaveProperty(key);
  }
  expect(JSON.stringify(receipt)).not.toMatch(/secret|hidden/);
  expect(attack.uses[0].key).toBe("secret:target");
  expect(attack.notes).toEqual(["hidden source"]);
});

it("allows only the designated, connected GM", () => {
  expect(() => requireWriter("gm", "gm", true, true)).not.toThrow();
  for (const args of [["gm2", "gm", true, true], ["pc", "pc", false, true], ["gm", "gm", true, false]]) {
    expect(() => requireWriter(...args)).toThrow("Unavailable");
  }
});

it("invalidates a pending preview on changed HP, token or previous action", () => {
  for (const change of [{ hp: 11 }, { target: "Scene.A.Token.two.Actor.npc" }, { head: "other" }]) {
    expect(() => plan("request1", "gm", "pc", initial, { ...initial, ...change }, strike(-2))).toThrow("Conflict");
  }
});

it("undo restores only the matching token and refuses an intervening heal or repeat", () => {
  const receipt = plan("request1", "gm", "pc", initial, initial, strike(-2));
  expect(undoValue(receipt, "gm", applied)).toEqual({ value: 10, temp: 0 });
  for (const change of [{ hp: 9 }, { head: null }, { target: "Scene.A.Token.two.Actor.npc" }]) {
    expect(() => undoValue(receipt, "gm", { ...applied, ...change })).toThrow("Conflict");
  }
  expect(() => undoValue(receipt, "gm2", applied)).toThrow("Conflict");
});

it.each([[1, 9, 0], [2, 10, 0], [5, 10, 3]])(
  "resolves the temporary pool first and restores the correct split with %i temporary HP", (temp, value, left) => {
    const before = { ...initial, temp };
    const saved = plan("req", "gm", "pc", before, before, strike(-2));
    const after = remaining(before, saved.loss);
    expect(after).toEqual({ value, temp: left });
    const live = { ...before, head: "req", hp: value, temp: left, tempInherited: false, inherited: value === 10 };
    expect(undoValue(saved, "gm", live)).toEqual({ value: 10, temp });
    expect(() => undoValue({ ...saved, absorbed: 3 }, "gm", live)).toThrow("Conflict");
  }
);

it("checks temporary HP before approval and supports older receipts without a temporary pool", () => {
  expect(() => plan("other", "gm", "pc", initial, { ...initial, temp: 5 }, strike(-2))).toThrow("Conflict");
  const legacy = {
    id: "request1", gm: "gm", player: "pc", target: initial.target,
    status: "applied", inherited: true, loss: 2
  };
  expect(undoValue(legacy, "gm", applied)).toEqual({ value: 10, temp: 0 });
  expect(() => undoValue({ ...legacy, loss: 3 }, "gm", applied)).toThrow("Conflict");
});

it("refuses overlapping confirmation and releases the writer after a failed save", async () => {
  const run = singleWriter();
  let fail;
  const writing = run(() => new Promise((_, reject) => { fail = reject; }));
  await expect(run(async () => {})).rejects.toThrow("Conflict");
  fail(new Error("cancelled"));
  await expect(writing).rejects.toThrow("cancelled");
  await expect(run(async () => {})).resolves.toBeUndefined();
});
