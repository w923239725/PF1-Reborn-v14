import { attackVitals, LabError, plan, remaining, sharedAttack, testLoss, undoValue } from "./settlement";
import { missed, quick } from "../chronicle/record";
import { checkGM, report, requireDirector, scope, writer, writerEpoch } from "./authority";
import { issuedSummon } from "../forms/batches";
import { writeHealth } from "./health-write";
import type { HealthWrite, Receipt, Snapshot } from "./settlement";
import { adjudicate, attackFacts, breakdown, localReport } from "./attack";
import { resolveAttack } from "../rules/attack";
import type { AttackFacts, AttackMode } from "../rules/attack";
import { readMode, rollAttack } from "./rolls";
import { isDamageType } from "../rules/mitigation";
import type { DamageType } from "../rules/mitigation";
import { turnWrite as run } from "./turn";
import { participants, pending, statuses, tactics } from "./battle-state";
import { applyMagic } from "../spells/profile";
import { mapStamp, rangedAttack, requireLine, spatialLabel } from "./space";
import { spatialStamp } from "./stamp";
import { selected } from "../rules/loadout";
import { activeStances, committedStances, recordedHold, veil } from "./relations";
import { attackDefense, authorityDie, trackHit } from "../defense/resolution";
import { obscurity, smiteDefense, tags, targetBonuses } from "../defense/state";
import { guards } from "../defense/guards";
import { activeTurn } from "./turn";
import { start, finish, signature, costFor } from "./battle";
import { interrupt } from "./clock";
import { hitChange } from "./battle-ledger";
import { events } from "./battle-state";
import { publishAttack } from "./attack";
import { confirm } from "../spells/display";
import { handledRequest, publicParticipant, readyForPrivate } from "./private-events";
import { emit, notify } from "../lifecycle";
import { sealDeath } from "../depth/health";
import { snapshot as vitals } from "../depth/rules";

const flag = `flags.${scope}`;
const text = (key: string) => game.i18n.localize(`Reborn.Lab.${key}`);
const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9]{16}$/.test(id);

function snapshot(actor: foundry.documents.Actor, forUndo = false): Snapshot {
  const token = actor.token;
  if (!token || !actor.isToken || token.actorLink || actor.type !== "npc" || actor.hasPlayerOwner && !issuedSummon(token) ||
      (!forUndo && (token.hidden || token.parent !== game.scenes.active)) ||
      game.scenes.get(token.parent.id)?.tokens.get(token.id)?.actor !== actor) {
    throw new LabError("Invalid");
  }
  const head = actor.getFlag(scope, "labHead");
  if (head != null && !validId(head)) throw new LabError("Conflict");
  const { hp: { value, temp }, nonlethal = 0, survival } = actor.system;
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(temp) || temp < 0 ||
      !Number.isSafeInteger(nonlethal) || nonlethal < 0 || nonlethal > 1000000) throw new LabError("InvalidNumber");
  if (survival?.dead !== undefined && survival.dead !== true) throw new LabError("Conflict");
  const delta = token.delta.toObject().system;
  return {
    target: actor.uuid, hp: value, temp, head: head ?? null,
    inherited: delta?.hp?.value === undefined, tempInherited: delta?.hp?.temp === undefined,
    nonlethal, nonlethalInherited: delta?.nonlethal === undefined,
    dead: survival?.dead, deadInherited: delta?.survival?.dead === undefined,
    stable:survival?.stable, stableInherited:delta?.survival?.stable===undefined
  };
}

interface RequestData {
  epoch?:string;
  spatial?:string;
  kind?: "attack";
  mode?: AttackMode;
  damageType?: DamageType;
  source: string;
  scene: string;
  token: string;
  base: string;
}

function shot(source:foundry.documents.Actor,target:LabToken) {
  const origins=[...target.parent.tokens].filter(t=>!t.hidden && t.actor===source);
  if (origins.length!==1) throw new LabError("Manual");
  const origin=origins[0];
  const combat=game.combat;
  if (combat?.turns.some(p=>(p.token===origin || p.token===target) && p.hidden)) throw new LabError("Manual");
  const cover=requireLine(origin,target)==="cover";
  rangedAttack(origin,target);
  const spatial=JSON.stringify([combat?.id,combat?.round,combat?.turn,
    ...[origin,target].map(t=>[t.id,t.level,t.elevation,t.x,t.y,t.width,t.height]),
    selected(source),combat?.getFlag(scope,"orderRevision"),mapStamp(target.parent)]);
  return {origin,spatial,cover};
}
function readRequest(message: LabMessage) {
  checkGM();
  const data = message.getFlag(scope, "labRequest") as Partial<RequestData> | undefined;
  const user = message.author;
  if ((data?.epoch!==undefined || game.settings.storage?.get("world")?.getSetting(`${scope}.labGM`)) &&
      data?.epoch!==writerEpoch()) throw new LabError("StaleTurn");
  if (!user || user.isGM || game.users.get(user.id) !== user || !validId(message.id) ||
      game.messages.get(message.id) !== message || !message.whisper.includes(game.user.id) ||
      !data || (data.kind !== undefined && data.kind !== "attack") ||
      !validId(data.source) || !validId(data.token) || !validId(data.base) ||
      data.scene !== game.scenes.active?.id) throw new LabError("Invalid");
  const source = game.actors.get(data.source);
  const token = game.scenes.active?.tokens.get(data.token);
  if (source?.type !== "character" || !source.testUserPermission(user, "OWNER") ||
      !token?.actor || token.actor.id !== data.base) throw new LabError("Invalid");
  if (!data.kind && (game.settings.storage || data.mode !== undefined || message.rolls?.length)) throw new LabError("Invalid");
  const mode = data.mode === undefined ? undefined : readMode(data.mode);
  if ((!mode || mode === "maneuver") && data.damageType !== undefined) throw new LabError("InvalidRoll");
  const facts = data.kind === "attack" ? attackFacts(message, source, token.actor, mode, data.damageType) : null;
  const combat = game.combat;
  if (combat && pending(combat)) throw new LabError("Pending");
  let spatial="";
  if (facts) {
    const position=shot(source,token);
    const {origin,cover}=position;
    spatial=position.spatial;
    if (mode && data.spatial!==spatialStamp(spatial)) throw new LabError("Conflict");
    facts.space=spatialLabel(origin,token);
    if (cover) facts.ac+=4;
  }
  if (facts && combat?.started) {
    const roster = participants(combat);
    const attackers = roster.filter(p => p.actor === source);
    const target = roster.find(p => p.token === token);
    if (target && attackers.length === 1) {
      if (mode!=="maneuver") {
        facts.tactics = tactics(combat, attackers[0], target, 100);
        if (facts.tactics.cover) facts.ac-=4;
      }
      applyMagic(combat, attackers[0], target, facts);
    }
  }
  return { user, source, token, actor: token.actor, state: snapshot(token.actor), facts,spatial };
}

function receiptFor(actor: foundry.documents.Actor, id: string) {
  return actor.getFlag(scope, `labReceipts.${id}`) as Receipt | undefined;
}
function legacyFields(receipt:Receipt|undefined) {
  return !!receipt && ("uses" in receipt || !!receipt.attack && ("uses" in receipt.attack || "tactics" in receipt.attack));
}

function tokenReceipt(id:string) {
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (token.actorLink || !token.actor) continue;
      const receipt=receiptFor(token.actor,id);
      if (receipt) return receipt;
    }
  }
}

function checkUnused(id: string) {
  // A request can be edited. Never approve it again on a different token.
  if (handledRequest(id) || game.combat && events(game.combat).some(e=>e.request===id) || tokenReceipt(id)) {
    throw new LabError("Duplicate");
  }
}

async function write(actor: foundry.documents.Actor, receipt: Receipt, before: Snapshot, after: HealthWrite) {
  checkGM();
  const undo = receipt.status === "undone";
  const noDamage = receipt.status === "resolved";
  const head = noDamage ? actor.getFlag(scope, "labHead") ?? null : undo ? null : receipt.id;
  // 14.360 can silently omit a vetoed operation from a batch. Keep HP and its
  // commit marker in one synthetic Actor update, never in separate documents.
  const token = actor.token;
  if (!token) throw new LabError("Invalid");
  const absorbed = receipt.absorbed ?? 0;
  const changeHP = receipt.loss > absorbed;
  const changeNonlethal = after.nonlethal !== undefined && before.nonlethal !== after.nonlethal;
  const changeDead = !!receipt.vitals && before.dead !== after.dead;
  const changeStable=after.stable!==undefined && before.stable!==after.stable;
  const restoreHP = undo && changeHP && receipt.inherited;
  const restoreTemp = undo && absorbed > 0 && receipt.tempInherited;
  const restoreNonlethal = undo && changeNonlethal && receipt.vitals?.nonlethalInherited;
  const restoreDead = undo && changeDead;
  const restoreStable=undo && changeStable && receipt.vitals?.stableInherited;
  if (changeNonlethal || changeDead || changeStable) requireDirector();
  if ((restoreHP && token.baseActor?.system.hp.value !== after.value) ||
      (restoreTemp && token.baseActor?.system.hp.temp !== after.temp) ||
      (restoreNonlethal && (!token.baseActor || (token.baseActor.system.nonlethal ?? 0) !== after.nonlethal)) ||
      (undo && changeStable && before.stableInherited) ||
      (restoreStable && token.baseActor?.system.survival?.stable!==after.stable) ||
      (restoreDead && (before.deadInherited || !token.baseActor || token.baseActor.system.survival?.dead !== undefined))) {
    throw new LabError("Conflict");
  }
  // Remove inherited overrides rather than pinning the prototype's current values.
  // Recursive flag updates would keep the omitted fields of a pre-1.4.33 receipt.
  const replace=undo && legacyFields(receiptFor(actor,receipt.id));
  const patch: Record<string, unknown> = { [`${flag}.labReceipts.${replace?"==":""}${receipt.id}`]: receipt };
  if (!noDamage) {
    patch[`${flag}.labHead`] = head;
    patch[`${flag}.m1Head`] = null;
  }
  if (changeHP) patch[`system.hp.${restoreHP ? "-=value" : "value"}`] = restoreHP ? null : after.value;
  if (absorbed) patch[`system.hp.${restoreTemp ? "-=temp" : "temp"}`] = restoreTemp ? null : after.temp;
  if (changeNonlethal) patch[`system.${restoreNonlethal ? "-=" : ""}nonlethal`] = restoreNonlethal ? null : after.nonlethal;
  if (changeDead) patch[`system.survival.${restoreDead ? "-=dead" : "dead"}`] = restoreDead ? null : true;
  if (changeStable) patch[`system.survival.${restoreStable?"-=":""}stable`]=restoreStable?null:after.stable;
  const result = await writeHealth(token, actor, patch);
  const current = token.actor;
  const saved = current ? receiptFor(current, receipt.id) : undefined;
  const delta = token.delta.toObject().system;
  if (!result || !current || current.system.hp.value !== after.value || current.system.hp.temp !== after.temp ||
      (current.getFlag(scope, "labHead") ?? null) !== head ||
      (!noDamage && current.getFlag(scope,"m1Head")!=null) ||
      (restoreHP && delta?.hp?.value !== undefined) || (restoreTemp && delta?.hp?.temp !== undefined) ||
      (receipt.vitals && ((current.system.nonlethal ?? 0) !== after.nonlethal || current.system.survival?.dead !== after.dead)) ||
      (changeNonlethal && delta?.nonlethal !== (restoreNonlethal ? undefined : after.nonlethal)) ||
      (changeDead && delta?.survival?.dead !== (restoreDead ? undefined : true)) ||
      (after.stable!==undefined && current.system.survival?.stable!==after.stable) ||
      (changeStable && delta?.survival?.stable!==(restoreStable?undefined:after.stable)) ||
      legacyFields(saved) || saved?.inherited !== receipt.inherited || saved.absorbed !== receipt.absorbed ||
      saved.tempInherited !== receipt.tempInherited ||
      saved.vitals?.before !== receipt.vitals?.before || saved.vitals?.after !== receipt.vitals?.after ||
      saved.vitals?.nonlethalInherited !== receipt.vitals?.nonlethalInherited ||
      saved.vitals?.stableInherited!==receipt.vitals?.stableInherited ||
      saved?.status !== receipt.status || saved.id !== receipt.id || saved.target !== receipt.target ||
      saved.loss !== receipt.loss || saved.player !== receipt.player || saved.gm !== receipt.gm) {
    throw new LabError("Uncertain");
  }
  ui.notifications.info(text(noDamage ? "Resolved" : undo ? "Undone" : "Applied"));
  notify(() => receiptSignal(token,receipt));
}

function receiptSignal(token: LabToken, receipt: Receipt) {
  const message = game.messages.get(receipt.id);
  const undo = receipt.status === "undone";
  if (message?.isContentVisible || (!message && undo && game.user.id === receipt.gm)) {
    const request = message?.getFlag(scope, "labRequest") as RequestData | undefined;
    const source = game.combat?.turns.find(p => p.actor?.id === request?.source)?.token;
    const signal = {
      actionId: receipt.id, contentId: `attack.${receipt.attack?.mode ?? "manual"}`, source,
      targets: [{ token, result: { hit: receipt.attack?.hit, critical: !!receipt.attack?.confirmation?.hit,
        damage:receipt.packets??[{ type: receipt.attack?.damageType ?? "untyped", amount: receipt.loss }] } }],
      visibility: "whisper" as const, recipients: [receipt.gm, receipt.player], blind: message?.blind ?? true
    };
    quick(token,receipt,source);
    emit(undo ? "actionUndone" : "actionResolved", signal);
  }
}

async function review(message: LabMessage) {
  let approved=false;
  await run(async()=>{approved=await reviewLocked(message);});
  return approved;
}

function combatRoute(request: ReturnType<typeof readRequest>) {
  const combat = game.combat;
  const started = !!combat?.started;
  const tracker = combat?.getFlag(scope, "turnTracker");
  if (combat && !readyForPrivate(combat)) throw new LabError("Unavailable");
  if (!request.facts || !combat?.started) return {
    combat, started, tracker, origin: undefined, recipient: undefined, privateHit: null
  };
  const roster = participants(combat);
  const [origin, ...otherOrigins] = roster.filter(p => p.actor === request.source);
  const [recipient, ...otherRecipients] = roster.filter(p => p.token === request.token);
  if (!combat.active || !origin || origin.defeated || !recipient ||
      otherOrigins.length || otherRecipients.length || !request.facts.mode) throw new LabError("Manual");
  const route = { combat, started, tracker, origin, recipient };
  const window = interrupt(combat, origin.id);
  if (tracker) return { ...route, privateHit: { combat, origin, recipient, window } };

  requireDirector();
  const current = combat.combatant;
  if (!current || current.defeated || !roster.some(p => p.id === current.id) ||
      (combat.scene && combat.scene !== game.scenes.active) ||
      !publicParticipant(origin) || !publicParticipant(recipient) || window ||
      veil(combat, origin.id) || veil(combat, recipient.id) || recipient.actor.hasPlayerOwner ||
      recipient.actor.system.bond || recipient.actor.system.masterLink) throw new LabError("Manual");
  const { conceal, mirror } = obscurity(combat, origin, recipient, statuses(combat, origin.id).has("blind"));
  if (conceal || mirror || recordedHold(combat,recipient.id)) throw new LabError("Manual");
  const earned=committedStances(combat,origin.id);
  if (activeStances(combat,origin.id).some(k=>!earned.includes(k) &&
      (k==="defensive" || k==="expertise" && !request.facts?.tactics?.ranged))) throw new LabError("Manual");
  // Recheck the inputs to attackDefense without rerolling bane or other dice.
  const effects=spatialStamp(JSON.stringify([events(combat),origin.actor.uuid,recipient.actor.uuid,
    tags(origin),tags(recipient),targetBonuses(combat,origin,recipient),smiteDefense(combat,origin,recipient)]));
  return { ...route, privateHit: null, effects };
}

function needsPrivatePool(facts:AttackFacts) {
  return !!facts.guidance || !!facts.barrier || !!facts.temporary?.length ||
    Object.values(facts.components?.barriers??{}).some(Boolean) ||
    ("uses" in facts && Array.isArray(facts.uses) && facts.uses.length>0);
}

async function reviewLocked(message: LabMessage) {
  const preview = readRequest(message);
  const id = message.id;
  checkUnused(id);
  const token = preview.token;
  const route = combatRoute(preview);
  const { privateHit } = route;
  if (!privateHit && preview.facts && needsPrivatePool(preview.facts)) throw new LabError("Manual");
  const turn=activeTurn();
  if (privateHit && (!turn || turn.combat!==privateHit.combat)) throw new LabError("Manual");
  const before=privateHit && turn && signature(turn);
  const original=JSON.stringify(preview.facts);
  if (route.combat && route.origin && route.recipient && preview.facts) {
    if (privateHit && preview.facts.mode!=="maneuver") {
      if (!preview.facts.tactics) throw new LabError("Manual");
      preview.facts.percentile=preview.facts.tactics.percentile=await authorityDie(100);
    }
    await attackDefense(route.combat,route.origin,route.recipient,preview.facts);
    // A shared token receipt cannot record the private first-hit marker.
    if (!privateHit && preview.facts.firstSmite) throw new LabError("Manual");
  } else if (preview.facts && guards(preview.actor).conceal) throw new LabError("Manual");
  notify(() => declaration(message,preview.source,token,preview.facts?.mode,preview.user.id,game.user.id));
  const ruling = preview.facts && await adjudicate(preview.facts, preview.state, {
    player: preview.user.name, source: preview.source.name, target: token.name, token: token.id
  });
  if (preview.facts) {
    if (!ruling) return false;
    if (privateHit && veil(privateHit.combat,privateHit.origin.id)==="invisible" &&
        !await confirm(game.i18n.localize("Reborn.Battle.ruling"),game.i18n.localize("Reborn.Battle.breakAttack"))) return false;
  } else {
    const after = remaining(preview.state, testLoss);
    const content = game.i18n.format("Reborn.Lab.Preview", {
      player: foundry.utils.escapeHTML(preview.user.name),
      source: foundry.utils.escapeHTML(preview.source.name),
      target: foundry.utils.escapeHTML(token.name),
      token: token.id,
      before: preview.state.hp,
      after: after.value, temp: preview.state.temp, tempAfter: after.temp
    });
    const approved = await foundry.applications.api.DialogV2.confirm({
      window: { title: text("Title") }, content: `<p class="reborn-legacy">${content}</p>`, rejectClose: false
    });
    if (approved !== true) return false;
  }
  {
    const live = readRequest(message);
    checkUnused(id);
    const current = combatRoute(live);
    if (!current.privateHit && live.facts && needsPrivatePool(live.facts)) throw new LabError("Manual");
    if (live.user !== preview.user || live.source !== preview.source || live.token !== token ||
        live.actor !== preview.actor || live.spatial!==preview.spatial || JSON.stringify(live.facts) !== original ||
        current.combat !== route.combat || current.started !== route.started || current.tracker !== route.tracker ||
        current.origin !== route.origin || current.recipient !== route.recipient ||
        ("effects" in route && (!("effects" in current) || current.effects!==route.effects))) {
      throw new LabError("Conflict");
    }
    const result = preview.facts && ruling ? resolveAttack(preview.facts, ruling) : undefined;
    if (!privateHit && result?.uses.length) throw new LabError("Manual");
    if (privateHit && result && before && turn) {
      const { origin, recipient, window } = privateHit;
      const e=start(turn,origin,[recipient],"strike");
      e.private=true;
      e.ranged=result.tactics?.ranged??false;
      e.request=id;
      e.reveal=veil(turn.combat,origin.id)==="invisible";
      trackHit(e,result);
      e.summary=`${origin.token.name} → ${recipient.token.name}\n`+[...breakdown(result).children].map(el=>el.textContent).join("\n");
      e.results={[recipient.id]:{hit:result.hit,critical:!!result.confirmation?.hit,
        damage:result.mixed && result.override===null?result.mixed.packets:[{type:result.damageType??"physical",amount:result.loss}]}};
      if (!result.hit && result.die===1) missed(e.results[recipient.id]);
      e.uses=result.uses;
      if (result.loss || result.minimumNonlethal)
        e.changes.push(hitChange(recipient,remaining(live.state,result.loss),Number(result.minimumNonlethal)));
      await finish(turn,before,e,window || turn.actor===origin.actor?costFor(turn,origin,e,"standard"):undefined);
      await publishAttack(e,origin.token.name,recipient.token.name,result);
      return true;
    }
    let sealed: true | undefined;
    if (result?.hit && !live.state.dead) {
      const prior = vitals(live.actor);
      const next = { ...prior, hp: remaining(live.state, result.loss).value, survival: { ...prior.survival } };
      sealDeath(live.actor, prior, next);
      sealed = next.survival.dead;
    }
    const receipt = plan(id, game.user.id, live.user.id, preview.state, live.state, result, sealed);
    if (result?.mixed && result.override===null) receipt.packets=result.mixed.packets;
    const after = result ? attackVitals(live.state, result, sealed) : remaining(live.state, receipt.loss);
    await write(live.actor, receipt, live.state, after);
    if (result?.mixed) await publishAttack({id},preview.source.name,token.name,result);
  }
  return true;
}

function selectedTarget(source: foundry.documents.Actor) {
  const targets = [...game.user.targets];
  const target = targets[0]?.document;
  if (game.user.isGM || !source.isOwner || source.type !== "character" || game.actors.get(source.id) !== source ||
      targets.length !== 1 || !target?.actor || !targets[0].isVisible) throw new LabError("Invalid");
  return { target, state: snapshot(target.actor) };
}

async function mark(source: foundry.documents.Actor) {
  const { state } = selectedTarget(source);
  const clear = source.getFlag(scope, "attackMark") === state.target;
  const saved = await source.setFlag(scope, "attackMark", clear ? null : state.target);
  if (!saved) throw new LabError("Uncertain");
  ui.notifications.info(text(clear ? "Cleared" : "Marked"));
}

export async function request(source: foundry.documents.Actor, mode?: AttackMode, damageType?: string) {
  const gm = writer();
  if (mode==="normal" && game.combat?.started && activeTurn()?.actor===source && damageType==="physical") {
    const {sendIntent}=await import("./intents");
    return sendIntent(source,{kind:"strike",scheme:selected(source)?.id??""});
  }
  const { target } = selectedTarget(source);
  const data: RequestData = {
    source: source.id, scene: target.parent.id, token: target.id, base: target.actorId,epoch:writerEpoch()
  };
  const summary = game.i18n.format(mode ? "Reborn.Attack.Summary" : "Reborn.Lab.Summary", {
    mode: mode && game.i18n.localize(`Reborn.Attack.Mode.${mode}`),
    source: foundry.utils.escapeHTML(source.name),
    target: foundry.utils.escapeHTML(target.name), token: target.id
  });
  if (mode === "maneuver" && !Number.isSafeInteger(source.system.attack.cmb)) throw new LabError("MissingCMB");
  if (mode) {
    data.kind = "attack";
    data.mode = mode;
    if (mode !== "maneuver") {
      if (!isDamageType(damageType)) throw new LabError("InvalidRoll");
      data.damageType = damageType;
    }
  }
  const space=mode && shot(source,target).spatial;
  if (space) data.spatial=spatialStamp(space);
  const rolls = mode && await rollAttack(mode, source, target);
  if (space && shot(source,target).spatial!==space) throw new LabError("Conflict");
  if (writer() !== gm || selectedTarget(source).target !== target) throw new LabError("Conflict");
  const message = await foundry.documents.ChatMessage.create({
    ...(rolls ? {
      flavor: summary, content: `<p>${game.i18n.localize("Reborn.Attack.Original")}: <b>${rolls[0].total}</b></p>`, rolls
    } : { content: summary }),
    whisper: [gm.id, game.user.id], flags: { [scope]: { labRequest: data } }
  });
  if (!message) throw new LabError("Uncertain");
  notify(() => declaration(message,source,target,mode,game.user.id,gm.id));
  ui.notifications.info(text("Sent"));
}

function declaration(message: LabMessage, source: foundry.documents.Actor, target: LabToken,
                     mode: AttackMode | undefined, player: string, gm: string) {
  const signal = {
    actionId: message.id, contentId: `attack.${mode ?? "manual"}`,
    source: game.combat?.turns.find(p => p.actor === source)?.token,
    targets: [{ token: target }], recipients: [gm,player], blind: message.blind
  };
  emit("actionDeclared", { ...signal, visibility: "whisper" });
  if (message.rolls?.length) emit("actionRolled", { ...signal, visibility: "whisper" });
}

async function undo(actor: foundry.documents.Actor) {
  checkGM();
  const state = snapshot(actor, true);
  const receipt = state.head && receiptFor(actor, state.head);
  if (!receipt || !validId(receipt.player)) throw new LabError("Conflict");
  const after = undoValue(receipt, game.user.id, state);
  const reversed:Receipt={...receipt,status:"undone"};
  if ("uses" in reversed) delete reversed.uses;
  if (receipt.attack) reversed.attack=sharedAttack(receipt.attack);
  await write(actor,reversed,state,after);
}

function addButton(card: Element, label: string, action: () => Promise<void>) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "reborn-lab";
  button.dataset.actionName = label;
  button.textContent = text(label);
  button.addEventListener("click", async event => {
    if (event.detail > 1 || button.disabled) return;
    button.disabled = true;
    try {
      if ([...card.querySelectorAll("input")].some(input => input.type === "checkbox"
        ? input.checked !== input.defaultChecked : input.value !== input.defaultValue)) {
        throw new LabError("Unsaved");
      }
      await run(action);
    } catch (error) {
      report(error);
    } finally {
      button.disabled = false;
    }
  });
  card.append(button);
}

function refreshCards(changes: object) {
  const fields = foundry.utils.flattenObject(changes);
  const ids = new Set<string>();
  for (const path of Object.keys(fields)) {
    const match = /^(?:delta\.)?flags\.pf1-reborn\.labReceipts\.(?:==)?([a-zA-Z0-9]{16})\./.exec(path);
    if (match) ids.add(match[1]);
  }
  if (ids.size && game.user.isGM) for (const card of game.messages.values()) {
    const ref=card.getFlag(scope,"attackReport");
    if (card.isContentVisible && typeof ref==="string" && ids.has(ref)) void ui.chat.updateMessage(card).catch(report);
  }
  for (const id of ids) {
    const message = game.messages.get(id);
    if (!message?.isContentVisible) continue;
    void ui.chat.updateMessage(message).catch(report);
    if (game.user.isGM || message.author !== game.user || !message.whisper.includes(game.user.id)) continue;
    notify(() => {
      const request = message.getFlag(scope,"labRequest") as Partial<RequestData> | undefined;
      if (request?.scene !== game.scenes.active?.id || !validId(request?.token)) return;
      const token = game.scenes.active?.tokens.get(request.token);
      if (!token?.actor) return;
      const receipt = receiptFor(token.actor,id);
      if (receipt?.target === token.actor.uuid && receipt.player === game.user.id &&
          game.users.get(receipt.gm)?.isGM && message.whisper.includes(receipt.gm)) receiptSignal(token,receipt);
    });
  }
}

export function initLab() {
  const choices: Record<string, string> = { "": "Reborn.Lab.Off" };
  for (const user of game.data.users) {
    if (user.role === CONST.USER_ROLES.GAMEMASTER) choices[user._id] = user.name;
  }
  game.settings.register(scope, "labGM", {
    name: "Reborn.Lab.Writer", scope: "world", config: true, type: String, default: "", choices
  });

  Hooks.on("renderCreatureSheet", (sheet, html) => {
    const actor = sheet.actor;
    const gm = game.settings.get(scope, "labGM");
    if (!gm || !actor.isOwner) return;
    const canUndo = game.user.isGM && gm === game.user.id && actor.isToken && actor.type === "npc";
    const canRequest = !game.user.isGM && actor.type === "character" && !actor.isToken;
    const card = html.querySelector(".reborn-card");
    if (!card || (!canUndo && !canRequest) || card.querySelector(".reborn-lab")) return;
    if (canUndo) return addButton(card, "Undo", () => undo(actor));
    const select = card.querySelector<HTMLSelectElement>(".reborn-mode");
    const damageType = card.querySelector<HTMLSelectElement>(".reborn-damage-type");
    if (select && damageType) {
      select.hidden = damageType.hidden = false;
      if (selected(actor)) {damageType.value="physical";damageType.disabled=true;}
      select.addEventListener("change", () => { damageType.disabled = !!selected(actor) || select.value === "maneuver"; });
    }
    addButton(card, "Attack", () => request(actor, readMode(select?.value), damageType?.value));
    addButton(card, "Mark", () => mark(actor));
  });

  Hooks.on("updateActor", (_actor, changes) => refreshCards(changes));
  Hooks.on("updateToken", (_token, changes) => refreshCards(changes));
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const reportId=message.getFlag(scope,"attackReport");
    if (validId(reportId) && message.isContentVisible && game.user.isGM && message.whisper.includes(game.user.id)) {
      const c=[...game.combats].find(c=>{
        const log=c.getFlag(scope,"events");
        return Array.isArray(log) && log.some(e=>e?.id===reportId);
      });
      const combat=c && readyForPrivate(c)?events(c).find(e=>e.id===reportId):undefined;
      const detail=combat?.private && combat.gm===game.user.id?combat.summary:localReport(message);
      if (detail && game.settings.get(scope,"labGM")===game.user.id && html.querySelector?.(".reborn-private-attack")) {
        const trace=html.ownerDocument.createElement("pre");
        trace.textContent=detail;
        html.append(trace);
      }
      if ((combat?.phase??tokenReceipt(reportId)?.status)==="undone") html.append(text("Undone"));
    }
    if (!message.isContentVisible || !message.whisper.includes(game.user.id) ||
        !message.getFlag(scope, "labRequest")) return;
    const request = message.getFlag(scope, "labRequest") as Partial<RequestData>;
    const actor = validId(request.scene) && validId(request.token) &&
      game.scenes.get(request.scene)?.tokens.get(request.token)?.actor;
    const saved = actor && validId(message.id) && receiptFor(actor, message.id);
    if (saved && saved.attack && actor.token && !actor.token.hidden && !actor.system.secret &&
        saved.target === actor.uuid && saved.player === message.author?.id &&
        (game.user.id === saved.player || game.user.id === saved.gm)) {
      html.append(breakdown({...sharedAttack(saved.attack),uses:[]},false,game.user.isGM));
      if (saved.status === "undone") html.append(text("Undone"));
    }
    if (!game.user.isGM || game.settings.get(scope, "labGM") !== game.user.id) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "reborn-review";
    button.textContent = text("Review");
    if (saved || handledRequest(message.id)) {
      button.textContent = text("Processed");
      button.disabled = true;
    }
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      button.disabled = true;
      try {
        if (await review(message)) button.textContent = text("Processed");
        else button.disabled = false;
      } catch (error) {
        if (error instanceof LabError && error.code === "Duplicate") button.textContent = text("Processed");
        else if (error instanceof LabError && error.code !== "Uncertain") button.disabled = false;
        report(error);
      }
    });
    html.append(button);
  });

  const healthField=/^system\.(?:(?:==|-=)?nonlethal|(?:==|-=)survival(?:\..*)?|survival\.(?:==|-=)?(?:dead|stable)|hp\.(?:==|-=)?(?:value|temp))$/;
  Hooks.on("preUpdateActor", (actor, changes) => {
    if (!actor.getFlag(scope, "labHead") && !actor.getFlag(scope, "m1Head")) return;
    const fields = foundry.utils.flattenObject(changes);
    const changed = Object.keys(fields).some(k=>healthField.test(k) &&
      !(k==="system.hp.value" && fields[k]===actor.system.hp.value || k==="system.hp.temp" && fields[k]===actor.system.hp.temp));
    if (changed && actor.getFlag(scope, "m1Head") && !(`${flag}.m1Head` in fields)) {
      foundry.utils.setProperty(changes, `${flag}.m1Head`, null);
    }
    if (changed && actor.getFlag(scope, "labHead") && !(`${flag}.labHead` in fields)) {
      foundry.utils.setProperty(changes, `${flag}.labHead`, null);
    }
  });
  Hooks.on("preUpdateToken", (token, changes) => {
    if (token.actorLink || !token.actor) return;
    const fields = foundry.utils.flattenObject(changes);
    if (Object.keys(fields).some(k=>k.startsWith("delta.") && healthField.test(k.slice(6))) ||
        "actorId" in fields || "actorLink" in fields) {
      for (const key of ["labHead", "m1Head"]) {
        if (token.actor.getFlag(scope, key) && !(`delta.${flag}.${key}` in fields)) {
          foundry.utils.setProperty(changes, `delta.${flag}.${key}`, null);
        }
      }
    }
  });
}
