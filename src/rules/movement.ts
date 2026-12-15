export interface Point { x: number; y: number }
export interface Route extends Point { dx: number; dy: number; cells: number }

export function isRoute(value: unknown): value is Route {
  if (!value || typeof value !== "object" || !("x" in value && "y" in value && "dx" in value &&
      "dy" in value && "cells" in value)) return false;
  const { x, y, dx, dy, cells } = value;
  return Number.isSafeInteger(x) && Number.isSafeInteger(y) &&
    typeof dx === "number" && typeof dy === "number" && typeof cells === "number" &&
    [-1, 0, 1].includes(dx) && [-1, 0, 1].includes(dy) && !!(dx || dy) &&
    Number.isInteger(cells) && cells >= 1 && cells <= 60;
}

export function distance(route: Route, priorDiagonals: number) {
  const extra = route.dx && route.dy ? Math.floor((route.cells + priorDiagonals % 2) / 2) : 0;
  return (route.cells + extra) * 5;
}

export function canTravel(kind: "walk" | "step", route: Route, speed: number | null, priorDiagonals: number) {
  if (!isRoute(route) || speed === null || !Number.isSafeInteger(speed)) return false;
  if (kind === "step") return route.cells === 1 && speed > 5;
  return speed >= distance(route, priorDiagonals);
}

// Departure, not arrival, creates the possible opportunity. Only handle ordinary adjacent reach.
export function leavingThreat(from: Point, other: Point, size: number) {
  return Math.max(Math.abs(from.x - other.x), Math.abs(from.y - other.y)) === size;
}
