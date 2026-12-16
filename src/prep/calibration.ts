import type { GridInput, GridResult } from "./model";

export const MIN_GRID_SIZE = 20;
export type Point = { x: number; y: number };
type Dimensions = Pick<GridInput, "width" | "height">;
type SceneGrid = Omit<GridInput, "name" | "src">;
export type Measurement = Point & { columns: number; rows: number; width: number; height: number };
export type GridDraft = Point & { size: number };

export function origin(width: number, height: number, padding: number, size: number, shiftX: number, shiftY: number): Point {
  // Foundry's multiplication by the reciprocal is significant at exact cell boundaries.
  return {
    x: Math.ceil((padding * width) * (1 / size)) * size - shiftX,
    y: Math.ceil((padding * height) * (1 / size)) * size - shiftY
  };
}

export function phase(value: number, size: number): number {
  const rest = value % size;
  return rest < 0 ? rest + size : rest || 0;
}

export function initialGrid(input: SceneGrid): GridDraft {
  const { width, height, size, shiftX, shiftY, padding } = input;
  if (![width, height, size, shiftX, shiftY].every(Number.isSafeInteger) || width < 1 || height < 1 ||
      size < MIN_GRID_SIZE || !(padding >= 0 && padding <= 0.5) ||
      !Object.values(origin(width, height, padding, size, shiftX, shiftY)).every(Number.isSafeInteger)) {
    throw new RangeError("Invalid scene grid");
  }
  return { x: phase(shiftX, size), y: phase(shiftY, size), size };
}

export function mapPoint(client: Point, rect: Dimensions & { left: number; top: number }, map: Dimensions): Point {
  return {
    x: Math.min(map.width, Math.max(0, (client.x - rect.left) * map.width / rect.width)),
    y: Math.min(map.height, Math.max(0, (client.y - rect.top) * map.height / rect.height))
  };
}

export function measure(a: Point, b: Point, columns: number, rows: number): Measurement | undefined {
  const width = Math.abs(b.x - a.x), height = Math.abs(b.y - a.y);
  if (![columns, rows].every(n => Number.isSafeInteger(n) && n > 0) ||
      ![width, height].every(n => Number.isFinite(n) && n > 0)) return;
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width, height, columns, rows };
}

export function measuredGrid(box: Measurement): GridDraft {
  return { x: box.x, y: box.y, size: (box.width / box.columns + box.height / box.rows) / 2 };
}

export function gridKey(key: string, shift: boolean): GridDraft | undefined {
  const step = shift ? 5 : 1;
  switch (key) {
    case "ArrowLeft": return { x: -step, y: 0, size: 0 };
    case "ArrowRight": return { x: step, y: 0, size: 0 };
    case "ArrowUp": return { x: 0, y: -step, size: 0 };
    case "ArrowDown": return { x: 0, y: step, size: 0 };
    case "+": case "=": return { x: 0, y: 0, size: 1 };
    case "-": case "−": return { x: 0, y: 0, size: -1 };
  }
}

function closestShift(line: number, reference: number, size: number): number {
  // Any congruent shift draws the same grid; choose the one that moves the scene origin least.
  const step = phase(phase(line, size) - phase(reference, size), size);
  return reference + (step > size / 2 ? step - size : step);
}

export function calibrate(input: SceneGrid, draft: GridDraft, scaleMap: boolean, translate: boolean) {
  if (!(draft.size > 0) || ![draft.x, draft.y, draft.size].every(Number.isFinite)) return;
  const size = Math.max(MIN_GRID_SIZE, Math.round(draft.size));
  const scale = scaleMap ? size / draft.size : 1;
  const width = Math.max(1, Math.round(input.width * scale));
  const height = Math.max(1, Math.round(input.height * scale));
  if (![width, height, size].every(n=>Number.isSafeInteger(n) && n<=65536)) return;
  const prior = origin(input.width, input.height, input.padding, input.size, input.shiftX, input.shiftY);
  const pad = origin(width, height, input.padding, size, 0, 0);
  const scaleX = width / input.width, scaleY = height / input.height;
  const lineX = draft.x * scaleX, lineY = draft.y * scaleY;
  const roundedX = Math.round(lineX), roundedY = Math.round(lineY);
  const referenceX = pad.x - prior.x, referenceY = pad.y - prior.y;
  if (![roundedX, roundedY, referenceX, referenceY].every(Number.isSafeInteger)) return;
  const shiftX = closestShift(roundedX, referenceX, size);
  const shiftY = closestShift(roundedY, referenceY, size);
  const next = origin(width, height, input.padding, size, shiftX, shiftY);
  const delta = { x: next.x - prior.x, y: next.y - prior.y };
  if (![shiftX, shiftY, next.x, next.y, delta.x, delta.y].every(Number.isSafeInteger)) return;
  const result: GridResult = { width, height, size, shiftX, shiftY, translate };
  return {
    result, delta, scaleX, scaleY,
    snap: { x: roundedX - lineX, y: roundedY - lineY },
    spacingError: { x: size - draft.size * scaleX, y: size - draft.size * scaleY }
  };
}
