import { openCurrentCard, endCurrentTurn } from "../hud/turn";
import { report, scope } from "../lab/authority";
import { shortcutBlocked } from "./policy";
import { say } from "./settings";
import { launchQuickSearch } from "../content/quick-key";

type Binding = {key: string; modifiers: string[]};
type Keybindings = {
  register(namespace: string, id: string, action: {
    name: string; hint?: string; editable: Binding[]; onDown: (context: {event: KeyboardEvent}) => boolean;
  }): void;
  set(namespace: string, id: string, bindings: Binding[]): Promise<unknown>;
  get(namespace: string, id: string): Binding[];
};
const keyboard = () => (game as unknown as {keybindings: Keybindings}).keybindings;
const key = (code: string): Binding[] => [{key: code, modifiers: ["Alt"]}];
const bindings = {
  currentCard: key("KeyC"), endCurrentTurn: key("KeyE"), toggleBarsLock: key("KeyL"),
  publicLibrary: key("KeyB"), reservedSearch: [{key:"Space",modifiers:["Control"]}]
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
    reservedSearch: launchQuickSearch
  };
  const names: Record<Action, string> = {
    currentCard: say("打开当前卡", "Open current card"),
    endCurrentTurn: say("结束当前回合", "End current turn"),
    toggleBarsLock: say("切换动作条锁定", "Toggle action bar lock"),
    publicLibrary: say("团队经济管理面板", "Party Economy Manager"),
    reservedSearch: say("全局搜索", "Global search")
  };
  for (const id of Object.keys(bindings) as Action[]) {
    keyboard().register(scope, id, {
      name: `PF1 Reborn · ${names[id]}`, editable: structuredClone(bindings[id]),
      onDown: ({event}) => {
        const doc = (event.target as Node | null)?.ownerDocument ?? document;
        if (!game.ready || shortcutBlocked(event, doc.activeElement) || shortcutBlocked(event,event.target as Element|null)) return false;
        for (let active=doc.activeElement?.shadowRoot?.activeElement; active; active=active.shadowRoot?.activeElement)
          if (shortcutBlocked(event,active)) return false;
        try { return run[id](); }
        catch (error) { report(error); return true; }
      }
    });
  }
}

export async function resetKeys() {
  for (const id of Object.keys(bindings) as Action[]) {
    const next = bindings[id], current = keyboard().get(scope, id) ?? [];
    if (current.length===next.length && current.every((b,i)=>b.key===next[i].key && b.modifiers?.join()===next[i].modifiers.join())) continue;
    await keyboard().set(scope, id, structuredClone(next));
  }
}
