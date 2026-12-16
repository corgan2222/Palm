import { useEffect, useState } from "react";
import { ChevronDown, Download, ExternalLink, FolderOpen, Package, RefreshCw, SlidersHorizontal, Trash2, X } from "lucide-react";
import { api, day, pickMod, size, VISE, type Installed, type Loose, type ModSets, type Preview } from "../api";
import { Art, Button, Category, Empty, Findings, Get, Head, Modal, Switch, useStore, verdictText, VodkaTag } from "../ui";

const STATE = { on: "On", off: "Off", partly: "Partly on", fixed: "Always on", damaged: "Files missing" };
const NEEDS: Record<string, string> = { vise: "VISE", vicehook: "ViceHook", "scripthook-vi": "ScriptHook VI" };
const base = (p: string) => p.replace(/^.*[\\/]/, "");
const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
function Remove({ mod, onClose }: { mod: Installed; onClose: () => void }) {
  const s = useStore();
  const [p, setP] = useState<Preview | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { id, info } = mod.record;
  useEffect(() => void api.uninstallPreview(id).then(setP, (e) => setError(String(e))), [id]);

  const go = async () => {
    setBusy(true);
    try {
      const kept = await api.uninstall(id, all);
      s.toast(kept.length ? `Uninstalled. ${files(kept.length)} changed since the install stayed in place.` : "Uninstalled");
      onClose();
      await s.reload();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Uninstall ${info.name}?`}
      onClose={onClose}
      locked={busy}
      foot={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="danger" busy={busy} disabled={!p} onClick={go}>
            Uninstall
          </Button>
        </>
      }
    >
      {error && (
        <p className="bad-text" role="alert">
          {error}
        </p>
      )}
      {p && (
        <>
          {p.dependents.length > 0 && (
            <p className="bad-text">These mods need it and will stop working: {p.dependents.join(", ")}</p>
          )}
          <p>
            {files(p.remove.length)} will be removed
            {p.restore.length ? `, and the originals of ${files(p.restore.length)} put back` : ""}. Palm keeps a backup, so you can
            undo this in Settings.
          </p>
          {p.kept.length > 0 && <p className="soft">{files(p.kept.length)} in your game folder changed since, probably through a game update, so Palm leaves them as they are.</p>}
      {p.missing.length > 0 && <p className="soft">Already gone: {files(p.missing.length)}.</p>}
          {p.changed.length > 0 && (
            <>
              <p>Changed since install, by you or by the mod:</p>
              <ul className="paths">
                {p.changed.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <label className="check">
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Remove these too
              </label>
            </>
          )}
        </>
      )}
    </Modal>
  );
}

/** Edit the text files a mod keeps its options in. */
function Options({ id, name, paths, onClose }: { id: string; name: string; paths: string[]; onClose: () => void }) {
  const s = useStore();
  const [path, setPath] = useState(paths[0]);
  const [was, setWas] = useState<string | null>(null);
  const [now, setNow] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setWas(null);
    setError("");
    api.readOptions(id, path).then(
      (t) => {
        setWas(t);
        // A text box has no carriage returns; they are put back on saving.
        setNow(t.replace(/\r\n/g, "\n"));
      },
      (e) => setError(String(e)),
    );
  }, [id, path]);
  const changed = was !== null && now !== was.replace(/\r\n/g, "\n");
  const save = async () => {
    setBusy(true);
    try {
      await api.writeOptions(id, path, was!, was!.includes("\r\n") ? now.replace(/\n/g, "\r\n") : now);
      s.toast(`${base(path)} saved`);
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      wide
      title={`${name} settings`}
      onClose={onClose}
      locked={busy}
      foot={
        <>
          <Button onClick={onClose} disabled={busy}>
            {changed ? "Discard changes" : "Close"}
          </Button>
          <Button kind="main" busy={busy} disabled={!changed} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      {paths.length > 1 && (
        <select value={path} disabled={changed} onChange={(e) => setPath(e.target.value)} aria-label="File">
          {paths.map((p) => (
            <option key={p} value={p}>
              {base(p)}
            </option>
          ))}
        </select>
      )}
      {error && (
        <p className="bad-text" role="alert">
          {error}
        </p>
      )}
      {was !== null && (
        <textarea className="edit" spellCheck={false} aria-label={base(path)} value={now} onChange={(e) => setNow(e.target.value)} />
      )}
      <p className="soft">Most mods read this when the game starts. What each line does is up to the mod's author.</p>
    </Modal>
  );
}

/** Switch a whole selection of mods at once. */
function Sets() {
  const s = useStore();
  const [all, setAll] = useState<ModSets | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [drop, setDrop] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.modSets().then(setAll, () => setAll(null)), [s.tick]);
  const run = async (action: Parameters<typeof api.setAction>[0], n = "", done?: string) => {
    setBusy(true);
    const ok = await s.attempt(() => api.setAction(action, n), done);
    await s.reload();
    setBusy(false);
    return ok;
  };
  if (!all || !s.boot.runner) return null;
  const stop = busy || s.boot.runner.running;
  const free = (name ?? "").trim();
  const save = () => void run("save", free, `${free} saved`).then((ok) => ok && setName(null));
  return (
    <div className="sets" role="group" aria-label="Mod sets">
      <Button
        kind={all.paused ? "main" : "plain"}
        disabled={stop}
        onClick={() => void (all.paused ? run("back", "", "Your mods are back on") : run("off", "", "All mods are off. Turn them back on here."))}
      >
        {all.paused ? "Turn mods back on" : "Turn all mods off"}
      </Button>
      <div className="chips">
        {all.sets.map((x) => (
          <span key={x.name} className="chip">
            <button type="button" aria-pressed={x.active} disabled={stop} title={`Turn on only the mods in ${x.name}`} onClick={() => void run("use", x.name, `${x.name} is on`)}>
              {x.name}
            </button>
            <button type="button" className="icon" aria-label={`Delete the set ${x.name}`} onClick={() => setDrop(x.name)}>
              <X size={13} />
            </button>
          </span>
        ))}
      </div>
      <Button kind="quiet" disabled={busy} onClick={() => setName("")}>
        Save as a set
      </Button>
      {name !== null && (
        <Modal
          title="Save as a set"
          onClose={() => setName(null)}
          foot={
            <Button kind="main" busy={busy} disabled={!free} onClick={save}>
              {all.sets.some((x) => x.name === free) ? "Replace set" : "Save set"}
            </Button>
          }
        >
          <label className="field">
            Name
            <input autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && free && save()} placeholder="Realistic" />
          </label>
          <p className="soft">Palm remembers which mods are on now. Choosing the set later turns exactly those on and every other mod off, including mods you add after today.</p>
        </Modal>
      )}
      {drop && (
        <Modal
          title={`Delete the set ${drop}?`}
          onClose={() => setDrop("")}
          foot={
            <>
              <Button onClick={() => setDrop("")}>Cancel</Button>
              <Button kind="danger" busy={busy} onClick={() => void run("delete", drop).then(() => setDrop(""))}>
                Delete set
              </Button>
            </>
          }
        >
          <p>Your mods stay installed and stay as they are.</p>
        </Modal>
      )}
    </div>
  );
}

function Row({ mod, onRemove }: { mod: Installed; onRemove: () => void }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const { record: r, state, health } = mod;
  useEffect(() => {
    if (open) void api.optionFiles(r.id).then(setOptions, () => setOptions([]));
  }, [open, r.id, s.tick]);
  const running = s.boot.runner?.running;
  const vise = r.info.uid === VISE && s.boot.runner?.vise;
  const on = vise ? vise.enabled : state !== "off";
  return (
    <li className={`mod ${open ? "open" : ""} ${on ? "" : "dim"}`}>
      <div className="line">
        <Art mod={r.info} />
        <div className="who">
          <b>{r.info.name}</b>
          <small>{[r.version, r.info.author].filter(Boolean).join(" · ") || "Added by hand"}</small>
        </div>
        {on && health.verdict !== "green" && (
          <button type="button" className={`health ${health.verdict}`} onClick={() => setOpen(true)}>
            <span className={`dot ${health.verdict === "red" ? "bad" : "warn"}`} />
            {verdictText(health)}
          </button>
        )}
        {(s.updates?.updates[r.id] || s.jobs[r.info.uid]) && <Get mod={r.info} />}
        {!vise && (state === "fixed" || state === "damaged" || state === "partly") && <small>{STATE[state]}</small>}
        {(vise || (state !== "fixed" && state !== "damaged")) && (
          <Switch
            on={on}
            disabled={busy || running}
            label={`${on ? "Turn off" : "Turn on"} ${r.info.name}`}
            onChange={async (v) => {
              setBusy(true);
              await s.attempt(() => (vise ? api.toggleVise(v) : api.setEnabled(r.id, v)));
              await s.reload();
              setBusy(false);
            }}
          />
        )}
        <button type="button" className="icon" aria-expanded={open} aria-label={`Details of ${r.info.name}`} onClick={() => setOpen(!open)}>
          <ChevronDown size={18} />
        </button>
      </div>
      {open && (
        <div className="more">
          <div className="row">
            <Category id={r.info.category} />
            <VodkaTag word={mod.vodka} />
            <small>Installed {day(r.installedAt)}</small>
          </div>
          {r.adopted && (
            <p className="soft">This was already in your mods folder. Palm tracks this one file, but not any extra files the mod may use.</p>
          )}
          {r.needs.length > 0 && <p className="soft">Needs {r.needs.map((n) => NEEDS[n] ?? n).join(", ")}</p>}
          <Findings list={health.findings.filter((f) => f.level === "block" || f.level === "warn")} />
          <details>
            <summary>
              {files(r.files.length)}
              {r.files.some((f) => f.game) && ", some in your game folder. They stay replaced until you uninstall this mod"}
            </summary>
            <ul className="paths">
              {r.files.map((f) => (
                <li key={f.path}>
                  {f.path}
                  {f.backup ? " (original kept)" : ""}
                </li>
              ))}
            </ul>
          </details>
          <div className="row">
            {options.length > 0 && (
              <Button icon={<SlidersHorizontal size={15} />} onClick={() => setEditing(true)}>
                Mod settings
              </Button>
            )}
            {r.info.repo && <Button onClick={() => s.openMod(r.info.uid)}>Details</Button>}
            {r.info.page && (
              <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(r.info.page))}>
                Original page
              </Button>
            )}
            {r.files[0] && (
              <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(r.files[0].path.replace(/[\\/][^\\/]+$/, "")))}>
                Open folder
              </Button>
            )}
            <Button kind="danger" icon={<Trash2 size={15} />} onClick={onRemove} disabled={running}>
              Uninstall
            </Button>
          </div>
        </div>
      )}
      {editing && <Options id={r.id} name={r.info.name} paths={options} onClose={() => setEditing(false)} />}
    </li>
  );
}

/** Mods in Vodka's folders that Palm did not put there. */
function ByHand() {
  const s = useStore();
  const [list, setList] = useState<Loose[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.modFiles().then((f) => setList(f.filter((x) => !x.owner)), () => setList([])), [s.tick]);
  const run = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    await s.attempt(f, done);
    await s.reload();
    setBusy(false);
  };
  if (!list.length) return null;
  const stop = busy || s.boot.runner?.running;
  return (
    <section>
      <h2>Added by hand</h2>
      <p className="soft">Already in your Vodka folder. Manage one to check and uninstall it with Palm.</p>
      <ul className="mods tight">
        {list.map((f) => (
          <li key={f.path} className={`mod ${f.enabled ? "" : "dim"}`}>
            <div className="line">
              <div className="who">
                <b className="path">{f.name}</b>
                <small>
                  {size(f.size)}
                  {f.shadowed ? ". Skipped, because another file has the same name" : ""}
                </small>
              </div>
              <Button kind="quiet" disabled={stop} onClick={() => void run(() => api.adopt(f.path), "Palm now manages it")}>
                Manage
              </Button>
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
}

export function InstalledPage() {
  const s = useStore();
  const [removing, setRemoving] = useState<Installed | null>(null);
  const [busy, setBusy] = useState(false);
  const order = { red: 0, yellow: 1, green: 2 };
  const list = [...s.installed].sort(
    (a, b) => order[a.health.verdict] - order[b.health.verdict] || a.record.info.name.localeCompare(b.record.info.name),
  );
  const waiting = list.filter((m) => s.updates?.updates[m.record.id] && !s.jobs[m.record.info.uid]);
  const fromFile = async () => {
    const p = await pickMod();
    if (p) s.install({ key: p, name: p.replace(/^.*[\\/]/, ""), from: { file: p } });
  };
  return (
    <>
      <Head title="Installed" text={s.boot.runner?.running ? "Vodka is running. Close the game to change your mods." : undefined}>
        {Object.keys(s.jobs).some((k) => /[\\/].*\.\w+$/.test(k) && k.includes(":\\")) && <small>Installing your file</small>}
        {waiting.length > 1 && (
          <Button
            kind="main"
            icon={<Download size={16} />}
            disabled={s.boot.runner?.running}
            onClick={() => waiting.forEach((m) => s.install({ key: m.record.info.uid, name: m.record.info.name }))}
          >
            Update all ({waiting.length})
          </Button>
        )}
        <Button icon={<Package size={16} />} onClick={() => void fromFile()}>
          Install from file
        </Button>
        <Button
          icon={<RefreshCw size={16} />}
          busy={busy}
          disabled={!list.length}
          onClick={async () => {
            setBusy(true);
            await s.checkUpdates();
            setBusy(false);
          }}
        >
          Check for updates
        </Button>
      </Head>
      <Sets />
      {list.length ? (
        <ul className="mods">
          {list.map((m) => (
            <Row key={m.record.id} mod={m} onRemove={() => setRemoving(m)} />
          ))}
        </ul>
      ) : (
        <Empty title="Nothing installed yet" text="Mods you install appear here, where you can switch them off or remove them.">
          <Button kind="main" onClick={() => s.go("discover")}>
            Discover mods
          </Button>
        </Empty>
      )}
      <ByHand />
      {removing && <Remove mod={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}