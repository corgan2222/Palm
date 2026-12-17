import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, Check, CircleHelp, Download, Heart, Loader2, Palmtree, TriangleAlert, X } from "lucide-react";
import { api, CATEGORIES, thumb, type Boot, type Catalogue, type Finding, type Installed, type Item, type Listed, type ModInfo, type Report, type Updates, type Word } from "./api";
import type { Job, Target } from "./install";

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
  jobs: Record<string, Job>;
  install: (t: Target) => void;
  toast: (text: string, bad?: boolean) => void;
  /** Run something, showing any failure. Returns whether it worked. */
  attempt: (f: () => Promise<unknown>, done?: string) => Promise<boolean>;
};

export const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);

export function Button({
  kind = "plain",
  icon,
  busy,
  children,
  ...rest
}: { kind?: "main" | "plain" | "quiet" | "danger"; icon?: ReactNode; busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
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
  b.runner?.running ? "Playing" : !b.launcher ? "Choose your launcher" : b.launcher.direct ? "Play" : `Open ${b.launcher.name}`;

const PHASE: Record<Job["phase"], string> = {
  start: "Starting",
  download: "Downloading",
  verify: "Verifying",
  ask: "Waiting for you",
  install: "Installing",
  done: "Installed",
};

/** Install, then its own progress bar, then a tick. */
export function Get({ mod, big }: { mod: Pick<ModInfo, "uid" | "name">; big?: boolean }) {
  const s = useStore();
  const job = s.jobs[mod.uid];
  const here = s.installed.find((i) => i.record.info.uid === mod.uid);
  const update = here && s.updates?.updates[here.record.id];
  const cls = `get ${big ? "big" : ""}`;
  if (job)
    return (
      <span className={`${cls} ${job.phase === "done" ? "done" : "busy"} ${job.phase}`} role="status">
        <i style={{ scale: `${job.phase === "start" ? 0 : job.pct} 1` }} />
        <span>
          {job.phase === "done" && <Check size={16} strokeWidth={3} />}
          {PHASE[job.phase]}
          {job.phase === "download" && job.pct > 0 ? ` ${Math.round(job.pct * 100)}%` : ""}
        </span>
      </span>
    );
  if (here && !update)
    return (
      <span className={`${cls} have`}>
        <Check size={15} /> Installed
      </span>
    );
  return (
    <button
      type="button"
      className={cls}
      aria-label={`${update ? "Update" : "Install"} ${mod.name}`}
      onClick={() => {
        if (s.boot.runner) return s.install({ key: mod.uid, name: mod.name });
        s.toast("Set your Vodka folder first, so Palm knows where to install mods.", true);
        s.go("settings", "folders");
      }}
    >
      <Download size={big ? 18 : 15} />
      {update ? "Update" : "Install"}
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
          <small>No preview from the author</small>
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

export const Category = ({ id }: { id: string }) => <span className={`cat c-${id}`}>{CATEGORIES[id] ?? "Other"}</span>;

const WORD_LABEL: Record<Word["kind"], string> = {
  works: "Works on Vodka",
  mixed: "Mixed on Vodka",
  broken: "Broken on Vodka",
  early: "Few Vodka tests",
  author: "Author tested",
  none: "Not tested on Vodka",
};

export function VodkaTag({ word }: { word: Word }) {
  return (
    <span className={`tag v-${word.kind}`} title={word.text}>
      {WORD_LABEL[word.kind]}
      {word.total > 0 && word.kind !== "author" ? ` ${word.yes}/${word.total}` : ""}
    </span>
  );
}

const LEVEL = {
  block: { icon: Ban, name: "Conflict" },
  warn: { icon: TriangleAlert, name: "Possible problem" },
  unknown: { icon: CircleHelp, name: "Not known" },
  pass: { icon: Check, name: "Checked" },
} as const;

const BASIS = {
  checked: "Checked on this PC",
  testers: "Reported by testers",
  author: "Stated by the author",
  none: "No information",
} as const;

/** Finding nothing wrong is not the same as working, so only testers' word turns this green. */
const proven = (r: Report) => r.findings.some((f) => f.level === "pass" && f.basis === "testers");

export const verdictText = (r: Report) =>
  r.verdict === "red"
    ? "Conflict found"
    : r.verdict === "yellow"
      ? "Potential issues"
      : proven(r)
        ? "Works for testers, no known conflicts"
        : "No conflicts found, but not proven on Vodka";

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
            <L.icon size={17} aria-label={L.name} />
            <div>
              <b>{f.title}</b>
              <p>{f.detail}</p>
              {f.mods.length > 0 && <p>Mods: {f.mods.join(", ")}</p>}
              {f.files.length > 0 && (
                <details open={f.files.length <= 3}>
                  <summary>
                    {f.files.length} {f.files.length === 1 ? "file" : "files"}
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
                  <em>What could happen:</em> {f.risk}
                </p>
              )}
              {f.advice && (
                <p>
                  <em>What to do:</em> {f.advice}
                </p>
              )}
              <small>{BASIS[f.basis]}</small>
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
        <button type="button" className="icon" aria-label="Close" onClick={shut} disabled={locked}>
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
  const label = on ? `Remove ${mod.name} from saved` : `Save ${mod.name} for later`;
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

/** First listed within the last week. */
export const isNew = (m: Listed) => !!m.listed && Date.now() - Date.parse(m.listed) < 7 * 86400_000;

export function ModCard({ mod }: { mod: Listed }) {
  const s = useStore();
  return (
    <article className="card">
      <Art mod={mod} />
      {isNew(mod) && <span className="new">New</span>}
      <Fav mod={mod} />
      <div className="info">
        <Category id={mod.category} />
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