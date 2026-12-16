import { expect, it, vi } from "vitest";
import { calibrate, gridKey, initialGrid, mapPoint, measure, measuredGrid, origin } from "../src/prep/calibration";
import { gridPanel, loadImage } from "../src/prep/grid-panel";

it("rejects scaled maps beyond the maximum dimension on either axis",()=>{
  const input={width:32768,height:500,padding:0,size:50,shiftX:0,shiftY:0};
  expect(calibrate(input,{x:0,y:0,size:10},true,false).result.width).toBe(65536);
  expect(calibrate(input,{x:0,y:0,size:9},true,false)).toBeUndefined();
  expect(calibrate({...input,width:500,height:32769},{x:0,y:0,size:10},true,false)).toBeUndefined();
});

it("never requests a foreign or non-image protocol from grid preview",async()=>{
  const doc={location:{origin:"https://local.test"},baseURI:"https://local.test/game",createElement:vi.fn()};
  const request=vi.fn();vi.stubGlobal("fetch",request);
  try {
    for(const src of ["https://other.test/map.png","blob:https://other.test/id","file:///map.png","data:text/plain,hello"]) {
      expect(await loadImage(src,doc,new AbortController().signal)).toBeUndefined();
    }
    expect(request).not.toHaveBeenCalled();expect(doc.createElement).not.toHaveBeenCalled();
  } finally {vi.unstubAllGlobals();}
});

it("preserves Foundry 14.360 reciprocal rounding and the existing origin for an untouched grid", () => {
  const input = { width: 2100, height: 1800, padding: 0.25, size: 75, shiftX: 161, shiftY: -19 };
  expect(origin(2100, 1800, 0.25, 75, 161, -19)).toEqual({ x: 439, y: 469 });
  const draft = initialGrid(input);
  expect(draft).toEqual({ x: 11, y: 56, size: 75 });
  const plan = calibrate(input, draft, false, false);
  expect(plan.result).toMatchObject({ size: 75, shiftX: 161, shiftY: -19, translate: false });
  expect(plan.delta).toEqual({ x: 0, y: 0 });
});

it("measures a reverse 3×3 drag in map pixels and compensates for changed native padding", () => {
  const input = { width: 1600, height: 1200, padding: 0.25, size: 100, shiftX: 18, shiftY: 8 };
  const rect = { left: 200, top: 80, width: 800, height: 400 };
  const southeast = mapPoint({ x: 360.7, y: 217.6 }, rect, input);
  const northwest = mapPoint({ x: 208.6, y: 116.5 }, rect, input);
  const box = measure(southeast, northwest, 3, 3);
  expect(box.x).toBeCloseTo(17.2);
  expect(box.y).toBeCloseTo(109.5);
  expect(box.width / box.columns).toBeCloseTo(101.4);
  expect(box.height / box.rows).toBeCloseTo(101.1);
  const plan = calibrate(input, measuredGrid(box), false, true);
  expect(plan.result).toEqual({ width: 1600, height: 1200, size: 101, shiftX: 17, shiftY: 9, translate: true });
  expect(plan.delta).toEqual({ x: 5, y: 2 });
  expect(plan.spacingError.x).toBeCloseTo(-0.25);
});

it("shows 5×5 fractional drift and removes it with an explicit map-only scale", () => {
  const input = { width: 1004, height: 753, padding: 0.25, size: 100, shiftX: 112, shiftY: -8 };
  const draft = measuredGrid(measure({ x: 14.4, y: 91.4 }, { x: 516.4, y: 593.4 }, 5, 5));
  expect(draft.size).toBeCloseTo(100.4);
  const fixed = calibrate(input, draft, false, false);
  expect(fixed.result).toEqual({ width: 1004, height: 753, size: 100, shiftX: 114, shiftY: -9, translate: false });
  expect(fixed.snap.x).toBeCloseTo(-0.4);
  expect(fixed.spacingError.x * 5).toBeCloseTo(-2);
  const scaled = calibrate(input, draft, true, true);
  expect(scaled.result).toEqual({ width: 1000, height: 750, size: 100, shiftX: 114, shiftY: -9, translate: true });
  expect(scaled.spacingError.x).toBeCloseTo(0);
  expect(scaled.spacingError.y).toBeCloseTo(0);
  expect(scaled.delta).toEqual({ x: -2, y: 1 });
});

it("supports rectangular cell counts and rejects collapsed or invalid measurements", () => {
  const a = { x: 4, y: 20 }, b = { x: 54, y: 120 };
  expect(measuredGrid(measure(a, b, 2, 4))).toEqual({ x: 4, y: 20, size: 25 });
  expect(measure(a, b, 2.5, 4)).toBeUndefined();
  expect(measure(a, { x: 4, y: 120 }, 2, 4)).toBeUndefined();
  expect(mapPoint({ x: -10, y: 300 }, { left: 0, top: 0, width: 200, height: 200 },
    { width: 800, height: 600 })).toEqual({ x: 0, y: 600 });
});

it("nudges offsets in map pixels, keeps spacing nudges at one pixel, and enforces the native minimum", () => {
  expect(gridKey("ArrowLeft", false)).toEqual({ x: -1, y: 0, size: 0 });
  expect(gridKey("ArrowDown", true)).toEqual({ x: 0, y: 5, size: 0 });
  expect(gridKey("+", true)).toEqual({ x: 0, y: 0, size: 1 });
  const input = { width: 100, height: 100, padding: 0, size: 20, shiftX: 0, shiftY: 0 };
  expect(calibrate(input, { x: -19.1, y: 41.2, size: 19.1 }, false, false).result)
    .toMatchObject({ size: 20, shiftX: 1, shiftY: 1 });
});

it("checks the guard before opening and closes the native dialog if rendering fails", async () => {
  const opened = vi.fn(), closed = vi.fn();
  class Dialog extends EventTarget {
    constructor() { super(); opened(); }
    async render() { throw new Error("render failed"); }
    async close() { closed(); }
  }
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: Dialog } } });
  vi.stubGlobal("game", { i18n: { lang: "en" } });
  const input = { width: 100, height: 100, padding: 0, size: 20, shiftX: 0, shiftY: 0, src: "", name: "Map" };
  try {
    await expect(gridPanel(input, () => { throw new Error("guard failed"); })).resolves.toBeUndefined();
    expect(opened).not.toHaveBeenCalled();
    await expect(gridPanel(input, () => {})).resolves.toBeUndefined();
    expect(opened).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
