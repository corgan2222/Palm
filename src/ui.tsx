import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, Check, CircleHelp, Loader2, Palmtree, TriangleAlert, X } from "lucide-react";
import { api, thumb, type Boot, type Catalogue, type Finding, type From, type Installed, type Item, type Listed, type ModInfo, type Report, type Updates, type Word } from "./api";

export type Page = "home" | "discover" | "installed" | "downloads" | "compat" | "vodka" | "settings";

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
  go: (p: Page, opts?: { filter?: string }) => void;
  filter: string;
  openMod: (uid: string) => void;
  review: (from: From) => void;
  /** Download and open the review as soon as the file is here. */
  fetchMod: (uid: string, tag: string, asset: string) => Promise<void>;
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

export function Art({ mod, big }: { mod: Pick<ModInfo, "image" | "name">; big?: boolean }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [mod.image]);
  const tone = [...mod.name].reduce((n, c) => n + c.charCodeAt(0), 0) % 4;
  return (
    <div className={`art tone${tone} ${big ? "big" : ""}`}>
      {mod.image && !bad ? (
        <img src={thumb(mod.image)} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} />
      ) : (
        <span aria-hidden>
          <Palmtree size={big ? 44 : 26} strokeWidth={1.4} />
        </span>
      )}
    </div>
  );
}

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

export const verdictText = (r: Report) =>
  r.verdict === "red" ? "Conflict found" : r.verdict === "yellow" ? "Possible problems" : "No known issues detected";

export function VerdictBar({ report }: { report: Report }) {
  const unknown = report.findings.filter((f) => f.level === "unknown").length;
  const Icon = report.verdict === "red" ? Ban : report.verdict === "yellow" ? TriangleAlert : Check;
  return (
    <div className={`verdict ${report.verdict}`} role="status">
      <Icon size={20} />
      <div>
        <b>{verdictText(report)}</b>
        <small>
          {unknown
            ? `${unknown} ${unknown === 1 ? "thing" : "things"} could not be checked, so this is not a promise that it works.`
            : "Palm looked for problems it knows about. Others may exist."}
        </small>
      </div>
    </div>
  );
}

export function Findings({ list, onFix }: { list: Finding[]; onFix?: (id: string) => void }) {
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
              {f.mods.length > 0 && <p className="names">Mods: {f.mods.join(", ")}</p>}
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
              {f.fix === "vise" && onFix && (
                <Button kind="plain" onClick={() => onFix("vise")}>
                  Get VISE
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ReportView({ report, onFix }: { report: Report; onFix?: (id: string) => void }) {
  const main = report.findings.filter((f) => f.level !== "pass");
  const passed = report.findings.filter((f) => f.level === "pass");
  return (
    <div className="report">
      <VerdictBar report={report} />
      <Findings list={main} onFix={onFix} />
      {passed.length > 0 && (
        <details className="passed">
          <summary>{passed.length} checks passed</summary>
          <Findings list={passed} />
        </details>
      )}
    </div>
  );
}

/** The browser's own modal dialog: it keeps focus inside and closes on Escape. */
export function Modal({ title, onClose, locked, wide, children, foot }: { title: string; onClose: () => void; locked?: boolean; wide?: boolean; children: ReactNode; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : ""}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) onClose();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon" aria-label="Close" onClick={onClose} disabled={locked}>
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
      <Palmtree size={34} strokeWidth={1.4} aria-hidden />
      <b>{title}</b>
      <p>{text}</p>
      {children}
    </div>
  );
}

export function ModCard({ mod }: { mod: Listed }) {
  const s = useStore();
  const here = s.installed.some((i) => i.record.info.uid === mod.uid);
  return (
    <button type="button" className="card" onClick={() => s.openMod(mod.uid)}>
      <Art mod={mod} />
      <div>
        <h3>{mod.name}</h3>
        <small>
          {mod.author}
          {mod.version ? ` · ${mod.version}` : ""}
        </small>
        <p>{mod.summary || "No description."}</p>
        <div className="row">
          <VodkaTag word={mod.vodka} />
          {here && <span className="tag in">Installed</span>}
        </div>
      </div>
    </button>
  );
}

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
