// What goes on a Stream Deck. No interface code here, so a plain script can check it.

/** What is on each button, kept as the user left it. Keys not seen before take the first free buttons; those the user took off stay away. */
export function arrange(slots: (string | null)[], removed: string[], keys: string[]): (string | null)[] {
  const now = [...slots];
  for (const id of keys) {
    if (now.includes(id) || removed.includes(id)) continue;
    const free = now.indexOf(null);
    if (free < 0) now.push(id);
    else now[free] = id;
  }
  return now;
}

/** Put a key, or nothing, on one button. A key that is on another button already changes places with what was here. */
export function put(slots: (string | null)[], removed: string[], at: number, id: string | null) {
  const now = [...slots];
  while (now.length <= at) now.push(null);
  const was = now[at];
  const from = id === null ? -1 : now.indexOf(id);
  now[at] = id;
  if (from >= 0 && from !== at) now[from] = was;
  const off = was !== null && was !== id && from < 0;
  while (now.length && now.at(-1) === null) now.pop();
  return { slots: now, removed: [...removed.filter((r) => r !== id && r !== was), ...(off ? [was] : [])] };
}

/** An option's name as a word for a small button. The only key of a mod needs none that just says "key" or "menu". */
export const said = (action: string, only = true) => {
  const s = action.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  return only && /^((menu|open|toggle|settings|hot|main)? ?(key|hotkey|bind|vk)|open|toggle)$/i.test(s) ? "" : s.replace(/ ?key$/i, "");
};

/** Two buttons change places; an empty one counts too. */
export function swap(slots: (string | null)[], a: number, b: number): (string | null)[] {
  const now = [...slots];
  while (now.length <= Math.max(a, b)) now.push(null);
  [now[a], now[b]] = [now[b], now[a]];
  while (now.length && now.at(-1) === null) now.pop();
  return now;
}
