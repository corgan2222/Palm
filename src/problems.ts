// What goes wrong in the window: kept for a problem report, never sent by itself.
import type { Draft } from "./api";

const lines: string[] = [];

/** The last errors of this window, for "Report a problem". */
export const windowLog = () => [...lines];

export function note(what: unknown) {
  const text = what instanceof Error ? (what.stack ?? String(what)) : String(what);
  // A failure that repeats says nothing new.
  if (lines.at(-1)?.endsWith(text)) return;
  lines.push(`${new Date().toLocaleTimeString("en-GB")} ${text}`);
  if (lines.length > 100) lines.shift();
}

/** Asks the app to offer a report. */
const offer = (start: Partial<Draft>) => window.dispatchEvent(new CustomEvent("palm-trouble", { detail: start }));

export function watch() {
  window.addEventListener("error", (e) => {
    // Chromium's own notice that a layout took two passes, not an error.
    if (e.message.startsWith("ResizeObserver")) return;
    note(e.error ?? e.message);
    offer({ category: "ui", error: e.message });
  });
  window.addEventListener("unhandledrejection", (e) => {
    note(e.reason);
    // Palm's core answers with a text, such as "no connection". A real error is one in Palm's own code.
    if (e.reason instanceof Error) offer({ category: "ui", error: String(e.reason) });
  });
}

// Errors already reported, for each version of Palm: a new one may still have them.
const KEY = "palm.reported";
const same = (version: string, error: string) => `${version} ${error.replace(/\d+/g, "#").slice(0, 200)}`;
const read = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};
export const reported = (version: string, error: string) => read().includes(same(version, error));
export function setReported(version: string, error: string) {
  if (error && !reported(version, error)) localStorage.setItem(KEY, JSON.stringify([...read(), same(version, error)].slice(-100)));
}
