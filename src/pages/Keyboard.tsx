// The keyboard on the Key bindings page. It stands by itself: the page hands it the keys and gets back which one to change.
import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Pencil } from "lucide-react";
import { api, type Board, type KeyUse, type ModKeys } from "../api";
import { inGame, type Kind as Does } from "../controls";
import { isOn, parts, print, spots, type Cap } from "../keyboard";
import { keyLabel } from "./Loaders";
import { en, locale, t } from "../i18n";

type Kind = "mod" | "loader" | "runner" | Does;
const OWNERS = ["mod", "loader", "runner"];
type Use = { full: string; held: string; key: string; kind: Kind; who: string; what: string; mod?: ModKeys; use?: KeyUse };

const MOUSE: Record<string, string> = {
  Mouse1: en("Left mouse button"),
  Mouse2: en("Right mouse button"),
  Mouse3: en("Middle mouse button"),
  WheelUp: en("Mouse wheel up"),
  WheelDown: en("Mouse wheel down"),
  Mouse4: en("Mouse button 4"),
  Mouse5: en("Mouse button 5"),
};

/** Keys a little taller than wide leave room for two lines under the letter. */
const TALL = 1.18;
const SIGNS: Record<string, string> = { Up: "↑", Down: "↓", Left: "←", Right: "→" };

/** Keys that do something right now. A mod's own menu keys and switched-off parts take no place here. */
const live = (all: ModKeys[]): Use[] =>
  all
    .filter((m) => m.on)
    .flatMap((m) => {
      const uses = m.keys.filter((k) => !k.off && !k.inside);
      return uses.map((k): Use => {
        const kind = m.uid === "runner" ? "runner" : k.origin === "loader" ? "loader" : "mod";
        return { full: k.key, ...parts(k.key), kind, who: m.name, what: kind === "mod" ? k.action : t(k.action), mod: m, use: k };
      });
    });

/** Palm's own key in the game, so the keyboard and the deck show it like any other. */
export const own = (now: { on: boolean; key: string } | null): ModKeys[] =>
  now?.on ? [{ uid: "palm", name: "Palm", record: null, on: true, idleFile: null, keys: [{ key: now.key, action: t("Show or hide the key list"), origin: "text", file: null, path: null, editable: false, off: false, inside: false, pad: false, can: false, back: false }] }] : [];

/** Each key with who takes it, on the keyboard the user has: its form and its letters follow the Windows layout. */
export function Keyboard({ all, shared, canEdit, onEdit }: { all: ModKeys[]; shared: string[]; canEdit: (u: KeyUse, m: ModKeys) => boolean; onEdit: (m: ModKeys, u: KeyUse) => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [tag, setTag] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  // The layout may change while Palm is open, as with Win+Space.
  useEffect(() => {
    const read = () => void api.keyboard().then(setBoard, () => {});
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [all]);
  if (!board?.layouts.length) return null;
  const layout = board.layouts.find((l) => l.tag === tag) ?? board.layouts[0];
  const caps: Cap[] = layout.caps;
  // Names are said for the layout in use. On another one the same key may print something else.
  const here = (key: string) => {
    const vk = layout === board.layouts[0] ? undefined : board.layouts[0].caps.find((c) => [c.name, c.base, c.shift].includes(key))?.vk;
    return caps.find((c) => vk && c.vk === vk)?.name ?? key;
  };
  const uses = [...live(all), ...inGame(board.game).map(({ key, kind, label }): Use => ({ full: key, ...parts(key), kind, who: t("The game"), what: t(label) }))].map((u) => ({ ...u, key: here(u.key) }));
  // Drawn only for a mod's keys: it makes all others smaller. The game's few there are listed with the mouse.
  const onPad = (u: Use) => /^Num (?!Lock)/.test(u.key);
  const pad = uses.some((u) => onPad(u) && OWNERS.includes(u.kind));
  const { keys, width, height } = spots(caps, pad);
  const country = new Intl.DisplayNames([locale()], { type: "language" });
  const short = (u: Use) => (u.held ? `${keyLabel(u.held)}+ ` : "") + (u.kind === "mod" ? u.who : u.what);
  const label = (k: string) => (MOUSE[k] ? t(MOUSE[k]) : keyLabel(k));
  const shown = open === null ? [] : uses.filter((u) => u.key === open || keys.some((s) => isOn(s, caps, open) && isOn(s, caps, u.key)));
  const beside = [...Object.entries(MOUSE).map(([id, name]) => [id, t(name)]), ...(pad ? [] : [...new Set(uses.filter(onPad).map((u) => u.key))].sort().map((k) => [k, k]))];
  const mouse = beside.map(([id, name]) => ({ id, name, uses: uses.filter((u) => u.key === id) })).filter((m) => m.uses.length);
  const paint = (id: string) => (mouse.find((m) => m.id === id) ? `k-${mouse.find((m) => m.id === id)!.uses[0].kind}` : "");
  const names: Record<Kind, string> = { move: t("Movement"), act: t("Actions"), fight: t("Combat"), drive: t("Vehicle"), view: t("Camera"), menus: t("Menus"), mod: t("Mods"), loader: t("Loaders"), runner: t("Runner") };
  return (
    <section className="part board">
      <h2>{t("Keyboard")}</h2>
      <div className="row key-legend">
        {(Object.keys(names) as Kind[])
          .filter((k) => uses.some((u) => u.kind === k))
          .map((k) => (
            <span key={k} className={`k-${k}`}>
              {names[k]}
            </span>
          ))}
        {shared.length > 0 && <span className="k-twice">{t("Several mods")}</span>}
        {board.layouts.length > 1 ? (
          <label>
            {t("Keyboard layout")}{" "}
            <select value={layout.tag} onChange={(e) => setTag(e.target.value)}>
              {board.layouts.map((l) => (
                <option key={l.tag} value={l.tag}>
                  {country.of(l.tag) ?? l.tag}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <small>{country.of(layout.tag) ?? layout.tag}</small>
        )}
      </div>
      <div className={whole ? "keys-board" : "keys-board folded"}>
        {/* Folded, the board ends below its third row of letters and digits and fades out there. */}
        <div className="cut" inert={!whole} style={whole ? undefined : { aspectRatio: `${width} / ${4.3 * TALL}` }}>
        <div className="caps" style={{ aspectRatio: `${width} / ${height * TALL}`, minWidth: whole ? width * 48 : undefined }}>
          {keys.map((k) => {
            const on = uses.filter((u) => isOn(k, caps, u.key));
            const { main, side } = print(k, caps);
            // The sign Shift types there, such as `?` on ß, is printed when that is what a mod's key is called.
            const sign = caps.find((c) => c.scan === k.scan && c.shift !== main && on.some((u) => u.key === c.shift))?.shift;
            const name = SIGNS[main] ?? keyLabel(main);
            const twice = on.some((u) => OWNERS.includes(u.kind) && shared.includes(u.full));
            const style = { left: `${(k.x / width) * 100}%`, top: `${(k.y / height) * 100}%`, width: `${(k.w / width) * 100}%`, height: `${(k.h / height) * 100}%` };
            const face = (
              <>
                <b>
                  {name} {(side || sign) && <i>{[side, sign].filter(Boolean).join(" ")}</i>}
                </b>
                {on[0] && <span>{short(on[0])}</span>}
                {on.length > 1 && <em>+{on.length - 1}</em>}
              </>
            );
            const id = `${k.name ?? k.scan}${k.twin ? "r" : ""}`;
            return on.length ? (
              <button
                key={id}
                type="button"
                className={`cap ${twice ? "k-twice" : `k-${on[0].kind}`}`}
                style={style}
                aria-pressed={shown.includes(on[0])}
                title={on.map((u) => `${label(u.full)}: ${OWNERS.includes(u.kind) ? `${u.who}: ` : ""}${u.what}`).join("\n")}
                onClick={() => setOpen(shown.includes(on[0]) ? null : on[0].key)}
              >
                {face}
              </button>
            ) : (
              <div key={id} className="cap" style={style}>
                {face}
              </div>
            );
          })}
        </div>
        </div>
        <button type="button" className="unfold" aria-expanded={whole} onClick={() => setWhole(!whole)}>
          <span>
            {whole ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />} {whole ? t("Show less") : t("Show the whole keyboard")}
          </span>
        </button>
      </div>
      {whole && mouse.length > 0 && (
        <div className="mouse">
          <svg viewBox="0 0 60 84" aria-hidden>
            <rect x="2" y="2" width="56" height="80" rx="27" className="body" />
            <path d="M28 2.2A27 27 0 0 0 2 29v5h26z" className={paint("Mouse1")} />
            <path d="M32 2.2A27 27 0 0 1 58 29v5H32z" className={paint("Mouse2")} />
            <rect x="25" y="10" width="10" height="20" rx="5" className={`wheel ${paint("WheelUp") || paint("WheelDown") || paint("Mouse3")}`} />
          </svg>
          <ul>
            {mouse.map((m) => (
              <li key={m.id} className={`k-${m.uses[0].kind}`}>
                <b>{m.name}</b> {m.uses.map((u) => (u.held ? `${keyLabel(u.held)}+ ` : "") + u.what).join(", ")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!whole ? null : shown.length > 0 ? (
        <ul className="picked" aria-live="polite">
          {shown.map((u, i) => (
            <li key={i}>
              <kbd>{label(u.full)}</kbd>
              <span>
                <b>{u.who}</b> {u.what}
              </span>
              {u.mod && u.use && canEdit(u.use, u.mod) && (
                <button type="button" className="icon" title={t("Change this key")} aria-label={t("Change the key for {option}", { option: u.what })} onClick={() => onEdit(u.mod!, u.use!)}>
                  <Pencil size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="soft">{board.game.length ? t("Click a key to see everything on it. The game's keys come from JF PC Native Controls.") : t("Click a key to see everything on it.")}</p>
      )}
    </section>
  );
}
