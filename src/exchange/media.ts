import { sha as sha256 } from "./contract";
import { categories, type MediaCategory } from "./visual";
import { sha256 as streamHash } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export type Media = { path: string; size: number | null; sha256: string | null; included: boolean; issue: string };

type FilePicker = {
  browse(source: "data", target: string): Promise<unknown>;
  createDirectory(source: "data", target: string): Promise<unknown>;
  upload(source: "data", target: string, file: File, body: object, options: { notify: boolean }): Promise<unknown>;
};

declare const CONFIG: { ux?: { FilePicker?: FilePicker } } | undefined;
declare const ROUTE_PREFIX: string | undefined;

const MiB = 1024 * 1024;
const FILE_LIMIT = 30 * MiB;
const TOTAL_LIMIT = 85 * MiB;
const ITEM_LIMIT = 4090;
const DESTINATION = "pf1-reborn-media";
const ITEM_ISSUE = "媒体超过 4090 项，请拆分或单独复制。";
const TOTAL_ISSUE = "媒体合计超过 85 MiB，请单独复制部分文件。";
const FILE_ISSUE = "文件超过 30 MiB，请单独复制。";
export const REFERENCE_ISSUE = "内置、软件包或第三方媒体仅保留路径，请自行安装或复制合法副本。";
export const MANUAL_COPY = "未选择随包媒体，请按清单复制";
const SVG_REFERENCE = "SVG 仅作图片引用，请单独复制。";
const DECLINED = "未确认打包媒体，已保留路径。";
const UNKNOWN_SIZE = "无法估算有效文件大小，请单独复制。";
const deferredIssues=new Set(["",REFERENCE_ISSUE,MANUAL_COPY,SVG_REFERENCE,DECLINED,UNKNOWN_SIZE,ITEM_ISSUE,TOTAL_ISSUE,FILE_ISSUE]);
export function canDeferMedia(row:Media) {
  // Older offline packages used a generic placeholder even for built-in icons.
  return deferredIssues.has(row.issue) || (row.issue==="仅原生引用或包内缺失，需核对" &&
    bundledRoot.test(row.path.split("/")[0]));
}
class MissingMedia extends Error {}

type Format = { extension: string; mime: string; matches: (bytes: Uint8Array) => boolean };

function magic(bytes: Uint8Array, signature: string, offset = 0): boolean {
  return bytes.length >= offset + signature.length &&
    Array.from(signature).every((char, i) => bytes[offset + i] === char.charCodeAt(0));
}

function mp4(bytes: Uint8Array, brands: RegExp): boolean {
  if (!magic(bytes, "ftyp", 4) || bytes.length < 16) return false;
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (length < 16 || length > Math.min(bytes.length, 4096) || length % 4 !== 0) return false;
  for (let offset = 8; offset < length; offset += 4) {
    if (offset !== 12 && brands.test(String.fromCharCode(...bytes.subarray(offset, offset + 4)))) return true;
  }
  return false;
}

const formats = new Map<string, Format>();

function register(extension: string, mime: string, matches: Format["matches"], ...aliases: string[]): void {
  const format = { extension, mime, matches };
  for (const key of [extension, ...aliases]) formats.set(key, format);
}

register("png", "image/png", b => magic(b, "\x89PNG\r\n\x1a\n"), "apng");
register("jpg", "image/jpeg", b => magic(b, "\xff\xd8\xff"), "jpeg");
register("webp", "image/webp", b => magic(b, "RIFF") && magic(b, "WEBP", 8));
register("gif", "image/gif", b => magic(b, "GIF87a") || magic(b, "GIF89a"));
register("avif", "image/avif", b => mp4(b, /^(avif|avis)$/));
register("ogg", "audio/ogg", b => magic(b, "OggS"), "opus");
register("ogv", "video/ogg", b => magic(b, "OggS"));
register("wav", "audio/wav", b => magic(b, "RIFF") && magic(b, "WAVE", 8));
register("mp3", "audio/mpeg", b => magic(b, "ID3") ||
  (b.length >= 4 && b[0] === 0xff && (b[1] & 0xe6) === 0xe2 && (b[1] & 0x18) !== 8 &&
    (b[2] & 0xf0) !== 0xf0 && (b[2] & 0x0c) !== 0x0c));
register("flac", "audio/flac", b => magic(b, "fLaC"));
register("webm", "video/webm", b => magic(b, "\x1a\x45\xdf\xa3"));
register("mp4", "video/mp4", b => mp4(b, /^(isom|iso[2-9]|mp4[12]|avc1|M4V |dash)$/), "m4v");
register("m4a", "audio/mp4", b => mp4(b, /^M4[ABP] $/));

const mediaTypes = new Set([
  ...Array.from(formats.values(), format => format.mime),
  "application/octet-stream", "application/ogg", "image/apng", "image/x-png",
  "audio/webm", "audio/opus", "audio/wave", "audio/x-wav", "audio/x-flac", "audio/x-m4a", "audio/x-mpeg"
]);
const sensitive = /^(?:config(?:uration)?s?|credentials?|access[-_ ]?tokens?|api[-_ ]?keys?|client[-_ ]?secrets?|passwords?|secrets?|sessions?|settings)$|\.(?:db|ldb|sst|json|jsonl|sqlite[23]?|pem|key|env|log|ini|conf|ya?ml|bak)(?:\.|$)/i;
const bundledRoot = /^(icons|canvas|cards|nue|sounds|toolclips|tours|ui)$/i;
const forbidden = /[\\/:*?"<>|\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;

function decodePart(part:string) {
  // A bare percent before a word (100%beige) isn't necessarily a UTF-8 escape.
  return part.replace(/%[0-7][\da-f]|%(?:c[\da-f]|d[\da-f])%[89ab][\da-f]|%e[\da-f](?:%[89ab][\da-f]){2}|%f[0-4](?:%[89ab][\da-f]){3}/gi,
    value=>decodeURIComponent(value));
}

function unsafePart(part:string) {
  // Validate nested escapes too, but keep the first decoding as the actual filename.
  for (;;) {
    if (!part || part.trim()!==part || part.startsWith(".") || part.endsWith(".") || forbidden.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) return true;
    const next=decodePart(part);
    if (next===part) return false;
    part=next;
  }
}

function pathParts(path: string): string[] | undefined {
  try {
    const parts = path.split("/").map(decodePart);
    if (parts.some(unsafePart)) return undefined;
    return parts;
  } catch {
    return undefined;
  }
}

function classify(path: string): { url: string; referenceOnly: boolean; format?: Format } | undefined {
  if (typeof path!=="string" || !path || path.length>2048 || path.startsWith("//")) return;
  // Tokenizer appends a numeric cache revision. It is not part of the filename.
  path=path.replace(/\?(?:v=)?\d{1,24}$/i,"");
  if (path.startsWith("/")) {
    path=path.slice(1);
    const prefix=typeof ROUTE_PREFIX==="string"?ROUTE_PREFIX.replace(/^\/+|\/+$/g,""):"";
    if (prefix && path.startsWith(prefix+"/")) path=path.slice(prefix.length+1);
  } else if (path.startsWith("./")) path=path.slice(2);
  const parts = pathParts(path);
  if (!parts || parts.some(part => sensitive.test(part))) return undefined;
  if (parts[0]==="Data") {
    parts.shift();
    if (parts[0]==="Data") return;
  }
  if (!parts.length || /^worlds$/i.test(parts[0]) && /^data$/i.test(parts[2])) return;
  const leaf = parts[parts.length - 1];
  const dot = leaf.lastIndexOf(".");
  const extension = dot > 0 ? leaf.slice(dot + 1).toLowerCase() : "";
  const format = formats.get(extension);
  const referenceOnly = parts.length > 1 && bundledRoot.test(parts[0]);
  if (!format && extension!=="svg") return;
  const url=parts.map(encodeURIComponent).join("/");
  if (url.length>2048) return;
  // SVG is image-only by reference. Never upload untrusted XML through FilePicker.
  return { url, referenceOnly:referenceOnly || !format, format };
}

export const normalizeMedia=(raw:string)=>classify(raw)?.url;
export const mediaURL=normalizeMedia;
export const mediaFormat=(raw:string)=>classify(raw)?.format;
const drawingTags=new Set(["svg","g","path","rect","line","polygon","polyline","ellipse","circle","title","desc",
  "defs","clipPath","mask","linearGradient","radialGradient","stop","text","tspan"]);

export function passiveSVG(bytes:Uint8Array):boolean {
  if (!bytes.length || bytes.length>2*MiB) return false;
  let text:string;
  try {text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
  catch {return false;}
  // Accept a small, balanced XML subset. Never strip markup before validating it.
  text=text.trim().replace(/^<\?xml\s+version=(?:"1\.0"|'1\.0')(?:\s+encoding=(?:"utf-8"|'utf-8'))?\s*\?>\s*/i,"");
  if (!/^<svg(?=[\s/>])/.test(text) || /[\\&@\0]|\bxmlns:|(?:image-set|cross-fade)\s*\(|url\s*\((?!\s*#)/i.test(text)) return false;
  const tag=/<([a-zA-Z]+)(?=[\s/>])|<\/([a-zA-Z]+)\s*>|<!--[^<]*?-->/y;
  const attr=/\s+([a-zA-Z_][\w.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
  const end=/\s*(\/?)>/y;
  const stack:string[]=[];
  let i=0;
  while (i<text.length) {
    tag.lastIndex=text.indexOf("<",i);
    if (tag.lastIndex<0) return false;
    const match=tag.exec(text);
    if (!match) return false;
    i=tag.lastIndex;
    if (match[2]) {
      if (stack.pop()!==match[2]) return false;
    } else if (match[1]) {
      if (!drawingTags.has(match[1])) return false;
      for (;;) {
        attr.lastIndex=i;
        const pair=attr.exec(text);
        if (!pair) break;
        if (/^(?:on[\w.-]+|href|src|style)$/i.test(pair[1]) ||
            pair[1].toLowerCase()==="xmlns" && (pair[2]??pair[3])!=="http://www.w3.org/2000/svg") return false;
        i=attr.lastIndex;
      }
      end.lastIndex=i;
      const close=end.exec(text);
      if (!close) return false;
      if (!close[1]) stack.push(match[1]);
      i=end.lastIndex;
    }
    if (!stack.length) return i===text.length;
  }
  return false;
}
export function safePath(path: string): boolean {
  return classify(path) !== undefined;
}
function binaryFormat(format:Format,bytes:Uint8Array) {
  if (format.matches(bytes)) return format;
  // Legacy PF1 has PNG icons with a JPEG suffix. Preserve bytes, correct only the target suffix.
  const png=formats.get("png");
  if (format.extension==="jpg" && png?.matches(bytes)) return png;
}

export function offlineMediaIssue(path:string,bytes:Uint8Array,total:number,count:number) {
  const asset=classify(path);
  if (!asset) return "不允许的媒体路径或格式。";
  if (!asset.format) return passiveSVG(bytes)?SVG_REFERENCE:"SVG 未通过静态图形校验。";
  if (asset.referenceOnly) return REFERENCE_ISSUE;
  if (!binaryFormat(asset.format,bytes)) return "媒体格式与文件扩展名不符。";
  if (count>=ITEM_LIMIT) return ITEM_ISSUE;
  if (bytes.length>FILE_LIMIT) return FILE_ISSUE;
  if (bytes.length+total>TOTAL_LIMIT) return TOTAL_ISSUE;
  return "";
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function contentLength(response: Response): number | null {
  const length = response.headers.get("content-length");
  if (length === null || !/^\d+$/.test(length)) return null;
  const bytes = Number(length);
  return Number.isSafeInteger(bytes) ? bytes : null;
}

async function request(path: string, method: "HEAD" | "GET", svg = false): Promise<Response> {
  const prefix = typeof ROUTE_PREFIX === "string" ? ROUTE_PREFIX.replace(/^\/+|\/+$/g, "") : "";
  const parts = prefix ? pathParts(prefix) : [];
  if (!parts) throw new Error("Foundry 路由前缀无效。");
  const url = `/${[...parts.map(encodeURIComponent), path].join("/")}`;
  const response = await fetch(url, { method, mode: "same-origin", redirect: "error", cache: "no-store" });
  const mime = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (response.status === 200 && !response.redirected &&
    (!mime || mediaTypes.has(mime) || (svg && mime === "image/svg+xml"))) return response;
  await response.body?.cancel().catch(() => undefined);
  if (response.status===404) throw new MissingMedia("资源不可用（HTTP 404）。");
  if (response.status !== 200) throw new Error(`资源不可用（HTTP ${response.status}）。`);
  throw new Error("响应不是允许的媒体，或发生了重定向。");
}

async function readMedia(path:string,expected:number,consume:(chunk:Uint8Array,offset:number)=>void,svg=false) {
  const response = await request(path, "GET",svg);
  const length = contentLength(response);
  if (length !== null && length !== expected) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("文件大小不符，请重新检查或单独复制。");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("无法读取媒体。");
  let offset = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (chunk.value.length > expected - offset) throw new Error("文件超过预估大小，请单独复制。");
      consume(chunk.value,offset);
      offset += chunk.value.length;
    }
    if (offset !== expected) throw new Error("文件大小不符，请重新检查或单独复制。");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function readBytes(path: string, expected: number,svg=false): Promise<Uint8Array<ArrayBuffer>> {
  const bytes=new Uint8Array(expected);
  await readMedia(path,expected,(chunk,offset)=>bytes.set(chunk,offset),svg);
  return bytes;
}

// CLI deliveries can be larger than a browser ZIP. Hash the stream without retaining the file.
async function verifyDelivered(path:string,expected:number,digest:string,format:Format|undefined) {
  if (!format) {
    if (expected>2*MiB) return false;
    const svg=await readBytes(path,expected,true);
    return passiveSVG(svg) && await sha256(svg)===digest;
  }
  const hash=streamHash.create(),prefix=new Uint8Array(Math.min(expected,4096));
  await readMedia(path,expected,(chunk,offset)=>{
    hash.update(chunk);
    if (offset<prefix.length) prefix.set(chunk.subarray(0,prefix.length-offset),offset);
  });
  return !!binaryFormat(format,prefix) && bytesToHex(hash.digest())===digest;
}

export async function collectMedia(
  paths: string[], include: boolean, confirmSize: (bytes: number) => Promise<boolean>
): Promise<{ media: Media[]; files: Record<string, Uint8Array> }> {
  const media = [...new Set(paths)].map((path): Media => ({ path, size: null, sha256: null, included: false, issue: "" }));
  const files: Record<string, Uint8Array> = Object.create(null);
  if (media.length>50000) throw new Error("媒体清单超过 50,000 项，请按类别分批导出。");
  const pending: { row: Media; url: string; size: number; format: Format }[] = [];
  let total = 0;
  let index=0;
  async function inspect(row:Media) {
    const asset = classify(row.path);
    if (!asset) {
      row.issue = "不允许的媒体路径或格式。";
      return;
    }
    try {
      row.size = contentLength(await request(asset.url, "HEAD", !asset.format));
      // The caller supplies its own assets; a Data path alone cannot establish authorship or a license.
      if (!asset.format && !bundledRoot.test(asset.url.split("/")[0])) row.issue=SVG_REFERENCE;
      else if (asset.referenceOnly) row.issue = REFERENCE_ISSUE;
    } catch (error) {
      row.issue = message(error);
    }
  }
  await Promise.all(Array.from({length:Math.min(6,media.length)},async()=>{
    while (index<media.length) await inspect(media[index++]);
  }));
  // Network completion order must not displace the caller's portrait/token priority.
  if (include) for (const row of media) {
    if (row.issue) continue;
    const asset=classify(row.path);
    if (!asset?.format) continue;
    if (!row.size) row.issue=UNKNOWN_SIZE;
    else if (row.size>FILE_LIMIT) row.issue=FILE_ISSUE;
    else if (pending.length>=ITEM_LIMIT) row.issue=ITEM_ISSUE;
    else if (total+row.size>TOTAL_LIMIT) row.issue=TOTAL_ISSUE;
    else {
      pending.push({row,url:asset.url,size:row.size,format:asset.format});
      total+=row.size;
    }
  }
  if (!pending.length) return { media, files };
  let skipped = "";
  try {
    if (!await confirmSize(total)) skipped = DECLINED;
  } catch (error) {
    skipped = `无法确认打包：${message(error)}`;
  }
  for (const { row, url, size, format } of pending) {
    if (skipped) {
      row.issue = skipped;
      continue;
    }
    try {
      const bytes = await readBytes(url, size);
      if (!binaryFormat(format,bytes)) throw new Error("文件魔数与媒体格式不符。");
      row.sha256 = await sha256(bytes);
      files[`media/${row.sha256}`] ??= bytes;
      row.included = true;
    } catch (error) {
      row.issue = message(error);
    }
  }
  return { media, files };
}

function hash(value: unknown): value is string {
  return typeof value === "string" && value.length === 64 && /^[a-f0-9]{64}$/.test(value);
}

function property(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

function archiveEntries(files: Record<string, Uint8Array>): Map<string, Uint8Array> {
  const keys = Object.keys(files);
  if (keys.length > ITEM_LIMIT) throw new Error(ITEM_ISSUE);
  const entries = new Map<string, Uint8Array>();
  let total = 0;
  for (const key of keys) {
    const bytes = property(files, key);
    if (!key.startsWith("media/") || !hash(key.slice(6)) || !(bytes instanceof Uint8Array)) {
      throw new Error(`无效的媒体 ZIP 条目 ${JSON.stringify(key)}。`);
    }
    if (bytes.length > FILE_LIMIT) throw new Error(`${key}：${FILE_ISSUE}`);
    total += bytes.length;
    if (total > TOTAL_LIMIT) throw new Error(TOTAL_ISSUE);
    entries.set(key.slice(6), bytes);
  }
  return entries;
}

async function browse(picker: FilePicker, dir: string): Promise<unknown[]> {
  const result = await picker.browse("data", dir);
  const files = property(result, "files");
  const target = property(result, "target");
  if (!Array.isArray(files) || (target !== undefined && target !== dir)) {
    throw new Error(`无法确认 Data 目录 ${dir}。`);
  }
  return files;
}

async function verify(path: string, size: number, digest: string): Promise<void> {
  if (await sha256(await readBytes(path, size)) !== digest) throw new Error("回读 SHA-256 校验失败。");
}

async function installMedia(
  picker: FilePicker, digest: string, bytes: Uint8Array<ArrayBuffer>, format: Format, checkGM: () => void,
  category: MediaCategory
): Promise<string> {
  const folder=`${DESTINATION}/${category}`;
  const dir = `${folder}/${digest}`;
  const filename = `${digest}.${format.extension}`;
  const path = `${dir}/${filename}`;
  const reuse = async (files: unknown[],existingDir=dir): Promise<string> => {
    const candidates = files.filter((file): file is string => typeof file === "string" &&
      file.startsWith(`${existingDir}/${digest}.`) && formats.has(file.slice(`${existingDir}/${digest}.`.length)));
    if (candidates.length !== 1) throw new Error("散列目录已存在，但没有唯一的可复用文件；未覆盖。");
    try {
      await verify(candidates[0], bytes.length, digest);
    } catch (error) {
      throw new Error(`现有文件无法复用，未覆盖：${message(error)}`);
    }
    return candidates[0];
  };

  for (const parent of [folder,DESTINATION,...categories.filter(k=>k!==category).map(k=>`${DESTINATION}/${k}`)]) {
    const existingDir=`${parent}/${digest}`;
    const existing=await browse(picker,existingDir).catch(()=>null);
    if (existing) return reuse(existing,existingDir);
  }

  for (const parent of [DESTINATION,folder]) {
    if (await browse(picker,parent).then(()=>true,()=>false)) continue;
    checkGM();
    try {
      await picker.createDirectory("data", parent);
    } catch (error) {
      if (!await browse(picker, parent).then(() => true, () => false)) throw error;
    }
  }
  // Foundry can overwrite media on upload. Only upload into an exclusively created hash directory.
  checkGM();
  try {
    await picker.createDirectory("data", dir);
  } catch (error) {
    const concurrent = await browse(picker, dir).catch(() => null);
    if (concurrent) return reuse(concurrent);
    throw error;
  }
  if ((await browse(picker, dir)).length > 0) throw new Error("新散列目录已非空；未覆盖。");
  const file = new File([bytes], filename, { type: format.mime });
  checkGM();
  const result = await picker.upload("data", dir, file, {}, { notify: false });
  if (property(result, "path") !== path) throw new Error("上传失败，或返回了非预期的 Data 路径。");
  await verify(path, bytes.length, digest);
  return path;
}

export async function restoreMedia(
  media: Media[], files: Record<string, Uint8Array>, checkGM: () => void,
  uses:ReadonlyMap<string,MediaCategory>=new Map()
): Promise<{ paths: Map<string, string>; issues: string[] }> {
  const paths = new Map<string, string>();
  const issues: string[] = [];
  if (media.length > 50000 || media.filter(m=>m.included).length>ITEM_LIMIT) return { paths, issues: [ITEM_ISSUE] };

  let entries: Map<string, Uint8Array> | undefined;
  try {
    entries = archiveEntries(files);
  } catch (error) {
    issues.push(message(error));
  }
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const row of media) {
    if (typeof row?.path !== "string") continue;
    if (seen.has(row.path)) duplicates.add(row.path);
    seen.add(row.path);
  }
  const installed = new Map<string, { path: string } | { issue: string }>();
  const referenced = new Set<string>();
  for (const row of media) {
    try {
      if (typeof row?.path !== "string" || typeof row.included !== "boolean" ||
        (row.size !== null && (!Number.isSafeInteger(row.size) || row.size < 0)) ||
        (row.sha256 !== null && !hash(row.sha256))) throw new Error("媒体清单条目无效。");
      if (duplicates.has(row.path)) throw new Error("媒体清单路径重复。");
      const asset = classify(row.path);
      if (!asset) throw new Error("不允许的媒体路径或格式。");
      if (!row.included) {
        if (!canDeferMedia(row)) throw new Error(row.issue || "无法确认来源媒体状态。");
        const size = contentLength(await request(asset.url, "HEAD", !asset.format));
        if (row.size !== null && size !== null && row.size !== size) throw new Error("本地媒体大小与清单不符。");
        if (row.sha256 !== null && (!asset.referenceOnly || asset.url.startsWith(`${DESTINATION}/`))) {
          const expected = row.size ?? size;
          if (expected === null || expected === 0) throw new Error("无法核对文件大小，请单独复制。");
          if (expected>FILE_LIMIT && !(asset.url.startsWith(`${DESTINATION}/`) &&
              asset.url.endsWith(`/${row.sha256}/${row.sha256}.${asset.format?.extension}`)))
            throw new Error(FILE_ISSUE);
          if (!await verifyDelivered(asset.url,expected,row.sha256,asset.format)) {
            throw new Error("本地媒体格式或 SHA-256 与清单不符。");
          }
        }
        paths.set(row.path, asset.url);
        continue;
      }
      if (asset.referenceOnly || !asset.format) throw new Error(REFERENCE_ISSUE);
      if (row.sha256 === null || row.size === null || row.size === 0) throw new Error("打包媒体缺少大小或散列。");
      referenced.add(row.sha256);
      const source = entries?.get(row.sha256);
      if (!source) throw new Error("ZIP 中缺少可用媒体文件。");
      const format=binaryFormat(asset.format,source);
      if (source.length !== row.size || !format) throw new Error("打包媒体大小或魔数不符。");
      let result = installed.get(row.sha256);
      if (!result) {
        try {
          const bytes = Uint8Array.from(source);
          if (await sha256(bytes) !== row.sha256) throw new Error("打包媒体 SHA-256 不符。");
          const picker = typeof CONFIG === "undefined" ? undefined : CONFIG?.ux?.FilePicker;
          if (!picker) throw new Error("Foundry FilePicker 不可用。");
          const use=uses.get(row.path)??"journals";
          if (!categories.includes(use)) throw new Error("无效媒体分类");
          result = { path: await installMedia(picker, row.sha256, bytes, format, checkGM,use) };
        } catch (error) {
          result = { issue: message(error) };
        }
        installed.set(row.sha256, result);
      }
      if ("issue" in result) throw new Error(result.issue);
      paths.set(row.path, result.path);
    } catch (error) {
      if (error instanceof MissingMedia && !row.included) {
        const original=normalizeMedia(row.path);
        if (original) paths.set(row.path,original);
      }
      issues.push(`${JSON.stringify(row?.path) ?? "媒体条目"}：${message(error)}`);
    }
  }
  for (const key of entries?.keys() ?? []) {
    if (!referenced.has(key)) issues.push(`ZIP 媒体 media/${key} 未被有效的打包条目引用。`);
  }
  return { paths, issues };
}
