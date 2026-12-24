// A pressed key in the spelling a settings file already uses. No interface code here, so a plain script can check it.

/** The parts of a keyboard event this needs. */
export type Pressed = { code: string; keyCode: number; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

const NAMED: Record<string, string> = {
  Insert: "Insert",
  Delete: "Delete",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Pause: "Pause",
  NumpadMultiply: "Multiply",
  NumpadAdd: "Add",
  NumpadSubtract: "Subtract",
  NumpadDecimal: "Decimal",
  NumpadDivide: "Divide",
};

/** The key's plain name, or null for a key that cannot be bound alone, such as Shift or Escape. */
function plain(code: string): string | null {
  const m = /^(?:F(\d{1,2})|Key([A-Z])|Digit(\d)|Numpad(\d))$/.exec(code);
  if (m) return m[1] ? `F${m[1]}` : m[2] ?? m[3] ?? `Numpad${m[4]}`;
  return NAMED[code] ?? null;
}

/** The pressed key as one number for Palm: its Windows key code, plus 0x100, 0x200 and 0x400 for Ctrl, Shift and Alt. Null while only a modifier is down. */
export function keyCode(e: Pressed): number | null {
  if (/^(Shift|Control|Alt|Meta|OS|CapsLock|NumLock)/.test(e.code) || !e.keyCode || e.keyCode > 0xfe || e.keyCode === 229) return null;
  return e.keyCode + (e.ctrlKey ? 0x100 : 0) + (e.shiftKey ? 0x200 : 0) + (e.altKey ? 0x400 : 0);
}

const CODES: Record<number, string> = { 19: "Pause", 33: "PageUp", 34: "PageDown", 35: "End", 36: "Home", 45: "Insert", 46: "Delete", 106: "Multiply", 107: "Add", 109: "Subtract", 110: "Decimal", 111: "Divide" };

/** The name of the key a file writes as a key code, such as `119` or `Ctrl+0x77`: F8. Null where the value is no code. */
export function codeName(value: string): string | null {
  const parts = value.trim().replace(/^["']|["']$/g, "").split("+");
  const last = parts.pop()!.trim();
  if (!(/^0x[0-9a-f]+$/i.test(last) || (!parts.length && /^\d{2,3}$/.test(last)))) return null;
  const n = Number(last);
  const key = n >= 0x70 && n <= 0x87 ? `F${n - 0x6f}` : (n >= 48 && n <= 57) || (n >= 65 && n <= 90) ? String.fromCharCode(n) : n >= 96 && n <= 105 ? `Numpad${n - 96}` : CODES[n];
  return key ? [...parts.map((p) => p.trim()), key].join("+") : null;
}

/**
 * The pressed key written the way `old` is written: `0x75` stays a key code, `VK_F6` keeps its prefix,
 * `INSERT` stays upper case. A modifier held with the key is written in front, as `Alt+F11`:
 * holding it is a choice. Whether the mod reads combinations is for its own notes to say.
 */
export function keyText(e: Pressed, old: string): string | null {
  const name = plain(e.code);
  if (!name) return null;
  const was = old.trim().replace(/^["']|["']$/g, "");
  const last = was.split("+").pop()!.trim();
  // A plain number is a Windows key code; it has no room for Ctrl, Shift or Alt.
  if (/^\d{2,3}$/.test(was)) return String(e.keyCode);
  let key: string;
  if (/^0x[0-9a-f]+$/i.test(last)) key = last.slice(0, 2) + e.keyCode.toString(16).toUpperCase().padStart(2, "0");
  else if (/^VK_/i.test(last)) key = name.length === 1 ? name : `VK_${name.toUpperCase()}`;
  else if (last.length > 1 && last === last.toUpperCase() && !/^F\d+$/.test(last)) key = name.toUpperCase();
  else key = name;
  // The spelling of the modifiers follows the key: CTRL+F7 where the file writes INSERT.
  const upper = key.length > 1 && key === key.toUpperCase() && !/^(F\d+|0X.*)$/i.test(key);
  const mods = [e.ctrlKey && "Ctrl", e.shiftKey && "Shift", e.altKey && "Alt"].filter((m): m is string => !!m).map((m) => (upper ? m.toUpperCase() : m));
  return [...mods, key].join("+");
}
