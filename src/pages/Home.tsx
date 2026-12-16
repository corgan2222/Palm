import { useEffect, useState } from "react";
import { ArrowRight, Play } from "lucide-react";
import { ago, api, pickLauncher, type Crash } from "../api";
import { Art, Button, Empty, Get, Ghosts, ModCard, useStore } from "../ui";
import { byFeatured } from "./Discover";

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
  const { launcher } = s.boot;
  const [starting, setStarting] = useState(false);
  const start = async () => {
    if (!launcher) {
      const p = await pickLauncher();
      if (p) await s.attempt(async () => s.setBoot(await api.saveSettings({ ...s.boot.settings, launcherExe: p })), "Launcher set");
      return;
    }
    setStarting(true);
    const ok = await s.attempt(api.startGame, launcher.direct ? "Starting the game" : `Opening ${launcher.name}. Press Play there.`);
    // The launcher needs a moment before anything can be seen of it.
    setTimeout(() => {
      setStarting(false);
      void s.reload();
    }, ok ? 6000 : 0);
  };
  const { runner, notice } = s.boot;
  const on = s.installed.filter((i) => i.state === "on" || i.state === "fixed").length;
  const recent = [...s.installed].sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt)).slice(0, 4);
  const updates = s.installed.filter((i) => s.updates?.updates[i.record.id]);
  const trouble = s.installed.filter((i) => i.state !== "off" && i.health.verdict === "red");
  const picks = (s.catalogue?.mods ?? [])
    .filter((m) => m.image && !s.installed.some((i) => i.record.info.uid === m.uid))
    .sort(byFeatured)
    .slice(0, 6);

  return (
    <>
      <div className="banner">
        <div className="sun" aria-hidden />
        <h1>{s.installed.length ? `${on} ${on === 1 ? "mod" : "mods"} ready to play` : "Welcome to Palm"}</h1>
        <p>
          {!runner
            ? "Set your Vodka folder to start installing mods."
            : runner.running
              ? "Vodka is running. Close the game to change your mods."
              : s.installed.length
                ? "Vodka loads your mods the next time you start the game."
                : "Pick a mod and press Install. Palm does the rest."}
        </p>
        <div className="row">
          {runner && (
            <Button kind="main" icon={<Play size={16} fill="currentColor" />} busy={starting} disabled={runner.running} onClick={() => void start()}>
              {runner.running ? "Playing" : !launcher ? "Choose your launcher" : launcher.direct ? "Play" : `Open ${launcher.name}`}
            </Button>
          )}
          <Button kind={runner ? "plain" : "main"} onClick={() => s.go(runner ? "discover" : "settings")}>
            {runner ? "Discover mods" : "Set folder"}
          </Button>
        </div>
      </div>

      {notice && (
        <div className="note">
          <p>{notice}</p>
          <Button kind="quiet" onClick={() => void api.dismissNotice().then(s.reload)}>
            Dismiss
          </Button>
        </div>
      )}
      <CrashNote />
      {trouble.length > 0 && (
        <div className="note bad">
          <p>{trouble.map((i) => i.record.info.name).join(", ")} cannot run as it is now.</p>
          <Button onClick={() => s.go("installed")}>See why</Button>
        </div>
      )}
      {updates.length > 0 && (
        <div className="note">
          <p>
            {updates.length} {updates.length === 1 ? "mod has an update" : "mods have updates"}
          </p>
          <Button onClick={() => s.go("installed")}>Show</Button>
        </div>
      )}

      {recent.length > 0 && (
        <section>
          <div className="bar">
            <h2>Recently installed</h2>
            <Button kind="quiet" onClick={() => s.go("installed")}>
              All installed <ArrowRight size={15} />
            </Button>
          </div>
          <ul className="recent">
            {recent.map((i) => (
              <li key={i.record.id}>
                <button type="button" onClick={() => (i.record.info.repo ? s.openMod(i.record.info.uid) : s.go("installed"))}>
                  <Art mod={i.record.info} />
                  <span>
                    <b>{i.record.info.name}</b>
                    <small>{ago(i.record.updatedAt)}</small>
                  </span>
                </button>
                {s.updates?.updates[i.record.id] && <Get mod={i.record.info} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="bar">
          <h2>Worth a look</h2>
          <Button kind="quiet" onClick={() => s.go("discover")}>
            Browse all <ArrowRight size={15} />
          </Button>
        </div>
        {picks.length ? (
          <div className="grid">
            {picks.map((m) => (
              <ModCard key={m.uid} mod={m} />
            ))}
          </div>
        ) : s.loading || !s.catalogue ? (
          <Ghosts n={3} />
        ) : (
          <Empty title="Nothing to show" text="The mod sources could not be read. Check your connection, then refresh Discover." />
        )}
      </section>
    </>
  );
}