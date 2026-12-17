import { separation } from "../rules/geometry";
import { castingFootprint } from "../lab/space";
import { applyAppearance } from "../sdk/skin";
import { anchorCandidates, anchorDirection, formLanding, sameCell, viewToken } from "./anchors";
import type { Point } from "./contract";

interface Graphics {
  eventMode: "none";
  interactiveChildren: boolean;
  destroyed?: boolean;
  parent?: { removeChild(child: Graphics): unknown } | null;
  rect?(x: number, y: number, w: number, h: number): Graphics;
  fill?(style: { color: number; alpha: number }): unknown;
  beginFill?(color: number, alpha: number): unknown;
  drawRect?(x: number, y: number, w: number, h: number): unknown;
  endFill?(): unknown;
  destroy(): void;
}

interface PlacementCanvas {
  ready: boolean;
  scene?: LabScene;
  level?: { id: string } | null;
  interface?: { addChild(child: Graphics): unknown };
  canvasCoordinatesFromClient?(point: Point): Point;
  animatePan?(position: Point & { duration: number }): Promise<unknown> | unknown;
  stage?: { toLocal(point: Point): Point };
  app?: {
    canvas?: HTMLCanvasElement;
    view?: HTMLCanvasElement;
    renderer?: { events?: { mapPositionToPoint(point: Point, x: number, y: number): void } };
  };
}

declare const canvas: PlacementCanvas | undefined;
declare const PIXI: { Graphics?: new () => Graphics } | undefined;
const stylesheet = "systems/pf1-reborn/forms.css";
const pickingClass = "pf1-reborn-placement-active";
let picking = false;

export async function locateSummon(t: LabToken) {
  return !!t.actor?.isOwner && viewToken(t) && panToToken(t);
}
export async function panToToken(t: LabToken) {
  const board = typeof canvas === "undefined" ? undefined : canvas;
  if (!board?.ready || board.scene !== t.parent || !board.animatePan || t.hidden || !t.object?.isVisible ||
      board.level?.id && board.level.id !== t.level || t.parent.tokens.get(t.id) !== t) return false;
  const size = t.parent.grid.size, x = t.x + t.width * size / 2, y = t.y + t.height * size / 2;
  if (![x, y].every(Number.isFinite)) return false;
  await board.animatePan({ x, y, duration: 250 });
  return true;
}

type PickOptions = {
  candidates?: readonly Point[];
  cancel?: string;
  stopped?: (reason: "unavailable" | "empty") => void;
};

type AnchorPick = {state:"chosen";cell:Point;direction?:string} | {state:"cancelled"|"unavailable"|"empty"};
export async function pickFormAnchor(t: LabToken, width: number, hint: string): Promise<AnchorPick> {
  const { x, y } = t, size = t.parent.grid.size, all = game.user.isGM;
  const candidates = anchorCandidates(t, width, all);
  if (!candidates.length) return { state: "empty" as const };
  if (candidates.length === 1) return { state: "chosen" as const, cell: candidates[0],
    direction: anchorDirection({ x, y }, candidates[0], width, size, /^(cn|zh)([-_]|$)/i.test(game.i18n.lang)) };
  const stop: { state: "cancelled" | "unavailable" | "empty" } = { state: "cancelled" };
  const cell = await pickCell(t, 0, width, p => formLanding(t, p, width, width, all), hint,
    { candidates, stopped: reason => { stop.state = reason; } });
  return cell ? { state: "chosen", cell } : stop;
}

export async function pickCell(
  origin: LabToken, range: number, width: number, legal: (p: Point) => boolean, hint: string, options?: PickOptions
): Promise<Point | undefined> {
  const unavailable = () => { options?.stopped?.("unavailable"); return undefined; };
  if (picking || typeof document === "undefined" || typeof canvas === "undefined" || typeof PIXI === "undefined") return unavailable();
  const board = canvas, scene = origin.parent, layer = board?.interface, GraphicsClass = PIXI?.Graphics;
  const view = board?.app?.canvas ?? board?.app?.view ?? document.querySelector<HTMLCanvasElement>("#board");
  if (!board?.ready || board.scene !== scene || !layer || !GraphicsClass || !view ||
      !origin.object?.isVisible || origin.hidden && !game.user?.isGM ||
      board.level?.id && origin.level && board.level.id !== origin.level) return unavailable();
  const nativeProject = board.canvasCoordinatesFromClient?.bind(board);
  const stage = board.stage, events = board.app?.renderer?.events;
  if (!nativeProject && (!stage || !events)) return unavailable();
  const doc = view.ownerDocument, win = doc.defaultView;
  const { type, size, distance, units } = scene.grid;
  const { sceneX, sceneY, sceneRect } = scene.dimensions;
  const level = board.level?.id;
  const footprint = width * size;
  const sceneRight = sceneX + scene.width, sceneBottom = sceneY + scene.height;
  const from = castingFootprint(origin);
  if (!from || !win || type !== CONST.GRID_TYPES.SQUARE || distance !== 5 || units && !/^(?:ft\.?|feet|foot|英尺)$/i.test(units.trim()) ||
      !Number.isSafeInteger(size) || size < 1 || !Number.isSafeInteger(width) || width < 1 ||
      !Number.isFinite(range) || range < 0 || ![from.x, from.y, sceneX, sceneY, sceneRight, sceneBottom, footprint].every(Number.isSafeInteger))
    return unavailable();
  const rows = new Map<number, Set<number>>();
  const gx = from.x / size, gy = from.y / size, span = Math.floor(range / 5);
  const lowerX = Math.max(Math.ceil(sceneX / size), gx - (width - 1) - span);
  const upperX = Math.min(Math.floor((sceneRight - footprint) / size), gx + from.width - 1 + span);
  const lowerY = Math.max(Math.ceil(sceneY / size), gy - (width - 1) - span);
  const upperY = Math.min(Math.floor((sceneBottom - footprint) / size), gy + from.height - 1 + span);
  const subscriptions: [name: string, id: number][] = [];
  const hooks = Hooks as unknown as {
    on(name: "canvasTearDown" | "canvasReady", callback: () => void): number;
    off(name: string, id: number): void;
  };
  const lifetime = new AbortController();
  let graphic: Graphics | undefined, prompt: HTMLElement | undefined;
  let cursor = false;
  picking = true;
  try {
    for (let row = lowerY; row <= upperY; row++) {
      const columns = new Set<number>();
      for (let col = lowerX; col <= upperX; col++) {
        const point = { x: col * size, y: row * size };
        if ((!options?.candidates || options.candidates.some(candidate => sameCell(point, candidate))) &&
            separation(from, { ...point, width, height: width }, size) <= range &&
            sceneRect.contains(point.x, point.y) &&
            sceneRect.contains(point.x + footprint - 1, point.y + footprint - 1) && legal(point)) columns.add(col);
      }
      if (columns.size) rows.set(row, columns);
    }
    if (!rows.size) { options?.stopped?.("empty"); return; }
    graphic = new GraphicsClass();
    graphic.eventMode = "none";
    graphic.interactiveChildren = false;
    const color = options?.candidates ? 0xfbe48b : 0x76e5c4, alpha = .36;
    const modern = typeof graphic.rect === "function" && typeof graphic.fill === "function";
    if (!modern && (!graphic.beginFill || !graphic.drawRect || !graphic.endFill)) return unavailable();
    const gap = Math.min(2, size / 8), side = size - 2 * gap;
    if (!modern) graphic.beginFill!(color, alpha);
    for (const [row, columns] of rows) for (const col of columns) {
      const x = col * size + gap, y = row * size + gap;
      if (modern) graphic.rect!(x, y, side, side);
      else graphic.drawRect!(x, y, side, side);
    }
    if (modern) graphic.fill!({ color, alpha });
    else graphic.endFill!();
    layer.addChild(graphic);

    if (!doc.head.querySelector(`link[href="${stylesheet}"]`)) {
      const link = doc.createElement("link");
      link.rel = "stylesheet";
      link.href = stylesheet;
      doc.head.append(link);
    }
    const zh = /^(cn|zh)([-_]|$)/i.test(game.i18n.lang);
    prompt = doc.createElement("div");
    prompt.className = "pf1-reborn-placement";
    prompt.dataset.formsPlacement = "";
    const message = doc.createElement("div");
    message.setAttribute("role", "status");
    const caption = doc.createElement("p");
    caption.dataset.formsPlacementHint = "";
    caption.textContent = hint;
    const status = doc.createElement("p");
    status.dataset.formsPlacementStatus = "";
    status.textContent = options?.candidates
      ? (zh ? "点击高亮的左上角选择占格；按 Esc 或右键取消。" : "Choose the highlighted top-left square; Esc or right-click cancels.")
      : (zh ? "点击高亮格放置；按 Esc 或右键可停止。" : "Click a highlighted square to place; Esc or right-click stops.");
    message.append(caption, status);
    const cancel = doc.createElement("button");
    cancel.type = "button";
    cancel.dataset.formsPlacementCancel = "";
    cancel.textContent = options?.cancel ?? (zh ? "取消" : "Cancel");
    prompt.append(message, cancel);
    applyAppearance(prompt);
    doc.body.append(prompt);
    if (!view.classList.contains(pickingClass)) {
      view.classList.add(pickingClass);
      cursor = true;
    }

    let resolve!: (point?: Point) => void;
    const result = new Promise<Point | undefined>(done => { resolve = done; });
    const finish = (point?: Point) => {
      if (lifetime.signal.aborted) return;
      lifetime.abort();
      resolve(point);
    };
    const listener = { capture: true, signal: lifetime.signal };
    const onBoard = (event: Event) => event.composedPath().includes(view);
    const stop = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const invalid = () => { status.textContent = zh ? "该格不能放置，请选择高亮格。" : "That square cannot be used. Choose a highlighted square."; };
    const sameView = () => canvas === board && board.ready && board.scene === scene && board.level?.id === level;
    let start: PointerEvent | undefined, clicked = false;
    win.addEventListener("pointerdown", event => {
      if (!onBoard(event)) return;
      stop(event);
      clicked = false;
      start = event.button === 0 && event.isPrimary ? event : undefined;
    }, listener);
    win.addEventListener("pointerup", event => {
      const over = onBoard(event), initial = start;
      if (over || initial?.pointerId === event.pointerId) stop(event);
      if (!initial || initial.pointerId !== event.pointerId) return;
      clicked = over && event.button === 0 && Math.hypot(event.clientX - initial.clientX, event.clientY - initial.clientY) <= 6;
      start = undefined;
    }, listener);
    win.addEventListener("pointercancel", event => {
      if (!onBoard(event) && start?.pointerId !== event.pointerId) return;
      stop(event);
      start = undefined;
      clicked = false;
    }, listener);
    for (const name of ["mousedown", "mouseup", "dblclick"] as const) {
      win.addEventListener(name, event => { if (onBoard(event)) stop(event); }, listener);
    }
    win.addEventListener("click", event => {
      if (!onBoard(event)) { clicked = false; return; }
      stop(event);
      if (!clicked || event.button !== 0) return;
      clicked = false;
      if (!sameView()) { finish(); return; }
      try {
        let world: Point;
        if (nativeProject) world = nativeProject({ x: event.clientX, y: event.clientY });
        else {
          const position = { x: 0, y: 0 };
          events!.mapPositionToPoint(position, event.clientX, event.clientY);
          world = stage!.toLocal(position);
        }
        const col = Math.floor(world.x / size), row = Math.floor(world.y / size);
        const point = { x: col * size, y: row * size };
        if (rows.get(row)?.has(col) && legal(point)) finish(point);
        else invalid();
      } catch (error) { console.warn("PF1 Reborn | Invalid canvas projection",error);finish(); }
    }, listener);
    for (const name of ["contextmenu", "auxclick"] as const) {
      win.addEventListener(name, event => {
        if (!onBoard(event)) return;
        stop(event);
        if (name === "contextmenu" || event.button === 2) finish();
      }, listener);
    }
    win.addEventListener("keydown", event => {
      if (event.key === "Escape") { stop(event); finish(); }
      else if (/^(?:Arrow|Key[WASD]$|Numpad[1-9]$)/.test(event.code) &&
               !(event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]"))) stop(event);
    }, listener);
    cancel.addEventListener("click", () => finish(), { signal: lifetime.signal });
    for (const name of ["canvasTearDown", "canvasReady"] as const)
      subscriptions.push([name, hooks.on(name, () => finish())]);
    return await result;
  } catch (error) { console.warn("PF1 Reborn | Placement unavailable",error);throw error; }
  finally {
    lifetime.abort();
    for (const [name, id] of subscriptions) {
      try { hooks.off(name, id); }
      catch { /* Foundry may already have removed the hook. */ }
    }
    if (cursor) view.classList.remove(pickingClass);
    prompt?.remove();
    try {
      if (graphic && !graphic.destroyed) {
        try { graphic.parent?.removeChild(graphic); }
        finally { if (!graphic.destroyed) graphic.destroy(); }
      }
    } catch { /* Foundry may already have disposed of the layer. */ }
    picking = false;
  }
}
