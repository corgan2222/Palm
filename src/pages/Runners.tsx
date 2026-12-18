import { useEffect, useState } from "react";
import { ArrowRight, Copy, FolderOpen, FolderSearch, Search } from "lucide-react";
import { ago, api, pickFolder, pickRunner, type RunnerSaves, type RunnerTarget } from "../api";
import { Button, Head, Modal, Tabs, useStore } from "../ui";
import { Transfer } from "./Transfer";

/** The runners Palm officially supports, and how to recognise each one's exe. */
const KINDS: [name: string, file: RegExp, hint: string, about: string][] = [
  ["Vodka", /[\\/]vodka[^\\/]*\.exe$/i, "Choose vodka.exe itself, not its launcher.", "The runner most mods are built and tested for."],
  ["Shadder", /[\\/]shadder[^\\/]*engine[^\\/]*\.exe$/i, "Choose engine\\shadder-v10-engine.exe inside the Shadder folder, not Shadder.exe.", "Built on Vodka, with its own mod and save folders."],
];
/** The name the app gives a custom mod folder. */
const CUSTOM = "Custom folder";

function Folder({ name, path }: { name: string; path: string | null }) {
  const s = useStore();
  return (
    <div className="set">
      <div>
        <b>{name}</b>
        <small className="path">{path ?? "Not found yet"}</small>
      </div>
      {path && (
        <div className="row">
          <Button kind="quiet" icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(path))}>
            Open
          </Button>
        </div>
      )}
    </div>
  );
}

function status(t: RunnerTarget | undefined) {
  if (!t) return ["", "Not set up"];
  if (t.error) return ["bad", "Needs attention"];
  if (t.running) return ["warn", "Running"];
  return ["ok", t.current ? "In use" : "Ready to switch to"];
}

function Card({ kind, file, hint, about, t, onCopy }: { kind: string; file: RegExp; hint: string; about: string; t?: RunnerTarget; onCopy: () => void }) {
  const s = useStore();
  const [busy, setBusy] = useState("");
  const busyAny = !!busy || !!s.boot.runner?.running;
  const [look, word] = status(t);
  const add = async (exe: string | null) => {
    if (!exe) return;
    if (!file.test(exe)) return s.toast(hint, true);
    await s.attempt(async () => s.setBoot(await api.addTarget(exe)), `${kind} set up`);
    await s.reload();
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
  const other = s.boot.targets.find((o) => !o.current)?.name;
  return (
    <section className={`panel runner ${t?.current ? "current" : ""}`}>
      <header>
        <div>
          <h2>
            {kind} <span className="tag">Official</span>
          </h2>
          <p className="soft">{about}</p>
        </div>
        <div className="runner-state">
          <span className={`state ${look}`}>
            <span className={`dot ${look}`} />
            {word}
          </span>
          {t && (
            <small className="soft num">
              {[t.version && `v${t.version.replace(/^v/, "")}`, `${t.mods} ${t.mods === 1 ? "mod" : "mods"}`].filter(Boolean).join(" · ")}
            </small>
          )}
        </div>
      </header>
      {t ? (
        <>
          {t.error && <p className="bad-text">{t.error}</p>}
          <Folder name="Program" path={t.exe} />
          <Folder name="Runner folder" path={t.dir} />
          <Folder name="Mods folder" path={t.modsDir} />
          <Folder name="Saves" path={t.saves} />
          <div className="row">
            {!t.current && (
              <Button kind="main" busy={busy === "use"} disabled={busyAny || !!t.error} onClick={() => void use()}>
                Use {kind}
              </Button>
            )}
            {s.boot.targets.length > 1 && (
              <Button icon={<Copy size={15} />} disabled={busyAny} onClick={onCopy}>
                Copy mods to {t.current ? (other ?? "the other") : kind}
              </Button>
            )}
            <Button disabled={busyAny} onClick={() => void pickRunner().then(add)}>
              Change
            </Button>
            {!t.current && (
              <Button kind="quiet" disabled={busyAny} onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(t.exe)), `${kind} removed from the list. Its files and mods stay.`)}>
                Remove from list
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="row">
          <p className="soft">{hint}</p>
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
  return (
    <section className={`panel runner custom ${t?.current ? "current" : ""}`}>
      <header>
        <div>
          <h2>
            Custom Runner <span className="tag plain">Set by you</span>
          </h2>
          <p className="soft">
            Install mods into any folder you choose, for a runner Palm does not officially support. Palm checks the folder exists and that it can write to it.
          </p>
        </div>
        <div className="runner-state">
          <span className={`state ${t ? (t.error ? "bad" : "ok") : ""}`}>
            <span className={`dot ${t ? (t.error ? "bad" : "ok") : ""}`} />
            {!t ? "Not set" : t.error ? "Needs attention" : t.current ? "In use" : "Saved"}
          </span>
          {t && <small className="soft num">{`${t.mods} ${t.mods === 1 ? "mod" : "mods"}`}</small>}
        </div>
      </header>
      <form
        className="pathbox"
        onSubmit={(e) => {
          e.preventDefault();
          void save(path);
        }}
      >
        <label htmlFor="custom-path">Mod folder</label>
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
          {t.error && <p className="bad-text">{t.error}</p>}
          <Folder name="Current folder" path={t.exe} />
          <div className="row">
            {!t.current && (
              <Button kind="main" busy={busy === "use"} disabled={locked || !!t.error} onClick={() => void use()}>
                Install mods here
              </Button>
            )}
            {!t.current && (
              <Button kind="quiet" disabled={locked} onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(t.exe)), "Custom folder removed from the list. Its files stay.")}>
                Remove from list
              </Button>
            )}
          </div>
        </>
      )}
      <ul className="limits soft">
        <li>Palm copies mod files here, backs up what they replace, and can uninstall them.</li>
        <li>Palm cannot start the game from here, read saves, or say whether a mod works. That depends on the program that reads this folder.</li>
        <li>Turning a mod off renames its files. Some loaders may still pick them up.</li>
      </ul>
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
  if (list.length < 2)
    return (
      <section className="panel">
        <h2>Saves</h2>
        <p className="soft">Set up both Vodka and Shadder to move saves between them.</p>
      </section>
    );
  return (
    <>
      <section className="panel saves-intro">
        <p>
          Import a runner's saves into another to keep playing the same game there. The saves already in the other runner are copied to your save backups first
          (Settings, Game saves), so you can go back.
        </p>
      </section>
      {list.map((r) => (
        <section key={r.exe} className="panel runner">
          <div className="bar">
            <h2>{r.name}</h2>
            <span className={`state ${r.saves ? "ok" : ""}`}>{r.saves ? "Has saves" : "No saves yet"}</span>
          </div>
          <p className="soft num">
            {r.saves
              ? `${r.saves.slots ? `${r.saves.slots} save ${r.saves.slots === 1 ? "slot" : "slots"}` : "Saves found"}${r.saves.last ? `, last saved ${ago(r.saves.last)}` : ""}`
              : `${r.name} has no saves yet. Import some, or play and save once.`}
          </p>
          {r.saves && (
            <div className="row">
              {list
                .filter((o) => o.exe !== r.exe)
                .map((o) => (
                  <Button key={o.exe} icon={<ArrowRight size={15} />} disabled={running} onClick={() => check(r, o)}>
                    Import into {o.name}
                  </Button>
                ))}
            </div>
          )}
        </section>
      ))}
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
  const [copying, setCopying] = useState(false);
  return (
    <>
      <Head
        title="Runners"
        text={
          s.boot.runner?.running
            ? `${s.boot.runner.name} is running. Close the game to switch.`
            : "Palm installs mods to the runner in use. Each one keeps its own mods, so switching changes nothing on disk."
        }
      />
      <Tabs
        label="Runner type"
        value={tab}
        onChange={setTab}
        items={[
          ["official", "Official runners", 2],
          ["custom", "Custom Runner"],
          ["saves", "Saves"],
        ]}
      />
      <div className="page-swap" key={tab}>
        {tab === "saves" ? (
          <Saves />
        ) : tab === "official" ? (
          KINDS.map(([kind, file, hint, about]) => (
            <Card key={kind} kind={kind} file={file} hint={hint} about={about} t={s.boot.targets.find((t) => t.name === kind)} onCopy={() => setCopying(true)} />
          ))
        ) : (
          <Custom />
        )}
      </div>
      {copying && <Transfer onClose={() => setCopying(false)} />}
    </>
  );
}
