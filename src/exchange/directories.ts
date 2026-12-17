import {browsePicker, canBrowse, canCreate, closestDirectory, discoverBuckets, field, hostBuckets, nativePicker, prepareStorage,
  type Directory} from "./directories-native";
import type {MediaCategory} from "./visual";

const scope = "pf1-reborn";
const key = "mediaDirectories";
export const legacyMediaRoot = "pf1-reborn-media";
export const directoryKeys = ["maps", "mapsPublic", "mapsPrivate", "actors", "tokens", "items", "journals", "audio"] as const;
export type DirectoryKey = typeof directoryKeys[number];
export type Directories = Record<DirectoryKey, Directory>;
export const browseKey = (category: MediaCategory): DirectoryKey => category === "scenes" ? "maps" : category;
export const uploadKey = (category: MediaCategory): DirectoryKey => category === "scenes" ? "mapsPrivate" : category;

const paths = {
  maps: "maps", mapsPublic: "maps/public", mapsPrivate: "maps/private",
  actors: "actors", tokens: "tokens", items: "items", journals: "journals", audio: "audio"
} satisfies Record<DirectoryKey, string>;
export const defaultDirectory = (id: DirectoryKey): Directory => ({source: "data", path: `pf1-media/${paths[id]}`});
export const defaultDirectories = (): Directories =>
  Object.fromEntries(directoryKeys.map(id => [id, defaultDirectory(id)])) as Directories;

export const sensitiveMediaName = /^(?:config(?:uration)?s?|credentials?|access[-_ ]?tokens?|api[-_ ]?keys?|client[-_ ]?secrets?|passwords?|secrets?|sessions?|settings)$|\.(?:db|ldb|sst|json|jsonl|sqlite[23]?|pem|key|env|log|ini|conf|ya?ml|bak)(?:\.|$)/i;
const reserved = /^(?:data|systems|modules|worlds|config|logs|backups|storage|core|public|templates|fonts|icons|canvas|cards|nue|sounds|toolclips|tours|ui|scripts|css|styles|lang)$/i;
const badChars = /[\\/:*?"<>|%#\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
const device = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const utf8 = new TextEncoder();
function safeSegment(segment: string): boolean {
  return !!segment && segment.trim() === segment && !segment.startsWith(".") && !segment.endsWith(".") &&
    !badChars.test(segment) && !device.test(segment) && !sensitiveMediaName.test(segment);
}

function safeDirectoryPath(path: unknown, source: Directory["source"]): path is string {
  if (typeof path !== "string" || !path || path.length > 768 || utf8.encode(path).length > 768) return false;
  const parts = path.split("/");
  return parts.length <= 24 && (source !== "data" || !reserved.test(parts[0].normalize("NFKC"))) &&
    parts.every(part => utf8.encode(part).length <= 240 && safeSegment(part) && safeSegment(part.normalize("NFKC"))) &&
    parts.map(encodeURIComponent).join("/").length <= 1700;
}

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function parseDirectory(value: unknown, buckets: readonly string[]): Directory | undefined {
  if (!record(value)) return;
  const source = field(value, "source"), path = field(value, "path");
  if (source !== "data" && source !== "s3" || !safeDirectoryPath(path, source)) return;
  const fields = Reflect.ownKeys(value);
  if (source === "data") return fields.length === 2 ? {source, path} : undefined;
  const bucket = field(value, "bucket");
  if (fields.length === 3 && typeof bucket === "string" && buckets.includes(bucket)) return {source, bucket, path};
}

export function validDirectories(value: unknown): boolean {
  try {
    if (!record(value) || Reflect.ownKeys(value).length !== directoryKeys.length) return false;
    const buckets = hostBuckets();
    return directoryKeys.every(id => !!parseDirectory(field(value, id), buckets));
  } catch { return false; }
}

type Settings = {
  get(scope: string, key: string): unknown;
  set(scope: string, key: string, value: Directories): Promise<unknown>;
  register(scope: string, key: string, config: {name: string; scope: "world"; config: false;
    type: ObjectConstructor; default: Directories}): void;
  registerMenu(scope: string, key: string, config: {name: string; label: string; hint: string; icon: string;
    restricted: true; type: typeof foundry.applications.api.DialogV2}): void;
};
const settings = () => typeof game === "undefined" ? undefined : game.settings as unknown as Settings | undefined;
export function configuredDirectories(): unknown {
  try { return settings()?.get(scope, key); }
  catch { return undefined; } // Offline/older hosts do not register this setting.
}

export function configuredDirectory(value: unknown, id: DirectoryKey, buckets = hostBuckets()): Directory | undefined {
  return parseDirectory(field(value, id), buckets);
}

const say = (zh: string, en: string) => /^(cn|zh)(-|$)/i.test(game.i18n.lang) ? zh : en;
const title = () => say("资源目录管理", "Media directories");
const gm = () => game.user?.isGM === true;
const names: Record<DirectoryKey, readonly [string, string]> = {
  maps: ["地图", "Maps"], mapsPublic: ["公版地图", "Public-domain maps"], mapsPrivate: ["私有地图", "Private maps"],
  actors: ["角色立绘", "Actor portraits"], tokens: ["令牌", "Tokens"], items: ["物品", "Items"],
  journals: ["日志", "Journals"], audio: ["音频", "Audio"]
};

function mountPanel(container: HTMLElement) {
  const tracked = configuredDirectories(), buckets = hostBuckets();
  const doc = container.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "") => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const button = (label: string, click: () => void) => {
    const node = el("button", label);
    node.type = "button";
    node.addEventListener("click", click);
    return node;
  };
  const option = (select: HTMLSelectElement, value: string, label: string) => {
    const node = el("option", label);
    node.value = value;
    select.add(node);
  };
  const status = el("p");
  status.setAttribute("role", "status");
  const root = el("div");
  let busy = false;
  const edits: {id: DirectoryKey; read(): unknown; reset(dir: Directory): void}[] = [];
  const run = (action: () => Promise<void>) => {
    if (busy || !gm() || !root.isConnected) return;
    busy = true;
    status.textContent = "";
    void action().catch(() => {
      status.textContent = say("操作失败：请检查权限、资源目录和宿主存储配置。", "Operation failed. Check permissions, directories, and host storage configuration.");
    }).finally(() => { busy = false; });
  };
  root.append(el("p", say(
    "仅接受用户资源相对目录。COS/OSS/R2/S3 由宿主配置，cosfs 挂载到 Data 下后选择 Data。未分类的地图导入私有地图目录；目录名称不控制访问权限。",
    "Use relative media directories. Configure COS/OSS/R2/S3 on the host; use Data for a cosfs mount under Data. Unclassified map imports go to Private maps; the directory name does not control access.")));
  if (tracked !== undefined && !validDirectories(tracked)) root.append(el("p", say(
    "现有设置无效或宿主桶不可用，请重设对应项后保存。", "Existing settings are invalid or a host bucket is unavailable. Reset the affected rows and save.")));

  for (const id of directoryKeys) {
    const group = el("fieldset");
    const source = el("select"), path = el("input");
    const label = say(...names[id]);
    group.append(el("legend", label));
    source.setAttribute("aria-label", `${label} — ${say("来源", "Source")}`);
    path.setAttribute("aria-label", `${label} — ${say("目录", "Directory")}`);
    path.type = "text";
    path.placeholder = defaultDirectory(id).path;
    path.maxLength = 768;
    option(source, "", say("选择来源", "Select source"));
    option(source, "data", "Data");
    for (const bucket of buckets) option(source, `s3:${bucket}`, `S3 · ${bucket}`);
    const reset = (dir: Directory) => {
      source.value = dir.source === "data" ? "data" : `s3:${dir.bucket}`;
      path.value = dir.path;
    };
    const initial = configuredDirectory(tracked, id, buckets);
    if (initial || tracked === undefined) reset(initial ?? defaultDirectory(id));
    const read = () => source.value.startsWith("s3:") ? {source: "s3", bucket: source.value.slice(3), path: path.value} :
      {source: source.value, path: path.value};
    edits.push({id, read, reset});
    const open = button(say("打开 FilePicker", "Open FilePicker"), () => run(async () => {
      const directory = parseDirectory(read(), hostBuckets()), Picker = nativePicker();
      if (!directory || !Picker || !canBrowse()) throw new Error("Directory browse unavailable.");
      const target = await closestDirectory(Picker, directory, () => root.isConnected && gm() && canCreate());
      if (!root.isConnected || !gm() || !canBrowse()) return;
      if (target.path !== directory.path) status.textContent = say(
        "目录不可用，已打开最接近的可访问上级。", "Directory unavailable; opening the closest accessible parent.");
      const picker = new Picker({current: "/", type: "any", allowUpload: canCreate(), callback: () => {}});
      await browsePicker(picker, target);
      if (!root.isConnected || !gm() || !canBrowse()) return;
      const window = doc.defaultView as (Window & {id?: string}) | null;
      await picker.render({force: true, window: {windowId: window?.id}});
    }));
    open.disabled = !canBrowse();
    group.append(source, path, open, button(say("重设本项", "Reset row"), () => {
      if (gm() && !busy) reset(defaultDirectory(id));
    }));
    root.append(group);
  }

  root.append(button(say("恢复全部默认", "Restore all defaults"), () => {
    if (!gm() || busy) return;
    for (const edit of edits) edit.reset(defaultDirectory(edit.id));
    status.textContent = say("已恢复默认草稿，保存后生效；不会搬动现有文件。", "Defaults loaded. Save to apply; existing files are not moved.");
  }), button(say("保存目录", "Save directories"), () => run(async () => {
    const draft: Partial<Directories> = {}, available = hostBuckets();
    for (const edit of edits) {
      const row = parseDirectory(edit.read(), available);
      if (!row) {
        status.textContent = say(`目录无效：${names[edit.id][0]}`, `Invalid directory: ${names[edit.id][1]}`);
        return;
      }
      draft[edit.id] = row;
    }
    if (!validDirectories(draft) || !gm()) return;
    await settings()!.set(scope, key, draft as Directories);
    status.textContent = say("目录已保存。", "Directories saved.");
  })), status);
  container.replaceChildren(root);
}

export function initDirectories(): void {
  const host = settings();
  if (!host) return;
  Hooks.on("ready",()=>void prepareStorage());
  host.register(scope, key, {name: title(), scope: "world", config: false, type: Object, default: defaultDirectories()});
  const Dialog = foundry.applications.api.DialogV2;
  class DirectoryMenu extends Dialog {
    constructor() {
      super({window: {title: title(), resizable: true}, position: {width: 660}, modal: false,
        content: '<div data-reborn-directory-settings></div>',
        buttons: [{action: "close", label: say("关闭", "Close"), type: "button"}]});
    }

    override async render(options: {force: true}): Promise<unknown> {
      if (gm()) {
        try { await discoverBuckets(); }
        catch (error) {
          console.warn("PF1 Reborn | S3",error);
          ui.notifications.warn(say("无法列出对象存储桶，仍可管理本地目录。","Could not list buckets. Local directories remain available."));
        }
      }
      if (!gm()) return;
      const result = await super.render(options);
      const body = this.element?.querySelector<HTMLElement>("[data-reborn-directory-settings]");
      if (body && !body.childElementCount && gm()) mountPanel(body);
      return result;
    }
  }
  host.registerMenu(scope, "mediaDirectoriesMenu", {name: title(), label: say("管理目录", "Manage directories"),
    hint: say("选择此世界使用的 Data/S3 资源目录。", "Choose this world's Data/S3 media directories."),
    icon: "fa-solid fa-folder-open", restricted: true, type: DirectoryMenu});
}
