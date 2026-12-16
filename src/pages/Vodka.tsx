import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { api, size, VISE, type Loose, type Slot } from "../api";
import { Button, Empty, Head, Switch, useStore } from "../ui";

const GROUPS: [Slot, string, string][] = [
  ["native", "Native mods", "Loaded by Vodka itself from its mods folder."],
  ["plugin", "VISE plugins", "Loaded by VISE."],
  ["script", "VISE scripts", "Luau scripts run by VISE."],
];

export function VodkaPage() {
  const s = useStore();
  const r = s.boot.runner;
  const [files, setFiles] = useState<Loose[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.modFiles().then(setFiles, () => setFiles([])), [s.tick]);
  const run = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    await s.attempt(f, done);
    await s.reload();
    setBusy(false);
  };

  if (!r)
    return (
      <>
        <Head title="Vodka" />
        <Empty title="Vodka is not set up" text={s.boot.runnerError ?? "Choose your vodka.exe so Palm knows where to install mods."}>
          <Button kind="main" onClick={() => s.go("settings")}>
            Choose folder
          </Button>
        </Empty>
      </>
    );
  const stop = busy || r.running;
  return (
    <>
      <Head
        title="Vodka"
        text={r.running ? "Running now. Close the game to change mods." : "Your runner, its loaders and every mod file it can load."}
      >
        <Button icon={<FolderOpen size={16} />} onClick={() => void s.attempt(() => api.reveal(r.dir))}>
          Open folder
        </Button>
        <Button kind="main" onClick={() => s.go("discover", { filter: "works" })}>
          Mods confirmed on Vodka
        </Button>
      </Head>
      <div className="two">
        <section className="panel">
          <h2>
            {r.isVodka ? "Vodka" : "Runner"} {r.version}
          </h2>
          <dl className="facts">
            <dt>Program</dt>
            <dd className="path">{r.exe}</dd>
            <dt>New mods go to</dt>
            <dd className="path">{r.nativeDir}</dd>
            <dt>Native mods</dt>
            <dd>{r.nativeDisabled ?? "On"}</dd>
          </dl>
          {!r.version && <p className="soft">This copy of Vodka does not state its version.</p>}
          {r.warnings.map((w) => (
            <p key={w} className="bad-text">
              {w}
            </p>
          ))}
        </section>
        <section className="panel">
          <div className="bar">
            <h2>VISE {r.vise?.version}</h2>
            {r.vise && (
              <Switch
                on={r.vise.enabled}
                disabled={stop}
                label={r.vise.enabled ? "Turn VISE off" : "Turn VISE on"}
                onChange={(on) => void run(() => api.toggleVise(on))}
              />
            )}
          </div>
          <p>
            {r.vise
              ? "Loads plugins and Luau scripts, and gives ViceHook mods what they need."
              : "Not installed. Many mods need it to load plugins and scripts."}
          </p>
          {r.vise && !r.vise.version && (
            <p className="soft">This VISE has no version file, so Palm cannot tell how old it is.</p>
          )}
          <Button onClick={() => s.openMod(VISE)}>{r.vise ? "Versions and updates" : "Get VISE"}</Button>
        </section>
      </div>
      <p className="soft">These switches use the same file names as Vodka's own Mods page, so both always agree.</p>
      {GROUPS.map(([slot, name, text]) => {
        const list = files.filter((f) => f.slot === slot);
        return (
          <section key={slot}>
            <h2>
              {name} <small>{list.length}</small>
            </h2>
            <p className="soft">{text}</p>
            <ul className="mods tight">
              {list.map((f) => (
                <li key={f.path} className="mod">
                  <div className="line">
                    <div className="who">
                      <b className="path">{f.name}</b>
                      <small>
                        {[
                          size(f.size),
                          f.owner ? `Part of ${f.owner}` : "Added outside Palm",
                          f.shadowed ? "Skipped, because another file has the same name" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    {!f.owner && (
                      <Button
                        kind="quiet"
                        disabled={stop}
                        title="Show it in Installed mods, where Palm can uninstall it"
                        onClick={() => void run(() => api.adopt(f.path), "Added to Installed mods")}
                      >
                        Track in Palm
                      </Button>
                    )}
                    <Switch
                      on={f.enabled}
                      disabled={stop}
                      label={`${f.enabled ? "Turn off" : "Turn on"} ${f.name}`}
                      onChange={(on) => void run(() => api.toggleFile(f.path, on))}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
