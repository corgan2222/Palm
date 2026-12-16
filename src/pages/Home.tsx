import { ArrowRight } from "lucide-react";
import { ago, api } from "../api";
import { Art, Button, Empty, Get, Ghosts, ModCard, useStore } from "../ui";
import { byFeatured } from "./Discover";

export function Home() {
  const s = useStore();
  const { runner, notice } = s.boot;
  const on = s.installed.filter((i) => i.state === "on" || i.state === "fixed").length;
  const recent = [...s.installed].sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt)).slice(0, 4);
  const updates = s.installed.filter((i) => s.updates?.updates[i.record.id]);
  const trouble = s.installed.filter((i) => i.health.verdict === "red");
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
        <Button kind="main" onClick={() => s.go(runner ? "discover" : "settings")}>
          {runner ? "Discover mods" : "Set folder"}
        </Button>
      </div>

      {notice && (
        <div className="note">
          <p>{notice}</p>
          <Button kind="quiet" onClick={() => void api.dismissNotice().then(s.reload)}>
            Dismiss
          </Button>
        </div>
      )}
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