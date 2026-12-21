import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, Check, CircleHelp, Download, Heart, ListPlus, Loader2, Palmtree, Star, ThumbsUp, Trash2, TriangleAlert, X } from "lucide-react";
import { api, CATEGORIES, SOURCES, thumb, VICEHOOK, VISE, type Boot, type Catalogue, type Finding, type Installed, type Item, type Listed, type ModInfo, type Report, type Updates, type Word } from "./api";
import type { Job, Target } from "./install";
import type { AiCase } from "./pages/AskAi";
import { en, t, tn, tr } from "./i18n";

export type Page = "home" | "discover" | "installed" | "downloads" | "runners" | "settings";

export type Store = {
  boot: Boot;
  setBoot: (b: Boot) => void;
  catalogue: Catalogue | null;
  loading: boolean;
  refreshCatalogue: (fresh: boolean) => Promise<void>;
  installed: Installed[];
  updates: Updates | null;
  checkUpdates: () => Promise<void>;
  /** Read the disk again: installed mods, runner state, files. */
  reload: () => Promise<void>;
  /** Grows by one on every reload, for pages that load their own data. */
  tick: number;
  /** A newer Palm version that can be installed now. */
  setPalmUpdate: (v: string | null) => void;
  items: Item[];
  page: Page;
  /** Open a page, on one of its tabs when named. */
  go: (p: Page, view?: string) => void;
  /** The tab last used on each page. */
  views: Partial<Record<Page, string>>;
  setView: (p: Page, view: string) => void;
  /** Start the game, open the launcher, or ask for one when none is known. */
  playGame: () => void;
  /** Show and install mods for another runner set up before, such as Shadder. */
  useRunner: (exe: string) => Promise<void>;
  starting: boolean;
  openMod: (uid: string) => void;
  /** Show another mod in place of the one open, keeping the way back to the list. */
  stepMod: (uid: string) => void;
  jobs: Record<string, Job>;
  install: (t: Target) => void;
  toast: (text: string, bad?: boolean) => void;
  /** Open a ready request for an AI assistant about a problem. */
  askAi: (c: AiCase) => void;
  /** Run something, showing any failure. Returns whether it worked. */
  attempt: (f: () => Promise<unknown>, done?: string) => Promise<boolean>;
};

export const Ctx = createContext<Store>(null!);

/** The mods the browse view shows right now, in order, so a mod opened from it can step to its neighbours. */
export const shownList = { uids: [] as string[] };
export const useStore = () => useContext(Ctx);

export function Button({
  kind = "plain",
  icon,
  busy,
  children,
  ...rest
}: { kind?: "main" | "plain" | "quiet" | "danger" | "fix"; icon?: ReactNode; busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} type="button" className={`btn ${kind} ${rest.className ?? ""}`} disabled={rest.disabled || busy}>
      {busy ? <Loader2 size={16} className="spin" /> : icon}
      {children}
    </button>
  );
}

export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      className="switch"
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

/** The one tab bar used on every page. A count of zero is not shown. */
export function Tabs({ label, value, onChange, items }: { label: string; value: string; onChange: (id: string) => void; items: [id: string, name: string, count?: number][] }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {items.map(([id, name, count]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {name}
          {!!count && <i>{count}</i>}
        </button>
      ))}
    </div>
  );
}

export const playLabel = (b: Boot) =>
  b.runner?.running ? t("Playing") : !b.launcher ? t("Choose your launcher") : b.launcher.direct ? t("Play") : t("Open {name}", { name: b.launcher.name });

const PHASE: Record<Job["phase"], string> = {
  start: en("Starting"),
  download: en("Downloading"),
  verify: en("Verifying"),
  ask: en("Waiting for you"),
  install: en("Installing"),
  done: en("Installed"),
};

/** Install, then its own progress bar, then a tick. */
export function Get({ mod, big }: { mod: Pick<ModInfo, "uid" | "name">; big?: boolean }) {
  const s = useStore();
  const job = s.jobs[mod.uid];
  const here = s.installed.find((i) => i.record.info.uid === mod.uid);
  // VISE or ViceHook put there by hand is installed too, without a record.
  const base = mod.uid === VISE ? (s.boot.runner?.vise ? "vise" : "") : mod.uid === VICEHOOK ? (s.boot.runner?.vicehookNative ? "vicehook" : "") : "";
  const update = here ? s.updates?.updates[here.record.id] : base && s.updates?.updates[`foundation:${base}`];
  const cls = `get ${big ? "big" : ""}`;
  if (job)
    return (
      <span className={`${cls} ${job.phase === "done" ? "done" : "busy"} ${job.phase}`} role="status">
        <i style={{ scale: `${job.phase === "start" ? 0 : job.pct} 1` }} />
        <span>
          {job.phase === "done" && <Check size={16} strokeWidth={3} />}
          {t(PHASE[job.phase])}
          {job.phase === "download" && job.pct > 0 ? ` ${Math.round(job.pct * 100)}%` : ""}
        </span>
      </span>
    );
  if ((here || base) && !update)
    return (
      <span className={`${cls} have`}>
        <Check size={15} /> {t("Installed")}
      </span>
    );
  return (
    <button
      type="button"
      className={cls}
      aria-label={update ? t("Update {name}", { name: mod.name }) : t("Install {name}", { name: mod.name })}
      onClick={() => {
        if (s.boot.runner) return s.install({ key: mod.uid, name: mod.name });
        s.toast(t("Set your Vodka folder first, so Palm knows where to install mods."), true);
        s.go("settings", "folders");
      }}
    >
      <Download size={big ? 18 : 15} />
      {update ? t("Update") : t("Install")}
    </button>
  );
}

/** The author's own picture. Without one, a plain panel that does not pretend to be one. */
export function Art({ mod, big }: { mod: Pick<ModInfo, "image" | "name">; big?: boolean }) {
  const [state, setState] = useState<"" | "fill" | "fit" | "bad">("");
  useEffect(() => setState(""), [mod.image]);
  const none = !mod.image || state === "bad";
  return (
    <div className={`art ${big ? "big" : ""} ${none ? "none" : state}`}>
      {none ? (
        <span>
          <Palmtree size={big ? 46 : 30} strokeWidth={1.3} aria-hidden />
          <small>{t("No preview from the author")}</small>
        </span>
      ) : (
        <img
          src={thumb(mod.image!)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setState("bad")}
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            // Logos and long banners are shown whole instead of being cropped.
            setState(w < 480 || w / h < 1.2 || w / h > 2.6 ? "fit" : "fill");
          }}
        />
      )}
    </div>
  );
}

export const Category = ({ id }: { id: string }) => <span className={`cat c-${id}`}>{t(CATEGORIES[id] ?? "Other")}</span>;

const WORD_LABEL: Record<Word["kind"], string> = {
  works: en("Works on Vodka"),
  mixed: en("Mixed on Vodka"),
  broken: en("Broken on Vodka"),
  early: en("Few Vodka tests"),
  author: en("Author tested"),
  none: en("Not tested on Vodka"),
};

export function VodkaTag({ word }: { word: Word }) {
  return (
    <span className={`tag v-${word.kind}`} title={tr(word.text)}>
      {t(WORD_LABEL[word.kind])}
      {word.total > 0 && word.kind !== "author" ? ` ${word.yes}/${word.total}` : ""}
    </span>
  );
}

const LEVEL = {
  block: { icon: Ban, name: en("Conflict") },
  warn: { icon: TriangleAlert, name: en("Possible problem") },
  unknown: { icon: CircleHelp, name: en("Not known") },
  pass: { icon: Check, name: en("Checked") },
} as const;

const BASIS = {
  checked: en("Checked on this PC"),
  testers: en("Reported by testers"),
  author: en("Stated by the author"),
  none: en("No information"),
} as const;

/** Finding nothing wrong is not the same as working, so only testers' word turns this green. */
const proven = (r: Report) => r.findings.some((f) => f.level === "pass" && f.basis === "testers");

export const verdictText = (r: Report) =>
  r.verdict === "red"
    ? t("Conflict found")
    : r.verdict === "yellow"
      ? t("Potential issues")
      : proven(r)
        ? t("Works for testers, no known conflicts")
        : t("No conflicts found, but not proven on Vodka");

export const verdictLook = (r: Report) => (r.verdict === "red" ? "bad" : r.verdict === "yellow" ? "warn" : proven(r) ? "ok" : "unsure");

/** Installed mods that were last known to work with another game version. */
export const gameMoved = (i: Installed) => i.health.findings.some((f) => f.fix === "seen");
export function Findings({ list }: { list: Finding[] }) {
  return (
    <ul className="findings">
      {list.map((f, i) => {
        const L = LEVEL[f.level];
        return (
          <li key={i} className={f.level}>
            <L.icon size={17} aria-label={t(L.name)} />
            <div>
              <b>{tr(f.title)}</b>
              <p>{tr(f.detail)}</p>
              {f.mods.length > 0 && <p>{t("Mods: {list}", { list: f.mods.join(", ") })}</p>}
              {f.files.length > 0 && (
                <details open={f.files.length <= 3}>
                  <summary>
                    {tn(f.files.length, "1 file", "{n} files")}
                  </summary>
                  <ul className="paths">
                    {f.files.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </details>
              )}
              {f.risk && (
                <p>
                  <em>{t("What could happen:")}</em> {tr(f.risk)}
                </p>
              )}
              {f.advice && (
                <p>
                  <em>{t("What to do:")}</em> {tr(f.advice)}
                </p>
              )}
              <small>{t(BASIS[f.basis])}</small>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The browser's own modal dialog: it keeps focus inside and closes on Escape. */
export function Modal({ title, onClose, locked, wide, glass, children, foot }: { title: string; onClose: () => void; locked?: boolean; wide?: boolean; glass?: boolean; children: ReactNode; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // The field to type in, or the dialog itself; otherwise the close button starts out highlighted.
    (d.querySelector<HTMLElement>("[data-focus]") ?? d).focus();
    return () => d.close();
  }, []);
  // Fade out first, unless motion is off.
  const shut = () => {
    const d = ref.current!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.still === "true") return onClose();
    d.classList.add("closing");
    setTimeout(onClose, 140);
  };
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={[wide && "wide", glass && "glass"].filter(Boolean).join(" ")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) shut();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon" aria-label={t("Close")} onClick={shut} disabled={locked}>
          <X size={18} />
        </button>
      </header>
      <div className="body">{children}</div>
      {foot && <footer>{foot}</footer>}
    </dialog>
  );
}

export function Head({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <header className="head">
      <div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      <div className="acts">{children}</div>
    </header>
  );
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Palmtree size={38} strokeWidth={1.3} aria-hidden />
      <b>{title}</b>
      <p>{text}</p>
      {children}
    </div>
  );
}

/** Save a mod for later. */
export function Fav({ mod }: { mod: Pick<ModInfo, "uid" | "name"> }) {
  const s = useStore();
  const { settings } = s.boot;
  const on = settings.favourites.includes(mod.uid);
  const label = on ? t("Remove {name} from saved", { name: mod.name }) : t("Save {name} for later", { name: mod.name });
  return (
    <button
      type="button"
      className="icon fav"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() =>
        void s.attempt(async () =>
          s.setBoot(
            await api.saveSettings({
              ...settings,
              favourites: on ? settings.favourites.filter((u) => u !== mod.uid) : [...settings.favourites, mod.uid],
            }),
          ),
        )
      }
    >
      <Heart size={17} fill={on ? "currentColor" : "none"} />
    </button>
  );
}

/** Put a mod on the user's own lists, or take it off. Lists only remember mods; mod sets switch installed ones. */
export function Lists({ mod }: { mod: Pick<ModInfo, "uid" | "name"> }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const { settings } = s.boot;
  const lists = settings.lists ?? {};
  const on = Object.values(lists).some((l) => l.includes(mod.uid));
  const save = (next: Record<string, string[]>, done?: string) => void s.attempt(async () => s.setBoot(await api.saveSettings({ ...settings, lists: next })), done);
  const flip = (list: string) => {
    const has = lists[list].includes(mod.uid);
    save({ ...lists, [list]: has ? lists[list].filter((u) => u !== mod.uid) : [...lists[list], mod.uid] });
  };
  const free = name.trim();
  const add = () => {
    if (!free) return;
    save({ ...lists, [free]: [...new Set([...(lists[free] ?? []), mod.uid])] }, t("{name} is on {list}", { name: mod.name, list: free }));
    setName("");
  };
  const label = t("Add {name} to a list", { name: mod.name });
  return (
    <>
      <button type="button" className="icon lists" aria-pressed={on} aria-label={label} title={label} onClick={() => setOpen(true)}>
        <ListPlus size={17} />
      </button>
      {open && (
        <Modal title={t("Your lists")} onClose={() => setOpen(false)}>
          <p className="soft">{t("Lists remember mods for you, installed or not, such as ones to try later. They change nothing. Mod sets are different: they switch your installed mods on and off.")}</p>
          {Object.keys(lists).map((l) => (
            <div key={l} className="row">
              <label className="check">
                <input type="checkbox" checked={lists[l].includes(mod.uid)} onChange={() => flip(l)} /> {l} <small className="soft">{lists[l].length}</small>
              </label>
              <button type="button" className="icon" aria-label={t("Delete the list {name}", { name: l })} title={t("Delete the list {name}", { name: l })} onClick={() => {
                const { [l]: _, ...rest } = lists;
                save(rest, t("List {name} deleted", { name: l }));
              }}>
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          <label className="field">
            {t("New list")}
            <div className="row">
              <input data-focus maxLength={40} value={name} placeholder={t("Try later")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
              <Button kind="main" disabled={!free} onClick={add}>
                {t("Add to new list")}
              </Button>
            </div>
          </label>
        </Modal>
      )}
    </>
  );
}

/** First listed within the last week. */
export const isNew = (m: Listed) => !!m.listed && Date.now() - Date.parse(m.listed) < 7 * 86400_000;

// When Discover was last open, read once so the marks hold while the app runs.
const SEEN = "palm.seen";
// Without an earlier visit nothing counts as unseen, or the first start would mark a whole week.
const seenAt = Number(localStorage.getItem(SEEN)) || Date.now();
/** Listed since you last looked at Discover. */
export const isUnseen = (m: Listed) => isNew(m) && Date.parse(m.listed!) > seenAt;
export const markSeen = () => localStorage.setItem(SEEN, String(Date.now()));

/** Two letters per source, so a tile names its source without a line of text. */
export const SOURCE_MARK: Record<string, string> = { portwatch: "PW", github: "GH", gta6mods: "IO", gta6modsfr: "FR", link: "LN", file: "PC" };
export function SourceMark({ id }: { id: string }) {
  const name = t(SOURCES[id] ?? id);
  return (
    <span className="mark" data-src={id} role="img" aria-label={t("Source: {name}", { name })} title={t("Source: {name}", { name })}>
      {SOURCE_MARK[id] ?? id.slice(0, 2).toUpperCase()}
    </span>
  );
}
/** 1234 as 1.2k, so counts stay short on a tile. */
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

/** Where a mod is listed, as a small icon, with the counts that source gives: stars, likes, downloads. */
export function SourceTag({ mod }: { mod: Listed }) {
  const name = t(SOURCES[mod.source] ?? mod.source);
  const counts: [typeof Star, number, string][] = [
    [Star, mod.stars, t("{n} stars on GitHub", { n: mod.stars })],
    [ThumbsUp, mod.likes, t("{n} likes on PortWatch", { n: mod.likes })],
    [Download, mod.downloads ?? 0, t("{n} downloads on {source}", { n: mod.downloads ?? 0, source: name })],
  ];
  return (
    <span className="src">
      {counts
        .filter(([, n]) => n > 0)
        .map(([I, n, label]) => (
          <span key={label} role="img" aria-label={label} title={label}>
            <I size={13} aria-hidden />
            {short(n)}
          </span>
        ))}
      <SourceMark id={mod.source} />
    </span>
  );
}

export function ModCard({ mod }: { mod: Listed }) {
  const s = useStore();
  return (
    <article className="card">
      <Art mod={mod} />
      {isUnseen(mod) ? <span className="new">{t("New for you")}</span> : isNew(mod) && <span className="new seen">{t("New")}</span>}
      <Fav mod={mod} />
      <Lists mod={mod} />
      <div className="info">
        <div className="top">
          <Category id={mod.category} />
          <SourceTag mod={mod} />
        </div>
        <h3>
          <button type="button" title={mod.name} onClick={() => s.openMod(mod.uid)}>
            {mod.name}
          </button>
        </h3>
        <div className="by">
          <small>{mod.author}</small>
          <Get mod={mod} />
        </div>
      </div>
    </article>
  );
}

export const Ghosts = ({ n }: { n: number }) => (
  <div className="grid" aria-hidden>
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="card ghost" />
    ))}
  </div>
);

export const Link = ({ url, children }: { url: string; children: ReactNode }) => {
  const s = useStore();
  return (
    <a
      href={url}
      title={url}
      onClick={(e) => {
        e.preventDefault();
        void s.attempt(() => api.openUrl(url));
      }}
    >
      {children}
    </a>
  );
};