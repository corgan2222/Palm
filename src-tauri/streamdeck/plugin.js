// Palm's keys on a Stream Deck. Palm writes deck.json: what is on each button, with its picture and key code.
// This plugin shows it, follows every change, and has Palm press the key.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, watchFile } from "node:fs";
import { join } from "node:path";
import { deckPage } from "./pages.js";

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const { deck: file, profiles } = JSON.parse(readFileSync(join(import.meta.dirname, "config.json"), "utf8"));
const BLANK = "data:image/svg+xml;charset=utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="#0d0b14"/></svg>');

let deck = { slots: [], faces: {}, pages: 1, more: null, back: null, palm: "" };
const devices = new Map(); // id -> { buttons, cols, type, page }
const buttons = new Map(); // context -> { device, at }
const held = new Map(); // context -> code

const ws = new WebSocket(`ws://127.0.0.1:${arg("-port")}`);
const send = (event, context, payload, more = {}) => ws.send(JSON.stringify({ event, context, payload, ...more }));

function add(id, d) {
  devices.set(id, { cols: d.size.columns, buttons: d.size.columns * d.size.rows, type: d.type, page: devices.get(id)?.page ?? 0 });
}
for (const d of JSON.parse(arg("-info")).devices ?? []) add(d.id, d);

const page = (d) => deckPage(deck.slots, d.buttons, d.cols, d.page, deck.pages);
/** What a button stands for right now: "more", "back", a face, or nothing. */
function on({ device, at }) {
  const d = devices.get(device);
  if (!d) return null;
  const what = page(d).at[at];
  return typeof what === "string" ? what : (deck.faces[deck.slots[what]] ?? null);
}
function show(context) {
  const what = on(buttons.get(context));
  send("setImage", context, { image: (typeof what === "string" ? deck[what] : what?.image) ?? BLANK, target: 0 });
}
const showAll = () => [...buttons.keys()].forEach(show);

function read() {
  try {
    deck = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return; // Not there yet. What was shown stays.
  }
  showAll();
}

// Palm itself presses the keys. It runs only while the deck is in use, so it is never in the way of an update of Palm.
let helper = null;
let rest;
function press(what, code) {
  if (!helper) {
    if (!existsSync(deck.palm)) return false;
    const h = (helper = spawn(deck.palm, ["--press"], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true }));
    const gone = () => helper === h && (helper = null);
    h.on("error", gone).on("exit", gone);
    h.stdin.on("error", () => {});
  }
  helper.stdin.write(`${what} ${code}\n`);
  clearTimeout(rest);
  rest = setTimeout(() => {
    if (!held.size) helper?.stdin.end(), (helper = null);
  }, 20_000);
  return true;
}

ws.onopen = () => {
  ws.send(JSON.stringify({ event: arg("-registerEvent"), uuid: arg("-pluginUUID") }));
  read();
  watchFile(file, { interval: 500 }, read);
};
ws.onclose = () => process.exit(0);
ws.onmessage = ({ data }) => {
  const { event, context, device, deviceInfo, payload } = JSON.parse(data);
  if (event === "deviceDidConnect") add(device, deviceInfo);
  else if (event === "willAppear" && payload.coordinates && devices.has(device)) {
    const { column, row } = payload.coordinates;
    buttons.set(context, { device, at: row * devices.get(device).cols + column });
    show(context);
  } else if (event === "willDisappear") {
    if (held.has(context)) press("up", held.get(context));
    held.delete(context);
    buttons.delete(context);
  } else if (event === "keyDown" && buttons.has(context)) {
    const what = on(buttons.get(context));
    if (typeof what === "string") {
      const d = devices.get(device);
      d.page = page(d).page + (what === "more" ? 1 : -1);
      showAll();
    } else if (what?.start) {
      if (!press("start", what.start)) send("showAlert", context);
    } else if (what && (!what.code || !press("down", what.code))) send("showAlert", context);
    else if (what) held.set(context, what.code);
  } else if (event === "keyUp" && held.has(context)) {
    press("up", held.get(context));
    held.delete(context);
  } else if (event === "sendToPlugin" && payload.open) {
    // From the panel in Elgato's app. A Palm that is open already comes to the front.
    press("start", deck.palm);
  } else if (event === "applicationDidLaunch" || event === "applicationDidTerminate") {
    // The game starts: its profile comes up. It ends: back to the one before.
    for (const [id, d] of devices) {
      const profile = profiles[d.type];
      if (profile) send("switchToProfile", arg("-pluginUUID"), event === "applicationDidLaunch" ? { profile } : {}, { device: id });
    }
  }
};
