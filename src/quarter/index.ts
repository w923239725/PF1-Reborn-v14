import { designated, type Actor } from "../character/actor";
import { allowHandoff, invalidateHandoff, ledger } from "../economy/ledger";
import { report, requireDirector, scope } from "../lab/authority";
import { LabError } from "../lab/settlement";
import { searchable } from "../library";
import { confirm } from "../spells/display";
import { approve, say } from "./orders";
import { availableBox, invalidatePanel, openParty, retire, sweep, urgent } from "./panel";
import { burden, chest, dropped, emptyRoster, enabled, roster } from "./state";

let queued=false;
const lastWeight=new WeakMap<Actor,string>();
function refreshLoads() {
  invalidatePanel();
  if (queued || !game.ready) return;
  queued=true;
  queueMicrotask(()=>{
    queued=false;
    for (const a of game.actors) if (a.system.build || a.system.masterLink || a.system.bond) {
      const key=`${game.settings.get(scope,"loadMode")}:${burden(a.id)}`;
      if (lastWeight.get(a)===key) continue;
      a.reset();
      a.render(false);
      lastWeight.set(a,key);
    }
  });
}
function changed(a:Actor) {
  if (!enabled()) return;
  const r=roster();
  if (a.id===r.vault || r.members.includes(a.id) || a.system.masterLink || a.system.bond) refreshLoads();
  else if (a.system.venue==="market") invalidatePanel();
}
function notice() {
  if (!enabled() || game.settings.get(scope,"loadMode")!=="strict") return;
  const vault=game.actors.get(roster().vault);
  if (!chest(vault) || !searchable(vault)) return;
  const names=Object.keys(dropped(vault).actors).map(k=>game.actors.get(k)).filter((a):a is Actor=>!!a && a.isOwner && searchable(a)).map(a=>a.name);
  if (names.length) void confirm(say("行囊还未拾回","Packs left behind"),names.join(", ")).catch(report);
}
function add(root:HTMLElement,key:string,name:string,run:()=>Promise<unknown>) {
  if (root.querySelector(`[data-qm="${key}"]`)) return;
  const b=root.ownerDocument.createElement("button");
  b.type="button";b.dataset.qm=key;b.textContent=name;
  b.onclick=async()=>{
    if (b.disabled) return;
    b.disabled=true;
    try {await run();}
    catch (error) {report(error);}
    finally {b.disabled=false;}
  };
  root.append(b);
}
export function guardHandoff(setting:{key:string}) {
  if (setting.key!==`${scope}.externalTrade` && setting.key!==`${scope}.partyRoster`) return;
  try {
    requireDirector();
    if (setting.key===`${scope}.externalTrade` && !allowHandoff()) throw new LabError("Pending");
  } catch (error) {report(error);return false;}
}
export function lootControls(a:Actor,root:HTMLElement) {
  if (!availableBox(a)) return;
  add(root,"urgent",say("急用先拿","Take now"),()=>urgent(a));
  add(root,"sweep",say("剩余入库","Sweep to vault"),()=>sweep(a));
  if (designated() && a.getFlag(scope,"prepBatch")) add(root,"retire",say("保留收益结案","Retire encounter"),()=>retire(a));
}
export function initHandoff() {
  // Run before private-events, whose handoff refresh performs the authoritative read.
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const) Hooks.on(event,({key})=>{
    if (key===`${scope}.labGM`) invalidateHandoff();
  });
}
export function initQuarter() {
  game.settings.register(scope,"partyRoster",{scope:"world",type:Object,config:false,default:emptyRoster,onChange:refreshLoads});
  game.settings.register(scope,"loadMode",{scope:"world",type:String,config:true,default:"light",
    name:say("负重与实体币","Encumbrance & coinage"),choices:{off:say("免算","Off"),light:say("轻规则","Light"),strict:say("较真","Strict")},onChange:refreshLoads});
  const hooks=Hooks as typeof Hooks & {on(event:"preCreateSetting"|"preUpdateSetting"|"preDeleteSetting",fn:typeof guardHandoff):void};
  for (const event of ["preCreateSetting","preUpdateSetting","preDeleteSetting"] as const) hooks.on(event,guardHandoff);
  const prime=()=>{if (designated() && game.packs.get("world.rebornledger")) void ledger().catch(report);};
  Hooks.on("ready",()=>{prime();refreshLoads();});
  for (const event of ["createSetting","updateSetting","deleteSetting"] as const) Hooks.on(event,({key})=>{
    if ([`${scope}.quartermaster`,`${scope}.labGM`,`${scope}.externalTrade`,`${scope}.economy`].includes(key)) refreshLoads();
  });
  Hooks.on("updateActor",changed);
  Hooks.on("deleteActor",changed);
  for (const key of ["createItem","updateItem","deleteItem"] as const) Hooks.on(key,i=>{if (i.parent) changed(i.parent);});
  Hooks.on("updateUser",refreshLoads);
  Hooks.on("createUser",refreshLoads);
  Hooks.on("deleteUser",refreshLoads);
  Hooks.on("userConnected",invalidatePanel);
  Hooks.on("updateToken",invalidatePanel);
  Hooks.on("deleteToken",invalidatePanel);
  Hooks.on("updateCombat",invalidatePanel);
  const visibility=Hooks as typeof Hooks & {on<T>(key:string,fn:(doc:T,changes:object)=>void):void};
  const affectsVault=(rows:Iterable<LabToken|LabCombatant>,delta?:object)=>{
    if (delta && !("hidden" in delta || "actorId" in delta || "tokenId" in delta)) return;
    const id=enabled() && roster().vault;
    if (id && (delta && ("actorId" in delta || "tokenId" in delta) || [...rows].some(p=>p.actorId===id || p.actor?.id===id || "token" in p && p.token?.actorId===id))) refreshLoads();
  };
  for (const key of ["createToken","updateToken","deleteToken","createCombatant","updateCombatant","deleteCombatant"])
    visibility.on<LabToken|LabCombatant>(key,(p,delta)=>affectsVault([p],key.startsWith("update")?delta:undefined));
  for (const key of ["createScene","deleteScene"]) visibility.on<LabScene>(key,s=>affectsVault(s.tokens));
  for (const key of ["createCombat","deleteCombat","updateCombat"]) visibility.on<foundry.documents.Combat>(key,c=>affectsVault(c.combatants??c.turns));
  Hooks.on("canvasTearDown",notice);
  Hooks.on("deleteCombat",notice);
  Hooks.on("updateCombat",(c,changes)=>{if ("round" in changes && !c.started) notice();});
  Hooks.on("deleteToken",token=>{if (token.actor?.isOwner) notice();});
  Hooks.on("renderActorDirectory",(_,html)=>{
    if (enabled()) add(html.querySelector<HTMLElement>(".directory-header")??html,"open",say("团队经济管理面板","Party Economy Manager"),openParty);
  });
  Hooks.on("renderCreatureSheet",({actor:a},html)=>{
    const root=html.querySelector<HTMLElement>("[data-market]");
    if (root) lootControls(a,root);
  });
  Hooks.on("renderChatMessageHTML",(m,html)=>{
    if (enabled() && designated() && !m.blind && m.isContentVisible && m.whisper.includes(game.user.id) && m.getFlag(scope,"quarterOrder"))
      add(html,"approve",`${say("审批团队操作","Review team order")} #${m.id.slice(-6)}`,()=>approve(m));
  });
}
