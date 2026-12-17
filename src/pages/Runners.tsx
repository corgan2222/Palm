import { useState } from "react";
import { Copy, FolderOpen, Search } from "lucide-react";
import { api, pickRunner, type RunnerTarget } from "../api";
import { Button, Head, useStore } from "../ui";
import { Transfer } from "./Transfer";

/** The runners Palm supports here for now, and how to recognise each one's exe. */
const KINDS: [name: string, file: RegExp, hint: string][] = [
  ["Vodka", /[\\/]vodka[^\\/]*\.exe$/i, "Choose vodka.exe itself, not its launcher."],
  ["Shadder", /[\\/]shadder[^\\/]*engine[^\\/]*\.exe$/i, "Choose engine\\shadder-v10-engine.exe inside the Shadder folder, not Shadder.exe."],
];

function Folder({ name, path }: { name: string; path: string | null }) {
  const s = useStore();
  return (
    <div className="set">
      <div>
        <b>{name}</b>
        <small className="path">{path ?? "Not found yet"}</small>
      </div>
      {path && (
        <div className="row">
          <Button kind="quiet" icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(path))}>
            Open
          </Button>
        </div>
      )}
    </div>
  );
}

function Card({ kind, file, hint, t, onCopy }: { kind: string; file: RegExp; hint: string; t?: RunnerTarget; onCopy: () => void }) {
  const s = useStore();
  const [busy, setBusy] = useState("");
  const busyAny = !!busy || !!s.boot.runner?.running;
  const add = async (exe: string | null) => {
    if (!exe) return;
    if (!file.test(exe)) return s.toast(hint, true);
    await s.attempt(async () => s.setBoot(await api.addTarget(exe)), `${kind} set up`);
    await s.reload();
  };
  const find = async () => {
    setBusy("find");
    try {
      const f = await api.findFolders();
      const hit = f.runners.find((r) => file.test(r.path));
      if (hit) await add(hit.path);
      else s.toast(`Palm found no ${kind} on this PC. Choose its exe yourself.`, true);
    } catch (e) {
      s.toast(String(e), true);
    }
    setBusy("");
  };
  const use = async () => {
    setBusy("use");
    await s.useRunner(t!.exe);
    s.toast(`Palm now installs to ${kind}`);
    setBusy("");
  };
  return (
    <section className={`panel runner ${t?.current ? "current" : ""}`}>
      <header className="row">
        <span className={`dot ${!t ? "" : t.error ? "bad" : t.running ? "warn" : "ok"}`} />
        <h2>{kind}</h2>
        <small className="soft">
          {!t
            ? "Not set up"
            : [t.current ? "In use" : "Ready to switch to", t.version, t.running && "Running", `${t.mods} ${t.mods === 1 ? "mod" : "mods"}`]
                .filter(Boolean)
                .join(" · ")}
        </small>
      </header>
      {t ? (
        <>
          {t.error && <p className="bad-text">{t.error}</p>}
          <Folder name="Program" path={t.exe} />
          <Folder name="Runner folder" path={t.dir} />
          <Folder name="Mods folder" path={t.modsDir} />
          <Folder name="Saves" path={t.saves} />
          <div className="row">
            {!t.current && (
              <Button kind="main" busy={busy === "use"} disabled={busyAny || !!t.error} onClick={() => void use()}>
                Use {kind}
              </Button>
            )}
            {s.boot.targets.length > 1 && (
              <Button icon={<Copy size={15} />} disabled={busyAny} onClick={onCopy}>
                {t.current ? `Copy mods to ${s.boot.targets.find((o) => !o.current)?.name ?? "the other"}` : `Copy mods to ${kind}`}
              </Button>
            )}
            <Button disabled={busyAny} onClick={() => void pickRunner().then(add)}>
              Change
            </Button>
            {!t.current && (
              <Button kind="quiet" disabled={busyAny} onClick={() => void s.attempt(async () => s.setBoot(await api.forgetTarget(t.exe)), `${kind} removed from the list. Its files and mods stay.`)}>
                Remove from list
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="row">
          <p className="soft">{hint}</p>
          <Button icon={<Search size={15} />} busy={busy === "find"} disabled={busyAny} onClick={() => void find()}>
            Find it
          </Button>
          <Button disabled={busyAny} onClick={() => void pickRunner().then(add)}>
            Choose the exe
          </Button>
        </div>
      )}
    </section>
  );
}

/** Switch between Vodka and Shadder, and see and open their folders. */
export function Runners() {
  const s = useStore();
  const [copying, setCopying] = useState(false);
  return (
    <>
      <Head
        title="Runners"
        text={
          s.boot.runner?.running
            ? `${s.boot.runner.name} is running. Close the game to switch.`
            : "Palm installs mods to the runner in use. Each one keeps its own mods, so switching changes nothing on disk."
        }
      />
      {KINDS.map(([kind, file, hint]) => (
        <Card key={kind} kind={kind} file={file} hint={hint} t={s.boot.targets.find((t) => t.name === kind)} onCopy={() => setCopying(true)} />
      ))}
      {copying && <Transfer onClose={() => setCopying(false)} />}
    </>
  );
}
