// Reading and changing ini-like settings text. No interface code here, so a plain script can check it.

/** One line of a settings file, read so that changing a value leaves everything else as it was. */
export type Field = { line: number; section: string; name: string; value: string; head: string; tail: string; hint: string };

export const YES = ["true", "yes", "on"];
export const NO = ["false", "no", "off"];

/** The options in an ini-like text: `name = value` lines under `[section]` heads, with the comment above each as its hint. */
export function fields(text: string): Field[] {
  const out: Field[] = [];
  let section = "";
  let hint: string[] = [];
  text.split("\n").forEach((raw, line) => {
    const s = raw.trim();
    const head = /^\[(.+)\]$/.exec(s);
    if (head) {
      section = head[1].trim();
      hint = [];
    } else if (/^(;|#|\/\/)/.test(s)) {
      hint.push(s.replace(/^(;|#|\/\/)\s?/, ""));
    } else {
      // name, the sign with its spaces, the value, and a comment after it when one is set off by a space
      const m = /^(\s*[^=;#[\]]+?\s*=\s*)(.*?)(\s+[;#].*)?\s*$/.exec(raw);
      if (m) out.push({ line, section, name: m[1].split("=")[0].trim(), value: m[2], head: m[1], tail: m[3] ?? "", hint: hint.join(" ") });
      hint = [];
    }
  });
  return out;
}

/** The text with one value changed. The line keeps its spacing, its comment and its place. */
export function setValue(text: string, f: Field, value: string): string {
  const lines = text.split("\n");
  lines[f.line] = f.head + value + f.tail;
  return lines.join("\n");
}

/** A value such as `True` or `off` as a switch, in the spelling the file already uses. */
export function flip(value: string, on: boolean): string {
  const low = value.toLowerCase();
  const i = Math.max(YES.indexOf(low), NO.indexOf(low));
  const word = (on ? YES : NO)[i];
  return value === value.toUpperCase() ? word.toUpperCase() : value[0] === value[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
}
