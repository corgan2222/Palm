// Interface sounds, made on the spot so there are no audio files to license.
let ctx: AudioContext | undefined;
let on = true;
export const setSounds = (v: boolean) => void (on = v);

type Note = { at: number; hz: number; to?: number; len: number; gain: number; type?: OscillatorType };
const SOUNDS = {
  nav: [{ at: 0, hz: 520, to: 610, len: 0.05, gain: 0.02 }],
  click: [{ at: 0, hz: 340, to: 210, len: 0.07, gain: 0.06, type: "triangle" }],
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

export function play(name: keyof typeof SOUNDS) {
  if (!on) return;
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