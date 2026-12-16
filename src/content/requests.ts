import { checkGM, report } from "../lab/authority";
import { activeTurn, requireTurn } from "../lab/turn";
import { disabled, member, pending } from "../lab/battle-state";
import { signature } from "../lab/battle";
import { LabError } from "../lab/settlement";
import { difficulty, usesLeft, useTechnique } from "../lab/actions";
import { technique } from "../rules/technique";
import { castMenu, checkInnate } from "../spells/cast";
import { devices } from "../spells/consumable";
import { deviceMenu } from "../spells/device-panel";
import { confirm } from "../spells/display";
import { byId } from "../spells/catalog";
import { visibleToken } from "../summaries";
import { itemView } from "./view";
import { decision } from "../governance/policy";

// A bridge request has no write capability. Only the local GM can open the native action flow.
const requests=new Set<string>();
export async function requestItemUse(actorId:string,itemId:string,targets:string[]=[]) {
  checkGM();
  const turn=activeTurn();
  if (!turn || !Array.isArray(targets) || targets.length>100 || new Set(targets).size!==targets.length ||
      targets.some(id=>typeof id!=="string") || typeof itemId!=="string") throw new LabError("Invalid");
  const {actor,token,combat}=turn,scene=token.parent;
  const tokenUUID=`Scene.${scene.id}.Token.${token.id}`;
  const item=actor.items.get(itemId);
  if (!item || (actorId!==tokenUUID && (!token.actorLink || actorId!==actor.id)) ||
      !actor.isOwner || item.parent!==actor || item.system.reserved) throw new LabError("Unavailable");
  const spell=item.type==="spell" && byId.get(item.system.contentId??"");
  const device=token.actorLink && item.type==="gear" && devices(actor).some(d=>d.use.id===itemId);
  if (!spell && !device && (!usesLeft(actor,item) || item.system.technique?.manual)) throw new LabError("Manual");
  const owner=game.user,proof=signature(turn);
  // A technique can immediately roll against the current map selection. Show and pin it, even when omitted by the bridge.
  const selected=targets.length?targets.map(id=>scene.tokens.get(id)):[...owner.targets].map(t=>t.document);
  if (selected.length>100) throw new LabError("Invalid");
  if (!spell && !device && item.system.technique?.spell) {
    const innate=byId.get(item.system.technique.spell);
    if (!innate) throw new LabError("Manual");
    const config=technique.parse(item.system.technique);
    checkInnate(config,innate,selected.length);
    difficulty(actor,config);
  }
  const verify=()=>{
    checkGM();
    const check=decision();
    if ([item.system,{contentId:item.system.technique?.spell},{contentId:item.system.product?.recipe?.spell}]
      .some(ref=>check(ref).availability!=="allowed")) throw new LabError("Blocked");
    const live=requireTurn(turn.stamp);
    if (game.user!==owner || pending(combat) || live.actor!==actor || live.token!==token || !actor.isOwner ||
        !combat.combatant || disabled(combat,member(combat,combat.combatant.id)) ||
        !visibleToken(scene,token) || actor.items.get(itemId)!==item || !item.visible ||
        !item.testUserPermission(owner,"OBSERVER") || selected.some(t=>!t || !visibleToken(scene,t)) ||
        signature(live)!==proof) throw new LabError("Conflict");
    return live;
  };
  verify();
  const key=combat.id;
  if (requests.has(key)) throw new LabError("Pending");
  const requestId=foundry.utils.randomID();
  requests.add(key);
  const review=async()=>{
    const zh=game.i18n.lang==="cn";
    const title=zh?"MCP · 允许投骰和预览？结算仍需 GM 确认":"MCP · Allow roll and preview? Application still requires GM approval";
    const hint=selected.length?(zh?"请先在地图选中相同目标，再确认。":"Select these same targets on the map before confirming."):"";
    if (await confirm(title,`${token.name} · ${itemView(item).name} → ${selected.map(t=>t!.name).join(", ")||"—"}\n${hint}\n${requestId}`)!==true) return;
    const live=verify();
    if (owner.targets.size!==selected.length ||
        [...owner.targets].some(t=>!t.isVisible || !selected.includes(t.document))) throw new LabError("Manual");
    if (spell) return castMenu(live,"assisted",spell.id,true);
    if (device) return deviceMenu(live,itemId);
    return useTechnique(actor,itemId,true);
  };
  void review().catch(report).finally(()=>requests.delete(key));
  return Object.freeze({status:"pending" as const,requestId});
}
