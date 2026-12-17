import { readZip } from "../exchange/contract";
import { sourceZipKind } from "../exchange/zip";
import { requireDirector } from "../lab/authority";

export interface ImportAdapter {
  moduleId: string;
  id: string;
  name: string;
  extensions: string[];
  convert: (bytes: Uint8Array) => Uint8Array | Promise<Uint8Array>;
}

type Choice = Readonly<Omit<ImportAdapter, "convert" | "extensions"> & {extensions: readonly string[]}>;
type Entry = {choice: Choice; convert: ImportAdapter["convert"]; busy?: boolean; cancel?: () => void};
type Failure = "invalid" | "unavailable" | "consent" | "file" | "busy" | "timeout" | "conversion" | "archive";

export class ImportAdapterError extends Error {
  constructor(readonly code: Failure) { super(code); }
}

export const IMPORT_FILE_LIMIT = 128 * 1024 * 1024;
const TIMEOUT = 10_000;
const entries = new Map<string, Entry>();
const active = (moduleId: string) => game.modules.get(moduleId)?.active === true;
const key = (s: unknown): s is string => typeof s === "string" && s.length <= 64 &&
  /^[a-z0-9]/.test(s) && !/[^a-z0-9_-]/.test(s);
const own = (value: object, field: string | number): unknown => Object.getOwnPropertyDescriptor(value, field)?.value;

export function registerImportAdapter(adapter: unknown): () => void {
  if (!adapter || typeof adapter !== "object" || Array.isArray(adapter) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(adapter)) || Reflect.ownKeys(adapter).length !== 5)
    throw new ImportAdapterError("invalid");
  const moduleId = own(adapter, "moduleId"), id = own(adapter, "id"), name = own(adapter, "name");
  const extensions = own(adapter, "extensions"), convert = own(adapter, "convert");
  const slug = typeof moduleId === "string" && typeof id === "string" && id.startsWith(`${moduleId}--`) ?
    id.slice(moduleId.length + 2) : undefined;
  if (!key(moduleId) || typeof id !== "string" || !key(slug) || slug.includes("--") ||
      typeof name !== "string" || name.length > 128 || !name.trim() || /[<>\p{Cc}\p{Cf}\p{Cs}]/u.test(name) ||
      !Array.isArray(extensions) || extensions.length < 1 || extensions.length > 16 || typeof convert !== "function" ||
      entries.has(id) || entries.size >= 128)
    throw new ImportAdapterError("invalid");
  const suffixes: string[] = [];
  for (let i = 0; i < extensions.length; i++) {
    const ext = own(extensions, i);
    if (typeof ext !== "string" || !ext.length || ext.length > 16 || /[^a-z0-9]/.test(ext) || suffixes.includes(ext))
      throw new ImportAdapterError("invalid");
    suffixes.push(ext);
  }
  if (!active(moduleId)) throw new ImportAdapterError("unavailable");

  const entry: Entry = {choice: Object.freeze({moduleId, id, name: name.trim(), extensions: Object.freeze(suffixes)}),
    convert: convert as ImportAdapter["convert"]};
  entries.set(id, entry);
  return () => {
    if (entries.get(id) !== entry) return;
    entries.delete(id);
    entry.cancel?.();
  };
}

function director() {
  try { requireDirector(); }
  catch { throw new ImportAdapterError("unavailable"); }
}

// Only the wizard receives these immutable selection handles, never the converters.
export function listImportAdapters(): readonly Choice[] {
  try { director(); }
  catch { return []; }
  return [...entries.values()].filter(e => !e.busy && active(e.choice.moduleId)).map(e => e.choice);
}

const typedArray = Object.getPrototypeOf(Uint8Array.prototype);
const typedTag = Object.getOwnPropertyDescriptor(typedArray, Symbol.toStringTag)!.get!;
const typedSize = Object.getOwnPropertyDescriptor(typedArray, "byteLength")!.get!;
const typedBuffer = Object.getOwnPropertyDescriptor(typedArray, "buffer")!.get!;

function outputCopy(output: unknown): Uint8Array {
  // Use real typed-array slots, not metadata supplied by the module.
  if (!ArrayBuffer.isView(output) || typedTag.call(output) !== "Uint8Array" ||
      !(typedBuffer.call(output) instanceof ArrayBuffer))
    throw new ImportAdapterError("archive");
  const size = typedSize.call(output);
  if (size < 22 || size > IMPORT_FILE_LIMIT) throw new ImportAdapterError("archive");
  return new Uint8Array(output as Uint8Array);
}

function currentEntry(choice: Choice) {
  director();
  const entry = entries.get(choice.id);
  if (!entry || entry.choice !== choice || !active(choice.moduleId)) throw new ImportAdapterError("unavailable");
  return entry;
}

export async function readAdaptedImport(choice: Choice, file: File, share: boolean) {
  const entry = currentEntry(choice);
  const gm = game.user.id, world = game.world.id;
  const check = () => {
    if (currentEntry(choice) !== entry || game.user.id !== gm || game.world.id !== world)
      throw new ImportAdapterError("unavailable");
  };
  if (share !== true) throw new ImportAdapterError("consent");
  if (!(file instanceof File) || !file.size || file.size > IMPORT_FILE_LIMIT ||
      file.name.lastIndexOf(".") < 0 || !choice.extensions.includes(file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase()))
    throw new ImportAdapterError("file");
  if (entry.busy) throw new ImportAdapterError("busy");
  entry.busy = true;
  let running: Promise<Uint8Array> | undefined;
  try {
    // Blob.arrayBuffer allocates an independent copy; neither File nor File metadata leaves the host.
    const source = new Uint8Array(await Blob.prototype.arrayBuffer.call(file));
    if (source.byteLength !== file.size) throw new ImportAdapterError("file");
    check();
    const started = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let accepting = true;
    const interrupted = new Promise<never>((_, reject) => {
      entry.cancel = () => reject(new ImportAdapterError("unavailable"));
      timer = setTimeout(() => reject(new ImportAdapterError("timeout")), TIMEOUT);
    });
    const convert = entry.convert;
    running = Promise.resolve().then(async () => {
      check();
      let output: unknown;
      try { output = await convert(source); }
      catch { throw new ImportAdapterError("conversion"); }
      check();
      // The timer cannot preempt synchronous JS; also reject a result that beat a delayed timer.
      if (!accepting || performance.now() - started >= TIMEOUT) throw new ImportAdapterError("timeout");
      return outputCopy(output);
    });
    let zip: Uint8Array;
    try { zip = await Promise.race([running, interrupted]); }
    finally {
      accepting = false;
      clearTimeout(timer);
      entry.cancel = undefined;
    }
    check();
    let transfer: Awaited<ReturnType<typeof readZip>>;
    try {
      // Same source envelope and strict native reader as readImport, without its legacy conversion.
      if (sourceZipKind(zip) !== "transfer") throw new ImportAdapterError("archive");
      transfer = await readZip(zip);
    } catch { throw new ImportAdapterError("archive"); }
    check();
    return transfer;
  } finally {
    // Do not start a second conversion while timed-out module code is still running.
    const release = () => { entry.busy = false; };
    if (running) void running.then(release, release);
    else release();
  }
}
