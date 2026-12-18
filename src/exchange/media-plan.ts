import type { Media } from "./media";
import { canDeferMedia, normalizeMedia, REFERENCE_ISSUE, SVG_REFERENCE } from "./media";

const MiB = 1024n * 1024n;
const coreRoots = new Set(["icons", "canvas", "cards", "nue", "sounds", "toolclips", "tours", "ui"]);

const statusLabels = {
  bundled: "已随包 / Bundled",
  manual: "需手动复制 / Copy manually",
  reference: "仅引用 / Reference only",
  unavailable: "无效或未命中 / Invalid or not found"
} as const;
type Status = keyof typeof statusLabels;
const statuses = Object.keys(statusLabels) as Status[];
const scopeLabels = {
  world: "世界 / World", system: "系统 / System", module: "模块 / Module",
  custom: "自建 / Custom", core: "Foundry 内置 / Foundry built-in"
} as const;
type Scope = keyof typeof scopeLabels;
type Location = { scope: Scope; root: string; folder: string; file: string; referenceOnly: boolean };
type LocatedEntry = { status: Status; size: number | null; location: Location };
type Entry = LocatedEntry | { status: "unavailable"; size: null; location?: undefined };

function locate(path: string, online:boolean): Location | undefined {
  // A root-relative Foundry URL is indistinguishable from an absolute host path here.
  if (path.startsWith("/")) return;
  const normalized = normalizeMedia(path);
  if (!normalized) return;
  if (online && normalized.startsWith("https://")) {
    const url=new URL(normalized);
    return {scope:"custom",root:`${url.origin}/`,folder:normalized.slice(0,normalized.lastIndexOf("/")+1),file:normalized,
      referenceOnly:false};
  }
  const parts = normalized.split("/").map(part => decodeURIComponent(part));
  // Keep the text checklist to one physical line per filename.
  if (parts.some(part => /[\p{Zl}\p{Zp}]/u.test(part))) return;
  const first = parts[0].toLowerCase();
  const scope: Scope = parts.length === 1 || parts.length===2 && !coreRoots.has(first) ? "custom" :
    first === "worlds" ? "world" : first === "systems" ? "system" : first === "modules" ? "module" :
      coreRoots.has(first) ? "core" : "custom";
  const scopeDepth = scope === "world" || scope === "system" || scope === "module" ? 2 : 1;
  if (scopeDepth === 2 && parts.length < 3) return;
  const prefix = scope === "core" ? "" : "Data/";
  const dirs = parts.slice(0, -1);
  return {
    scope, root: prefix + (dirs.length ? `${dirs.slice(0, scopeDepth).join("/")}/` : ""),
    folder: prefix + (dirs.length ? `${dirs.join("/")}/` : ""), file: prefix + parts.join("/"),
    referenceOnly: scope === "core"
  };
}

function inspect(rows: readonly Media[],online=false): Entry[] {
  return rows.map(row => {
    const location = locate(row.path,online);
    if (!location) return { status: "unavailable", size: null };
    const size = row.size !== null && Number.isSafeInteger(row.size) && row.size >= 0 ? row.size : null;
    const reference = location.referenceOnly || row.issue === REFERENCE_ISSUE || online && row.issue===SVG_REFERENCE;
    const status = row.included ? "bundled" : !canDeferMedia(row) ? "unavailable" : reference ? "reference" : "manual";
    return { status, size, location };
  });
}

function tally(entries: readonly Entry[]) {
  const counts: Record<Status, number> = { bundled: 0, manual: 0, reference: 0, unavailable: 0 };
  let bytes = 0n, unknown = 0;
  let packages = false;
  for (const { status, size, location } of entries) {
    counts[status]++;
    if (size === null) unknown++;
    else bytes += BigInt(size);
    if (location?.scope === "system" || location?.scope === "module") packages = true;
  }
  return { counts, bytes, unknown, packages };
}

function sizeText(bytes: bigint): string {
  if (bytes < MiB) return `${bytes} B`;
  const hundredths = bytes * 100n / MiB;
  return `${hundredths / 100n}.${String(hundredths % 100n).padStart(2, "0")} MiB (${bytes} B)`;
}

function sizeSummary({ bytes, unknown }: ReturnType<typeof tally>): string {
  return `${sizeText(bytes)}；体积未知 / Unknown size: ${unknown}`;
}

function countsText(counts: ReturnType<typeof tally>["counts"]): string {
  return statuses.map(status => `${statusLabels[status]}: ${counts[status]}`).join("；");
}

function groupBy(entries: readonly Entry[], keyOf: (location: Location) => string) {
  const groups = new Map<string, { location: Location; entries: LocatedEntry[] }>();
  for (const entry of entries) {
    if (!entry.location) continue;
    const key = keyOf(entry.location);
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { location: entry.location, entries: [entry] });
  }
  return [...groups].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

function recommendModeA({ bytes, packages }: ReturnType<typeof tally>): boolean {
  return bytes >= 85n * MiB || packages;
}

const recommendation = "媒体达到 85 MiB 或引用系统／模块时建议模式 A：轻 ZIP + 只拷引用的 Data/ 媒体。离线可对已解压目录使用 --copy-media（非导出 ZIP）。 / " +
  "At 85 MiB or with system/module references, prefer Mode A: lightweight ZIP + referenced Data/ media only. Offline alternative: --copy-media for an extracted directory, not an exporter ZIP.";

export function mediaPlan(rows: readonly Media[]): string {
  const entries = inspect(rows);
  const total = tally(entries);
  const lines = [
    "媒体迁移清单（仅本地 GM，UTF-8） / Local GM media migration checklist (UTF-8)",
    "私密：文件名可能包含世界信息；请本地保存，不要公开分享。 / Private: filenames may identify your world; keep this list local.",
    `预计引用总大小（已知小计） / Estimated referenced size (known subtotal): ${sizeSummary(total)}`,
    countsText(total.counts),
    "",
    "只复制「需手动复制」下拥有授权的具体媒体文件。以来源和目标各自的 Data/ 为根，保持相对目录、文件名和大小写；不要覆盖冲突文件。",
    "Copy only the listed, authorized files under “Copy manually” between the source and target Data/ roots. Preserve relative paths and case; do not overwrite conflicts.",
    "可先复制再导入，也可先导入再复制；后复制请刷新核对，未重连的媒体按清单手动重新链接。",
    "Copy before or after importing. If copied later, refresh and verify, then manually relink unresolved media using this list.",
    "内置资源由 Foundry 提供，软件包请按需正常安装；授权媒体须从合法来源取得。不要复制数据库、宏或整个世界、系统或模块目录。",
    "Use Foundry's built-in files, install compatible packages normally, and obtain licensed media from an authorized source. Do not copy databases, macros or entire world, system or module directories.",
    "随包上限 / ZIP media limits: 30 MiB/文件 (per file), 85 MiB/合计 (total), 4090 项 (entries)."
  ];
  if (recommendModeA(total)) lines.push(recommendation);
  lines.push("", "逐目录合计（不表示复制整个目录） / Directory totals (not instructions to copy whole folders)");
  const groups = groupBy(entries, location => location.folder);
  for (const [folder, group] of groups) {
    lines.push(`  ${folder} — ${group.entries.length} 项 / entries；${sizeSummary(tally(group.entries))}`);
  }
  for (const status of statuses) {
    const title = status === "reference" ? "内置、软件包或授权（仅引用） / Built-in, package or licensed (reference only)" :
      statusLabels[status];
    lines.push("", `${title}: ${total.counts[status]}`);
    for (const [folder, group] of groups) {
      const files = group.entries.filter(entry => entry.status === status);
      if (!files.length) continue;
      lines.push(`  ${folder}`);
      for (const { location, size } of files) {
        lines.push(`    - ${location.file} — ${size === null ? "体积未知 / Unknown size" : sizeText(BigInt(size))}`);
      }
    }
    if (status === "unavailable" && total.counts.unavailable) {
      lines.push("  请在来源端核对；无效或不安全的路径已隐藏。 / Verify at the source; invalid or unsafe paths are omitted.");
    }
  }
  return `${lines.join("\n")}\n`;
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function mediaSummary(rows: readonly Media[]): string {
  const entries = inspect(rows);
  const total = tally(entries);
  const groups = groupBy(entries, location => location.root);
  const list = groups.map(([root, { location, entries }]) => {
    const stats = tally(entries);
    return `<li>${scopeLabels[location.scope]} <code>${escapeHtml(root)}</code> — ${entries.length} 项 / entries；` +
      `${sizeSummary(stats)}<br>${countsText(stats.counts)}</li>`;
  }).join("");
  return `<p>预计引用总大小（已知小计） / Estimated referenced size (known subtotal): ${sizeSummary(total)}</p>` +
    `<p>${countsText(total.counts)}</p>` +
    (list ? `<details><summary>目录分类汇总 / Directory summary</summary><ul>${list}</ul></details>` : "") +
    (recommendModeA(total) ? `<p>${escapeHtml(recommendation)}</p>` : "") +
    "<p>完整清单仅供本地 GM 使用。 / Full checklist is for local GM use only.</p>";
}

export function exportMediaEstimate(rows:readonly Media[],volumes:{count:number;size:number},zh:boolean):string {
  const entries=inspect(rows,true);
  const {counts}=tally(entries);
  const copy=zh?[
    "总体积（全部 ZIP）", "预估总包数", "随包媒体数", "需手动 · 仅引用 · 未命中"
  ]:[
    "Total ZIP size", "Estimated volumes", "Bundled media", "Manual · Reference only · Not found or invalid"
  ];
  const values=[sizeText(BigInt(volumes.size)),volumes.count,counts.bundled,
    `${counts.manual} · ${counts.reference} · ${counts.unavailable}`];
  const cell=(i:number)=>`<td style="width:50%;padding:3px 8px">${copy[i]}<br><strong>${values[i]}</strong></td>`;
  const groups=groupBy(entries,location=>location.root);
  const summary=groups.map(([root,group])=>{
    const {bytes,unknown}=tally(group.entries);
    const extra=unknown?` · ${unknown} ${zh?"未知":"unknown"}`:"";
    return `<tr><td style="overflow-wrap:anywhere">${escapeHtml(root)}</td><td>${group.entries.length} · ${sizeText(bytes)}${extra}</td></tr>`;
  }).join("");
  return `<table style="margin:0"><tbody><tr>${cell(0)}${cell(1)}</tr><tr>${cell(2)}${cell(3)}</tr></tbody></table>`+
    (summary?`<div style="max-height:22vh;overflow:auto"><table style="table-layout:fixed"><thead><tr>
      <th>${zh?"目录分类":"Directory"}</th><th>${zh?"引用数 · 已知体积":"References · known size"}</th>
      </tr></thead><tbody>${summary}</tbody></table></div>`:"");
}

export function exportMediaPlan(rows:readonly Media[],zh:boolean):string {
  const entries=inspect(rows,true);
  const total=tally(entries);
  const lines=zh?[
    "媒体迁移清单（仅供本地 GM）",
    "清单可能包含世界信息，请勿分享。仅复制本人拥有或获授权的媒体，不要复制整个目录、数据库或宏。",
    "以两端各自的 Data/ 为根，保持相对路径、文件名和大小写；S3 文件请在授权存储中核对。",
    "单个媒体文件最多 30 MiB，单个 ZIP 卷最多 85 MiB。内置媒体和 SVG 不随包。"
  ]:[
    "Media migration checklist (local GM only)",
    "Keep this list private. Copy only files you own or are authorized to use—not whole directories, databases, or macros.",
    "Preserve relative paths, filenames, and case under each Data/ root; check S3 files in authorized storage.",
    "Up to 30 MiB per media file and 85 MiB per ZIP volume. Built-in media and SVG are reference only."
  ];
  const labels=zh?["随包","需手动复制","仅引用","未命中或无效"]:["Bundled","Copy manually","Reference only","Not found or invalid"];
  const locations=groupBy(entries,location=>location.folder);
  for (const [i,status] of statuses.entries()) {
    lines.push("",`${labels[i]}: ${total.counts[status]}`);
    for (const [,group] of locations) for (const {location,size,status:entryStatus} of group.entries) {
      if (entryStatus===status) lines.push(`  - ${location.file} — ${size===null?(zh?"体积未知":"Unknown size"):sizeText(BigInt(size))}`);
    }
    if (status==="unavailable" && total.counts.unavailable)
      lines.push(zh?"  请在来源端核对；不安全路径已隐藏。":"  Verify at the source; unsafe paths are omitted.");
  }
  return `${lines.join("\n")}\n`;
}
