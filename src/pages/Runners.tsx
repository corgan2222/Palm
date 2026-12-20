import { useEffect, useState } from "react";
import { ArrowRight, Copy, FolderOpen, FolderSearch, Search, TriangleAlert } from "lucide-react";
import { ago, api, pickFolder, pickRunner, type RunnerSaves, type RunnerTarget } from "../api";
import { Button, Head, Modal, Tabs, useStore } from "../ui";
import { Transfer } from "./Transfer";

/** The runners Palm officially supports, and how to recognise each one's exe. */
const KINDS: [name: string, file: RegExp, hint: string][] = [
  ["Vodka", /[\\/]vodka[^\\/]*\.exe$/i, "Choose vodka.exe itself, not its launcher."],
  ["Shadder", /[\\/]shadder[^\\/]*engine[^\\/]*\.exe$/i, "Choose the engine exe inside Shadder's engine folder, not Shadder.exe."],
];
/** The name the app gives a custom mod folder. */
const CUSTOM = "Custom folder";

/** Folders as one compact list: label, path, and a button to open it. */
function Paths({ rows }: { rows: [label: string, path: string | null][] }) {
  const s = useStore();
  return (
    <dl className="paths">
      {rows.map(([label, path]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="path" title={path ?? undefined}>
            {path ?? "Not found yet"}
          </dd>
          {path ? (
            <button className="icon" aria-label={`Open ${label.toLowerCase()}`} title="Open" onClick={() => void s.attempt(() => api.reveal(path))}>
              <FolderOpen size={15} />
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </dl>
  );
}

/** Things wrong with a runner, each on its own line. */
function Problems({ t }: { t: RunnerTarget }) {
  const list = [t.error, ...t.warnings].filter(Boolean) as string[];
  if (!list.length) return null;
  return (
    <ul className="problems" role="alert">
      {list.map((w) => (
        <li key={w}>
          <TriangleAlert size={15} aria-hidden />
          {w}
        </li>
      ))}
    </ul>
  );
}

function status(t: RunnerTarget | undefined) {
  if (!t) return ["", "Not set up"];
  if (t.error) return ["bad", "Needs attention"];
  if (t.warnings.length) return ["warn", "Mods may not load"];
  if (t.running) return ["warn", "Running"];
  return ["ok", t.current ? "In use" : "Ready"];
}

function Card({ kind, file, hint, t, onCopy }: { kind: string; file: RegExp; hint: string; t?: RunnerTarget; onCopy: (from: string, to: string) => void }) {
  const s = useStore();
  const [busy, setBusy] = useState("");
  const busyAny = !!busy || !!s.boot.runner?.running;
  const [look, word] = status(t);
  const add = async (exe: string | null) => {
    if (!exe) return;
    if (!file.test(exe)) return s.toast(hint, true);
    const ok = await s.attempt(async () => s.setBoot(await api.addTarget(exe)), `${kind} set up`);
    await s.reload();
    // The new one replaces the old in the list, so offer its mods now, while Palm still knows where it was.
    if (ok && t && t.exe.toLowerCase() !== exe.toLowerCase() && t.mods > 0 && !t.error) onCopy(t.exe, exe);
  };
  const find = async () => {
    setBusy("find");
    try {
      const f = await api.findFolders();
      const hit = f.runners.find((r) => file.test(r.path));
      if (hit) await add(hit.path);
      else s.toast(`Palm found no ${kind} on this PC. Choose its exe yourself.`, true);
    } catch (e) {
      s.toast(String(e), true);
    }
    setBusy("");
  };
  const use = async () => {
    setBusy("use");
    await s.useRunner(t!.exe);
    s.toast(`Palm now installs to ${kind}`);
    setBusy("");
  };
  // The other official runner, to copy this one's mods into.
  const other = t && s.boot.targets.find((o) => o.exe !== t.exe && o.name !== CUSTOM && !o.error);
  const facts = t && [t.version && `v${t.version.replace(/^v/, "")}`, `${t.mods} ${t.mods === 1 ? "mod" : "mods"}`].filter(Boolean).join(" · ");
  return (
    <section className={`panel runner ${t?.current ? "current" : ""}`}>
      <div className="runner-top">
        <h2>{kind}</h2>
        {facts && <span className="soft num">{facts}</span>}
        <span className={`state ${look}`}>
          <span className={`dot ${look}`} />
          {word}
        </span>
      </div>
      {t ? (
        <>
          <Problems t={t} />
          <Paths
            rows={[
              ["Program", t.exe],
              ["Mods", t.modsDir],
              ["Saves", t.saves],
            ]}
          />
          <div className="row">
            {!t.current && (
              <Button kind="main" busy={busy === "use"} disabled={busyAny || !!t.error} onClick={() => void use()}>
                Use {kind}
              </Button>
            )}
            {other && (
              <Button icon={<Copy size={15} />} disabled={busyAny} onClick={() => onCopy(t.exe, other.exe)}>
                Copy mods to {other.name}
              </Button>
            )}
            {t.dir && (
              <Button kind="quiet" icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(t.dir!))}>
                Folder
              </Button>
            )}
            <Button kind="quiet" disabled={busyAny} onClick={() => void pickRunner().then(add)}>
              Change
            </Button>
            {!t.current && (
              <Button kind="quiet" disabled={busyAny} onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(t.exe)), `${kind} removed from the list. Its files and mods stay.`)}>
                Remove
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="row">
          <p className="soft grow">{hint}</p>
          <Button icon={<Search size={15} />} busy={busy === "find"} disabled={busyAny} onClick={() => void find()}>
            Find it
          </Button>
          <Button disabled={busyAny} onClick={() => void pickRunner().then(add)}>
            Choose the exe
          </Button>
        </div>
      )}
    </section>
  );
}

/** A mod folder the user picks without an official runner. Palm only copies files into it. */
function Custom() {
  const s = useStore();
  const t = s.boot.targets.find((x) => x.name === CUSTOM);
  const [path, setPath] = useState(t?.exe ?? "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const locked = !!busy || !!s.boot.runner?.running;
  const save = async (dir: string) => {
    const clean = dir.trim().replace(/^"(.*)"$/, "$1");
    if (!clean) return setError("Enter a folder path, or press Browse.");
    setBusy("save");
    setError("");
    try {
      s.setBoot(await api.addTarget(clean));
      setPath(clean);
      s.toast("Custom folder saved");
      await s.reload();
    } catch (e) {
      setError(String(e));
    }
    setBusy("");
  };
  const use = async () => {
    setBusy("use");
    await s.useRunner(t!.exe);
    s.toast("Palm now installs to your custom folder");
    setBusy("");
  };
  const look = t ? (t.error ? "bad" : "ok") : "";
  return (
    <section className={`panel runner custom ${t?.current ? "current" : ""}`}>
      <div className="runner-top">
        <h2>Custom folder</h2>
        {t && <span className="soft num">{`${t.mods} ${t.mods === 1 ? "mod" : "mods"}`}</span>}
        <span className={`state ${look}`}>
          <span className={`dot ${look}`} />
          {!t ? "Not set" : t.error ? "Needs attention" : t.current ? "In use" : "Saved"}
        </span>
      </div>
      <p className="soft">For a runner Palm does not support. Palm copies mod files here, backs up what they replace, and can uninstall them. It cannot start the game, read saves or check mods here.</p>
      <form
        className="pathbox"
        onSubmit={(e) => {
          e.preventDefault();
          void save(path);
        }}
      >
        <label htmlFor="custom-path" className="sr-only">
          Mod folder
        </label>
        <div className="row">
          <input
            id="custom-path"
            className="path"
            value={path}
            spellCheck={false}
            placeholder="C:\Games\GTA VI\mods"
            aria-invalid={!!error}
            aria-describedby={error ? "custom-error" : undefined}
            onChange={(e) => setPath(e.target.value)}
          />
          <Button icon={<FolderSearch size={15} />} disabled={locked} onClick={() => void pickFolder("Choose the folder to install mods into").then((d) => d && (setPath(d), void save(d)))}>
            Browse
          </Button>
          <Button kind="main" busy={busy === "save"} disabled={locked || !path.trim() || path.trim() === t?.exe} onClick={() => void save(path)}>
            Save
          </Button>
        </div>
        {error && (
          <p id="custom-error" className="bad-text" role="alert">
            {error}
          </p>
        )}
      </form>
      {t && (
        <>
          <Problems t={t} />
          {!t.current && (
            <div className="row">
              <Button kind="main" busy={busy === "use"} disabled={locked || !!t.error} onClick={() => void use()}>
                Install mods here
              </Button>
              <Button kind="quiet" disabled={locked} onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(t.exe)), "Custom folder removed from the list. Its files stay.")}>
                Remove
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Each runner's saves, and importing one runner's saves into another, with a warning about mods. */
function Saves() {
  const s = useStore();
  const [list, setList] = useState<RunnerSaves[] | null>(null);
  const [ask, setAsk] = useState<{ from: RunnerSaves; to: RunnerSaves; mods: { id: string; name: string }[] } | null>(null);
  const [copy, setCopy] = useState<{ from: RunnerSaves; to: RunnerSaves } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.runnerSaves().then(setList, () => setList([])), [s.tick]);
  const check = (from: RunnerSaves, to: RunnerSaves) =>
    void s.attempt(async () => setAsk({ from, to, mods: await api.savesMissingMods(from.exe, to.exe) }));
  const run = async () => {
    if (!ask) return;
    setBusy(true);
    const ok = await s.attempt(() => api.importSaves(ask.from.exe, ask.to.exe), `${ask.from.name} saves are now in ${ask.to.name}`);
    setBusy(false);
    if (ok) {
      setAsk(null);
      setList(await api.runnerSaves().catch(() => list));
    }
  };
  const running = s.boot.targets.some((t) => t.running);
  if (!list) return <section className="panel"><p className="soft">Looking for saves…</p></section>;
  if (list.length < 2) return <section className="panel"><p className="soft">Set up both Vodka and Shadder to move saves between them.</p></section>;
  return (
    <>
      <section className="panel">
        <p className="soft">Import saves to keep playing the same game in another runner. The saves already there are backed up first (Settings, Game saves).</p>
        <ul className="save-list">
          {list.map((r) => (
            <li key={r.exe}>
              <span className={`dot ${r.saves ? "ok" : ""}`} />
              <b>{r.name}</b>
              <span className="soft num grow">
                {r.saves ? `${r.saves.slots ? `${r.saves.slots} ${r.saves.slots === 1 ? "slot" : "slots"}` : "Saves found"}${r.saves.last ? ` · saved ${ago(r.saves.last)}` : ""}` : "No saves yet"}
              </span>
              {r.saves &&
                list
                  .filter((o) => o.exe !== r.exe)
                  .map((o) => (
                    <Button key={o.exe} icon={<ArrowRight size={15} />} disabled={running} onClick={() => check(r, o)}>
                      Import into {o.name}
                    </Button>
                  ))}
            </li>
          ))}
        </ul>
      </section>
      {ask && (
        <Modal
          title={`Import ${ask.from.name} saves into ${ask.to.name}?`}
          onClose={() => !busy && setAsk(null)}
          locked={busy}
          foot={
            <>
              <Button onClick={() => setAsk(null)} disabled={busy}>
                Cancel
              </Button>
              {ask.mods.length > 0 && (
                <Button
                  kind="main"
                  disabled={busy}
                  onClick={() => {
                    setCopy({ from: ask.from, to: ask.to });
                    setAsk(null);
                  }}
                >
                  Copy the mods to {ask.to.name}
                </Button>
              )}
              <Button kind={ask.mods.length ? "danger" : "main"} busy={busy} onClick={() => void run()}>
                {ask.mods.length ? "Import anyway" : "Import saves"}
              </Button>
            </>
          }
        >
          <p>
            {ask.to.saves
              ? `${ask.to.name}'s own saves are replaced. Palm copies them to your save backups first, so you can restore them from Settings, Game saves.`
              : `${ask.to.name} has no saves yet, so nothing is replaced.`}
          </p>
          {ask.mods.length > 0 && (
            <div className="note stack">
              <p>
                <b>
                  {ask.from.name} has {ask.mods.length} {ask.mods.length === 1 ? "mod" : "mods"} on that {ask.to.name} does not have.
                </b>{" "}
                A save made with mods may rely on them, so some things might not work in {ask.to.name}. Copying the mods over first is recommended.
              </p>
              <p className="soft">{ask.mods.map((m) => m.name).join(", ")}</p>
            </div>
          )}
        </Modal>
      )}
      {copy && (
        <Transfer
          start={{ from: copy.from.exe, to: copy.to.exe }}
          onClose={() => {
            const back = copy;
            setCopy(null);
            check(back.from, back.to); // comes back to the import, with the mods that are still missing
          }}
        />
      )}
    </>
  );
}

/** Switch between the official runners or a custom folder, and see and open their folders. */
export function Runners() {
  const s = useStore();
  const [tab, setTab] = useState(s.boot.runner?.name === CUSTOM ? "custom" : "official");
  const [copying, setCopying] = useState<{ from: string; to: string } | null>(null);
  return (
    <>
      <Head title="Runners" text={s.boot.runner?.running ? `${s.boot.runner.name} is running. Close the game to switch.` : "Each runner keeps its own mods. Switching changes nothing on disk."} />
      <Tabs
        label="Runner type"
        value={tab}
        onChange={setTab}
        items={[
          ["official", "Official", 2],
          ["custom", "Custom"],
          ["saves", "Saves"],
        ]}
      />
      <div className="page-swap runners" key={tab}>
        {tab === "saves" ? (
          <Saves />
        ) : tab === "official" ? (
          KINDS.map(([kind, file, hint]) => <Card key={kind} kind={kind} file={file} hint={hint} t={s.boot.targets.find((t) => t.name === kind)} onCopy={(from, to) => setCopying({ from, to })} />)
        ) : (
          <Custom />
        )}
      </div>
      {copying && <Transfer start={copying} onClose={() => setCopying(null)} />}
    </>
  );
}
