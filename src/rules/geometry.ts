import type { Point } from "./movement";

export type Body = { x: number; y: number; width: number; height: number };
export type Segment = readonly number[];

type Wall = readonly [Point, Point];
type Ray = "clear" | "hit" | "edge";

function isPoint(p: Point) {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

function readWalls(walls: readonly Segment[]): Wall[] | undefined {
  if (!Array.isArray(walls)) return;
  const result: Wall[] = [];
  for (const wall of walls) {
    if (!Array.isArray(wall) || wall.length !== 4) return;
    const [x1, y1, x2, y2] = wall;
    if (![x1, y1, x2, y2].every(Number.isFinite) || (x1 === x2 && y1 === y2)) return;
    result.push([{ x: x1, y: y1 }, { x: x2, y: y2 }]);
  }
  return result;
}

function orientation(a: Point, b: Point, p: Point) {
  const left = (b.x - a.x) * (p.y - a.y);
  const right = (b.y - a.y) * (p.x - a.x);
  const det = left - right;
  const error = 4 * Number.EPSILON * Math.abs(left) + 4 * Number.EPSILON * Math.abs(right);
  return Number.isFinite(det) && Math.abs(det) > error ? Math.sign(det) : 0;
}

function relation(a: Point, b: Point, [c, d]: Wall): Ray {
  if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
      Math.max(a.y, b.y) < Math.min(c.y, d.y) || Math.max(c.y, d.y) < Math.min(a.y, b.y)) return "clear";
  const abC = orientation(a, b, c), abD = orientation(a, b, d);
  const cdA = orientation(c, d, a), cdB = orientation(c, d, b);
  if (abC * abD > 0 || cdA * cdB > 0) return "clear";
  return abC * abD < 0 && cdA * cdB < 0 ? "hit" : "edge";
}

function trace(a: Point, b: Point, walls: readonly Wall[]): Ray {
  let result: Ray = "clear";
  for (const wall of walls) {
    const ray = relation(a, b, wall);
    if (ray === "hit") return ray;
    if (ray === "edge") result = ray;
  }
  return result;
}

/** Movement treats contact and invalid geometry as blocking. */
export function crossing(a: Point, b: Point, walls: readonly Segment[]): boolean {
  const segments = readWalls(walls);
  return !segments || !isPoint(a) || !isPoint(b) || trace(a, b, segments) !== "clear";
}

function bounds(body: Body, size: number) {
  if (!isPoint(body) || !Number.isFinite(size) || size <= 0 ||
      !Number.isSafeInteger(body.width) || body.width < 1 ||
      !Number.isSafeInteger(body.height) || body.height < 1) return;
  const right = body.x + body.width * size, bottom = body.y + body.height * size;
  if (Number.isFinite(right) && right > body.x && Number.isFinite(bottom) && bottom > body.y) {
    return { right, bottom };
  }
}

function samples(body: Body, size: number) {
  const box = bounds(body, size);
  if (!box) return;
  const inset = size * 1e-6;
  const x = body.x + inset, y = body.y + inset, right = box.right - inset, bottom = box.bottom - inset;
  if (!(body.x < x && x < right && right < box.right && body.y < y && y < bottom && bottom < box.bottom)) return;
  return {
    corners: [{ x, y }, { x: right, y }, { x, y: bottom }, { x: right, y: bottom }],
    center: { x: body.x + (body.width * size) / 2, y: body.y + (body.height * size) / 2 }
  };
}

export function sight(a: Body, b: Body, size: number, walls: readonly Segment[]): "clear" | "cover" | "blocked" | "unknown" {
  if (a.width>1 || a.height>1 || b.width>1 || b.height>1) {
    if (!bounds(a,size) || !bounds(b,size) || Math.max(a.width,a.height,b.width,b.height)>2) return "unknown";
    const cells=(t:Body)=>Array.from({length:t.width*t.height},(_,i)=>({
      x:t.x+(i%t.width)*size,y:t.y+Math.floor(i/t.width)*size,width:1,height:1
    }));
    const pairs=cells(a).flatMap(x=>cells(b).map(y=>sight(x,y,size,walls)));
    return pairs.includes("clear")?"clear":pairs.includes("cover")?"cover":pairs.includes("unknown")?"unknown":"blocked";
  }
  const from = samples(a, size), to = samples(b, size), segments = readWalls(walls);
  if (!from || !to || !segments) return "unknown";
  let anyClear = false, anyEdge = false, possibleClearOrigin = false;
  for (const start of from.corners) {
    const rays = to.corners.map(end => trace(start, end, segments));
    if (rays.every(ray => ray === "clear")) return "clear";
    if (!rays.includes("hit")) possibleClearOrigin = true;
    if (rays.includes("clear")) anyClear = true;
    if (rays.includes("edge")) anyEdge = true;
  }
  // Grazing rays matter only when they could change the result.
  if (anyClear) return "cover";
  if (possibleClearOrigin) return "unknown";
  const center = trace(from.center, to.center, segments);
  if (center === "clear") return "cover";
  return center === "hit" && !anyEdge ? "blocked" : "unknown";
}

function axisDistance(delta: number, size: number, before: number, after: number) {
  const cells = delta / size, offset = Math.round(cells);
  // Both bodies must share a lattice, but its origin need not be (0, 0).
  if (!Number.isSafeInteger(offset) || Math.abs(cells - offset) > 1e-8) return;
  return Math.max(0, offset - (before - 1), -offset - (after - 1));
}

function nearest(a: Body, b: Body, size: number) {
  if (!bounds(a, size) || !bounds(b, size)) return;
  const dx = axisDistance(b.x - a.x, size, a.width, b.width);
  const dy = axisDistance(b.y - a.y, size, a.height, b.height);
  if (dx !== undefined && dy !== undefined) return { dx, dy };
}

function gridFeet(dx: number, dy: number) {
  const feet = 5 * (Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2));
  return Number.isSafeInteger(feet) ? feet : Infinity;
}

/** Unsupported footprints or pixel grids have no usable distance. */
export function separation(a: Body, b: Body, size: number): number {
  const gap = nearest(a, b, size);
  return gap ? gridFeet(gap.dx, gap.dy) : Infinity;
}

export function threatens(a: Body, b: Body, size: number, reach: number, minimum: number): boolean {
  if (![5,10,15,20,30].includes(reach) || !Number.isFinite(minimum) || minimum < 0) return false;
  const gap = nearest(a, b, size);
  if (!gap) return false;
  const { dx, dy } = gap;
  // For 10-foot reach only, the second diagonal is treated as 10 feet.
  const feet = reach === 10 && dx === 2 && dy === 2 ? 10 : gridFeet(dx, dy);
  return feet >= minimum && feet <= reach;
}

export function stepFeet(diagonal: boolean, priorDiagonals: number, difficult: boolean): number {
  if (typeof diagonal !== "boolean" || typeof difficult !== "boolean" ||
      !Number.isSafeInteger(priorDiagonals) || priorDiagonals < 0) return Infinity;
  return (diagonal && priorDiagonals % 2 ? 10 : 5) * (difficult ? 2 : 1);
}
