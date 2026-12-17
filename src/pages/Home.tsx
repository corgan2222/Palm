import { useEffect, useState } from "react";
import { ArrowRight, Compass, Download, FolderOpen, Layers, Play, RefreshCw } from "lucide-react";
import { ago, api, type Crash, type Settings } from "../api";
import { Button, gameMoved, playLabel, Switch, useStore } from "../ui";
import logo from "../logo.svg";
import { Sets } from "./Installed";
import { COLOURS } from "./Settings";
/** Vodka's own crash report, read for names of mods. Being named is a hint, not proof. */
function CrashNote() {
  const s = useStore();
  const [c, setC] = useState<Crash | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.lastCrash().then(setC, () => setC(null)), [s.tick]);
  if (!c) return null;
  const pick = c.named[0] ?? c.newest;
  const dismiss = () => s.attempt(async () => s.setBoot(await api.saveSettings({ ...s.boot.settings, seenCrash: c.at })));
  return (
    <div className="note bad">
      <p>
        <b>The game crashed {ago(c.at)}.</b>{" "}
        {c.named.length
          ? `Its crash report mentions ${c.named.map((n) => n.name).join(", ")}. That is a hint, not proof.`
          : c.newest
            ? `Its crash report names none of your mods. The last one you changed before it was ${c.newest.name}.`
            : "Its crash report names none of your mods."}
        {pick && !pick.on ? ` ${pick.name} is off now.` : ""}
      </p>
      <div className="row">
        {pick?.id && pick.on && (
          <Button
            busy={busy}
            disabled={s.boot.runner?.running}
            onClick={async () => {
              setBusy(true);
              await s.attempt(() => api.setEnabled(pick.id!, false), `${pick.name} is off`);
              await s.reload();
              setBusy(false);
            }}
          >
            Turn it off
          </Button>
        )}
        <Button kind="quiet" onClick={() => void dismiss().then(() => setC(null))}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}

export function Home() {
  const s = useStore();
  const { runner, notice, settings, targets } = s.boot;
  const [switching, setSwitching] = useState("");
  const on = s.installed.filter((i) => i.state === "on" || i.state === "fixed").length;
  const updates = s.installed.filter((i) => s.updates?.updates[i.record.id] && !s.jobs[i.record.info.uid]);
  const trouble = s.installed.filter((i) => i.state !== "off" && i.health.verdict === "red");
  const careful = s.installed.filter((i) => i.state !== "off" && i.health.verdict !== "green").length;
  const moved = s.installed.filter(gameMoved);
  const working = s.items.filter((i) => i.state === "active" || i.state === "queued").length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const save = (p: Partial<Settings>) => void s.attempt(async () => s.setBoot(await api.saveSettings({ ...settings, ...p })));
  const swap = async (exe: string, name: string) => {
    setSwitching(exe);
    await s.useRunner(exe);
    s.toast(`Palm now manages ${name}`);
    setSwitching("");
  };
  const busy = !!switching || !!runner?.running;

  return (
    <div className="home">
      <section className="hero glass">
        <div className="scene" aria-hidden>
          <div className="sky" />
          <div className="sun" />
          <svg className="palm" viewBox="20 22 116 106" fill="currentColor">
            <path d="M66 126Q80 96 75 60H82Q90 98 80 126Z" />
            <path d="M78 60Q54 36 24 56Q54 50 78 66Z" />
            <path d="M78 60Q102 36 132 56Q102 50 78 66Z" />
            <path d="M78 60Q50 56 38 90Q58 68 80 67Z" />
            <path d="M78 60Q106 56 118 90Q98 68 76 67Z" />
            <path d="M78 62Q68 28 40 26Q62 40 76 66Z" />
            <path d="M78 62Q88 28 116 26Q94 40 80 66Z" />
          </svg>
          <div className="sea" />
        </div>
        <div className="hero-text">
          <span className="eyebrow">
            <img src={logo} alt="" width={20} height={20} />
            {runner ? `Managing ${runner.name}` : "Palm Mod Manager"}
          </span>
          <h1 title={s.boot.pcName ?? undefined}>Welcome{s.boot.pcName ? `, ${s.boot.pcName}` : ""}</h1>
          <p>
            {!runner
              ? "Set up Vodka or Shadder to start installing mods."
              : runner.running
                ? `${runner.name} is running. Close the game to change your mods.`
                : s.installed.length
                  ? `${plural(on, "mod", "mods")} on, ready for the next time you play.`
                  : "Pick a mod in Discover and press Install."}
          </p>
          <div className="row">
            {runner && !runner.custom && (
              <Button kind="main" icon={<Play size={16} fill="currentColor" />} busy={s.starting} disabled={runner.running} onClick={s.playGame}>
                {playLabel(s.boot)}
              </Button>
            )}
            <Button kind={runner ? "plain" : "main"} onClick={() => s.go(runner ? "discover" : "runners")}>
              {runner ? "Discover mods" : "Set up a runner"}
            </Button>
          </div>
        </div>
      </section>

      {notice && (
        <div className="note">
          <p>{notice}</p>
          <Button kind="quiet" onClick={() => void api.dismissNotice().then(s.reload)}>
            Dismiss
          </Button>
        </div>
      )}
      <CrashNote />
      {moved.length > 0 && (
        <div className="note">
          <p>
            <b>Your game is now version {s.boot.gameBuild}.</b> {moved.length} {moved.length === 1 ? "mod was" : "mods were"} last used with another version and may
            crash. Check for updates first.
          </p>
          <div className="row">
            <Button onClick={() => void s.checkUpdates()}>Check for updates</Button>
            <Button onClick={() => s.go("installed", "attention")}>Show</Button>
            <Button kind="quiet" onClick={() => void s.attempt(() => api.stillWorks(moved.map((i) => i.record.id)), "Noted").then(s.reload)}>
              All still work
            </Button>
          </div>
        </div>
      )}
      {trouble.length > 0 && (
        <div className="note bad">
          <p>{trouble.map((i) => i.record.info.name).join(", ")} cannot run as it is now.</p>
          <Button onClick={() => s.go("installed", "attention")}>See why</Button>
        </div>
      )}

      <div className="controls">
        <section className="panel ctl-runner" aria-labelledby="ctl-runner">
          <div className="bar">
            <h2 id="ctl-runner">Runner</h2>
            <Button kind="quiet" onClick={() => s.go("runners")}>
              Manage <ArrowRight size={15} />
            </Button>
          </div>
          {targets.length ? (
            <div className="seg" role="group" aria-label="Runner Palm manages">
              {targets.map((t) => (
                <button
                  key={t.exe}
                  type="button"
                  aria-pressed={t.current}
                  disabled={busy || t.current || !!t.error}
                  title={t.error ?? t.exe}
                  onClick={() => void swap(t.exe, t.name)}
                >
                  <span className={`dot ${t.error ? "bad" : t.running ? "warn" : t.current ? "ok" : ""}`} />
                  <span>
                    <b>{t.name}</b>
                    <small className="num">{switching === t.exe ? "Switching…" : plural(t.mods, "mod", "mods")}</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <Button kind="main" onClick={() => s.go("runners")}>
              Set up a runner
            </Button>
          )}
        </section>

        <section className="panel ctl-mods" aria-labelledby="ctl-mods">
          <div className="bar">
            <h2 id="ctl-mods">
              Mods <small className="num">{s.installed.length ? `${on} of ${s.installed.length} on` : "none yet"}</small>
            </h2>
            <Button kind="quiet" onClick={() => s.go("installed", careful ? "attention" : "all")}>
              {careful ? `${careful} to check` : "Your mods"} <ArrowRight size={15} />
            </Button>
          </div>
          {runner ? <Sets brief /> : <p className="soft">Set up a runner first.</p>}
        </section>

        <section className="panel ctl-updates" aria-labelledby="ctl-updates">
          <div className="bar">
            <h2 id="ctl-updates">Updates</h2>
          </div>
          <p className={updates.length ? "lit" : "soft"}>
            {updates.length ? `${plural(updates.length, "update", "updates")} ready` : s.updates ? "Your mods are up to date" : "Not checked yet"}
          </p>
          <div className="row">
            {updates.length > 0 && (
              <Button
                kind="main"
                icon={<Download size={15} />}
                disabled={runner?.running}
                onClick={() => updates.forEach((m) => s.install({ key: m.record.info.uid, name: m.record.info.name }))}
              >
                {updates.length > 1 ? `Update all (${updates.length})` : "Update"}
              </Button>
            )}
            <Button icon={<RefreshCw size={15} />} disabled={!s.installed.length} onClick={() => void s.checkUpdates()}>
              Check now
            </Button>
          </div>
        </section>

        <section className="panel ctl-settings" aria-labelledby="ctl-settings">
          <div className="bar">
            <h2 id="ctl-settings">Quick settings</h2>
            <Button kind="quiet" onClick={() => s.go("settings")}>
              All settings <ArrowRight size={15} />
            </Button>
          </div>
          <div className="toggles">
            {(
              [
                ["sounds", "Interface sounds"],
                ["reduceMotion", "Reduce motion"],
                ["refreshOnStart", "Check for updates at start"],
              ] as const
            ).map(([k, name]) => (
              <label key={k} className="toggle">
                <span>{name}</span>
                <Switch on={settings[k]} label={name} onChange={(v) => save({ [k]: v })} />
              </label>
            ))}
            <div className="toggle">
              <span>Colours</span>
              <div className="chips" role="group" aria-label="Colours">
                {COLOURS.map(([id, name]) => (
                  <button key={id} type="button" className="swatch" data-accent={id} aria-pressed={settings.accent === id} onClick={() => save({ accent: id })}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="panel ctl-go" aria-labelledby="ctl-go">
          <div className="bar">
            <h2 id="ctl-go">Go to</h2>
          </div>
          <div className="go">
            <button type="button" onClick={() => s.go("discover")}>
              <Compass size={18} aria-hidden /> Discover
            </button>
            <button type="button" onClick={() => s.go("installed")}>
              <Layers size={18} aria-hidden /> Your mods
              {updates.length > 0 && <i aria-label={`${updates.length} updates ready`}>{updates.length}</i>}
            </button>
            <button type="button" onClick={() => s.go("downloads")}>
              <Download size={18} aria-hidden /> Downloads
              {working > 0 && <i aria-label={`${working} in progress`}>{working}</i>}
            </button>
            <button type="button" disabled={!runner} onClick={() => runner && void s.attempt(() => api.reveal(runner.nativeDir))}>
              <FolderOpen size={18} aria-hidden /> Mods folder
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}