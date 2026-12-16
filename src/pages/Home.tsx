import { ArrowRight, FolderOpen } from "lucide-react";
import { api } from "../api";
import { Button, Empty, ModCard, useStore, verdictText } from "../ui";

export function Home() {
  const s = useStore();
  const { runner, runnerError, gameBuild, gameError, notice, settings } = s.boot;
  const troubled = s.installed.filter((i) => i.health.verdict !== "green");
  const updates = s.installed.filter((i) => s.updates?.updates[i.record.id]);
  const fresh = (s.catalogue?.mods ?? [])
    .filter((m) => ["works", "early", "author"].includes(m.vodka.kind))
    .sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? ""))
    .slice(0, 6);
  const on = s.installed.filter((i) => i.state === "on" || i.state === "fixed").length;

  const version = (v: string | null) => (v ? `Version ${v}` : "Version unknown");
  const rows: [string, "ok" | "warn" | "bad", string][] = [
    [
      "Vodka",
      runner ? (runner.running ? "warn" : "ok") : "bad",
      runner ? version(runner.version) + (runner.running ? ", running now" : "") : (runnerError ?? "Folder not set"),
    ],
    [
      "Game",
      gameBuild ? "ok" : "warn",
      gameBuild ? `Build ${gameBuild}` : (gameError ?? (settings.gameDir ? "Version unknown" : "Folder not set")),
    ],
    [
      "VISE",
      runner?.vise?.enabled ? "ok" : "warn",
      runner?.vise
        ? `${version(runner.vise.version)}, ${runner.vise.enabled ? "on" : "off"}`
        : "Not installed. Script and plugin mods need it.",
    ],
  ];

  return (
    <>
      <div className="banner">
        <div className="sun" aria-hidden />
        <h1>{s.installed.length ? `${on} of ${s.installed.length} mods on` : "Ready when you are"}</h1>
        <p>
          {s.installed.length
            ? "Vodka loads these the next time you start it."
            : "Find a mod, see what it clashes with, then install it."}
        </p>
        <div className="row">
          <Button kind="main" onClick={() => s.go("discover")}>
            Discover mods
          </Button>
          {runner && (
            <Button icon={<FolderOpen size={16} />} onClick={() => void s.attempt(() => api.reveal(runner.dir))}>
              Open Vodka folder
            </Button>
          )}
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

      <div className="two">
        <section className="panel">
          <h2>Your setup</h2>
          <dl className="setup-rows">
            {rows.map(([name, state, text]) => (
              <div key={name}>
                <dt>
                  <span className={`dot ${state}`} />
                  {name}
                </dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <div className="row">
            <Button kind="quiet" onClick={() => s.go("vodka")}>
              Manage Vodka
            </Button>
            <Button kind="quiet" onClick={() => s.go("settings")}>
              Change folders
            </Button>
          </div>
        </section>
        <section className="panel">
          <h2>Needs a look</h2>
          {!troubled.length && !updates.length ? (
            <p className="soft">Nothing right now. Palm checks your installed mods each time you open it.</p>
          ) : (
            <ul className="plain">
              {updates.map((i) => (
                <li key={`u${i.record.id}`}>
                  <button type="button" onClick={() => s.openMod(i.record.info.uid)}>
                    <span className="dot ok" />
                    <b>{i.record.info.name}</b> {s.updates!.updates[i.record.id].tag} is out
                  </button>
                </li>
              ))}
              {troubled.map((i) => (
                <li key={i.record.id}>
                  <button type="button" onClick={() => s.go("compat")}>
                    <span className={`dot ${i.health.verdict === "red" ? "bad" : "warn"}`} />
                    <b>{i.record.info.name}</b>: {i.health.findings[0]?.title ?? verdictText(i.health)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <div className="bar">
          <h2>Recently updated, with a Vodka report</h2>
          <Button kind="quiet" onClick={() => s.go("discover")}>
            See all <ArrowRight size={15} />
          </Button>
        </div>
        {fresh.length ? (
          <div className="grid">
            {fresh.map((m) => (
              <ModCard key={m.uid} mod={m} />
            ))}
          </div>
        ) : s.loading ? (
          <div className="grid">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="card ghost" />
            ))}
          </div>
        ) : (
          <Empty title="No mods to show" text="The mod sources could not be read. Check your connection, then refresh Discover." />
        )}
      </section>
    </>
  );
}
