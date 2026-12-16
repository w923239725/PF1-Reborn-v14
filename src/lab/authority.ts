import { LabError, requireWriter } from "./settlement";

export const scope = "pf1-reborn";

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
