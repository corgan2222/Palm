import { useEffect, useState, type ReactNode } from "react";
import { Copy, FolderOpen } from "lucide-react";
import { ago, api, day, pickFolder, pickLauncher, pickRunner, size, type Backup, type SaveCopy, type Settings } from "../api";
import { Button, Head, Link, Modal, Switch, Tabs, useStore } from "../ui";

const Line = ({ name, text, children }: { name: string; text?: ReactNode; children?: ReactNode }) => (
  <div className="set">
    <div>
      <b>{name}</b>
      {text && <small>{text}</small>}
    </div>
    <div className="row">{children}</div>
  </div>
);

/** The tabs, in order. Also read by quick search. */
export const SETTINGS: [id: string, name: string][] = [
  ["folders", "Folders"],
  ["sources", "Mod sources"],
  ["look", "Look and sound"],
  ["behaviour", "Behaviour"],
  ["saves", "Game saves"],
  ["backups", "Backups"],
  ["about", "About Palm"],
];
export const COLOURS = [
  ["sunset", "Sunset"],
  ["ocean", "Ocean"],
  ["orchid", "Orchid"],
];
const KEYS = [
  ["Ctrl K", "Search for a mod, page or setting"],
  ["Ctrl F", "Search on this page"],
  ["Ctrl 1 to 5", "Go to a page"],
  ["Ctrl I", "Your mods"],
  ["Alt Left", "Back from a mod"],
];

type Ask = { title: string; text: string; go: string; run: () => Promise<unknown> };

export function SettingsPage() {
  const s = useStore();
  const set = s.boot.settings;
  const view = s.views.settings ?? "folders";
  const [backups, setBackups] = useState<Backup[]>([]);
  const [saves, setSaves] = useState<SaveCopy[]>([]);
  const [log, setLog] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api.backups().then(setBackups);
    void api.saves().then(setSaves);
  }, [s.tick]);

  const save = async (p: Partial<Settings>) => {
    const ok = await s.attempt(async () => s.setBoot(await api.saveSettings({ ...set, ...p })));
    if (ok) await s.reload();
    return ok;
  };
  const folder = async (title: string, k: "modsDir" | "gameDir" | "downloadDir") => {
    const p = await pickFolder(title);
    if (p) await save({ [k]: p });
  };
  const toggle = (k: "reduceMotion" | "sounds" | "refreshOnStart" | "deleteAfterInstall" | "saveCopies" | "startupNotice", name: string, text?: string) => (
    <Line name={name} text={text}>
      <Switch on={set[k]} label={name} onChange={(v) => void save({ [k]: v })} />
    </Line>
  );

  return (
    <>
      <Head title="Settings" />
      <Tabs label="Settings" value={view} onChange={(v) => s.setView("settings", v)} items={SETTINGS} />
      {view === "folders" && (
        <section className="panel">
          <h2>Folders</h2>
          <p className="soft">
            Palm doesn't include or download GTA VI. Supply your own game files, then set your folders so Palm knows where to install mods.
          </p>
          <Line
            name={s.boot.runner ? `Runner: ${s.boot.runner.name}` : "Runner"}
            text={
              <>
                <span className="path">{set.runnerExe ?? "Not set"}</span>. Palm installs mods here. Choosing another one, such as Shadder's
                engine, keeps this one in the list below.
              </>
            }
          >
            {s.boot.runnerError && <span className="bad-text">{s.boot.runnerError}</span>}
            <Button onClick={() => void pickRunner().then((p) => (p ? save({ runnerExe: p }) : false))}>Choose another</Button>
          </Line>
          {s.boot.targets
            .filter((t) => !t.current)
            .map((t) => (
              <Line key={t.exe} name={`Also set up: ${t.name}`} text={<><span className="path">{t.exe}</span>. {t.mods} {t.mods === 1 ? "mod" : "mods"} tracked there.</>}>
                <Button kind="quiet" onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(t.exe)), `${t.name} removed from the list. Its mods stay.`)}>
                  Remove from list
                </Button>
                <Button onClick={() => void s.useRunner(t.exe)}>Use {t.name}</Button>
              </Line>
            ))}
          <Line
            name="Game folder"
            text={
              <>
                <span className="path">{set.gameDir ?? "Not set"}</span>. Changed only when you let a mod replace game files.
              </>
            }
          >
            {s.boot.gameError && <span className="bad-text">{s.boot.gameError}</span>}
            <Button onClick={() => void folder("Choose your GTA VI folder", "gameDir")}>Change</Button>
          </Line>
          <Line
            name="Launcher"
            text={
              s.boot.launcher ? (
                <>
                  <span className="path">{s.boot.launcher.path}</span>.{" "}
                  {s.boot.launcher.direct ? "Play starts the game with its saved settings." : "Palm opens it and you press Play there."}
                </>
              ) : (
                "Not set. Choose the program you start the game with, so Palm can open it for you."
              )
            }
          >
            {set.launcherExe && (
              <Button kind="quiet" onClick={() => void save({ launcherExe: null })}>
                Find it for me
              </Button>
            )}
            <Button onClick={() => void pickLauncher().then((p) => (p ? save({ launcherExe: p }) : false))}>Change</Button>
          </Line>
          <Line
            name="Separate mods folder"
            text={
              set.modsDir ? (
                <span className="path">{set.modsDir}</span>
              ) : (
                "Only needed if you set one in Vodka too. Otherwise Vodka's own mods folder is used."
              )
            }
          >
            {set.modsDir && (
              <Button kind="quiet" onClick={() => void save({ modsDir: null })}>
                Use Vodka's own
              </Button>
            )}
            <Button onClick={() => void folder("Choose your mods folder", "modsDir")}>Change</Button>
          </Line>
          <Line name="Download folder" text={<span className="path">{set.downloadDir}</span>}>
            <Button onClick={() => void folder("Choose a download folder", "downloadDir")}>Change</Button>
          </Line>
          <Line name="Search again" text="Look for Vodka and your game on every drive.">
            <Button onClick={() => void save({ onboarded: false })}>Open setup</Button>
          </Line>
        </section>
      )}

      {view === "sources" && (
        <section className="panel">
          <h2>Mod sources</h2>
          <p className="soft">
            Palm uses only sites with real GTA VI mods, last checked by hand on {day(s.boot.sources[0].checked)}. A mod appears in Discover
            once Palm has found that it is for GTA VI and has a file to install.
          </p>
          {s.boot.sources.map((x) => {
            const state = s.catalogue?.sources.find((i) => i.id === x.id);
            return (
              <Line
                key={x.id}
                name={x.name}
                text={
                  <>
                    {x.access} <Link url={x.home}>Visit site</Link>
                    {state?.fetchedAt ? `. ${state.count} mods, read ${ago(state.fetchedAt)}.` : ""}
                  </>
                }
              >
                <Switch
                  on={x.optional ? set.sourcesOn.includes(x.id) : !set.sourcesOff.includes(x.id)}
                  label={`Use ${x.name}`}
                  onChange={async (on) => {
                    // Each list names the sources that differ from how they start out.
                    const list = x.optional ? "sourcesOn" : "sourcesOff";
                    const rest = set[list].filter((i) => i !== x.id);
                    if (await save({ [list]: on === !!x.optional ? [...rest, x.id] : rest })) await s.refreshCatalogue(false);
                  }}
                />
              </Line>
            );
          })}
          <Line name="Saved listings and pictures" text="Palm keeps these so it asks each site as little as possible.">
            <Button onClick={() => void s.attempt(api.clearCache, "Cleared")}>Clear</Button>
          </Line>
        </section>
      )}

      {view === "look" && (
        <section className="panel">
          <h2>Look and sound</h2>
          <Line name="Colours">
            <div className="chips" role="group" aria-label="Colours">
              {COLOURS.map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  className="swatch"
                  data-accent={id}
                  aria-pressed={set.accent === id}
                  onClick={() => void save({ accent: id })}
                >
                  {name}
                </button>
              ))}
            </div>
          </Line>
          {toggle("sounds", "Interface sounds")}
          {toggle("reduceMotion", "Reduce motion")}
        </section>
      )}

      {view === "behaviour" && (
        <section className="panel">
          <h2>Behaviour</h2>
          <Line name="Open Palm on">
            <select value={set.startPage} onChange={(e) => void save({ startPage: e.target.value })} aria-label="Start page">
              <option value="home">Home</option>
              <option value="discover">Discover</option>
              <option value="installed">Your mods</option>
            </select>
          </Line>
          {toggle("refreshOnStart", "Check installed mods for updates at start")}
          {toggle("startupNotice", "Show the game files notice at start", "Palm does not include GTA VI. You supply your own game files.")}
          {toggle("deleteAfterInstall", "Delete the download after installing")}
        </section>
      )}

      {view === "saves" && (
        <section className="panel">
          <h2>Game saves</h2>
          {toggle(
            "saveCopies",
            "Copy my saves before mods change",
            "Palm keeps the last 20 of these copies, and every copy you make yourself.",
          )}
          <Line name="Copy my saves now">
            <Button
              disabled={s.boot.runner?.running}
              onClick={() =>
                void s.attempt(async () => {
                  s.toast((await api.saveNow()) ? "Saves copied" : "The newest copy is already the same");
                  await s.reload();
                })
              }
            >
              Copy now
            </Button>
          </Line>
          {saves.length > 0 && (
            <details>
              <summary>
                {saves.length} {saves.length === 1 ? "copy" : "copies"}
              </summary>
              {saves.map((c) => (
                <Line
                  key={c.id}
                  name={new Date(c.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                  text={`${c.why}, ${size(c.size)}`}
                >
                  <Button
                    disabled={s.boot.runner?.running}
                    onClick={() =>
                      setAsk({
                        title: "Go back to these saves?",
                        text: "Your progress since then is replaced. Palm copies your present saves first, so you can return to them.",
                        go: "Restore saves",
                        run: async () => {
                          await api.restoreSave(c.id);
                          s.toast("Saves restored");
                          await s.reload();
                        },
                      })
                    }
                  >
                    Restore
                  </Button>
                  <Button
                    kind="quiet"
                    onClick={() =>
                      setAsk({
                        title: "Delete this copy?",
                        text: "Only Palm's copy goes. Your game's own saves stay. This cannot be undone.",
                        go: "Delete copy",
                        run: async () => {
                          await api.forgetSave(c.id);
                          await s.reload();
                        },
                      })
                    }
                  >
                    Delete
                  </Button>
                </Line>
              ))}
            </details>
          )}
        </section>
      )}

      {view === "backups" && (
        <section className="panel">
          <h2>Backups</h2>
          <p className="soft">Palm copies every file before it replaces or removes it.</p>
          <Line name="Keep backups for" text="Originals that an installed mod replaced are always kept.">
            <select
              value={set.backupDays}
              onChange={(e) => void save({ backupDays: Number(e.target.value) })}
              aria-label="Keep backups for"
            >
              <option value={0}>Until I delete them</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
            <Button
              disabled={!backups.length}
              onClick={() =>
                setAsk({
                  title: "Delete old backups?",
                  text: "You will no longer be able to undo past updates and uninstalls. Originals that installed mods still need are kept. This cannot be undone.",
                  go: "Delete backups",
                  run: async () => {
                    const n = await api.purge(0);
                    s.toast(`${n} ${n === 1 ? "backup" : "backups"} deleted`);
                    await s.reload();
                  },
                })
              }
            >
              Delete all
            </Button>
          </Line>
          {backups.map((b) => (
            <Line key={b.id} name={b.label} text={`${day(b.at)}, ${b.files.length} ${b.files.length === 1 ? "file" : "files"}`}>
              {b.record ? (
                <Button
                  disabled={s.boot.runner?.running}
                  onClick={() =>
                    setAsk({
                      title: `Undo "${b.label}"?`,
                      text: "Palm puts these files back the way they were. What is there now is backed up first.",
                      go: "Undo",
                      run: async () => {
                        await api.restore(b.id);
                        s.toast("Put back");
                        await s.reload();
                      },
                    })
                  }
                >
                  Undo
                </Button>
              ) : (
                <small>Originals. Uninstall the mod to put them back.</small>
              )}
            </Line>
          ))}
        </section>
      )}

      {view === "about" && (
        <section className="panel">
          <h2>Palm {s.boot.version}</h2>
          <Line name="Update Palm automatically" text="Checked when Palm starts. New versions come from Palm's own GitHub releases.">
            <Button
              onClick={() =>
                void s.attempt(async () => {
                  const v = await api.appUpdate();
                  s.setPalmUpdate(v);
                  s.toast(v ? `Palm ${v} is ready to install` : "You have the newest version");
                })
              }
            >
              Check now
            </Button>
            <Switch on={set.autoUpdate} label="Update Palm automatically" onChange={(v) => void save({ autoUpdate: v })} />
          </Line>
          <Line name="Log and diagnostics" text="For reporting a problem. Your user folder name is left out of the diagnostics text.">
            <Button onClick={() => void api.log().then(setLog)}>View log</Button>
            <Button
              icon={<Copy size={15} />}
              onClick={() => void s.attempt(async () => navigator.clipboard.writeText(await api.diagnostics()), "Copied")}
            >
              Copy diagnostics
            </Button>
            <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(s.boot.dataDir))}>
              Data folder
            </Button>
          </Line>
          <h2>Keyboard</h2>
          <dl className="facts">
            {KEYS.map(([k, what]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <p className="soft">You can also drop a mod file anywhere on Palm to install it.</p>
        </section>
      )}

      {log !== null && (
        <Modal wide title="Log" onClose={() => setLog(null)}>
          <pre className="log">{log || "Empty"}</pre>
        </Modal>
      )}
      {ask && (
        <Modal
          title={ask.title}
          locked={busy}
          onClose={() => setAsk(null)}
          foot={
            <>
              <Button disabled={busy} onClick={() => setAsk(null)}>
                Cancel
              </Button>
              <Button
                kind="main"
                busy={busy}
                onClick={async () => {
                  setBusy(true);
                  const ok = await s.attempt(ask.run);
                  setBusy(false);
                  if (ok) setAsk(null);
                }}
              >
                {ask.go}
              </Button>
            </>
          }
        >
          <p>{ask.text}</p>
        </Modal>
      )}
    </>
  );
}
