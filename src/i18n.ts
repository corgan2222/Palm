// Interface languages. The English text is the key, so a missing translation shows English.
import { de, patterns } from "./de";

export type Lang = "en" | "de";
type Vars = Record<string, string | number>;

/** "auto" follows Windows: German for a German system, English for any other. */
export const resolve = (setting?: string): Lang =>
  setting === "en" || setting === "de" ? setting : navigator.language.toLowerCase().startsWith("de") ? "de" : "en";

let lang: Lang = resolve();

export const setLang = (l: Lang) => {
  lang = l;
  document.documentElement.lang = l;
};

/** Dates and numbers follow the chosen language, not the system's. */
export const locale = () => (lang === "de" ? "de-DE" : navigator.language.toLowerCase().startsWith("en") ? navigator.language : "en-GB");

const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s);

/** Interface text, with {placeholders}. */
export const t = (key: string, vars?: Vars) => fill(lang === "de" ? (de[key] ?? key) : key, vars);

/** One text for one, another for any other number; German counts the same way. */
export const tn = (n: number, one: string, many: string, vars?: Vars) => t(n === 1 ? one : many, { n, ...vars });

/** Marks English text kept in a table, for the dictionary check; t() translates it where it is shown. */
export const en = (s: string) => s;

/** Text made by the app's core, such as errors and check results: a whole entry first, then a pattern. */
export const tr = (text: string | null | undefined) => {
  if (!text || lang === "en") return text ?? "";
  const hit = de[text];
  if (hit) return hit;
  for (const [re, to] of patterns) {
    const m = re.exec(text);
    if (m) return to.replace(/\$(\d)/g, (_: string, i: string) => m[Number(i)] ?? "");
  }
  return text;
};
