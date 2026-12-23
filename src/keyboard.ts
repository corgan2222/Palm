// The shape of a keyboard. No interface code here, so a plain script can check it.

/** A key that types something: its place, Palm's name for it, and what the user's layout prints on it. */
export type Cap = { scan: number; vk: number; name: string; base: string; shift: string };
/** One key as drawn, in units of a letter key. `name` for keys that are the same everywhere, `scan` for the rest. */
export type Spot = { x: number; y: number; w: number; h: number; name?: string; scan?: number; twin?: boolean };

const cap = (caps: Cap[], scan: number) => caps.find((c) => c.scan === scan);

/** What sets keyboards apart: the key beside the left Shift with the tall Enter, one more beside the right Shift (Brazil, Japan), one more beside Backspace (Japan). */
export function shape(caps: Cap[]) {
  const own = (scan: number, like: number) => !!cap(caps, scan) && cap(caps, scan)!.base !== cap(caps, like)?.base;
  return { iso: own(0x56, 0x2b), right: own(0x73, 0x35), yen: own(0x7d, 0x2b) };
}

/** Every key with its place. The number pad only when asked for: without it the keys are larger. */
export function spots(caps: Cap[], pad: boolean): { keys: Spot[]; width: number; height: number } {
  const { iso, right, yen } = shape(caps);
  const keys: Spot[] = [];
  const row = (y: number, x: number, list: (number | [string, number] | [number, number])[]) => {
    for (const k of list) {
      const [what, w] = Array.isArray(k) ? k : [k, 1];
      keys.push({ x, y, w, h: 1, ...(typeof what === "string" ? { name: what } : { scan: what }) });
      x += w;
    }
    return x;
  };
  const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const f = (from: number) => run(from, from + 3).map((n): [string, number] => [`F${n}`, 1]);
  row(0, 0, [["Esc", 1]]);
  row(0, 2, f(1));
  row(0, 6.5, f(5));
  row(0, 11, f(9));
  row(0, 15.25, [["Print", 1], ["Scroll Lock", 1], ["Pause", 1]]);

  row(1.4, 0, [0x29, ...run(0x02, 0x0d), ...(yen ? [0x7d] : []), ["Backspace", yen ? 1 : 2]]);
  row(2.4, 0, [["Tab", 1.5], ...run(0x10, 0x1b), ...(iso ? [] : [[0x2b, 1.5] as [number, number]])]);
  row(3.4, 0, [["Caps Lock", 1.75], ...run(0x1e, 0x28), ...(iso ? [0x2b] : [["Enter", 2.25] as [string, number]])]);
  if (iso) keys.push({ name: "Enter", x: 13.75, y: 2.4, w: 1.25, h: 2 });
  row(4.4, 0, [["Shift", iso ? 1.25 : 2.25], ...(iso ? [0x56] : []), ...run(0x2c, 0x35), ...(right ? [0x73] : [])]);
  keys.push({ name: "Shift", twin: true, x: right ? 13.25 : 12.25, y: 4.4, w: right ? 1.75 : 2.75, h: 1 });
  row(5.4, 0, [["Ctrl", 1.25], ["Win", 1.25], ["Alt", 1.25], ["Space", 6.25]]);
  for (const [i, name] of ["Alt", "Win", "Menu", "Ctrl"].entries()) keys.push({ name, twin: name !== "Menu", x: 10 + i * 1.25, y: 5.4, w: 1.25, h: 1 });

  row(1.4, 15.25, [["Insert", 1], ["Home", 1], ["Page Up", 1]]);
  row(2.4, 15.25, [["Delete", 1], ["End", 1], ["Page Down", 1]]);
  row(4.4, 16.25, [["Up", 1]]);
  row(5.4, 15.25, [["Left", 1], ["Down", 1], ["Right", 1]]);
  if (pad) {
    row(1.4, 18.5, [["Num Lock", 1], ["Num /", 1], ["Num *", 1], ["Num -", 1]]);
    for (const [i, n] of [7, 4, 1].entries()) row(2.4 + i, 18.5, [n, n + 1, n + 2].map((d): [string, number] => [`Num ${d}`, 1]));
    keys.push({ name: "Num +", x: 21.5, y: 2.4, w: 1, h: 2 }, { name: "Num Enter", x: 21.5, y: 4.4, w: 1, h: 2 });
    row(5.4, 18.5, [["Num 0", 2], ["Num .", 1]]);
  }
  return { keys, width: pad ? 22.5 : 18.25, height: 6.4 };
}

/** A stated key, `Shift+F1`, as what is held and the key itself. A sign such as `?` stays whole, also `+`. */
export function parts(key: string): { held: string; key: string } {
  const at = key.lastIndexOf("+", key.length - 2);
  return at < 1 ? { held: "", key } : { held: key.slice(0, at), key: key.slice(at + 1) };
}

/** Whether a stated key, without what is held, is this one. */
export const isOn = (spot: Spot, caps: Cap[], key: string) => {
  if (spot.twin) return false;
  if (spot.name) return spot.name === key;
  const c = cap(caps, spot.scan!);
  return !!c && [c.name, c.base, c.shift].includes(key);
};

/** What is printed on it. A layout with other letters shows its own beside the Latin one, a French digit key its sign. */
export function print(spot: Spot, caps: Cap[]): { main: string; side: string } {
  if (spot.name) return { main: spot.name, side: "" };
  const c = cap(caps, spot.scan!);
  if (!c) return { main: "", side: "" };
  const upper = c.base.length === 1 && c.base.toUpperCase().length === 1 ? c.base.toUpperCase() : c.base;
  const main = /^[A-Z0-9]$/.test(c.name) ? c.name : upper;
  return { main, side: main === upper ? "" : upper };
}
