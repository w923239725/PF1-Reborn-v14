import { initDraftGuards } from "./drafts";
import { initGlossary } from "./glossary";
import { initKeys } from "./keys";
import { initPreferences } from "./settings";
import { initSetup } from "./setup";

export function initUX(actions: {
  openParty: () => void;
  toggleBarsLock: () => void | Promise<void>;
  resetBars: () => Promise<void>;
}): void {
  initPreferences();
  initKeys(actions);
  initSetup(actions);
  initGlossary();
  initDraftGuards();
}
