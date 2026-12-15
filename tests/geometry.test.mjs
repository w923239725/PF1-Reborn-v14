import { expect, it } from "vitest";
import { crossing, separation, sight, stepFeet, threatens } from "../src/rules/geometry";

const point = (x, y) => ({ x, y });
const body = (x, y, width = 1, height = 1) => ({ x, y, width, height });

it("blocks finite path crossings, endpoint contact and collinear overlap", () => {
  const start = point(0, 0), end = point(100, 0);
  expect(crossing(start, end, [[50, -20, 50, 20]])).toBe(true);
  expect(crossing(end, start, [[50, 20, 50, 0]])).toBe(true);
  expect(crossing(start, end, [[100, -20, 100, 20]])).toBe(true);
  expect(crossing(start, end, [[80, 0, 120, 0]])).toBe(true);
  expect(crossing(start, end, [[50, 1, 50, 20], [101, 0, 200, 0]])).toBe(false);
  expect(crossing(start, end, [[110, -20, 110, 20]])).toBe(false);
  expect(crossing(start, point(100, 100), [[0, 30, 60, 90]])).toBe(false);
  expect(crossing(end, end, [[80, 0, 120, 0]])).toBe(true);
  expect(crossing(end, end, [])).toBe(false);
});

it("uses the best firing corner and allows cover to differ by direction", () => {
  const a = body(0, 0), b = body(300, 0);
  const wall = [[150, 65, 150, 130]];
  expect(sight(a, b, 100, wall)).toBe("clear");
  expect(sight(b, a, 100, wall)).toBe("cover");
});

it("distinguishes partial cover from walls that stop every sight line", () => {
  const a = body(0, 0), b = body(300, 0);
  expect(sight(a, b, 100, [[200, -25, 200, 75]])).toBe("cover");
  expect(sight(a, b, 100, [[200, -25, 200, 125]])).toBe("blocked");
  expect(sight(a, body(300, 0, 1, 2), 100, [[200, -25, 200, 125]])).toBe("cover");
  expect(sight(a, b, 100, [[200, 110, 200, 125]])).toBe("clear");
});

it("insets body corners but still detects walls between adjacent bodies", () => {
  const a = body(0, 0);
  expect(sight(a, body(0, 100), 100, [[0, -10, 0, 210]])).toBe("clear");
  expect(sight(a, body(100, 0), 100, [[100, -10, 100, 110]])).toBe("blocked");
});

it("uses a clear center ray as evidence of cover and leaves decisive grazing unresolved", () => {
  const a = body(0, 0), b = body(300, 0);
  expect(sight(a, b, 100, [[175, -10, 175, 47], [175, 53, 175, 110]])).toBe("cover");
  expect(sight(a, b, 100, [[175, -10, 175, 50], [175, 53, 175, 110]])).toBe("unknown");
});

it("recognizes a partly covered diagonal doorway and the clear half of a large footprint",()=>{
  expect(sight(body(0,0),body(100,100),100,[[100,0,100,100]])).toBe("cover");
  const a=body(200,100),b=body(0,0,2,2),walls=[[200,0,200,100]];
  expect(sight(a,b,100,walls)).toBe("clear");
  expect(sight(b,a,100,walls)).toBe("clear");
});

it("measures nearest occupied squares with PF1 alternating diagonal distance", () => {
  const a = body(-50, 25, 3, 2);
  expect(separation(a, body(150, 125, 3, 2), 100)).toBe(0);
  expect(separation(a, body(250, -75, 2, 3), 100)).toBe(5);
  expect(separation(a, body(250, 225), 100)).toBe(5);
  expect(separation(a, body(350, 325), 100)).toBe(15);
  expect(separation(body(350, 425, 2, 3), a, 100)).toBe(20);
  expect(separation(body(0, 0), body(300, 300), 100)).toBe(20);
  expect(separation(body(0.1, 0.1), body(0.3, 0.1), 0.1)).toBe(10);
});

it("uses inclusive minimum reach and only extends 10-foot reach to the second diagonal", () => {
  const a = body(0, 0, 2, 3);
  expect(threatens(a, body(200, 300), 100, 5, 5)).toBe(true);
  expect(threatens(a, body(200, 200), 100, 10, 10)).toBe(false);
  expect(threatens(a, body(300, 200), 100, 10, 10)).toBe(true);
  expect(threatens(a, body(300, 300), 100, 10, 10)).toBe(true);
  expect(threatens(a, body(300, 400), 100, 10, 10)).toBe(true);
  expect(threatens(a, body(300, 400), 100, 5, 0)).toBe(false);
  expect(threatens(a, body(400, 400), 100, 10, 0)).toBe(false);
  expect(threatens(a, body(100, 200), 100, 10, 5)).toBe(false);
  expect(threatens(a, body(100, 200), 100, 10, 0)).toBe(true);
  expect(threatens(a, body(300, 400), 100, 10, 11)).toBe(false);
  expect(threatens(a, body(400, 200), 100, 15, 0)).toBe(true);
  expect(threatens(a, body(600, 200), 100, 15, 0)).toBe(false);
});

it("doubles the applicable single-step price in difficult terrain", () => {
  expect(stepFeet(false, 1, false)).toBe(5);
  expect(stepFeet(false, 1, true)).toBe(10);
  expect(stepFeet(true, 0, false)).toBe(5);
  expect(stepFeet(true, 1, false)).toBe(10);
  expect(stepFeet(true, 2, false)).toBe(5);
  expect(stepFeet(true, 0, true)).toBe(10);
  expect(stepFeet(true, 1, true)).toBe(20);
});

it("does not grant movement, visibility or threats from unsupported geometry", () => {
  const a = body(0, 0), b = body(200, 0);
  expect(crossing(a, b, [[300, 0, 300, Infinity]])).toBe(true);
  expect(crossing(point(NaN, 0), b, [])).toBe(true);
  expect(sight(a, b, 100, [[100, 0, 100]])).toBe("unknown");
  expect(sight(a, b, 0, [])).toBe("unknown");
  expect(sight(a, body(200, 0, 1.5), 100, [])).toBe("unknown");
  expect(separation(a, b, Infinity)).toBe(Infinity);
  expect(separation(a, body(199, 0), 100)).toBe(Infinity);
  expect(threatens(a, body(199, 0), 100, 10, 0)).toBe(false);
  expect(threatens(a, b, 100, 10, -5)).toBe(false);
  expect(stepFeet(true, -1, false)).toBe(Infinity);
  expect(stepFeet(true, 0.5, false)).toBe(Infinity);
});
