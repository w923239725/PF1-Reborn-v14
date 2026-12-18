import { scope } from "../lab/authority";
import { scaleValue, uiScales } from "./policy";

type Value = string | boolean | number;
type Config = {
  name: string; hint?: string; scope: "client" | "world"; config: boolean; default: Value;
  type: StringConstructor | BooleanConstructor; choices?: Record<string, string>; onChange?: () => void;
};
export const settings = () => game.settings as unknown as {
  get(namespace: string, key: string): unknown;
  set(namespace: string, key: string, value: Value): Promise<unknown>;
  register(namespace: string, key: string, config: Config): void;
};
export const say = (zh: string, en: string) => /^(?:cn|zh)(?:$|[-_])/i.test(game.i18n.lang) ? zh : en;
export const read = (key: string) => settings().get(scope, key);
export const write = (key: string, value: Value) => settings().set(scope, key, value);
export const fullGM = (user = game.user) => user.isGM &&
  (user.role ?? game.data.users.find(entry => entry._id === user.id)?.role) === CONST.USER_ROLES.GAMEMASTER;

export const setupState = "uxSetupState";
export const clientUX = {uiScale: "100", highContrast: false, glossary: true} as const;

export function autoTrackerOn() {
  return game.settings.settings.has(`${scope}.autoTracker`) && read("autoTracker") === true;
}

function apply(doc: Document) {
  const scale = scaleValue(read("uiScale"));
  doc.documentElement.style.setProperty("--reborn-ui-scale", String(scale));
  doc.documentElement.toggleAttribute("data-reborn-ui-zoom", scale !== 1);
  doc.documentElement.toggleAttribute("data-reborn-high-contrast", read("highContrast") === true);
  doc.documentElement.toggleAttribute("data-reborn-glossary", read("glossary") === true);
}

function refresh() {
  const docs = new Set([document]);
  for (const app of foundry.applications.instances?.values() ?? []) {
    if (app.element?.ownerDocument) docs.add(app.element.ownerDocument);
  }
  for (const doc of docs) if (!doc.defaultView?.closed) apply(doc);
}

export function initPreferences() {
  const register = (key: string, config: Config) => settings().register(scope, key, config);
  register("timeMode",{name:say("世界时间模式","World time mode"),scope:"world",config:true,type:String,default:"narrative",
    choices:{narrative:say("轻量叙事","Narrative"),strict:say("严格模拟","Strict simulation")}});
  register("creationApproval",{name:say("玩家建卡需人工审批","Manually review player creation"),scope:"world",config:true,type:Boolean,default:false});
  register("hpPermission",{name:say("玩家生命值编辑权限","Player HP editing"),scope:"world",config:true,type:String,default:"approval",
    choices:{direct:say("所有者直接修改","Owner edits"),approval:say("提交 GM 批复","Request GM approval"),gm:say("仅 GM","GM only")},
    onChange:refreshActors});
  for (const key of ["woundsPC","woundsNPC"]) register(key,{
    name:say("伤势阈值","Wound thresholds")+" · "+key.slice(6),scope:"world",config:true,type:String,default:"off",
    choices:{off:say("关闭","Off"),standard:say("标准 ×1","Standard ×1"),double:say("重度 ×2","Severe ×2")},onChange:refreshActors});
  register("autoTracker", {name: say("新遭遇自动开启战斗追踪", "Automatically track new encounters"),
    hint: say("仅指定的在线正式 GM 启用。不会覆盖已明确关闭的战斗。", "Only the designated online full GM enables it. An explicitly disabled encounter stays disabled."),
    scope: "world", type: Boolean, default: true, config: true});
  register("uiScale", {name: say("系统界面缩放", "System UI scale"), scope: "client", type: String,
    default: clientUX.uiScale, choices: Object.fromEntries(Object.keys(uiScales).map(size => [size, `${size}%`])),
    config: true, onChange: refresh});
  register("highContrast", {name: say("系统高对比度", "High contrast for system UI"), scope: "client",
    type: Boolean, default: clientUX.highContrast, config: true, onChange: refresh});
  register("glossary", {name: say("悬停术语解释", "Glossary tooltips"), scope: "client",
    type: Boolean, default: clientUX.glossary, config: true, onChange: refresh});
  register(setupState, {name: "PF1 Reborn setup", scope: "world", type: String, default: "", config: false});
  Hooks.on("ready", refresh);
  Hooks.on("renderApplicationV2", (_, html) => {
    if (html?.ownerDocument && html.ownerDocument !== document) apply(html.ownerDocument);
  });
}

function refreshActors() {
  if (!game.ready) return;
  const actors=new Set(game.actors);
  for (const scene of game.scenes) for (const token of scene.tokens)
    if (!token.actorLink && token.actor) actors.add(token.actor);
  for (const actor of actors) if (actor.system.hp) {actor.reset();actor.render(false);}
}
