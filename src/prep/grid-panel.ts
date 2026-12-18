import {
  calibrate, gridKey, initialGrid, mapPoint, measure, measuredGrid, MIN_GRID_SIZE, phase,
  type GridDraft, type Measurement, type Point
} from "./calibration";
import type { GridInput, GridResult } from "./model";
import { paintPanel } from "../ux/tool-panel";

type NativeDialog = foundry.applications.api.DialogV2;
type Text = (en: string, zh: string) => string;
export type GridSession = {draft:GridDraft;scaleMap:boolean;translate:boolean};
type Finish = (result?: GridResult) => void;

export async function gridPanel(input: GridInput, guard: () => void, session?:GridSession): Promise<GridResult | undefined> {
  let dialog: NativeDialog | undefined;
  const lifetime = new AbortController();
  try {
    guard();
    input = { ...input };
    const draft = session ? {...session.draft} : initialGrid(input);
    const zh = /^(cn|zh)([-_]|$)/i.test(game.i18n.lang);
    const text: Text = (en, cn) => zh ? cn : en;
    const native = dialog = new foundry.applications.api.DialogV2({
      classes: ["pf1-reborn-grid-window"], modal: true,
      window: {
        title: text("Square grid calibration", "方形网格校准"),
        resizable: true, contentClasses: ["pf1-reborn-grid-content"]
      },
      position: { width: 740 },
      content: '<div class="pf1-reborn-grid" data-prep-grid data-pf1-panel="grid"></div>',
      buttons: [
        { action: "grid-cancel", label: text("Cancel", "取消"), type: "button" },
        { action: "grid-apply", label: text("Apply", "应用"), type: "button", disabled: true }
      ]
    });
    let resolve!: Finish;
    const completed = new Promise<GridResult | undefined>(done => { resolve = done; });
    let closing = false;
    native.addEventListener("close", () => {
      lifetime.abort();
      if (!closing) {
        closing = true;
        resolve();
      }
    }, { once: true });
    const finish: Finish = result => {
      if (closing) return;
      closing = true;
      lifetime.abort();
      void native.close({ animate: false }).then(() => resolve(result), error=>{
        console.warn("PF1 Reborn | Grid close",error);
        resolve();
      });
    };
    await native.render({ force: true });
    if (!closing) mount(native, input, draft, text, guard, finish, lifetime.signal,session);
    return await completed;
  } catch (error) {
    console.warn("PF1 Reborn | Grid calibration",error);
    await dialog?.close({ animate: false }).catch(e=>console.warn("PF1 Reborn | Grid close",e));
    return undefined;
  } finally {
    lifetime.abort();
  }
}

function mount(
  native: NativeDialog, input: GridInput, draft: GridDraft, text: Text, guard: () => void, finish: Finish, signal: AbortSignal,
  session?:GridSession
) {
  const { element } = native;
  const root = element.querySelector<HTMLElement>("[data-prep-grid]")!;
  paintPanel(root);
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  root.innerHTML = `
    <h2 class="pf1-reborn-grid-name" data-grid-name></h2>
    <div class="pf1-reborn-grid-controls">
      <label>${text("Measurement box", "测量框")}
        <select data-grid-preset>
          <option value="3x3">3 × 3</option><option value="5x5">5 × 5</option>
          <option value="custom">${text("Custom N × M", "自定义 N × M")}</option>
        </select>
      </label>
      <div class="pf1-reborn-grid-controls" data-grid-custom hidden>
        <label>${text("Columns", "列数")} <input type="number" min="1" step="1" value="3" data-grid-columns></label>
        <label>${text("Rows", "行数")} <input type="number" min="1" step="1" value="3" data-grid-rows></label>
      </div>
    </div>
    <p class="pf1-reborn-grid-hint" data-grid-help>${text(
      "Drag from one grid intersection to the opposite corner. On the preview, use arrows (1 px), Shift + arrows (5 px), and +/− (1 px spacing). Press Space or Enter to start or finish a keyboard box.",
      "从一个网格交点拖到对角交点。聚焦预览后，方向键微调 1 px，Shift + 方向键微调 5 px，+/− 调整格距 1 px。空格或回车开始、结束键盘框选。"
    )}</p>
    <div class="pf1-reborn-grid-stage" data-grid-stage>
      <canvas class="pf1-reborn-grid-canvas" tabindex="0" data-grid-canvas aria-label="${text(
        "Map and proposed square grid preview", "底图和拟应用方形网格预览"
      )}"></canvas>
    </div>
    <p class="pf1-reborn-grid-hint" data-grid-source></p>
    <div class="pf1-reborn-grid-metrics" aria-live="polite" aria-atomic="true">
      <p data-grid-measure></p><p data-grid-error></p><p data-grid-result></p><p data-grid-delta></p>
    </div>
    <p class="pf1-reborn-grid-status" role="status" data-grid-status></p>
    <label class="pf1-reborn-grid-check"><input type="checkbox" data-grid-scale>
      <span>${text("Scale map dimensions to remove cumulative spacing rounding error", "缩放底图画幅消累计误差")}
        <small>${text(
          "Uniform scale to the nearest allowed integer spacing; the source image is unchanged. Whole-pixel dimensions and differing X/Y measurements may leave residual error.",
          "以同一比例缩放到最接近的合法整数格距，不改源图。画幅取整和横纵测量不一致仍可能留下误差。"
        )}</small>
      </span>
    </label>
    <label class="pf1-reborn-grid-check"><input type="checkbox" data-grid-translate>
      <span>${text("Also translate existing walls, lights, and tokens", "同步平移现有墙、灯和棋子")}
        <small>${text(
          "Only move them by the change in the map origin. Existing objects are never scaled.",
          "只按底图原点的位移同步平移，不会缩放已有物件。"
        )}</small>
      </span>
    </label>
  `;
  root.querySelector("[data-grid-name]")!.textContent = input.name;

  const get = <E extends HTMLElement>(name: string) => root.querySelector<E>(`[data-grid-${name}]`)!;
  const preset = get<HTMLSelectElement>("preset"), custom = get("custom");
  const columns = get<HTMLInputElement>("columns"), rows = get<HTMLInputElement>("rows");
  const scale = get<HTMLInputElement>("scale"), translate = get<HTMLInputElement>("translate");
  scale.checked=session?.scaleMap??false;
  translate.checked=session?.translate??false;
  const stage = get("stage"), canvas = get<HTMLCanvasElement>("canvas"), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  get("help").id = `${element.id}-grid-help`;
  canvas.setAttribute("aria-describedby", get("help").id);
  const apply = element.querySelector<HTMLButtonElement>('[data-action="grid-apply"]')!;
  const cancel = element.querySelector<HTMLButtonElement>('[data-action="grid-cancel"]')!;
  apply.dataset.gridApply = "";
  cancel.dataset.gridCancel = "";
  const source = get("source"), status = get("status");
  const metric = get("measure"), error = get("error"), result = get("result"), delta = get("delta");
  let selected: Measurement | undefined;
  let box: { start: Point; end: Point; pointer?: number } | undefined;
  let notice = "";
  let image: HTMLImageElement | undefined;
  let frame = 0;
  let timer = 0;

  const counts = (): [number, number] => preset.value === "custom" ? [columns.valueAsNumber, rows.valueAsNumber]
    : preset.value === "5x5" ? [5, 5] : [3, 3];
  const validCounts = () => counts().every(n => Number.isSafeInteger(n) && n > 0);
  const clampPoint = (p: Point): Point => ({
    x: Math.min(input.width, Math.max(0, p.x)), y: Math.min(input.height, Math.max(0, p.y))
  });
  const set = (node: HTMLElement, value: string) => {
    if (node.textContent !== value) node.textContent = value;
  };
  const sync = () => {
    const dragging = box && measure(box.start, box.end, ...counts());
    const observed = dragging ?? selected;
    const working = dragging ? measuredGrid(dragging) : draft;
    const proposal = calibrate(input, working, scale.checked, translate.checked);
    apply.disabled = !!box || !validCounts() || !proposal;
    const decimal = (n: number) => n.toFixed(3);
    const { x, y, size } = working;
    set(metric, `${text("Map intersection", "底图交点")} ${decimal(x)}, ${decimal(y)} px · ` +
      (observed ? `${observed.columns} × ${observed.rows} · X ${decimal(observed.width / observed.columns)} / ` +
        `Y ${decimal(observed.height / observed.rows)} px · ` : "") +
      `${text("Working spacing", "当前格距")} ${decimal(size)} px`);
    set(status, !validCounts() ? text("Enter positive whole numbers for columns and rows.", "行数与列数必须为正整数。")
      : !proposal ? text("These dimensions are outside the supported range.", "画幅超出支持范围。")
      : box ? (box.pointer === undefined ? text("Keyboard box active.", "正在键盘框选。") : "")
      : notice || (size < MIN_GRID_SIZE
        ? text("Foundry requires at least 20 px per cell.", "Foundry 要求每格至少 20 px。") : ""));
    if (proposal) {
      const p = proposal;
      const step = (n: number) => `${n < 0 ? "−" : "+"}${decimal(Math.abs(n))}`;
      const drift = observed && {
        x: observed.columns * p.result.size - observed.width * p.scaleX,
        y: observed.rows * p.result.size - observed.height * p.scaleY
      };
      set(error, `${text("Rounding (X/Y): anchor", "取整（横/纵）：交点")} ${step(p.snap.x)} / ${step(p.snap.y)} px · ` +
        `${text("per cell", "每格")} ${step(p.spacingError.x)} / ${step(p.spacingError.y)} px` +
        (drift ? ` · ${text("box span error", "框宽高误差")} ${step(drift.x)} / ${step(drift.y)} px` : ""));
      const { width, height, size, shiftX, shiftY } = p.result;
      set(result, `${text("Proposed", "拟应用")} ${size} px · ${width} × ${height} px · ` +
        `${text("Native shift", "原生偏移")} ${shiftX}, ${shiftY} px`);
      set(delta, `${text("Map origin change", "底图原点位移")} ΔX ${p.delta.x}, ΔY ${p.delta.y} px`);
    } else {
      for (const node of [error, result, delta]) set(node, "");
    }
    paint(canvas, ctx, stage, input, image, proposal?.result, box ?? (selected && {
      start: selected, end: { x: selected.x + selected.width, y: selected.y + selected.height }
    }));
  };
  const refresh = () => {
    if (frame || signal.aborted) return;
    const draw = () => {
      win.clearTimeout(timer);
      win.cancelAnimationFrame(frame);
      frame = 0;
      if (signal.aborted) return;
      try { sync(); } catch (error) { console.warn("PF1 Reborn | Grid preview",error);finish(); }
    };
    frame = win.requestAnimationFrame(draw);
    timer = win.setTimeout(draw,100);
  };
  const interact = <E extends Event>(run: (event: E) => void) => (event: E) => {
    if (signal.aborted) return;
    try { guard(); run(event); } catch { finish(); }
  };
  const pointAt = (event: PointerEvent) => mapPoint(
    { x: event.clientX, y: event.clientY }, canvas.getBoundingClientRect(), input
  );
  const commitBox = () => {
    if (!box) return;
    const next = measure(box.start, box.end, ...counts());
    box = undefined;
    if (next) {
      selected = next;
      draft = measuredGrid(next);
      notice = "";
    } else {
      notice = text("Choose a box with nonzero width and height.", "请框选宽高均大于零的区域。");
    }
    refresh();
  };
  const setCounts = interact(() => {
    custom.hidden = preset.value !== "custom";
    if (selected && validCounts()) {
      const [columns, rows] = counts();
      if (columns !== selected.columns || rows !== selected.rows) {
        selected = { ...selected, columns, rows };
        draft = measuredGrid(selected);
      }
    }
    notice = "";
    refresh();
  });
  preset.addEventListener("change", setCounts, { signal });
  columns.addEventListener("input", setCounts, { signal });
  rows.addEventListener("input", setCounts, { signal });
  scale.addEventListener("change", interact(refresh), { signal });
  translate.addEventListener("change", interact(refresh), { signal });
  canvas.addEventListener("pointerdown", interact(event => {
    if (event.button !== 0 || box?.pointer !== undefined || !validCounts()) return;
    const point = pointAt(event);
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    box = { start: point, end: point, pointer: event.pointerId };
    event.preventDefault();
    refresh();
  }), { signal });
  const movePointer = interact((event: PointerEvent) => {
    if (box) box.end = pointAt(event);
    refresh();
  });
  canvas.addEventListener("pointermove", event => {
    if (box?.pointer === event.pointerId) movePointer(event);
  }, { signal });
  canvas.addEventListener("pointerup", interact(event => {
    if (!box || box.pointer !== event.pointerId) return;
    box.end = pointAt(event);
    commitBox();
  }), { signal });
  const discardPointer = (event: PointerEvent) => {
    if (box?.pointer !== event.pointerId) return;
    box = undefined;
    refresh();
  };
  canvas.addEventListener("pointercancel", discardPointer, { signal });
  canvas.addEventListener("lostpointercapture", discardPointer, { signal });
  canvas.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = gridKey(event.key, event.shiftKey);
    const beginOrEnd = event.key === " " || event.key === "Enter";
    if (!key && !beginOrEnd) return;
    event.preventDefault();
    event.stopPropagation();
    if (box?.pointer !== undefined || !validCounts()) return;
    interact(() => {
      if (beginOrEnd) {
        if (event.repeat) return;
        if (box) commitBox();
        else {
          const start = clampPoint(draft);
          box = { start, end: start };
        }
      } else if (key) {
        if (box) box.end = clampPoint({ x: box.end.x + key.x, y: box.end.y + key.y });
        else {
          const size = key.size < 0 ? Math.max(Math.min(draft.size, MIN_GRID_SIZE), draft.size - 1)
            : draft.size + key.size;
          draft = { x: draft.x + key.x, y: draft.y + key.y, size };
          notice = "";
        }
      }
      refresh();
    })(event);
  }, { signal });
  root.closest("form")?.addEventListener("submit", event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal });
  apply.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    interact(() => {
      if (!box && validCounts()) {
        const current = calibrate(input, draft, scale.checked, translate.checked);
        if (current) {
          if (session) Object.assign(session,{draft:{...draft},scaleMap:scale.checked,translate:translate.checked});
          finish(current.result);
        }
      }
    })(event);
  }, { signal });
  cancel.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    finish();
  }, { signal });
  element.addEventListener("click", event => {
    if (event.button === 0 && (event.target as Element).closest('[data-action="close"]')) {
      event.preventDefault();
      event.stopPropagation();
      finish();
    }
  }, { capture: true, signal });
  element.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finish();
  }, { capture: true, signal });
  element.addEventListener("cancel", event => {
    event.preventDefault();
    finish();
  }, { signal });

  const observer = new ResizeObserver(refresh);
  const appearance = new MutationObserver(refresh);
  appearance.observe(root, { attributes: true, attributeFilter: ["data-pf1-theme", "style"] });
  signal.addEventListener("abort", () => {
    observer.disconnect();
    appearance.disconnect();
    win.cancelAnimationFrame(frame);
    win.clearTimeout(timer);
  }, { once: true });
  observer.observe(stage);
  // Recenter now that the placeholder has its real content dimensions.
  native.setPosition({ left: null, top: null });
  sync();
  canvas.focus({ preventScroll: true });
  set(source, text("Blank preview", "空底预览"));
  if (input.src) {
    void loadImage(input.src, doc, signal).then(loaded => {
      if (signal.aborted) return;
      image = loaded;
      if (image) set(source, text("Input image preview", "输入底图预览"));
      else set(source, text("Image unavailable or not local; showing a blank preview.", "底图不可用或非本地来源，显示空底预览。"));
      refresh();
    }).catch(() => { if (!signal.aborted) finish(); });
  }
}

function paint(
  canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, stage: HTMLElement, input: GridInput,
  image?: HTMLImageElement, result?: GridResult, box?: { start: Point; end: Point }
) {
  const fit = Math.min(stage.clientWidth / input.width, stage.clientHeight / input.height);
  if (fit <= 0) return;
  const width = Math.max(1, input.width * fit), height = Math.max(1, input.height * fit);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const drawn = canvas.getBoundingClientRect();
  if (!drawn.width || !drawn.height) return;
  const dpr = Math.min(2, canvas.ownerDocument.defaultView?.devicePixelRatio || 1);
  const pixelsX = Math.max(1, Math.round(drawn.width * dpr)), pixelsY = Math.max(1, Math.round(drawn.height * dpr));
  if (canvas.width !== pixelsX) canvas.width = pixelsX;
  if (canvas.height !== pixelsY) canvas.height = pixelsY;
  ctx.setTransform(pixelsX / drawn.width, 0, 0, pixelsY / drawn.height, 0, 0);
  ctx.clearRect(0, 0, drawn.width, drawn.height);
  if (image) ctx.drawImage(image, 0, 0, drawn.width, drawn.height);
  const theme = canvas.ownerDocument.defaultView!.getComputedStyle(canvas);
  const outline = theme.getPropertyValue("--pf1-theme-background").trim();
  const line = theme.getPropertyValue("--pf1-theme-accent").trim();
  const handle = theme.getPropertyValue("--pf1-theme-focus").trim();
  if (result) {
    const axis = (offset: number, span: number, length: number, draw: (at: number) => void) => {
      const unit = length / span, pitch = result.size * unit;
      const initial = phase(offset, result.size) * unit;
      // Suppress intermediate lines when they are closer than a few screen pixels.
      const step = pitch * Math.max(1, Math.ceil(4 / pitch));
      for (let at = initial; at <= length; at += step) draw(at);
    };
    ctx.beginPath();
    axis(result.shiftX, result.width, drawn.width, x => { ctx.moveTo(x, 0); ctx.lineTo(x, drawn.height); });
    axis(result.shiftY, result.height, drawn.height, y => { ctx.moveTo(0, y); ctx.lineTo(drawn.width, y); });
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (box) {
    const sx = drawn.width / input.width, sy = drawn.height / input.height;
    const left = Math.min(box.start.x, box.end.x) * sx, top = Math.min(box.start.y, box.end.y) * sy;
    const w = Math.abs(box.end.x - box.start.x) * sx, h = Math.abs(box.end.y - box.start.y) * sy;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.strokeRect(left, top, w, h);
    ctx.setLineDash([5, 3]);
    ctx.strokeStyle = handle;
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, w, h);
    ctx.setLineDash([]);
    ctx.fillStyle = handle;
    ctx.fillRect(box.end.x * sx - 2, box.end.y * sy - 2, 4, 4);
  }
}

export async function loadImage(src: string, doc: Document, signal: AbortSignal): Promise<HTMLImageElement | undefined> {
  let temporary: string | undefined;
  try {
    const url = new URL(src, doc.baseURI);
    if (url.origin !== doc.location.origin || !["http:", "https:", "blob:"].includes(url.protocol) ||
      url.username || url.password) return;
    if (url.protocol !== "blob:") {
      const response = await fetch(url, { mode: "same-origin", redirect: "error", signal });
      const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (!response.ok || (type && !type.startsWith("image/") && type !== "application/octet-stream")) return;
      temporary = URL.createObjectURL(await response.blob());
    }
    if (signal.aborted) return;
    const image = doc.createElement("img");
    const abort = () => image.removeAttribute("src");
    signal.addEventListener("abort", abort, { once: true });
    try {
      image.src = temporary ?? url.href;
      await image.decode();
      if (!signal.aborted) return image;
    } finally {
      signal.removeEventListener("abort", abort);
    }
  } catch {
    return undefined;
  } finally {
    if (temporary) URL.revokeObjectURL(temporary);
  }
}
