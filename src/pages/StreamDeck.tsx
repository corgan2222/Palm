// The Stream Deck on the Key bindings page: the user's deck, button by button, as the plugin shows it.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { renderToStaticMarkup } from "react-dom/server.browser";
import { Backpack, BellOff, Camera, Car, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CircleCheck, Crosshair, Download, Eye, Flashlight, Footprints, Gauge, Hand, Headphones, Layers, ListPlus, LocateFixed, Keyboard as KeyboardIcon, Map as MapIcon, Menu, Minus, Pause, Pill, Plug, Plus, Radio, RefreshCw, RotateCcw, Route, Rocket, Settings, Smartphone, Terminal, Users, Zap, type LucideIcon } from "lucide-react";
import { deckPage } from "../../src-tauri/streamdeck/pages.js";
import { api, type Board, type DeckFace, type DeckKind, type DeckStatus, type KeyUse, type ModKeys } from "../api";
import { inGame, type Kind as Does } from "../controls";
import { arrange, put, said, swap } from "../deck";
import { Button, ICONS, Modal, Switch, useStore, type Store } from "../ui";
import { own } from "./Keyboard";
import { keyLabel } from "./Loaders";
import { en, t } from "../i18n";

type Kind = "mod" | "loader" | "runner" | Does;
/** A key that can go on a button. `auto`: it goes there by itself. */
type Pick = { id: string; key: string; title: string; more: string; kind: Kind; icon: LucideIcon; art: string | null; auto: boolean; /** A program it opens; there is no key then. */ start?: string; /** Its mod or menu is switched off, so the key does nothing now. */ off?: boolean };

const COLOR: Record<Kind, string> = { mod: "#ff5c9a", loader: "#a78bfa", runner: "#67d8ef", move: "#74a9ff", act: "#5fd39a", fight: "#ff9a5c", drive: "#ffc857", view: "#d9f27a", menus: "#c9c2d8" };
const ICON: Record<Kind, LucideIcon> = { mod: Plug, loader: Plug, runner: Settings, move: Footprints, act: Hand, fight: Crosshair, drive: Car, view: Eye, menus: Menu };
/** Keys whose English name has a picture of its own. */
const SIGNS: Record<string, LucideIcon> = {
  "Plugin reload": RefreshCw,
  Console: Terminal,
  "VISE Menu": Menu,
  ViceMenu: Menu,
  "Performance overlay": Gauge,
  "Settings menu": Settings,
  "Dismiss a performance alert": BellOff,
  Map: MapIcon,
  Phone: Smartphone,
  Pause,
  Flashlight,
  "Camera view": Camera,
  "Radio, settings": Radio,
  Headphones,
  Pills: Pill,
  "Drop the bag": Backpack,
  "Switch character": Users,
  "Special ability": Zap,
};

/** Leonida Map Tracker's keys work on its map, which is just where a deck is handy. The first three come by themselves: they
 * also do something while playing, where the others need the mouse on a point. */
const TRACKER = "github:dimouch-design/leonida-map-tracker";
const MAP: Record<string, [string, LucideIcon]> = {
  menu_key: [en("Map menu"), Menu],
  overlay_toggle_key: [en("Map icons"), MapIcon],
  route_key: [en("Route to the nearest"), Route],
  quick_collect_key: [en("Mark as collected"), CircleCheck],
  quick_teleport_key: [en("Teleport there"), LocateFixed],
  quick_source_key: [en("Map source"), Layers],
};
const BY_ITSELF = ["menu_key", "overlay_toggle_key", "route_key"];

/** Every key that can go on the deck: the ones of mods first, then the loaders', the runner's and the game's. */
function picks(s: Store, all: ModKeys[], board: Board | null, deck: DeckStatus | null): Pick[] {
  const list = all
    .flatMap((m) => m.keys.filter((k) => !k.inside || (m.uid === TRACKER && k.action in MAP)).map((k) => ofMod(s, m, k)))
    .sort((a, b) => Number(!!a.off) - Number(!!b.off) || ["mod", "loader", "runner"].indexOf(a.kind) - ["mod", "loader", "runner"].indexOf(b.kind));
  for (const { path, name } of deck?.launchers ?? []) list.push({ id: `start|${name}`, key: "", title: t(name), more: t("Opens the launcher"), kind: "runner", icon: Rocket, art: null, auto: false, start: path });
  // One key does something else on foot, in a car and in the air. It is still one key, so it is here once, with all it does.
  const game = inGame(board?.game ?? []);
  for (const key of new Set(game.map((g) => g.key))) {
    const [first, ...rest] = game.filter((g) => g.key === key);
    const more = [...new Set(rest.map((g) => t(g.label)))].filter((l) => l !== t(first.label));
    list.push({ id: `game|${key}`, key, title: t(first.label), more: more.join(", "), kind: first.kind, icon: SIGNS[first.label] ?? ICON[first.kind], art: null, auto: false });
  }
  // A mouse button is no key, and one name stands for one button.
  return list.filter((p, i) => !/^(Mouse|Wheel)/.test(p.key) && list.findIndex((x) => x.id === p.id) === i);
}

function ofMod(s: Store, m: ModKeys, k: KeyUse): Pick {
  const kind: Kind = m.uid === "runner" ? "runner" : k.origin === "loader" ? "loader" : "mod";
  const info = s.installed.find((i) => i.record.info.uid === m.uid)?.record.info;
  const listed = s.catalogue?.mods.find((x) => x.uid === m.uid);
  const palm = m.uid === "palm";
  const off = !m.on || k.off;
  const map = m.uid === TRACKER ? MAP[k.action] : undefined;
  return {
    // Palm names its own key in the language in use, so that name is no mark.
    id: palm ? "palm|keys" : `${m.uid}|${k.action}`,
    key: k.key,
    title: map ? t(map[0]) : palm ? t("Key bindings") : kind === "mod" ? m.name : t(k.action),
    // What a mod page says about a key is a whole sentence, too long for a button.
    more: kind !== "mod" || palm || map ? m.name : k.origin === "text" ? "" : said(k.action, m.keys.length === 1),
    kind,
    icon: map ? map[1] : palm ? KeyboardIcon : (SIGNS[k.action] ?? (kind === "mod" ? (ICONS[info?.category ?? listed?.category ?? ""] ?? Plug) : ICON[kind])),
    art: kind === "mod" && !map ? (listed?.image ?? info?.image ?? null) : null,
    auto: !off && (map ? BY_ITSELF.includes(k.action) : wanted(kind, palm, k)),
    off,
  };
}

/** Whether a key goes on the deck by itself. Alt+F4 ends the game at once, a key for developers does nothing for a player, and a
 * mod's plain letter answers a prompt on the screen, unless it opens a menu. */
const wanted = (kind: Kind, palm: boolean, k: KeyUse) =>
  k.key !== "Alt+F4" && (kind !== "mod" || palm || (!/^dev/i.test(k.action) && (k.key.length > 1 || /menu|open|toggle/i.test(k.action))));

const SIZE = 144;
const seen = new Map<string, Promise<HTMLImageElement | null>>();
function picture(src: string): Promise<HTMLImageElement | null> {
  let p = seen.get(src);
  if (!p) {
    p = new Promise((done) => {
      const i = new Image();
      i.crossOrigin = "anonymous";
      i.onload = () => done(i);
      i.onerror = () => done(null);
      i.src = src;
    });
    seen.set(src, p);
  }
  return p;
}
// An address of its own: the same picture elsewhere in Palm is kept without the leave to draw with it.
const art = (url: string) => "http://thumb.localhost/deck?u=" + [...new TextEncoder().encode(url)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sign = (Icon: LucideIcon, color: string) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(renderToStaticMarkup(<Icon size={96} color={color} strokeWidth={1.8} />));

/** Palm's window shows pictures only from itself or written out like this. */
const inline = (b: ArrayBuffer) => "data:image/png;base64," + btoa(Array.from(new Uint8Array(b), (x) => String.fromCharCode(x)).join(""));
/** A program's own icon. */
const logos = new Map<string, Promise<HTMLImageElement | null>>();
function logo(path: string) {
  let p = logos.get(path);
  if (!p) logos.set(path, (p = api.programIcon(path).then((b) => (b.byteLength ? picture(inline(b)) : null), () => null)));
  return p;
}

/** Words in at most two lines; what does not fit ends in dots. */
function lines(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  const words = text.split(/\s+/);
  for (const [i, w] of words.entries()) {
    const next = line ? `${line} ${w}` : w;
    if (!line || c.measureText(next).width <= width) line = next;
    else if (out.length) {
      line = `${line} ${words.slice(i).join(" ")}`;
      break;
    } else {
      out.push(line);
      line = w;
    }
  }
  out.push(line);
  return out.map((l) => {
    if (c.measureText(l).width <= width) return l;
    while (l && c.measureText(`${l}…`).width > width) l = l.slice(0, -1);
    return `${l.trimEnd()}…`;
  });
}

/** One button as a picture: the mod's own or a sign, the key, and what it is. */
async function draw(p: { key: string; title: string; more: string; color: string; icon: LucideIcon; art: string | null; off?: boolean; start?: string }): Promise<string> {
  const c = Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE }).getContext("2d")!;
  const [own, icon, prog] = await Promise.all([p.art ? picture(art(p.art)) : null, picture(sign(p.icon, p.color)), p.start ? logo(p.start) : null, document.fonts.load('600 24px "Barlow Condensed"')]);
  c.fillStyle = "#15111f";
  c.fillRect(0, 0, SIZE, SIZE);
  c.fillStyle = `${p.color}2e`;
  c.fillRect(0, 0, SIZE, SIZE);
  if (own) {
    const z = Math.max(SIZE / own.naturalWidth, SIZE / own.naturalHeight);
    const [w, h] = [own.naturalWidth * z, own.naturalHeight * z];
    c.drawImage(own, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
  } else if (prog) {
    // A small icon grows only so far, or it is a blur.
    const z = Math.min(100 / prog.naturalWidth, 72 / prog.naturalHeight, 2);
    const [w, h] = [prog.naturalWidth * z, prog.naturalHeight * z];
    c.imageSmoothingQuality = "high";
    c.drawImage(prog, (SIZE - w) / 2, 50 - h / 2, w, h);
  } else if (icon) c.drawImage(icon, 47, 38, 50, 50);
  c.textBaseline = "alphabetic";
  // A long word gets smaller letters before it is cut.
  let px = 24;
  let text: string[];
  do {
    c.font = `600 ${--px}px "Barlow Condensed"`;
    text = lines(c, p.title, SIZE - 12);
  } while (px > 17 && text.some((l) => l.endsWith("…")));
  c.font = '600 18px "Barlow Condensed"';
  // What a launcher does needs no words beside its own icon.
  const small = p.more && !prog && text.length < 2 ? lines(c, p.more, SIZE - 16)[0] : "";
  if (own) {
    const g = c.createLinearGradient(0, 40, 0, SIZE);
    g.addColorStop(0, "#0d0b1400");
    g.addColorStop(0.62, "#0d0b14e0");
    g.addColorStop(1, "#0d0b14");
    c.fillStyle = g;
    c.fillRect(0, 40, SIZE, SIZE - 40);
  }
  c.textAlign = "center";
  c.fillStyle = "#fff";
  c.font = `600 ${px}px "Barlow Condensed"`;
  const low = SIZE - 14;
  text.forEach((l, i) => c.fillText(l, SIZE / 2, low - (small ? 20 : 0) - (text.length - 1 - i) * 23));
  if (small) {
    c.fillStyle = "#c9c2d8";
    c.font = '600 18px "Barlow Condensed"';
    c.fillText(small, SIZE / 2, low);
  }
  if (p.key) {
    c.font = '600 20px "Barlow Condensed"';
    const label = keyLabel(p.key);
    const w = c.measureText(label).width + 14;
    c.fillStyle = "#0d0b14d9";
    c.beginPath();
    c.roundRect(7, 7, w, 27, 7);
    c.fill();
    c.fillStyle = p.color;
    c.textAlign = "left";
    c.fillText(label, 14, 27);
  }
  c.fillStyle = p.color;
  c.fillRect(0, SIZE - 5, SIZE, 5);
  if (p.off) {
    // Grey first, then darker.
    c.globalCompositeOperation = "saturation";
    c.fillStyle = "#000";
    c.fillRect(0, 0, SIZE, SIZE);
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "#0d0b1499";
    c.fillRect(0, 0, SIZE, SIZE);
  }
  return c.canvas.toDataURL("image/png");
}

type Plan = { slots: (string | null)[]; removed: string[]; pages: number; dim: boolean };
type Drawn = Plan & { faces: Record<string, DeckFace>; more: string; back: string };

/** Everything the plugin needs, drawn and kept. The plugin shows a change by itself. */
async function keep(list: Pick[], plan: Plan): Promise<Drawn> {
  const on = list.filter((p) => plan.slots.includes(p.id) && (!p.off || plan.dim));
  const faces = Object.fromEntries(await Promise.all(on.map(async (p) => [p.id, { key: p.off ? "" : p.key, image: await draw({ ...p, color: COLOR[p.kind] }), start: p.start ?? null }] as const)));
  const turn = (title: string, icon: LucideIcon) => draw({ key: "", title, more: "", color: COLOR.menus, icon, art: null });
  const now = { slots: plan.slots, removed: plan.removed, pages: plan.pages, dim: plan.dim, faces, more: await turn(t("More"), ChevronsRight), back: await turn(t("Back"), ChevronsLeft) };
  await api.deckSave(now);
  return now;
}

const fill = (list: Pick[], { slots, removed, pages, dim }: Plan): Plan => ({ slots: arrange(slots, removed, list.filter((p) => p.auto).map((p) => p.id)), removed, pages, dim });

/** Keeps a deck that was set up in step with the mods while Palm is open, whichever page is shown. */
export function DeckKeeper() {
  const s = useStore();
  const here = s.page === "keys";
  useEffect(() => {
    // The Key bindings page does it itself.
    if (here) return;
    let gone = false;
    void (async () => {
      const deck = await api.deck();
      if (!deck.slots || !deck.plugin) return;
      const [all, board, now] = await Promise.all([api.keybindings(), api.keyboard(), api.keysInGame().catch(() => null)]);
      const list = picks(s, [...all, ...own(now)], board, deck);
      if (!gone) await keep(list, fill(list, { slots: deck.slots, removed: deck.removed, pages: deck.pages, dim: deck.dim }));
    })().catch(() => {});
    return () => void (gone = true);
  }, [s.tick, s.catalogue, here]);
  return null;
}

/** The deck itself. `all`: the keys the page shows. */
export function StreamDeck({ all }: { all: ModKeys[] }) {
  const s = useStore();
  const [deck, setDeck] = useState<DeckStatus | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [size, setSize] = useState(0);
  const [page, setPage] = useState(0);
  /** The button whose key is being chosen; -1 for the list alone. */
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<{ from: number; x: number; y: number } | null>(null);
  const down = useRef<{ from: number; x: number; y: number } | null>(null);
  const flip = useRef<{ over: string; timer: number } | null>(null);
  const turn = useRef(0);

  const read = () => void api.deck().then(setDeck, () => {});
  useEffect(() => {
    // Elgato's app asks before it takes the plugin; coming back to Palm shows whether it did.
    read();
    void api.keyboard().then(setBoard, () => {});
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, []);
  const join = async () => {
    await s.attempt(() => api.deckLink(), t("The profile now belongs to GTA VI"));
    read();
  };
  /** Once the user said yes in Elgato's app, its profile is given the game too. Two minutes to answer; the button stays for later. */
  const connect = async () => {
    let last: DeckStatus | null = null;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const now = await api.deck().catch(() => null);
      last = now ?? last;
      if (now?.plugin !== "here" || now.linked === null) continue;
      setDeck(now);
      // Elgato's app is still busy with the new plugin for a moment, and closing it then could cut that short.
      if (!now.linked) await new Promise((r) => setTimeout(r, 3000)).then(join);
      return;
    }
    if (last?.plugin === "here") await s.attempt(() => Promise.reject(t("The profile did not come back. Remove \"GTA VI - Palm\" in the Stream Deck app under Settings, Plugins, then try again here.")));
  };
  const list = picks(s, all, board, deck);
  const lay = async (plan: Plan) => {
    const mine = ++turn.current;
    const got = await keep(list, plan);
    if (mine === turn.current) setDrawn(got);
  };
  const usable = !!deck && (deck.app || deck.found.length > 0);
  const what = JSON.stringify(list.map((p) => [p.id, p.key, p.title, p.more, p.art, p.off]));
  useEffect(() => {
    if (usable && board) void s.attempt(() => lay(fill(list, drawn ?? { slots: deck!.slots ?? [], removed: deck!.removed, pages: deck!.pages, dim: deck!.dim })));
  }, [usable, !!board, what]);

  if (!usable || !drawn) return null;
  // The one plugged in, until another is chosen to look at.
  const kinds = deck.decks;
  const found = deck.found[0];
  const now: DeckKind = kinds[size - 1] ?? found ?? kinds[0];
  const count = now.cols * now.rows;
  const { at, pages, page: shown } = deckPage(drawn.slots, count, now.cols, page, drawn.pages);
  const needed = deckPage(drawn.slots, count, now.cols, 0).pages;
  const change = (next: Partial<Plan>, show?: number) => {
    const plan = { slots: drawn.slots, removed: drawn.removed, pages: drawn.pages, dim: drawn.dim, ...next };
    // The page with the button that changed comes up, so nothing lands out of sight.
    if (show !== undefined) {
      const all = Array.from({ length: deckPage(plan.slots, count, now.cols, 0, plan.pages).pages }, (_, p) => deckPage(plan.slots, count, now.cols, p, plan.pages).at);
      setPage(Math.max(0, all.findIndex((x) => x.includes(show))));
    }
    void s.attempt(() => lay(plan));
  };
  const free = drawn.slots.indexOf(null) < 0 ? drawn.slots.length : drawn.slots.indexOf(null);
  const add = (id: string) => change(put(drawn.slots, drawn.removed, free, id), free);
  const remove = (id: string) => change(put(drawn.slots, drawn.removed, drawn.slots.indexOf(id), null));
  const choose = (id: string) => {
    if (pick === null || pick < 0) return drawn.slots.includes(id) ? undefined : add(id);
    setPick(null);
    change(put(drawn.slots, drawn.removed, pick, id), pick);
  };
  const steady = () => {
    if (flip.current) clearTimeout(flip.current.timer);
    flip.current = null;
  };
  /** The button under the pointer: a place in `slots`, "more" or "back". */
  const under = (e: PointerEvent<HTMLElement>) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".deck [data-at]")?.dataset.at;
  const image = (id: string | null) => (id ? drawn.faces[id]?.image : undefined);
  // A key that does nothing now is not offered, but one on the deck can still be taken off.
  const offered = list.filter((p) => !p.off || drawn.slots.includes(p.id));
  const groups: [string, Pick[]][] = [
    [t("Mods"), offered.filter((p) => p.kind === "mod")],
    [t("Loaders and runner"), offered.filter((p) => (p.kind === "loader" || p.kind === "runner") && !p.start)],
    [t("Launchers"), list.filter((p) => p.start)],
    [t("The game"), list.filter((p) => p.id.startsWith("game|"))],
  ];
  return (
    <section className="part">
      <div className="part-head">
        <div>
          <h2>Stream Deck</h2>
          <p className="soft">
            {found && !size
              ? t("Found on this PC: {name} with {n} buttons. Click a button to change it, or drag it to another place.", { name: now.name, n: count })
              : t("{name} with {n} buttons. Click a button to change it, or drag it to another place.", { name: now.name, n: count })}
          </p>
        </div>
        <label>
          {t("Model")}{" "}
          <select
            value={size || kinds.findIndex((k) => k.name === now.name) + 1}
            onChange={(e) => {
              setSize(Number(e.target.value));
              setPage(0);
            }}
          >
            {kinds.map((k, i) => (
              <option key={k.name} value={i + 1}>
                {t("{name}, {n} buttons", { name: k.name, n: k.cols * k.rows })}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        className={drag ? "deck dragging" : "deck"}
        style={{ gridTemplateColumns: `repeat(${now.cols}, 1fr)`, maxWidth: now.cols * 112 + 48 }}
        // The browser's own dragging does not work in Palm's window, so this follows the pointer itself.
        onPointerDown={(e) => {
          const from = Number((e.target as HTMLElement).closest<HTMLElement>("[data-at]")?.dataset.at);
          down.current = e.button === 0 && drawn.slots[from] ? { from, x: e.clientX, y: e.clientY } : null;
        }}
        onPointerMove={(e) => {
          const d = down.current;
          if (!d || (!drag && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)) return;
          if (!drag) e.currentTarget.setPointerCapture(e.pointerId);
          setDrag({ from: d.from, x: e.clientX, y: e.clientY });
          // Held over the button that turns the page, the page turns.
          const over = under(e);
          if (over !== "more" && over !== "back") steady();
          else if (flip.current?.over !== over) {
            steady();
            flip.current = { over, timer: window.setTimeout(() => setPage((p) => p + (over === "more" ? 1 : -1)), 450) };
          }
        }}
        onPointerUp={(e) => {
          const to = Number(under(e) ?? NaN);
          if (drag && !Number.isNaN(to) && to !== drag.from) change({ slots: swap(drawn.slots, drag.from, to) }, to);
          down.current = null;
          steady();
          setDrag(null);
        }}
        onPointerCancel={() => {
          down.current = null;
          steady();
          setDrag(null);
        }}
      >
        {at.map((a, i) => {
          if (typeof a === "string") {
            const to = a === "more" ? t("Next page") : t("Previous page");
            return (
              <button key={i} type="button" data-at={a} title={to} aria-label={to} onClick={() => setPage(shown + (a === "more" ? 1 : -1))}>
                <img src={drawn[a]} alt="" draggable={false} />
              </button>
            );
          }
          const id = drawn.slots[a] ?? null;
          const p = list.find((x) => x.id === id);
          const label = p ? [p.key && `${keyLabel(p.key)}:`, [p.title, p.more].filter(Boolean).join(", ")].filter(Boolean).join(" ") + (p.off ? ` (${t("off")})` : "") : t("Empty button");
          return (
            <button key={i} type="button" data-at={a} className={drag?.from === a ? "from" : undefined} title={label} aria-label={label} onClick={() => setPick(a)}>
              {image(id) ? <img src={image(id)} alt="" draggable={false} /> : <Plus size={22} aria-hidden />}
            </button>
          );
        })}
      </div>
      {drag && <img className="deck-ghost" src={image(drawn.slots[drag.from])} alt="" style={{ left: drag.x, top: drag.y }} />}
      <div className="deck-foot">
        {pages > 1 && (
          <span className="deck-pages">
            <button type="button" className="icon" disabled={!shown} title={t("Previous page")} aria-label={t("Previous page")} onClick={() => setPage(shown - 1)}>
              <ChevronLeft size={18} />
            </button>
            {t("Page {page} of {pages}", { page: shown + 1, pages })}
            <button type="button" className="icon" disabled={shown === pages - 1} title={t("Next page")} aria-label={t("Next page")} onClick={() => setPage(shown + 1)}>
              <ChevronRight size={18} />
            </button>
          </span>
        )}
        <Button icon={<ListPlus size={16} />} onClick={() => setPick(-1)}>
          {t("Add or remove keys")}
        </Button>
        <Button icon={<RotateCcw size={16} />} onClick={() => (setPage(0), void s.attempt(() => lay(fill(list, { slots: [], removed: [], pages: 1, dim: drawn.dim })), t("The deck is filled in again")))}>
          {t("Fill in again")}
        </Button>
        <Button
          icon={<Download size={16} />}
          title={t("A copy with ordinary hotkeys you can edit in the Stream Deck app. It does not follow later changes in Palm.")}
          onClick={() => {
            const whole = Array.from({ length: pages }, (_, p) => deckPage(drawn.slots, count, now.cols, p, drawn.pages).at.map((a) => (typeof a === "string" ? a : (drawn.slots[a] ?? null))));
            void s.attempt(() => api.deckExport(now.name, whole), t("Saved. Double-click the file to add it to the Stream Deck app."));
          }}
        >
          {t("Download as a profile")}
        </Button>
        {(deck.plugin !== "here" || deck.linked === null) && (
          <Button
            kind="main"
            busy={busy}
            disabled={!deck.app}
            onClick={async () => {
              setBusy(true);
              if (await s.attempt(() => api.deckInstall(), t("Stream Deck now asks whether to install Palm. Say yes there."))) await connect();
              setBusy(false);
            }}
          >
            {deck.plugin === "old" ? t("Update it on the Stream Deck") : t("Put it on the Stream Deck")}
          </Button>
        )}
        {deck.plugin === "here" && deck.linked === false && (
          <Button
            kind="main"
            busy={busy}
            title={t("The Stream Deck app closes for a moment and starts again")}
            onClick={async () => {
              setBusy(true);
              await join();
              setBusy(false);
            }}
          >
            {t("Connect the profile to GTA VI")}
          </Button>
        )}
      </div>
      <div className="deck-set">
        <Switch on={drawn.dim} label={t("Keep keys of mods that are off")} onChange={(dim) => change({ dim })} />
        <div>
          <b>{t("Keep keys of mods that are off")}</b>
          <small>{drawn.dim ? t("They stay on the deck, greyed out, and do nothing.") : t("Their button is empty until the mod is on again.")}</small>
        </div>
      </div>
      <p className="soft">
        {!deck.app
          ? t("Elgato's Stream Deck app is not on this PC. Palm needs it to reach the deck.")
          : !deck.plugin || deck.linked === null
            ? t("Stream Deck gets a profile \"GTA VI (Palm)\" that comes up when the game starts. The Stream Deck app restarts once for that. Your other profiles stay as they are.")
            : deck.linked === false
              ? t("It is on your Stream Deck. Connect its profile to the game, so it shows whenever the game's window is in front. The Stream Deck app restarts for that.")
              : t("It is on your Stream Deck. Changes show up there at once, and the profile \"GTA VI (Palm)\" comes up with the game.")}
      </p>
      {pick !== null && (
        <Modal wide title={pick < 0 ? t("Keys on the Stream Deck") : t("What goes on this button?")} onClose={() => setPick(null)} foot={<Button onClick={() => setPick(null)}>{t("Done")}</Button>}>
          <p className="soft">{pick < 0 ? t("Plus puts a key on the next free button, minus takes it off.") : t("Click a name to put it on this button. Plus puts a key on the next free button, minus takes it off.")}</p>
          <ul className="deck-pick">
            {pick >= 0 && drawn.slots[pick] && (
              <li>
                <button type="button" className="row-pick" onClick={() => (setPick(null), change(put(drawn.slots, drawn.removed, pick, null)))}>
                  <kbd>–</kbd>
                  <b>{t("Leave it empty")}</b>
                </button>
              </li>
            )}
            <li>
              <span className="row-pick">
                <kbd>
                  <ChevronsLeft size={14} aria-hidden />
                  <ChevronsRight size={14} aria-hidden />
                </kbd>
                <b>{t("Next and Back")}</b>
                <small>{pages > 1 ? t("{n} pages, with a button to the next and one back", { n: pages }) : t("A second page, with a button there and one back")}</small>
              </span>
              <button type="button" className="icon" disabled={pages <= needed} title={t("One page less")} aria-label={t("One page less")} onClick={() => change({ pages: pages - 1 })}>
                <Minus size={16} />
              </button>
              <button type="button" className="icon" title={t("One page more")} aria-label={t("One page more")} onClick={() => change({ pages: pages + 1 })}>
                <Plus size={16} />
              </button>
            </li>
            {groups.map(
              ([name, some]) =>
                some.length > 0 && (
                  <li key={name} className="group">
                    <h3>{name}</h3>
                    <ul>
                      {some.map((p) => {
                        const on = drawn.slots.includes(p.id);
                        const act = on ? t("Take {name} off the deck", { name: p.title }) : t("Put {name} on the next free button", { name: p.title });
                        return (
                          <li key={p.id} className={on ? "on" : ""}>
                            <button type="button" className="row-pick" aria-pressed={pick >= 0 && drawn.slots[pick] === p.id} onClick={() => choose(p.id)}>
                              <kbd>{p.key ? keyLabel(p.key) : <p.icon size={14} aria-hidden />}</kbd>
                              <b>{p.title}</b>
                              <small>{p.off ? t("off") : p.more}</small>
                            </button>
                            <button type="button" className="icon" title={act} aria-label={act} onClick={() => (on ? remove(p.id) : add(p.id))}>
                              {on ? <Minus size={16} /> : <Plus size={16} />}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ),
            )}
          </ul>
        </Modal>
      )}
    </section>
  );
}
