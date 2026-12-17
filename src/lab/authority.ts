import { LabError, requireWriter } from "./settlement";

export const scope = "pf1-reborn";

// The world setting's revision survives reload and an A → B → A handoff.
export function writerEpoch() {
  const setting=game.settings.storage?.get("world")?.getSetting(`${scope}.labGM`);
  return `${game.settings.get(scope,"labGM")}:${setting?.id??""}:${setting?._stats?.modifiedTime??0}`;
}

export function currentRequest(m:LabMessage) {
  const revision=game.settings.storage?.get("world")?.getSetting(`${scope}.labGM`);
  if (revision && m.getFlag(scope,"writerEpoch")!==writerEpoch()) throw new LabError("StaleTurn");
}

export function writer() {
  const id = game.settings.get(scope, "labGM");
  const user = game.users.get(id);
  if (!user?.active || !user.isGM || !game.socket.connected) throw new LabError("Unavailable");
  return user;
}

export function checkGM() {
  requireWriter(game.user.id, writer().id, game.user.isGM, game.socket.connected);
}

export function requireDirector() {
  checkGM();
  if ((game.user.role??game.data.users.find(u=>u._id===game.user.id)?.role)!==CONST.USER_ROLES.GAMEMASTER)
    throw new LabError("Unavailable");
}

export function report(error: unknown) {
  console.error("PF1 Reborn | Adjudication", error);
  const code = error instanceof LabError ? error.code : "Uncertain";
  ui.notifications.error(game.i18n.localize(`Reborn.Lab.${code}`));
}
