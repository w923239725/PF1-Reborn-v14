export const uiScales = {"90": 0.9, "100": 1, "115": 1.15, "130": 1.3} as const;
export const scaleValue = (value: unknown): number =>
  typeof value === "string" && Object.hasOwn(uiScales, value) ? uiScales[value as keyof typeof uiScales] : 1;

export function canAutoTrack(state: {
  enabled: boolean; designated: boolean; active: boolean; started: boolean;
  initialRound: boolean; tracker: unknown; ready: boolean;
}): boolean {
  // A null legacy opt-out and the current false opt-out are both distinct from an absent flag.
  return state.enabled && state.designated && state.active && state.started && state.initialRound &&
    state.tracker === undefined && state.ready;
}

export function shortcutBlocked(event: {
  repeat?: boolean; isComposing?: boolean; keyCode?: number; key?: string; defaultPrevented?: boolean;
  composedPath?: () => EventTarget[];
}, active?: Element | null): boolean {
  const editable = (target: unknown) => {
    const node = target as (Element & {isContentEditable?: boolean}) | null | undefined;
    return !!(node?.isContentEditable || node?.closest?.(
      "input, textarea, select, [role='textbox'], [role='combobox'], [contenteditable]:not([contenteditable='false'])"));
  };
  return !!(event.repeat || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
    event.key === "Process" || event.key === "Dead" || editable(active) || event.composedPath?.().some(editable));
}

export function changedFields(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>,
  fields: Iterable<string> = after.keys()) {
  return [...fields].filter(key => before.has(key) && after.has(key) && before.get(key) !== after.get(key));
}
