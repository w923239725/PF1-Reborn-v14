import { openCurrentCard, endCurrentTurn } from "../hud/turn";
import { report, scope } from "../lab/authority";
import { shortcutBlocked } from "./policy";
import { say } from "./settings";

type Binding = {key: string; modifiers: string[]};
type Keybindings = {
  register(namespace: string, id: string, action: {
    name: string; hint?: string; editable: Binding[]; onDown: (context: {event: KeyboardEvent}) => boolean;
  }): void;
  set(namespace: string, id: string, bindings: Binding[]): Promise<unknown>;
  get(namespace: string, id: string): Binding[];
};
const keyboard = () => (game as unknown as {keybindings: Keybindings}).keybindings;
const key = (code: string, modifier: "Alt" | "Control"): Binding => ({key: code, modifiers: [modifier]});
const bindings = {
  currentCard: key("KeyC", "Alt"), endCurrentTurn: key("KeyE", "Alt"), toggleBarsLock: key("KeyL", "Alt"),
  publicLibrary: key("KeyB", "Alt"), reservedSearch: key("Space", "Control")
};
type Action = keyof typeof bindings;

export function initKeys(actions: {openParty: () => void; toggleBarsLock: () => void | Promise<void>}) {
  const run: Record<Action, () => boolean> = {
    currentCard: openCurrentCard, endCurrentTurn,
    toggleBarsLock: () => {
      void Promise.resolve(actions.toggleBarsLock()).catch(report);
      return true;
    },
    publicLibrary: () => { actions.openParty(); return true; },
    reservedSearch: () => false
  };
  const names: Record<Action, string> = {
    currentCard: say("打开当前卡", "Open current card"),
    endCurrentTurn: say("结束当前回合", "End current turn"),
    toggleBarsLock: say("切换动作条锁定", "Toggle action bar lock"),
    publicLibrary: say("团队大管家", "Quartermaster"),
    reservedSearch: say("全局搜索（预留）", "Global search (reserved)")
  };
  for (const id of Object.keys(bindings) as Action[]) {
    keyboard().register(scope, id, {
      name: `PF1 Reborn · ${names[id]}`, editable: [structuredClone(bindings[id])],
      hint: id === "reservedSearch" ? say("尚未实现；不会截获按键。", "Not implemented; does not consume the keypress.") : undefined,
      onDown: ({event}) => {
        const doc = (event.target as Node | null)?.ownerDocument ?? document;
        if (!game.ready || shortcutBlocked(event, doc.activeElement)) return false;
        try { return run[id](); }
        catch (error) { report(error); return true; }
      }
    });
  }
}

export async function resetKeys() {
  for (const id of Object.keys(bindings) as Action[]) {
    const next = bindings[id], current = keyboard().get(scope, id) ?? [];
    if (current.length === 1 && current[0].key === next.key && current[0].modifiers?.join() === next.modifiers.join()) continue;
    await keyboard().set(scope, id, [structuredClone(next)]);
  }
}
