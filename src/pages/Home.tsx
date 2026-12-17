import { useEffect, useState } from "react";
import { ArrowRight, Compass, Cpu, Download, Layers, Play } from "lucide-react";
import { ago, api, type Crash } from "../api";
import { Art, Button, Empty, gameMoved, Get, Ghosts, isNew, ModCard, playLabel, useStore } from "../ui";
import logo from "../logo.svg";
import { byFeatured, showOnly } from "./Discover";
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
  const recent = [...s.installed].sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt)).slice(0, 4);
  const updates = s.installed.filter((i) => s.updates?.updates[i.record.id]);
  const trouble = s.installed.filter((i) => i.state !== "off" && i.health.verdict === "red");
  const other = (s.catalogue?.mods ?? []).filter((m) => !s.installed.some((i) => i.record.info.uid === m.uid));
  const featured = other.filter((m) => m.image).sort(byFeatured).slice(0, 3);
  const fresh = other
    .filter((m) => isNew(m) && !featured.includes(m))
    .sort((a, b) => Number(!!b.image) - Number(!!a.image) || b.listed!.localeCompare(a.listed!))
    .slice(0, 4);
  const moved = s.installed.filter(gameMoved);
  const careful = s.installed.filter((i) => i.state !== "off" && i.health.verdict !== "green").length;
  const saved = s.boot.settings.favourites.length;
  const working = s.items.filter((i) => i.state === "active" || i.state === "queued").length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const quick: [icon: typeof Compass, name: string, text: string, go: () => void, badge?: number][] = [
    [Compass, "Discover", [s.catalogue ? plural(s.catalogue.mods.length, "mod", "mods") : "Browse mods", saved && `${saved} saved`].filter(Boolean).join(" · "), () => s.go("discover")],
    [
      Layers,
      "Your mods",
      s.installed.length ? [`${on} of ${s.installed.length} on`, careful && `${careful} to check`].filter(Boolean).join(" · ") : "None yet",
      () => s.go("installed", careful ? "attention" : "all"),
      updates.length,
    ],
    [Download, "Downloads", working ? `${working} in progress` : "Nothing running", () => s.go("downloads")],
    [Cpu, "Runners", runner ? `${runner.name}${runner.version ? ` ${runner.version}` : ""}` : "Not set up", () => s.go("runners")],
  ];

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
            <img src={logo} alt="" width={22} height={22} />
            {runner ? `Managing ${runner.name}` : "Palm Mod Manager"}
          </span>
          <h1>{!s.installed.length ? "Welcome to Palm" : `${plural(on, "mod", "mods")} ready`}</h1>
          <p>
            {!runner
              ? "Set up Vodka or Shadder to start installing mods."
              : runner.running
                ? `${runner.name} is running. Close the game to change your mods.`
                : s.installed.length
                  ? `${runner.name} loads them the next time you start the game.`
                  : "Pick a mod and press Install. Palm does the rest."}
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

      <div className="quick" role="group" aria-label="Quick access">
        {quick.map(([Icon, name, text, go, badge]) => (
          <button key={name} type="button" className="glass" onClick={go}>
            <Icon size={20} aria-hidden />
            <span>
              <b>{name}</b>
              <small>{text}</small>
            </span>
            {!!badge && <i aria-label={`${badge} ${badge === 1 ? "update" : "updates"} ready`}>{badge}</i>}
          </button>
        ))}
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

      <section>
        <div className="bar">
          <h2>Featured</h2>
          <Button kind="quiet" onClick={() => s.go("discover")}>
            Browse all <ArrowRight size={15} />
          </Button>
        </div>
        {featured.length ? (
          <div className="showcase">
            {featured.map((m) => (
              <ModCard key={m.uid} mod={m} />
            ))}
          </div>
        ) : s.loading || !s.catalogue ? (
          <Ghosts n={3} />
        ) : (
          <Empty title="Nothing to show" text="The mod sources could not be read. Check your connection, then refresh Discover." />
        )}
      </section>

      {recent.length > 0 && (
        <section>
          <div className="bar">
            <h2>Recently installed</h2>
            <Button kind="quiet" onClick={() => s.go("installed")}>
              Your mods <ArrowRight size={15} />
            </Button>
          </div>
          <ul className="recent">
            {recent.map((i) => (
              <li key={i.record.id} className="glass">
                <button type="button" onClick={() => (i.record.info.repo ? s.openMod(i.record.info.uid) : s.go("installed"))}>
                  <Art mod={i.record.info} />
                  <span>
                    <b title={i.record.info.name}>{i.record.info.name}</b>
                    <small>
                      {i.record.version && <span className="num">v{i.record.version.replace(/^v/, "")} · </span>}
                      {ago(i.record.updatedAt)}
                    </small>
                  </span>
                </button>
                {(s.updates?.updates[i.record.id] || s.jobs[i.record.info.uid]) && <Get mod={i.record.info} />}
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
    </div>
  );
}