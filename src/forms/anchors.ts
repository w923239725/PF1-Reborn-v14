import { clearPlacement, levelOf, square } from "../lab/space";
import { crossing } from "../rules/geometry";
import type { Point } from "./contract";

export const sameCell = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const expandsAnchor = (t: LabToken, width: number) => t.width === 1 && t.height === 1 && width > 1;
export const viewToken = (t: LabToken) => !t.hidden && t.object?.isVisible === true && !t.actor?.system.secret;

export function freeFootprint(origin: LabToken, p: Point, width: number, height: number, all: boolean, ignore?: LabToken) {
  const scene = origin.parent, size = scene.grid.size, rect = scene.dimensions.sceneRect;
  const right = p.x + width * size, bottom = p.y + height * size;
  if (!square(scene) || !levelOf(origin) || !Number.isSafeInteger(size) ||
      ![p.x, p.y, right, bottom].every(Number.isFinite) || p.x % size || p.y % size ||
      !(width > 0 && height > 0) || !rect.contains(p.x, p.y) || !rect.contains(right - 1, bottom - 1)) return false;
  for (const other of scene.tokens) {
    if (other === ignore || other.level !== origin.level || other.elevation !== origin.elevation ||
        !all && !viewToken(other)) continue;
    if (other.x < right && other.x + other.width * size > p.x &&
        other.y < bottom && other.y + other.height * size > p.y) return false;
  }
  return true;
}

// Check the whole interior: a short segment inside a square can miss every center ray.
function clearInterior(t: LabToken, p: Point, width: number, height: number) {
  const level = levelOf(t), { grid: { size }, walls } = t.parent;
  if (!level || !walls?.[Symbol.iterator]) return false;
  const x = p.x + 1e-5, y = p.y + 1e-5, right = p.x + width * size - 1e-5, bottom = p.y + height * size - 1e-5;
  const corners = [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }];
  const inside = (a: number, b: number) => a >= x && a <= right && b >= y && b <= bottom;
  for (const wall of walls) {
    if (wall.levels?.size && !wall.levels.has(level) || wall.door && wall.ds === 1 || !wall.move && !wall.sight) continue;
    const [ax, ay, bx, by] = wall.c;
    if (inside(ax, ay) || inside(bx, by) ||
        corners.some((a, i) => crossing(a, corners[(i + 1) % 4], [wall.c]))) return false;
  }
  return true;
}

export function formLanding(t: LabToken, p: Point, width: number, height: number, all: boolean) {
  return freeFootprint(t, p, width, height, all, t) && clearInterior(t, p, width, height);
}

export function summonLanding(t: LabToken, p: Point, width: number, all: boolean, ignore?: LabToken) {
  return freeFootprint(t, p, width, width, all, ignore) && clearPlacement(t, p, width);
}

export function anchorCandidates(t: LabToken, width: number, all: boolean): Point[] {
  if (!expandsAnchor(t, width) || !Number.isSafeInteger(width) || width > 6) return [];
  const size = t.parent.grid.size, cells: Point[] = [];
  for (let north = width - 1; north >= 0; north--) for (let west = width - 1; west >= 0; west--) {
    const p = { x: t.x - west * size, y: t.y - north * size };
    if (formLanding(t, p, width, width, all)) cells.push(p);
  }
  return cells;
}

export function anchorDirection(origin: Point, p: Point, width: number, size: number, zh: boolean) {
  const west = p.x < origin.x, north = p.y < origin.y;
  const east = p.x + (width - 1) * size > origin.x, south = p.y + (width - 1) * size > origin.y;
  return [north && (zh ? "北" : "north"), south && (zh ? "南" : "south"),
    west && (zh ? "西" : "west"), east && (zh ? "东" : "east")].filter(Boolean).join(zh ? "／" : " / ");
}
