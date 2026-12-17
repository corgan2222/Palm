import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, Download, ExternalLink, FolderOpen, Package, RefreshCw, Search, Share2, SlidersHorizontal, Trash2, X } from "lucide-react";
import { api, CATEGORIES, day, pickMod, size, VISE, type Installed, type Loose, type ModSets, type Preview } from "../api";
import { Art, Button, Category, Empty, Findings, gameMoved, Get, Head, Modal, Switch, Tabs, useStore, verdictText, VodkaTag } from "../ui";
import { Share } from "./Share";
import { Transfer } from "./Transfer";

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

/** Switch a whole selection of mods at once. `brief` only offers sets that exist. */
export function Sets({ brief }: { brief?: boolean }) {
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
  if (!all || !s.boot.runner || (brief && !all.sets.length && !all.paused)) return null;
  const stop = busy || s.boot.runner.running;
  const free = (name ?? "").trim();
  const save = () => void run("save", free, `${free} saved`).then((ok) => ok && setName(null));
  return (
    <div className="sets" role="group" aria-label="Mod sets">
      <b>Mod sets</b>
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
            {!brief && (
              <button type="button" className="icon" aria-label={`Delete the set ${x.name}`} onClick={() => setDrop(x.name)}>
                <X size={13} />
              </button>
            )}
          </span>
        ))}
      </div>
      {!brief && (
        <Button kind="quiet" disabled={busy} onClick={() => setName("")}>
          Save as a set
        </Button>
      )}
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
            <input data-focus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && free && save()} placeholder="Realistic" />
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

/** A reminder the user writes for themself, such as the key that opens a menu. */
function Note({ uid, name }: { uid: string; name: string }) {
  const s = useStore();
  const { settings } = s.boot;
  const was = settings.notes[uid] ?? "";
  const [text, setText] = useState(was);
  const save = () => {
    const now = text.trim();
    if (now === was) return;
    const { [uid]: _, ...notes } = settings.notes;
    if (now) notes[uid] = now;
    void s.attempt(async () => s.setBoot(await api.saveSettings({ ...settings, notes })), now ? "Note saved" : "Note removed");
  };
  return (
    <label className="field">
      Your note
      <input
        maxLength={200}
        value={text}
        aria-label={`Your note on ${name}`}
        placeholder="For example, the key that opens its menu"
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </label>
  );
}

const isOn = (m: Installed, vise?: { enabled: boolean } | null) => (m.record.info.uid === VISE && vise ? vise.enabled : m.state !== "off");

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
  const on = isOn(mod, vise || null);
  const note = s.boot.settings.notes[r.info.uid];
  return (
    <li className={`mod ${open ? "open" : ""} ${on ? "" : "dim"}`}>
      <div className="line">
        <Art mod={r.info} />
        <div className="who">
          <b>{r.info.name}</b>
          <small>{[r.version, r.info.author || "Added by hand", on && mod.vodka.kind === "none" && "Not tested on Vodka"].filter(Boolean).join(" · ")}</small>
          {note && <small className="mine">{note}</small>}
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
          {gameMoved(mod) && (
            <Button icon={<Check size={15} />} onClick={() => void s.attempt(() => api.stillWorks([r.id]), "Noted").then(s.reload)}>
              It still works
            </Button>
          )}
          <Note uid={r.info.uid} name={r.info.name} />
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
function ByHand({ list }: { list: Loose[] }) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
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
      <p className="soft">Already in your {s.boot.runner?.name ?? "Vodka"} folder. Manage one to check and uninstall it with Palm.</p>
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

const SORTS: Record<string, string> = { attention: "Problems first", name: "Name", changed: "Last changed", type: "Type of mod" };
const VERDICT = { red: 0, yellow: 1, green: 2 };
const typeOf = (m: Installed) => CATEGORIES[m.record.info.category] ?? "Other";
// Kept while the app runs.
const kept = { sort: "attention" };

export function InstalledPage() {
  const s = useStore();
  const [removing, setRemoving] = useState<Installed | null>(null);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copying, setCopying] = useState(false);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(kept.sort);
  const [loose, setLoose] = useState<Loose[]>([]);
  kept.sort = sort;
  useEffect(() => void api.modFiles().then((f) => setLoose(f.filter((x) => !x.owner)), () => setLoose([])), [s.tick]);

  const vise = s.boot.runner?.vise;
  const byName = (a: Installed, b: Installed) => a.record.info.name.localeCompare(b.record.info.name);
  const order: Record<string, (a: Installed, b: Installed) => number> = {
    attention: (a, b) => VERDICT[a.health.verdict] - VERDICT[b.health.verdict],
    name: () => 0,
    changed: (a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt),
    type: (a, b) => typeOf(a).localeCompare(typeOf(b)),
  };
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (m: Installed) =>
    [m.record.info.name, m.record.info.author, typeOf(m), s.boot.settings.notes[m.record.info.uid]].join(" ").toLowerCase();
  const found = s.installed.filter((m) => words.every((w) => text(m).includes(w))).sort((a, b) => order[sort](a, b) || byName(a, b));
  const hand = loose.filter((f) => words.every((w) => f.name.toLowerCase().includes(w)));
  const parts: Record<string, Installed[]> = {
    all: found,
    attention: found.filter((m) => isOn(m, vise) && m.health.verdict !== "green"),
    updates: found.filter((m) => s.updates?.updates[m.record.id]),
    off: found.filter((m) => !isOn(m, vise)),
    hand: [],
  };
  const view = s.views.installed && s.views.installed in parts ? s.views.installed : "all";
  const list = parts[view];
  const groups = sort === "type" ? [...new Set(list.map(typeOf))].map((t) => [t, list.filter((m) => typeOf(m) === t)] as const) : [["", list] as const];
  const waiting = s.installed.filter((m) => s.updates?.updates[m.record.id] && !s.jobs[m.record.info.uid]);
  const none: Record<string, [string, string]> = {
    attention: ["Nothing needs a look", "Palm found no problem with the mods that are on."],
    updates: ["No updates waiting", "Press Check for updates to ask again."],
    off: ["No mods are off", "Mods you switch off show up here."],
    hand: ["No loose files", "Mods you put in Vodka's folders yourself show up here."],
  };
  const fromFile = async () => {
    const p = await pickMod();
    if (p) s.install({ key: p, name: base(p), from: { file: p } });
  };
  return (
    <>
      <Head
        title="Your mods"
        text={
          s.boot.runner?.running
            ? `${s.boot.runner.name} is running. Close the game to change your mods.`
            : s.boot.targets.length > 1 && s.boot.runner
              ? `Mods in ${s.boot.runner.name}. Switch runner at the bottom left.`
              : undefined
        }
      >
        {Object.keys(s.jobs).some((k) => k.includes(":\\")) && <small>Installing your file</small>}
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
        <Button
          icon={<RefreshCw size={16} />}
          busy={busy}
          disabled={!s.installed.length}
          onClick={async () => {
            setBusy(true);
            await s.checkUpdates();
            setBusy(false);
          }}
        >
          Check for updates
        </Button>
        <Button icon={<Package size={16} />} onClick={() => void fromFile()}>
          Install from file
        </Button>
        <Button icon={<Share2 size={16} />} onClick={() => setSharing(true)}>
          Share list
        </Button>
        {s.boot.targets.length > 1 && (
          <Button icon={<Copy size={16} />} onClick={() => setCopying(true)}>
            {s.boot.targets.length > 2 ? "Copy to another runner" : `Copy to ${s.boot.targets[1].name}`}
          </Button>
        )}
      </Head>
      <Tabs
        label="Show"
        value={view}
        onChange={(v) => s.setView("installed", v)}
        items={[
          ["all", "All mods", parts.all.length],
          ["attention", "Needs a look", parts.attention.length],
          ["updates", "Updates", parts.updates.length],
          ["off", "Turned off", parts.off.length],
          ["hand", "Added by hand", hand.length],
        ]}
      />
      {(view === "all" || view === "off") && <Sets />}
      {(s.installed.length > 0 || loose.length > 0) && (
        <div className="tools slim">
          <label className="search">
            <Search size={17} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your mods and notes" aria-label="Search installed mods" />
            {q && (
              <button type="button" className="icon" aria-label="Clear search" onClick={() => setQ("")}>
                <X size={16} />
              </button>
            )}
          </label>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
            {Object.entries(SORTS).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      {groups.map(([title, mods]) => (
        <section key={title} hidden={!mods.length}>
          {title && <h2>{title}</h2>}
          <ul className="mods">
            {mods.map((m) => (
              <Row key={m.record.id} mod={m} onRemove={() => setRemoving(m)} />
            ))}
          </ul>
        </section>
      ))}
      {(view === "all" || view === "hand") && <ByHand list={hand} />}
      {!list.length &&
        !(hand.length && (view === "all" || view === "hand")) &&
        (q ? (
          <Empty title="No mods match" text="Try fewer words or another tab.">
            <Button onClick={() => setQ("")}>Clear search</Button>
          </Empty>
        ) : view !== "all" ? (
          <Empty title={none[view][0]} text={none[view][1]} />
        ) : (
          <Empty title="Nothing installed yet" text="Mods you install appear here, where you can switch them off or remove them. You can also drop a mod file on this window.">
            <Button kind="main" onClick={() => s.go("discover")}>
              Discover mods
            </Button>
          </Empty>
        ))}
      {removing && <Remove mod={removing} onClose={() => setRemoving(null)} />}
      {sharing && <Share onClose={() => setSharing(false)} />}
      {copying && <Transfer onClose={() => setCopying(false)} />}
    </>
  );
}