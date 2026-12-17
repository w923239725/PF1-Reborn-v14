export type Source = "data" | "s3";
export type Directory = {source: "data"; path: string} | {source: "s3"; bucket: string; path: string};
type Bucket = {bucket: string};
export type FileType = "any" | "audio" | "folder" | "font" | "graphics" | "image" | "imagevideo" | "text" | "video";
export type PickerOptions = {
  current: string;
  type: FileType;
  allowUpload: boolean;
  callback(path: string): void;
};
export type Picker = {
  activeSource: Source | "public";
  sources: {s3?: {bucket?: string; target: string}};
  tabGroups: Record<string, string | null>;
  request: string;
  browse(target: string | undefined, options: {render: false; bucket?: string}): Promise<unknown>;
  render(options: {force: true; window: {windowId?: string}}): Promise<unknown>;
};
export type FileStore = {
  browse(source: Source, target: string, options?: Bucket): Promise<unknown>;
  createDirectory(source: Source, target: string, options?: Bucket): Promise<unknown>;
  upload(source: Source, target: string, file: File, body: object, options: {notify: boolean}): Promise<unknown>;
};
type PickerClass = FileStore & {new(options: PickerOptions): Picker; S3_BUCKETS?: unknown};
type PickerHost = {apps?: {FilePicker?: {implementation?: PickerClass; S3_BUCKETS?: unknown}}};
declare const CONFIG: {ux?: {FilePicker?: FileStore & {S3_BUCKETS?: unknown}}} | undefined;

const pickerHost = () => typeof foundry === "undefined" ? undefined :
  (foundry.applications as PickerHost)?.apps?.FilePicker;
export const nativePicker = () => pickerHost()?.implementation;
export const fileStore = () => nativePicker() ?? (typeof CONFIG === "undefined" ? undefined : CONFIG?.ux?.FilePicker);
const permission = () => typeof game === "undefined" ? undefined :
  game.user as (LabUser & {can?(permission: "FILES_BROWSE" | "FILES_UPLOAD"): boolean}) | null;
export const canBrowse = () => permission()?.can?.("FILES_BROWSE") === true;
export const canCreate = () => permission()?.isGM === true && canBrowse() && permission()?.can?.("FILES_UPLOAD") === true;

const bucketName = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
// Some v14 hosts publish the bucket names only on the first native S3 browse.
const pendingBuckets=new WeakMap<PickerClass,Promise<void>>();
export async function discoverBuckets() {
  if (typeof game==="undefined" || !canBrowse()) return;
  const s3=field(field(game.data,"files"),"s3"),picker=nativePicker();
  if (!s3 || Array.isArray(field(s3,"buckets")) || !picker || picker.S3_BUCKETS!=null) return;
  const live=pendingBuckets.get(picker);
  if (live) return live;
  const user=game.user;
  const request=picker.browse("s3","").then(result=>{
    const rows=field(result,"dirs");
    if (!Array.isArray(rows)) throw new Error("Invalid S3 bucket list");
    if (user===game.user && canBrowse() && picker===nativePicker() && picker.S3_BUCKETS==null &&
        s3===field(field(game.data,"files"),"s3") && !Array.isArray(field(s3,"buckets"))) picker.S3_BUCKETS=rows;
  }).finally(()=>pendingBuckets.delete(picker));
  pendingBuckets.set(picker,request);
  await request;
}

export async function prepareStorage() {
  try {await discoverBuckets();}
  catch (error) {
    // A failed listing must not disable Data or allow an unverified bucket.
    console.warn("PF1 Reborn | S3 bucket list unavailable",error);
  }
}
export function hostBuckets(): string[] {
  const files = typeof game === "undefined" ? undefined :
    (game.data as {files?: {s3?: {buckets?: unknown} | false | null}} | undefined)?.files;
  const s3 = files?.s3;
  if (s3 === false || s3 === null) return [];
  const published = s3?.buckets;
  const buckets = Array.isArray(published) ? published :
    fileStore()?.S3_BUCKETS ?? pickerHost()?.S3_BUCKETS;
  return Array.isArray(buckets) ? [...new Set(buckets.filter((name): name is string =>
    typeof name === "string" && bucketName.test(name) && !name.includes("..") &&
    !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(name)))].sort() : [];
}

export function at(directory: Directory, path: string): Directory {
  return {...directory, path};
}

export function browseDirectory(store: FileStore, dir: Directory): Promise<unknown> {
  return dir.source === "s3" ? store.browse("s3", dir.path, {bucket: dir.bucket}) : store.browse("data", dir.path);
}

export function createDirectory(store: FileStore, dir: Directory): Promise<unknown> {
  return dir.source === "s3" ? store.createDirectory("s3", dir.path, {bucket: dir.bucket}) : store.createDirectory("data", dir.path);
}

export function field(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

export function listedPath(value: unknown, path: string): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.replace(/\/$/, "");
  if (trimmed === path) return true;
  const parts = path.split("/"), listed = trimmed.split("/");
  try { return listed.length === parts.length && listed.every((part, i) => decodeURIComponent(part) === parts[i]); }
  catch { return false; }
}

export async function hasChild(store: FileStore, parent: Directory, child: string): Promise<boolean> {
  const result = await browseDirectory(store, parent);
  const dirs = field(result, "dirs"), target = field(result, "target"), bucket = field(result, "bucket");
  if (!Array.isArray(dirs) || (target !== undefined && !listedPath(target, parent.path)) ||
    (parent.source === "s3" && bucket !== undefined && bucket !== parent.bucket)) {
    throw new Error("FilePicker did not return the requested directory.");
  }
  return dirs.some(dir => listedPath(dir, child));
}

const creating = new Map<string, Promise<boolean>>();
export async function closestDirectory(store: FileStore, directory: Directory, mayCreate: () => boolean): Promise<Directory> {
  let parent = at(directory, "");
  for (const part of directory.path.split("/")) {
    const child = at(parent, parent.path ? `${parent.path}/${part}` : part);
    const listed = () => hasChild(store, parent, child.path);
    try {
      if (!await listed()) {
        if (!mayCreate()) break;
        const key = JSON.stringify([child.source, child.source === "s3" ? child.bucket : "", child.path]);
        let pending = creating.get(key);
        if (!pending) {
          pending = (async () => {
            try { await createDirectory(store, child); return true; }
            catch { return listed(); }
          })().finally(() => creating.delete(key));
          creating.set(key, pending);
        }
        if (!await pending) break;
      }
    } catch { break; }
    parent = child;
  }
  return parent;
}

export function selectPickerSource(picker: Picker, directory: Directory): void {
  if (directory.source === "s3") {
    if (!hostBuckets().includes(directory.bucket) || !picker.sources?.s3) throw new Error("S3 bucket is not available.");
    picker.sources.s3.bucket = directory.bucket;
    picker.activeSource = "s3";
    picker.tabGroups.sources = "s3";
  } else {
    picker.activeSource = "data";
    if (picker.tabGroups) picker.tabGroups.sources = "data";
  }
}

export function browsePicker(picker: Picker, dir: Directory): Promise<unknown> {
  selectPickerSource(picker, dir);
  picker.request = "";
  return dir.source === "s3" ? picker.browse(dir.path, {render: false, bucket: dir.bucket}) :
    picker.browse(dir.path || undefined, {render: false});
}
