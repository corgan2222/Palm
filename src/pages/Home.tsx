import { useEffect, useState } from "react";
import { ArrowRight, Download, Heart, Play, ToggleRight, TriangleAlert } from "lucide-react";
import { ago, api, type Crash } from "../api";
import { Art, Button, Empty, gameMoved, Get, Ghosts, isNew, ModCard, playLabel, useStore } from "../ui";
import { byFeatured, showOnly } from "./Discover";
import { Sets } from "./Installed";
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
  const { runner, notice } = s.boot;
  const on = s.installed.filter((i) => i.state === "on" || i.state === "fixed").length;
  const recent = [...s.installed].sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt)).slice(0, 3);
  const updates = s.installed.filter((i) => s.updates?.updates[i.record.id]);
  const trouble = s.installed.filter((i) => i.state !== "off" && i.health.verdict === "red");
  const other = (s.catalogue?.mods ?? []).filter((m) => !s.installed.some((i) => i.record.info.uid === m.uid));
  const fresh = other
    .filter(isNew)
    .sort((a, b) => Number(!!b.image) - Number(!!a.image) || b.listed!.localeCompare(a.listed!))
    .slice(0, 3);
  const picks = other
    .filter((m) => m.image && !fresh.includes(m))
    .sort(byFeatured)
    .slice(0, 6);
  const moved = s.installed.filter(gameMoved);
  const careful = s.installed.filter((i) => i.state !== "off" && i.health.verdict !== "green").length;
  const saved = s.boot.settings.favourites.length;
  const tiles: [icon: typeof Heart, n: string, name: string, go: () => void, look?: string][] = [
    [ToggleRight, `${on} of ${s.installed.length}`, "mods on", () => s.go("installed", "all")],
    [Download, String(updates.length), updates.length === 1 ? "update ready" : "updates ready", () => s.go("installed", updates.length ? "updates" : "all"), updates.length ? "lit" : ""],
    [TriangleAlert, String(careful), careful === 1 ? "needs a look" : "need a look", () => s.go("installed", careful ? "attention" : "all"), careful ? "warn" : ""],
    [
      Heart,
      String(saved),
      "saved for later",
      () => {
        showOnly("saved");
        s.go("discover");
      },
    ],
  ];

  return (
    <>
      <div className="banner">
        <div className="sun" aria-hidden />
        <h1>{s.installed.length ? `${on} ${on === 1 ? "mod" : "mods"} ready to play` : "Welcome to Palm"}</h1>
        <p>
          {!runner
            ? "Set your Vodka folder to start installing mods."
            : runner.running
              ? `${runner.name} is running. Close the game to change your mods.`
              : s.installed.length
                ? `${runner.name} loads your mods the next time you start the game.`
                : "Pick a mod and press Install. Palm does the rest."}
        </p>
        <div className="row">
          {runner && (
            <Button kind="main" icon={<Play size={16} fill="currentColor" />} busy={s.starting} disabled={runner.running} onClick={s.playGame}>
              {playLabel(s.boot)}
            </Button>
          )}
          <Button kind={runner ? "plain" : "main"} onClick={() => s.go(runner ? "discover" : "settings", runner ? undefined : "folders")}>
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
      {s.installed.length > 0 && (
        <div className="tiles">
          {tiles.map(([Icon, n, name, go, look]) => (
            <button key={name} type="button" className={look} onClick={go}>
              <Icon size={20} aria-hidden />
              <span>
                <b>{n}</b>
                <small>{name}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      <Sets brief />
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

      {fresh.length > 0 && (
        <section>
          <div className="bar">
            <h2>New this week</h2>
            <Button
              kind="quiet"
              onClick={() => {
                showOnly("fresh");
                s.go("discover");
              }}
            >
              All new mods <ArrowRight size={15} />
            </Button>
          </div>
          <div className="grid">
            {fresh.map((m) => (
              <ModCard key={m.uid} mod={m} />
            ))}
          </div>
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