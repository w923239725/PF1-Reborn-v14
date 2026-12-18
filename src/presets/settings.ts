import { z } from "zod";
import { validRule, type Rule } from "../character/house";
import { baseline } from "../spells/schema";
import { checkGM, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { turnWrite } from "../lab/turn";
import { pending } from "../lab/battle-state";
import { ensureSettled, equal } from "../economy/ledger";
import { portableBars, validBars } from "../hud/bars-state";
import { validDirectories } from "../exchange/directories";
import { cursorDefault, preferences, prereqModes, reactionModes, sheetDensities, sheetShapes, themes } from "../preferences";
import { validLocales, canonicalLanguage, isActorLocaleKey, type Locales } from "../content/locale";
import { catalogById, publicName } from "../content/catalog";
import { policySchema } from "../governance/policy";
import { extensionSkinId, validPalette } from "../sdk/skin";

export const limit=1024*1024;
const identifier=z.string().regex(/^[A-Za-z][\w-]{0,79}$/).refine(k=>!(k in Object.prototype));
const row=z.strictObject({module:identifier,key:identifier,scope:z.enum(["client","world"]),value:z.json()});
const entries=z.array(row).max(500);
const schema=z.strictObject({format:z.literal("pf1-reborn.preferences"),version:z.literal(1),entries});
export type Setting=z.infer<typeof row>;
type Ref=Omit<Setting,"value">;
type Registration={namespace:string;key:string;scope:string;config?:boolean;type?:unknown;choices?:unknown;
  range?:{min:number;max:number;step?:number};name?:string;hint?:string};
declare const game:{
  settings:{settings:Map<string,Registration>;get(module:string,key:string):unknown;set(module:string,key:string,value:unknown):Promise<unknown>};
  modules:{get(id:string):{active:boolean}|undefined};world:{id:string};user:{id:string};
  i18n:{localize(k:string):string};combats:Iterable<foundry.documents.Combat>;
};
const unsafe=/secret|credential|auth|token|api.?key|key|password|passwd|passphrase|private|bearer|cookie|session|login|oauth|server|connection|host|url|endpoint|webhook|proxy|account|email|user|owner|permission|access|allowwrite|role|admin|gm|gamemaster|player|uuid|(?:^|[_-])id|id$|actor|scene|folder|journal|macro|script|world|campaign|combat|history|ledger|receipt|cache|migration|snapshot|backup|registry|socket|密钥|令牌|密码|凭据|秘钥|授权|口令|玩家|用户|主持人|权限/i;
const unsafeText=/(?:\b[A-Za-z0-9]{16}\b|(?:Actor|Item|Scene|Token|User|JournalEntry|Compendium)\.|@UUID\[|https?:\/\/|(?:token|api.?key|password|secret)\s*[:=]|\[\[|<[^>]+>)/i;
function sensitive(label?:string) {
  return !!label && (unsafe.test(label) || unsafe.test(game.i18n.localize(label)));
}
const ids=new Set(baseline.map(s=>s.docId));
const translations=z.record(z.string().refine(id=>ids.has(id)),z.strictObject({
  name:z.string().trim().min(1).max(256),description:z.string().max(50000).optional()
}));
const system=new Map<string,string>(preferences.map(p=>[p.key,p.scope]));
// Capture consent belongs to the table, including its individual channels, never to a portable preset.
for (const key of system.keys()) if (key.startsWith("chronicle")) system.delete(key);
// Importing a preset must not grant a player new write privileges.
system.delete("creationApproval");
system.delete("hpPermission");
system.set("actionBars","client");
system.set("mediaDirectories","world");
const privateText=/(?:\b(?=[A-Za-z0-9]{16}\b)(?=\w*\d)(?=\w*[a-z])[a-z0-9]{16}\b|(?:Actor|Item|Scene|Token|User|JournalEntry|Compendium)\.[a-z0-9_-]+|https?:\/\/|(?:token|api.?key|password|secret)\s*[:=])/i;
system.set("house","world");
system.set("governance","world");
system.set("translations","world");
system.set("locales","world");
system.set("contentLanguage","client");
export const address=(r:Ref)=>`${r.module}.${r.key}`;
export function group(r:Ref) {
  return r.module!==scope?`mod:${r.module}`:r.key==="locales"?"translations":["translations","house"].includes(r.key)?r.key:r.scope;
}
function registration(r:Ref) {
  const s=game.settings.settings.get(address(r));
  if (!s || s.namespace!==r.module || s.key!==r.key || s.scope!==r.scope) return;
  if (r.module===scope) return system.get(r.key)===r.scope?s:undefined;
  if (r.module==="core" || !game.modules.get(r.module)?.active || s.config!==true ||
      unsafe.test(r.key) || sensitive(s.name) || sensitive(s.hint) ||
      /(?:Key|Id|IDs|UUID|ID|Ref|Path|Data|Log|State|Config|Storage|Sync|Code|Address|Port|Seed)/.test(r.key)) return;
  if (s.choices && (typeof s.choices!=="object" || Object.entries(s.choices).some(([k,v])=>
    unsafeText.test(k) || unsafe.test(k) || typeof v!=="string" || sensitive(v)))) return;
  if (s.type===Boolean || s.type===Number || (s.type===String && s.choices && typeof s.choices==="object")) return s;
}
function allowed(r:Setting,local=false) {
  const s=registration(r);
  if (!s) return false;
  const v=r.value;
  if (r.module===scope) {
    if (r.key==="actionBars") return validBars(v,local);
    if (r.key==="xpMode") return typeof v==="string" && ["milestone","fast","medium","slow"].includes(v);
    if (r.key==="searchLimit") return typeof v==="number" && Number.isInteger(v) && v>=5 && v<=30;
    if (r.key==="mediaDirectories") return validDirectories(v);
    if (r.key==="uiScale") return typeof v==="string" && ["90","100","115","130"].includes(v);
    if (r.key==="loadMode") return v==="off" || v==="light" || v==="strict";
    if (r.key==="timeMode") return v==="narrative" || v==="strict";
    if (r.key==="woundsPC" || r.key==="woundsNPC") return v==="off" || v==="standard" || v==="double";
    if (r.key==="governance") return policySchema.safeParse(v).success;
    // Keep unavailable appearance IDs portable; the live appearance resolver supplies the fallback.
    if (r.key==="theme") return v==="legacy" || themes.some(theme=>theme===v) || extensionSkinId(v);
    if (r.key==="sheetShape") return sheetShapes.some(shape=>shape===v);
    if (r.key==="sheetDensity") return sheetDensities.some(density=>density===v);
    if (r.key==="sheetLayout") return v==="classic-pf1" || v==="modern-dashboard" ||
      typeof v==="string" && /^[a-z0-9][a-z0-9_-]{0,79}--[a-z][a-z0-9-]{0,79}$/.test(v);
    if (r.key==="customPalette") return validPalette(v);
    if (r.key==="cursorPack") return v===cursorDefault || v==="off" || extensionSkinId(v);
    if (r.key==="prerequisiteMode") return prereqModes.some(mode=>mode===v);
    if (r.key==="reactionAlert") return reactionModes.some(mode=>mode===v);
    if (r.key==="contentLanguage") return v==="" || (typeof v==="string" && canonicalLanguage(v)===v);
    if (r.key==="locales") {
      if (!validLocales(v)) return false;
      return local || Object.values(v as Locales).every(dict=>Object.entries(dict).every(([id,entry])=>
        catalogById.has(id) && Object.values(entry).every(value=>!privateText.test(value))));
    }
    if (r.key==="house") {
      const list=z.array(z.custom<Rule>(validRule)).max(64);
      const parsed=(local ? z.strictObject({entries:list,previous:list.optional(),gm:z.string().optional()}) :
        z.strictObject({entries:list})).safeParse(v);
      return parsed.success && (local || parsed.data.entries.every(rule=>!unsafeText.test(rule.reason) && !unsafeText.test(rule.target)));
    }
    if (r.key==="translations") {
      const parsed=translations.safeParse(v);
      return parsed.success && (local || Object.values(parsed.data).every(item=>
        !unsafeText.test(item.name) && !unsafeText.test(item.description??"")));
    }
    if (r.key==="settlement") return v==="chat" || v==="auto";
    if (r.key==="flow") return v==="manual" || v==="assisted" || v==="auto";
    return typeof v==="boolean";
  }
  if (s.choices && (typeof s.choices!=="object" || !Object.hasOwn(s.choices,String(v)))) return false;
  if (s.type===Boolean) return typeof v==="boolean";
  if (s.type===Number) return typeof v==="number" && Number.isFinite(v) && Math.abs(v)<=1e7 &&
    (!s.range || (v>=s.range.min && v<=s.range.max && (!s.range.step ||
      Math.abs((v-s.range.min)/s.range.step-Math.round((v-s.range.min)/s.range.step))<1e-7)));
  return typeof v==="string" && /^[a-zA-Z0-9_-]{1,32}$/.test(v) && !unsafeText.test(v);
}
export function visibleValue(r:Setting) {
  if (r.module!==scope || (r.key!=="locales" && r.key!=="translations")) return r.value;
  // Only project strings in translation data. Keep the exact local snapshot for rollback.
  return JSON.parse(JSON.stringify(r.value,(_,v)=>typeof v==="string"?publicName(v):v)) as Setting["value"];
}
function portable(r:Ref,value:unknown) {
  if (r.module===scope && r.key==="actionBars") {
    if (!validBars(value,true)) throw new LabError("Invalid");
    return portableBars(value);
  }
  if (r.module===scope && r.key==="house") {
    if (!value || typeof value!=="object" || !("entries" in value)) throw new LabError("Invalid");
    return {entries:value.entries};
  }
  return value;
}
// Actor overlays require live identification checks. They travel through
// the translation importer only, not the generic preset or undo journal.
function localeSlice(value:unknown,actors:boolean):Locales {
  if (!validLocales(value)) throw new LabError("Invalid");
  return Object.fromEntries(Object.entries(value as Locales).flatMap(([code,entries])=>{
    const rows=Object.entries(entries).filter(([key])=>isActorLocaleKey(key)===actors);
    return rows.length || !actors && !Object.keys(entries).length?[[code,Object.fromEntries(rows)]]:[];
  }));
}
function readValue(r:Ref) {
  const value=game.settings.get(r.module,r.key);
  return r.module===scope && r.key==="locales"?localeSlice(value,false):value;
}
function current(r:Ref,local=false) {
  if (!registration(r)) throw new LabError("Invalid");
  const value=readValue(r);
  const item=row.parse({...r,value:local?value:portable(r,value)});
  if (!allowed(item,local)) throw new LabError("Invalid");
  if (!local) item.value=visibleValue(item);
  return item;
}
export function collect() {
  checkGM();
  const result:Setting[]=[];
  for (const s of game.settings.settings.values()) {
    if (s.scope!=="client" && s.scope!=="world") continue;
    const ref={module:s.namespace,key:s.key,scope:s.scope} as const;
    if (!identifier.safeParse(s.namespace).success || !identifier.safeParse(s.key).success || !registration(ref)) continue;
    try { result.push(current(ref)); }
    catch { console.warn("Reborn | Unsupported preset field",address(ref)); }
  }
  return result;
}
export function encode(rows:Setting[]) {
  checkGM();
  unique(rows);
  if (!rows.length || !rows.every(r=>allowed(r))) throw new LabError("Invalid");
  const value=JSON.stringify(schema.parse({format:"pf1-reborn.preferences",version:1,
    entries:rows.map(r=>({...r,value:visibleValue(r)}))}),null,2);
  if (new TextEncoder().encode(value).length>limit) throw new LabError("Invalid");
  return value;
}
export function decode(raw:string) {
  checkGM();
  if (new TextEncoder().encode(raw).length>limit) throw new LabError("Invalid");
  const data=schema.parse(JSON.parse(raw));
  const seen=new Set<string>(),missing=new Set<string>();
  const result:Setting[]=[];
  let blocked=0;
  for (const r of data.entries) {
    if (seen.has(address(r))) throw new LabError("Conflict");
    seen.add(address(r));
    if (r.module!==scope && r.module!=="core" && !game.modules.get(r.module)?.active) missing.add(r.module);
    else if (allowed(r)) result.push({...r,value:visibleValue(r)});
    else blocked++;
  }
  return {result,missing:[...missing],blocked};
}

export interface Change {before:Setting;after:Setting}
function unique(rows:Setting[]) {
  if (new Set(rows.map(address)).size!==rows.length) throw new LabError("Conflict");
}
async function preflight(changes:Change[]) {
  unique(changes.map(c=>c.after));
  if (changes.some(c=>c.after.module===scope && c.after.key==="externalTrade")) await ensureSettled();
  if (changes.some(c=>c.after.module===scope && c.after.key==="house") && [...game.combats].some(pending)) throw new LabError("Pending");
}
export function diff(rows:Setting[]) {
  checkGM();
  unique(rows);
  return rows.flatMap(after=>{
    if (!allowed(after)) throw new LabError("Invalid");
    const before=current(after,true);
    if (equal(portable(after,visibleValue(before)),visibleValue(after))) return [];
    return [{before,after}];
  });
}
const key=()=>`${scope}.preset.v1:${game.world.id}:${game.user.id}`;
const snapshot=z.strictObject({changes:z.array(z.strictObject({before:row,after:row})).min(1).max(500),
  state:z.enum(["applying","done","undoing"]),cursor:z.int().min(0)});
type Snapshot=z.infer<typeof snapshot>;
export function saved() {
  checkGM();
  const data=localStorage.getItem(key());
  if (!data) return;
  let s:Snapshot;
  try {s=snapshot.parse(JSON.parse(data));}
  catch {throw new LabError("Conflict");}
  if (s.cursor>s.changes.length || s.changes.some(({before,after})=>address(before)!==address(after) ||
      before.scope!==after.scope)) throw new LabError("Conflict");
  return s;
}
export function discardCorrupt() {
  checkGM();
  try { saved(); }
  catch (error) {
    if (!(error instanceof LabError && error.code==="Conflict")) throw error;
    const raw=localStorage.getItem(key());
    if (raw) localStorage.setItem(`${key()}:corrupt`,raw);
    localStorage.removeItem(key());
    return;
  }
  throw new LabError("Conflict");
}
function remember(s:Snapshot) {
  checkGM();
  localStorage.setItem(key(),JSON.stringify(s));
  if (!equal(saved(),s)) throw new LabError("Uncertain");
}
async function put(expected:Setting,target:Setting,local=false) {
  checkGM();
  if (!allowed(target,local) || !equal(current(target,true),expected)) throw new LabError("Conflict");
  let value=structuredClone(target.value);
  if (target.module===scope && target.key==="locales") {
    const kept=localeSlice(game.settings.get(scope,"locales"),true);
    const merged=localeSlice(value,false);
    for (const [code,rows] of Object.entries(kept)) merged[code]={...merged[code],...rows};
    if (!validLocales(merged)) throw new LabError("Invalid");
    value=row.shape.value.parse(merged);
  }
  await game.settings.set(target.module,target.key,value);
  checkGM();
  if (!equal(current(target,true),target)) throw new LabError("Uncertain");
}
async function restore(s:Snapshot) {
  checkGM();
  const changes=s.changes;
  await preflight(changes);
  let unknown=false;
  if (s.state==="applying" && s.cursor<changes.length) {
    const c=changes[s.cursor];
    if (!allowed(c.after)) throw new LabError("Conflict");
    // If a module normalized or refused its value, do not overwrite an
    // unrelated edit. Still compensate all earlier confirmed writes.
    const live=readValue(c.after);
    if (equal(live,c.after.value)) s.cursor++;
    else if (!equal(live,c.before.value)) unknown=true;
  }
  if (s.state==="undoing" && s.cursor && equal(current(changes[s.cursor-1].before,true),changes[s.cursor-1].before)) s.cursor--;
  for (const c of changes.slice(0,s.cursor)) {
    if (!allowed(c.before,true) || !allowed(c.after) || !equal(current(c.after,true),c.after)) throw new LabError("Conflict");
  }
  s.state="undoing";remember(s);
  while (s.cursor) {
    const {before,after}=changes[s.cursor-1];
    await put(after,before,true);
    s.cursor--;remember(s);
  }
  if (unknown) {
    localStorage.setItem(`${key()}:conflict`,JSON.stringify(changes));
    localStorage.removeItem(key());
    throw new LabError("Uncertain");
  }
  localStorage.removeItem(key());
}
export async function rollback(expected:Snapshot) {
  await turnWrite(async()=>{
    if (!equal(saved(),expected)) throw new LabError("Conflict");
    await restore(structuredClone(expected));
  });
}
export async function apply(changes:Change[]) {
  await turnWrite(async()=>{
    checkGM();
    await preflight(changes);
    const prior=saved();
    if (prior && prior.state!=="done") throw new LabError("Pending");
    if (!changes.length || !equal(changes,diff(changes.map(c=>c.after)))) throw new LabError("Conflict");
    const s:Snapshot={changes,state:"applying",cursor:0};
    remember(s);
    try {
      for (const {before,after} of changes) {
        await put(before,after);
        s.cursor++;remember(s);
      }
      for (const {after} of changes) if (!equal(current(after,true),after)) throw new LabError("Conflict");
      s.state="done";remember(s);
    } catch (error) {
      await restore(s);
      if (prior) remember(prior);
      throw error;
    }
  });
}
