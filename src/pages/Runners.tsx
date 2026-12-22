import { useEffect, useState } from "react";
import { ArrowRight, Copy, FolderOpen, FolderSearch, Search, TriangleAlert } from "lucide-react";
import { ago, api, pickFolder, pickRunner, type RunnerSaves, type RunnerTarget } from "../api";
import { Button, Head, Modal, Tabs, useStore } from "../ui";
import { Transfer } from "./Transfer";
import { en, t, tn, tr } from "../i18n";

/** The runners Palm officially supports, how to recognise each one's exe, and for Vodka a slot
 * for its stable and one for its test build. `test` undefined: one slot for every build. */
const KINDS: [name: string, file: RegExp, hint: string, test?: boolean][] = [
  ["Vodka", /[\\/]vodka[^\\/]*\.exe$/i, en("Choose vodka.exe itself, not its launcher."), false],
  ["Vodka", /[\\/]vodka[^\\/]*\.exe$/i, en("For Vodka's test builds, such as release candidates. Choose vodka.exe in the test build's folder. Its mods stay apart from the stable Vodka's."), true],
  ["Shadder", /[\\/]shadder[^\\/]*engine[^\\/]*\.exe$/i, en("Choose the engine exe inside Shadder's engine folder, not Shadder.exe.")],
  ["LMB", /[\\/]bin[\\/]larp[^\\/]*\.exe$/i, en("larp-more-better. Choose larp-launcher.exe, or larp.exe in the bin folder beside it.")],
];
const base = (name: string) => name.replace(/ test$/, "");
/** The name the app gives a custom mod folder. */
const CUSTOM = "Custom folder";

/** Folders as one compact list: label, path, and a button to open it. */
function Paths({ rows }: { rows: [label: string, path: string | null][] }) {
  const s = useStore();
  return (
    <dl className="paths">
      {rows.map(([label, path]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd className="path" title={path ?? undefined}>
            {path ?? t("Not found yet")}
          </dd>
          {path ? (
            <button className="icon" aria-label={t("Open {name}", { name: t(label) })} title={t("Open")} onClick={() => void s.attempt(() => api.reveal(path))}>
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
          {tr(w)}
        </li>
      ))}
    </ul>
  );
}

function status(x: RunnerTarget | undefined) {
  if (!x) return ["", t("Not set up")];
  if (x.error) return ["bad", t("Needs attention")];
  if (x.warnings.length) return ["warn", t("Mods may not load")];
  if (x.running) return ["warn", t("Running")];
  return ["ok", x.current ? t("In use") : t("Ready")];
}

function Card({ kind: base_, test, file, hint, t: target, onCopy }: { kind: string; test?: boolean; file: RegExp; hint: string; t?: RunnerTarget; onCopy: (from: string, to: string) => void }) {
  const kind = test ? `${base_} test` : base_;
  const s = useStore();
  const [busy, setBusy] = useState("");
  const busyAny = !!busy || !!s.boot.runner?.running;
  const [look, word] = status(target);
  const add = async (exe: string | null) => {
    if (!exe) return;
    if (!file.test(exe)) return s.toast(t(hint), true);
    const ok = await s.attempt(async () => s.setBoot(await api.addTarget(exe, test)), t("{name} set up", { name: kind }));
    await s.reload();
    // The new one replaces the old in the list, so offer its mods now, while Palm still knows where it was.
    if (ok && target && target.exe.toLowerCase() !== exe.toLowerCase() && target.mods > 0 && !target.error) onCopy(target.exe, exe);
  };
  const find = async () => {
    setBusy("find");
    try {
      const f = await api.findFolders();
      // In a stable or test slot, only a build of that kind; the other is left for its own slot.
      const hit = f.runners.find((r) => file.test(r.path) && (test === undefined || r.test === test));
      if (hit) await add(hit.path);
      else s.toast(t("Palm found no {name} on this PC. Choose its exe yourself.", { name: kind }), true);
    } catch (e) {
      s.toast(String(e), true);
    }
    setBusy("");
  };
  const use = async () => {
    setBusy("use");
    await s.useRunner(target!.exe);
    s.toast(t("Palm now installs to {name}", { name: kind }));
    setBusy("");
  };
  // The other official runner, to copy this one's mods into.
  const others = target ? s.boot.targets.filter((o) => o.exe !== target.exe && o.name !== CUSTOM && !o.error) : [];
  const move = (to: boolean) =>
    void s.attempt(async () => s.setBoot(await api.setRunnerTest(target!.exe, to)), to ? t("{name} is now your Vodka test build", { name: base_ }) : t("{name} is now your stable Vodka", { name: base_ }));
  const facts = target && [target.version && `v${target.version.replace(/^v/, "")}`, tn(target.mods, "1 mod", "{n} mods")].filter(Boolean).join(" · ");
  return (
    <section className={`panel runner ${target?.current ? "current" : ""}`}>
      <div className="runner-top">
        <h2>
          {tr(base_)}
          {test && <span className="tag test">{t("Test build")}</span>}
        </h2>
        {facts && <span className="soft num">{facts}</span>}
        <span className={`state ${look}`}>
          <span className={`dot ${look}`} />
          {word}
        </span>
      </div>
      {target ? (
        <>
          <Problems t={target} />
          <Paths
            rows={[
              [en("Program"), target.exe],
              [en("Mods"), target.modsDir],
              [en("Saves"), target.saves],
            ]}
          />
          <div className="row">
            {!target.current && (
              <Button kind="main" busy={busy === "use"} disabled={busyAny || !!target.error} onClick={() => void use()}>
                {t("Use {name}", { name: kind })}
              </Button>
            )}
            {others.map((other) => (
              <Button key={other.exe} icon={<Copy size={15} />} disabled={busyAny} onClick={() => onCopy(target.exe, other.exe)}>
                {t("Copy mods to {name}", { name: tr(other.name) })}
              </Button>
            ))}
            {target.dir && (
              <Button kind="quiet" icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(target.dir!))}>
                {t("Folder")}
              </Button>
            )}
            <Button kind="quiet" disabled={busyAny} onClick={() => void pickRunner().then(add)}>
              {t("Change")}
            </Button>
            {test !== undefined && (
              <Button kind="quiet" disabled={busyAny} title={test ? t("Palm took this for a test build. Move it to the stable slot.") : t("Move it to the test build slot.")} onClick={() => move(!test)}>
                {test ? t("It is stable") : t("It is a test build")}
              </Button>
            )}
            {!target.current && (
              <Button kind="quiet" disabled={busyAny} onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(target.exe)), t("{name} removed from the list. Its files and mods stay.", { name: kind }))}>
                {t("Remove")}
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="row">
          <p className="soft grow">{t(hint)}</p>
          <Button icon={<Search size={15} />} busy={busy === "find"} disabled={busyAny} onClick={() => void find()}>
            {t("Find it")}
          </Button>
          <Button disabled={busyAny} onClick={() => void pickRunner().then(add)}>
            {t("Choose the exe")}
          </Button>
        </div>
      )}
    </section>
  );
}

/** A mod folder the user picks without an official runner. Palm only copies files into it. */
function Custom() {
  const s = useStore();
  const x = s.boot.targets.find((o) => o.name === CUSTOM);
  const [path, setPath] = useState(x?.exe ?? "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const locked = !!busy || !!s.boot.runner?.running;
  const save = async (dir: string) => {
    const clean = dir.trim().replace(/^"(.*)"$/, "$1");
    if (!clean) return setError(t("Enter a folder path, or press Browse."));
    setBusy("save");
    setError("");
    try {
      s.setBoot(await api.addTarget(clean));
      setPath(clean);
      s.toast(t("Custom folder saved"));
      await s.reload();
    } catch (e) {
      setError(String(e));
    }
    setBusy("");
  };
  const use = async () => {
    setBusy("use");
    await s.useRunner(x!.exe);
    s.toast(t("Palm now installs to your custom folder"));
    setBusy("");
  };
  const look = x ? (x.error ? "bad" : "ok") : "";
  return (
    <section className={`panel runner custom ${x?.current ? "current" : ""}`}>
      <div className="runner-top">
        <h2>{t("Custom folder")}</h2>
        {x && <span className="soft num">{tn(x.mods, "1 mod", "{n} mods")}</span>}
        <span className={`state ${look}`}>
          <span className={`dot ${look}`} />
          {!x ? t("Not set") : x.error ? t("Needs attention") : x.current ? t("In use") : t("Saved")}
        </span>
      </div>
      <p className="soft">{t("For a runner Palm does not support. Palm copies mod files here, backs up what they replace, and can uninstall them. It cannot start the game, read saves or check mods here.")}</p>
      <form
        className="pathbox"
        onSubmit={(e) => {
          e.preventDefault();
          void save(path);
        }}
      >
        <label htmlFor="custom-path" className="sr-only">
          {t("Mod folder")}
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
          <Button icon={<FolderSearch size={15} />} disabled={locked} onClick={() => void pickFolder(t("Choose the folder to install mods into")).then((d) => d && (setPath(d), void save(d)))}>
            {t("Browse")}
          </Button>
          <Button kind="main" busy={busy === "save"} disabled={locked || !path.trim() || path.trim() === x?.exe} onClick={() => void save(path)}>
            {t("Save")}
          </Button>
        </div>
        {error && (
          <p id="custom-error" className="bad-text" role="alert">
            {tr(error)}
          </p>
        )}
      </form>
      {x && (
        <>
          <Problems t={x} />
          {!x.current && (
            <div className="row">
              <Button kind="main" busy={busy === "use"} disabled={locked || !!x.error} onClick={() => void use()}>
                {t("Install mods here")}
              </Button>
              <Button kind="quiet" disabled={locked} onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(x.exe)), t("Custom folder removed from the list. Its files stay."))}>
                {t("Remove")}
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
    const ok = await s.attempt(() => api.importSaves(ask.from.exe, ask.to.exe), t("{from} saves are now in {to}", { from: ask.from.name, to: ask.to.name }));
    setBusy(false);
    if (ok) {
      setAsk(null);
      setList(await api.runnerSaves().catch(() => list));
    }
  };
  const running = s.boot.targets.some((x) => x.running);
  if (!list) return <section className="panel"><p className="soft">{t("Looking for saves…")}</p></section>;
  if (list.length < 2) return <section className="panel"><p className="soft">{t("Set up two runners to move saves between them.")}</p></section>;
  return (
    <>
      <section className="panel">
        <p className="soft">{t("Import saves to keep playing the same game in another runner. The saves already there are backed up first (Settings, Game saves).")}</p>
        <ul className="save-list">
          {list.map((r) => (
            <li key={r.exe}>
              <span className={`dot ${r.saves ? "ok" : ""}`} />
              <b>{r.name}</b>
              <span className="soft num grow">
                {r.saves ? `${r.saves.slots ? tn(r.saves.slots, "1 slot", "{n} slots") : t("Saves found")}${r.saves.last ? ` · ${t("saved {when}", { when: ago(r.saves.last) })}` : ""}` : t("No saves yet")}
              </span>
              {r.saves &&
                list
                  .filter((o) => o.exe !== r.exe)
                  .map((o) => (
                    <Button key={o.exe} icon={<ArrowRight size={15} />} disabled={running} onClick={() => check(r, o)}>
                      {t("Import into {name}", { name: o.name })}
                    </Button>
                  ))}
            </li>
          ))}
        </ul>
      </section>
      {ask && (
        <Modal
          title={t("Import {from} saves into {to}?", { from: ask.from.name, to: ask.to.name })}
          onClose={() => !busy && setAsk(null)}
          locked={busy}
          foot={
            <>
              <Button onClick={() => setAsk(null)} disabled={busy}>
                {t("Cancel")}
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
                  {t("Copy the mods to {name}", { name: ask.to.name })}
                </Button>
              )}
              <Button kind={ask.mods.length ? "danger" : "main"} busy={busy} onClick={() => void run()}>
                {ask.mods.length ? t("Import anyway") : t("Import saves")}
              </Button>
            </>
          }
        >
          <p>
            {ask.to.saves
              ? t("{name}'s own saves are replaced. Palm copies them to your save backups first, so you can restore them from Settings, Game saves.", { name: ask.to.name })
              : t("{name} has no saves yet, so nothing is replaced.", { name: ask.to.name })}
          </p>
          {ask.mods.length > 0 && (
            <div className="note stack">
              <p>
                <b>{tn(ask.mods.length, "{from} has 1 mod on that {to} does not have.", "{from} has {n} mods on that {to} does not have.", { from: ask.from.name, to: ask.to.name })}</b>{" "}
                {t("A save made with mods may rely on them, so some things might not work in {name}. Copying the mods over first is recommended.", { name: ask.to.name })}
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
      <Head title={t("Runners")} text={s.boot.runner?.running ? t("{name} is running. Close the game to switch.", { name: s.boot.runner.name }) : t("Each runner keeps its own mods. Switching changes nothing on disk.")} />
      <Tabs
        label={t("Runner type")}
        value={tab}
        onChange={setTab}
        items={[
          ["official", t("Official"), KINDS.length],
          ["custom", t("Custom")],
          ["saves", t("Saves")],
        ]}
      />
      <div className="page-swap runners" key={tab}>
        {tab === "saves" ? (
          <Saves />
        ) : tab === "official" ? (
          KINDS.map(([kind, file, hint, test]) => (
            <Card
              key={kind + test}
              kind={kind}
              test={test}
              file={file}
              hint={hint}
              t={s.boot.targets.find((x) => base(x.name) === kind && (test === undefined || x.test === test))}
              onCopy={(from, to) => setCopying({ from, to })}
            />
          ))
        ) : (
          <Custom />
        )}
      </div>
      {copying && <Transfer start={copying} onClose={() => setCopying(null)} />}
    </>
  );
}
