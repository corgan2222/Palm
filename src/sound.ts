// Interface sounds, made on the spot so there are no audio files to license.
let ctx: AudioContext | undefined;
let on = true;
export const setSounds = (v: boolean) => void (on = v);

type Note = { at: number; hz: number; to?: number; len: number; gain: number; type?: OscillatorType };
const SOUNDS = {
  nav: [{ at: 0, hz: 520, to: 610, len: 0.05, gain: 0.02 }],
  click: [{ at: 0, hz: 340, to: 210, len: 0.07, gain: 0.06, type: "triangle" }],
  /** Any smaller button. */
  tap: [{ at: 0, hz: 430, to: 360, len: 0.04, gain: 0.026, type: "triangle" }],
  /** A tab, a filter, a choice in a list. */
  pick: [{ at: 0, hz: 700, to: 790, len: 0.045, gain: 0.02 }],
  on: [
    { at: 0, hz: 392, len: 0.07, gain: 0.04 },
    { at: 0.055, hz: 587, len: 0.12, gain: 0.04 },
  ],
  off: [
    { at: 0, hz: 494, len: 0.07, gain: 0.036 },
    { at: 0.055, hz: 330, len: 0.12, gain: 0.036 },
  ],
  save: [
    { at: 0, hz: 659, to: 880, len: 0.09, gain: 0.035 },
    { at: 0.08, hz: 1175, len: 0.16, gain: 0.022 },
  ],
  open: [{ at: 0, hz: 300, to: 470, len: 0.11, gain: 0.03 }],
  close: [{ at: 0, hz: 430, to: 280, len: 0.09, gain: 0.026 }],
  start: [
    { at: 0, hz: 262, len: 0.3, gain: 0.045, type: "triangle" },
    { at: 0.1, hz: 392, len: 0.3, gain: 0.04, type: "triangle" },
    { at: 0.2, hz: 523, len: 0.5, gain: 0.04 },
  ],
  done: [
    { at: 0, hz: 523, len: 0.16, gain: 0.05 },
    { at: 0.08, hz: 659, len: 0.18, gain: 0.05 },
    { at: 0.16, hz: 988, len: 0.34, gain: 0.045 },
  ],
  warn: [
    { at: 0, hz: 330, len: 0.15, gain: 0.07, type: "triangle" },
    { at: 0.15, hz: 247, len: 0.26, gain: 0.07, type: "triangle" },
  ],
} satisfies Record<string, Note[]>;

let last = 0;
export function play(name: keyof typeof SOUNDS) {
  // One press is one sound, also when it opens a window that has a sound of its own.
  if (!on || performance.now() - last < 60) return;
  last = performance.now();
  ctx ??= new AudioContext();
  void ctx.resume();
  for (const n of SOUNDS[name] as Note[]) {
    const t = ctx.currentTime + 0.005 + n.at;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.setValueAtTime(n.hz, t);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t + n.len);
    vol.gain.setValueAtTime(0.0001, t);
    vol.gain.exponentialRampToValueAtTime(n.gain, t + 0.008);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(vol).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + n.len + 0.02);
  }
}

/** The sound of a press, by what was pressed. Menu entries play theirs themselves. */
export function press(e: MouseEvent) {
  const el = (e.target as Element).closest?.("button, [role=switch], summary, input[type=checkbox]");
  if (!el || el.matches(":disabled")) return;
  if (el.matches("[role=switch]")) play(el.getAttribute("aria-checked") === "true" ? "off" : "on");
  else if (el.matches("input")) play((el as HTMLInputElement).checked ? "on" : "off");
  else if (el.matches(".fav")) play(el.getAttribute("aria-pressed") === "true" ? "off" : "save");
  else if (el.matches(".btn.main, .get")) play("click");
  else if (el.matches("[aria-pressed], summary")) play("pick");
  else if (!el.matches("nav button, dialog > header button")) play("tap");
}