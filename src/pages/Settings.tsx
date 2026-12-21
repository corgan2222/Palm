import { useEffect, useState, type ReactNode } from "react";
import { Copy, ExternalLink, FolderOpen } from "lucide-react";
import { ago, api, day, versionText, pickFolder, pickLauncher, pickRunner, size, type Backup, type SaveCopy, type Settings } from "../api";
import { Button, Head, Link, Modal, Switch, Tabs, useStore } from "../ui";
import { en, locale, t, tn, tr } from "../i18n";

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
  ["folders", en("Folders")],
  ["sources", en("Mod sources")],
  ["look", en("Look and sound")],
  ["behaviour", en("Behaviour")],
  ["saves", en("Game saves")],
  ["backups", en("Backups")],
  ["about", en("About Palm")],
];
export const COLOURS = [
  ["sunset", en("Sunset")],
  ["ocean", en("Ocean")],
  ["orchid", en("Orchid")],
];
const KEYS = [
  [en("Ctrl K"), en("Search for a mod, page or setting")],
  [en("Ctrl F"), en("Search on this page")],
  [en("Ctrl 1 to 5"), en("Go to a page")],
  [en("Ctrl I"), en("Your mods")],
  [en("Alt Left"), en("Back from a mod")],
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
  const toggle = (k: "reduceMotion" | "sounds" | "refreshOnStart" | "deleteAfterInstall" | "saveCopies" | "startupNotice" | "classicLayout", name: string, text?: string) => (
    <Line name={name} text={text}>
      <Switch on={set[k]} label={name} onChange={(v) => void save({ [k]: v })} />
    </Line>
  );

  return (
    <>
      <Head title={t("Settings")} />
      <Tabs label={t("Settings")} value={view} onChange={(v) => s.setView("settings", v)} items={SETTINGS.map(([id, name]) => [id, t(name)])} />
      {view === "folders" && (
        <section className="panel">
          <h2>{t("Folders")}</h2>
          <p className="soft">{t("Palm doesn't include or download GTA VI. Supply your own game files, then set your folders so Palm knows where to install mods.")}</p>
          <Line
            name={s.boot.runner ? t("Runner: {name}", { name: s.boot.runner.name }) : t("Runner")}
            text={
              <>
                <span className="path">{set.runnerExe ?? t("Not set")}</span>.{" "}
                {t("Palm installs mods here. Choosing another one, such as Shadder's engine, keeps this one in the list below.")}
              </>
            }
          >
            {s.boot.runnerError && <span className="bad-text">{tr(s.boot.runnerError)}</span>}
            <Button onClick={() => void pickRunner().then((p) => (p ? save({ runnerExe: p }) : false))}>{t("Choose another")}</Button>
          </Line>
          {s.boot.targets
            .filter((x) => !x.current)
            .map((x) => (
              <Line key={x.exe} name={t("Also set up: {name}", { name: x.name })} text={<><span className="path">{x.exe}</span>. {tn(x.mods, "1 mod tracked there.", "{n} mods tracked there.")}</>}>
                <Button kind="quiet" onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(x.exe)), t("{name} removed from the list. Its mods stay.", { name: x.name }))}>
                  {t("Remove from list")}
                </Button>
                <Button onClick={() => void s.useRunner(x.exe)}>{t("Use {name}", { name: x.name })}</Button>
              </Line>
            ))}
          <Line
            name={t("Game folder")}
            text={
              <>
                <span className="path">{set.gameDir ?? t("Not set")}</span>. {t("Changed only when you let a mod replace game files.")}
              </>
            }
          >
            {s.boot.gameError && <span className="bad-text">{tr(s.boot.gameError)}</span>}
            <Button onClick={() => void folder(t("Choose your GTA VI folder"), "gameDir")}>{t("Change")}</Button>
          </Line>
          <Line
            name={t("Launcher")}
            text={
              s.boot.launcher ? (
                <>
                  <span className="path">{s.boot.launcher.path}</span>.{" "}
                  {s.boot.launcher.direct ? t("Play starts the game with its saved settings.") : t("Palm opens it and you press Play there.")}
                </>
              ) : (
                t("Not set. Choose the program you start the game with, so Palm can open it for you.")
              )
            }
          >
            {set.launcherExe && (
              <Button kind="quiet" onClick={() => void save({ launcherExe: null })}>
                {t("Find it for me")}
              </Button>
            )}
            <Button onClick={() => void pickLauncher().then((p) => (p ? save({ launcherExe: p }) : false))}>{t("Change")}</Button>
          </Line>
          <Line
            name={t("Separate mods folder")}
            text={
              set.modsDir ? (
                <span className="path">{set.modsDir}</span>
              ) : (
                t("Only needed if you set one in Vodka too. Otherwise Vodka's own mods folder is used.")
              )
            }
          >
            {set.modsDir && (
              <Button kind="quiet" onClick={() => void save({ modsDir: null })}>
                {t("Use Vodka's own")}
              </Button>
            )}
            <Button onClick={() => void folder(t("Choose your mods folder"), "modsDir")}>{t("Change")}</Button>
          </Line>
          <Line name={t("Download folder")} text={<span className="path">{set.downloadDir}</span>}>
            <Button onClick={() => void folder(t("Choose a download folder"), "downloadDir")}>{t("Change")}</Button>
          </Line>
          <Line name={t("Search again")} text={t("Look for Vodka and your game on every drive.")}>
            <Button onClick={() => void save({ onboarded: false })}>{t("Open setup")}</Button>
          </Line>
        </section>
      )}

      {view === "sources" && (
        <section className="panel">
          <h2>{t("Mod sources")}</h2>
          <p className="soft">
            {t("Palm uses only sites with real GTA VI mods, last checked by hand on {date}. A mod appears in Discover once Palm has found that it is for GTA VI and has a file to install.", { date: day(s.boot.sources[0].checked) })}
          </p>
          {s.boot.sources.map((x) => {
            const state = s.catalogue?.sources.find((i) => i.id === x.id);
            return (
              <Line
                key={x.id}
                name={x.name}
                text={
                  <>
                    {tr(x.access)} <Link url={x.home}>{t("Visit site")}</Link>
                    {state?.fetchedAt ? `. ${t("{n} mods, read {when}.", { n: state.count, when: ago(state.fetchedAt) })}` : ""}
                  </>
                }
              >
                <Switch
                  on={x.optional ? set.sourcesOn.includes(x.id) : !set.sourcesOff.includes(x.id)}
                  label={t("Use {name}", { name: x.name })}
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
          <Line name={t("Saved listings and pictures")} text={t("Palm keeps these so it asks each site as little as possible.")}>
            <Button onClick={() => void s.attempt(api.clearCache, t("Cleared"))}>{t("Clear")}</Button>
          </Line>
        </section>
      )}

      {view === "look" && (
        <section className="panel">
          <h2>{t("Look and sound")}</h2>
          <Line name={t("Language")} text={t("Automatic follows the Windows language.")}>
            <select value={set.language} onChange={(e) => void save({ language: e.target.value as Settings["language"] })} aria-label={t("Language")}>
              <option value="auto">{t("Automatic")}</option>
              <option value="en">English</option>
              <option value="de">Deutsch</option>
            </select>
          </Line>
          {toggle("classicLayout", t("Classic layout"), t("The older wide sidebar and mod cards instead of the icon rail and list."))}
          <Line name={t("Colours")}>
            <div className="chips" role="group" aria-label={t("Colours")}>
              {COLOURS.map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  className="swatch"
                  data-accent={id}
                  aria-pressed={set.accent === id}
                  onClick={() => void save({ accent: id })}
                >
                  {t(name)}
                </button>
              ))}
            </div>
          </Line>
          {toggle("sounds", t("Interface sounds"))}
          {toggle("reduceMotion", t("Reduce motion"))}
        </section>
      )}

      {view === "behaviour" && (
        <section className="panel">
          <h2>{t("Behaviour")}</h2>
          <Line name={t("Open Palm on")}>
            <select value={set.startPage} onChange={(e) => void save({ startPage: e.target.value })} aria-label={t("Start page")}>
              <option value="home">{t("Home")}</option>
              <option value="discover">{t("Discover")}</option>
              <option value="installed">{t("Your mods")}</option>
            </select>
          </Line>
          {toggle("refreshOnStart", t("Check installed mods for updates at start"))}
          {toggle("startupNotice", t("Show the game files notice at start"), t("Palm does not include GTA VI. You supply your own game files."))}
          {toggle("deleteAfterInstall", t("Delete the download after installing"))}
        </section>
      )}

      {view === "saves" && (
        <section className="panel">
          <h2>{t("Game saves")}</h2>
          {toggle("saveCopies", t("Copy my saves before mods change"), t("Palm keeps the last 20 of these copies, and every copy you make yourself."))}
          <Line name={t("Copy my saves now")}>
            <Button
              disabled={s.boot.runner?.running}
              onClick={() =>
                void s.attempt(async () => {
                  s.toast((await api.saveNow()) ? t("Saves copied") : t("The newest copy is already the same"));
                  await s.reload();
                })
              }
            >
              {t("Copy now")}
            </Button>
          </Line>
          {saves.length > 0 && (
            <details>
              <summary>
                {tn(saves.length, "1 copy", "{n} copies")}
              </summary>
              {saves.map((c) => (
                <Line
                  key={c.id}
                  name={new Date(c.at).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })}
                  text={`${tr(c.why)}, ${size(c.size)}`}
                >
                  <Button
                    disabled={s.boot.runner?.running}
                    onClick={() =>
                      setAsk({
                        title: t("Go back to these saves?"),
                        text: t("Your progress since then is replaced. Palm copies your present saves first, so you can return to them."),
                        go: t("Restore saves"),
                        run: async () => {
                          await api.restoreSave(c.id);
                          s.toast(t("Saves restored"));
                          await s.reload();
                        },
                      })
                    }
                  >
                    {t("Restore")}
                  </Button>
                  <Button
                    kind="quiet"
                    onClick={() =>
                      setAsk({
                        title: t("Delete this copy?"),
                        text: t("Only Palm's copy goes. Your game's own saves stay. This cannot be undone."),
                        go: t("Delete copy"),
                        run: async () => {
                          await api.forgetSave(c.id);
                          await s.reload();
                        },
                      })
                    }
                  >
                    {t("Delete")}
                  </Button>
                </Line>
              ))}
            </details>
          )}
        </section>
      )}

      {view === "backups" && (
        <section className="panel">
          <h2>{t("Backups")}</h2>
          <p className="soft">{t("Palm copies every file before it replaces or removes it.")}</p>
          <Line name={t("Keep backups for")} text={t("Originals that an installed mod replaced are always kept.")}>
            <select
              value={set.backupDays}
              onChange={(e) => void save({ backupDays: Number(e.target.value) })}
              aria-label={t("Keep backups for")}
            >
              <option value={0}>{t("Until I delete them")}</option>
              <option value={30}>{t("{n} days", { n: 30 })}</option>
              <option value={90}>{t("{n} days", { n: 90 })}</option>
            </select>
            <Button
              disabled={!backups.length}
              onClick={() =>
                setAsk({
                  title: t("Delete old backups?"),
                  text: t("You will no longer be able to undo past updates and uninstalls. Originals that installed mods still need are kept. This cannot be undone."),
                  go: t("Delete backups"),
                  run: async () => {
                    const n = await api.purge(0);
                    s.toast(tn(n, "1 backup deleted", "{n} backups deleted"));
                    await s.reload();
                  },
                })
              }
            >
              {t("Delete all")}
            </Button>
          </Line>
          {backups.map((b) => (
            <Line key={b.id} name={tr(b.label)} text={`${day(b.at)}, ${tn(b.files.length, "1 file", "{n} files")}`}>
              {b.record ? (
                <Button
                  disabled={s.boot.runner?.running}
                  onClick={() =>
                    setAsk({
                      title: t('Undo "{label}"?', { label: tr(b.label) }),
                      text: t("Palm puts these files back the way they were. What is there now is backed up first."),
                      go: t("Undo"),
                      run: async () => {
                        await api.restore(b.id);
                        s.toast(t("Put back"));
                        await s.reload();
                      },
                    })
                  }
                >
                  {t("Undo")}
                </Button>
              ) : (
                <small>{t("Originals. Uninstall the mod to put them back.")}</small>
              )}
            </Line>
          ))}
        </section>
      )}

      {view === "about" && (
        <section className="panel">
          <h2>Palm {versionText(s.boot)}</h2>
          <Line name={t("Update Palm automatically")} text={t("Checked when Palm starts. New versions come from Palm's own GitHub releases.")}>
            <Button
              onClick={() =>
                void s.attempt(async () => {
                  const v = await api.appUpdate();
                  s.setPalmUpdate(v);
                  s.toast(v ? t("Palm {version} is ready to install", { version: v }) : t("You have the newest version"));
                })
              }
            >
              {t("Check now")}
            </Button>
            <Switch on={set.autoUpdate} label={t("Update Palm automatically")} onChange={(v) => void save({ autoUpdate: v })} />
          </Line>
          {s.boot.repo && (
            <Line name={t("Source code")} text={<span className="path">{s.boot.repo}</span>}>
              <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(s.boot.repo))}>
                {t("Source code")}
              </Button>
              <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(`${s.boot.repo}/issues`))}>
                {t("Report a problem")}
              </Button>
            </Line>
          )}
          <Line name={t("Log and diagnostics")} text={t("For reporting a problem. Your user folder name is left out of the diagnostics text.")}>
            <Button onClick={() => void api.log().then(setLog)}>{t("View log")}</Button>
            <Button
              icon={<Copy size={15} />}
              onClick={() => void s.attempt(async () => navigator.clipboard.writeText(await api.diagnostics()), t("Copied"))}
            >
              {t("Copy diagnostics")}
            </Button>
            <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(s.boot.dataDir))}>
              {t("Data folder")}
            </Button>
          </Line>
          <h2>{t("Keyboard")}</h2>
          <dl className="facts">
            {KEYS.map(([k, what]) => (
              <div key={k}>
                <dt>
                  <kbd>{t(k)}</kbd>
                </dt>
                <dd>{t(what)}</dd>
              </div>
            ))}
          </dl>
          <p className="soft">{t("You can also drop a mod file anywhere on Palm to install it.")}</p>
        </section>
      )}

      {log !== null && (
        <Modal wide title={t("Log")} onClose={() => setLog(null)}>
          <pre className="log">{log || t("Empty")}</pre>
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
                {t("Cancel")}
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
