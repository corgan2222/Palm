import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink, FolderOpen, Package, RefreshCw, Trash2 } from "lucide-react";
import { api, CATEGORIES, day, pickMod, SOURCES, VISE, type Installed, type Preview } from "../api";
import { Art, Button, Empty, Findings, Head, Modal, ReportView, Switch, useStore, verdictText, VodkaTag } from "../ui";

const STATE = { on: "On", off: "Off", partly: "Partly on", fixed: "Vodka page", damaged: "Files missing" };
const NEEDS: Record<string, string> = { vise: "VISE", vicehook: "ViceHook", "scripthook-vi": "ScriptHook VI" };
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
      s.toast(kept.length ? `Uninstalled. ${files(kept.length)} you or the mod changed stayed in place.` : "Uninstalled");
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

function Row({ mod, onRemove }: { mod: Installed; onRemove: () => void }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { record: r, state, health } = mod;
  const update = s.updates?.updates[r.id];
  const running = s.boot.runner?.running;
  return (
    <li className={`mod ${open ? "open" : ""}`}>
      <div className="line">
        <Art mod={r.info} />
        <div className="who">
          <b>{r.info.name}</b>
          <small>
            {[r.version ?? "version unknown", r.info.author, SOURCES[r.info.source] ?? r.info.source].filter(Boolean).join(" · ")}
          </small>
        </div>
        {update && (
          <Button kind="main" onClick={() => s.openMod(r.info.uid)}>
            Update to {update.tag}
          </Button>
        )}
        <span className={`health ${health.verdict}`}>{verdictText(health)}</span>
        <span className="soft state">{STATE[state]}</span>
        {state === "fixed" || state === "damaged" ? (
          <span className="switch-gap" />
        ) : (
          <Switch
            on={state !== "off"}
            disabled={busy || running}
            label={`${state === "off" ? "Turn on" : "Turn off"} ${r.info.name}`}
            onChange={async (on) => {
              setBusy(true);
              await s.attempt(() => api.setEnabled(r.id, on));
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
            <VodkaTag word={mod.vodka} />
            <span className="soft">
              {CATEGORIES[r.info.category] ?? r.info.category}. Installed {day(r.installedAt)}
              {r.updatedAt.slice(0, 16) !== r.installedAt.slice(0, 16) ? `, changed ${day(r.updatedAt)}` : ""}.
            </span>
          </div>
          {r.adopted && (
            <p className="soft">
              This was already in your mods folder. Palm tracks this one file, but not any extra files the mod may use.
            </p>
          )}
          {r.needs.length > 0 && <p>Needs {r.needs.map((n) => NEEDS[n] ?? n).join(", ")}</p>}
          <Findings list={health.findings} onFix={() => s.openMod(VISE)} />
          <details>
            <summary>{files(r.files.length)}</summary>
            <ul className="paths">
              {r.files.map((f) => (
                <li key={f.path}>
                  {f.path}
                  {f.backup ? " (original kept)" : ""}
                </li>
              ))}
            </ul>
          </details>
          {r.report && (
            <details>
              <summary>Report from when it was installed</summary>
              <ReportView report={r.report} />
            </details>
          )}
          <div className="row">
            {r.info.repo && <Button onClick={() => s.openMod(r.info.uid)}>Versions and details</Button>}
            {r.info.page && (
              <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(r.info.page))}>
                Original page
              </Button>
            )}
            {r.files[0] && (
              <Button
                icon={<FolderOpen size={15} />}
                onClick={() => void s.attempt(() => api.reveal(r.files[0].path.replace(/[\\/][^\\/]+$/, "")))}
              >
                Open folder
              </Button>
            )}
            <Button kind="danger" icon={<Trash2 size={15} />} onClick={onRemove} disabled={running}>
              Uninstall
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function InstalledPage() {
  const s = useStore();
  const [removing, setRemoving] = useState<Installed | null>(null);
  const [busy, setBusy] = useState(false);
  const list = [...s.installed].sort((a, b) => a.record.info.name.localeCompare(b.record.info.name));
  return (
    <>
      <Head
        title="Installed mods"
        text={s.boot.runner?.running ? "Vodka is running. Close the game to change your mods." : `${list.length} managed by Palm`}
      >
        <Button icon={<Package size={16} />} onClick={() => void pickMod().then((p) => p && s.review({ file: p }))}>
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
      {list.length ? (
        <ul className="mods">
          {list.map((m) => (
            <Row key={m.record.id} mod={m} onRemove={() => setRemoving(m)} />
          ))}
        </ul>
      ) : (
        <Empty
          title="No mods installed with Palm yet"
          text="Mods you added by hand are on the Vodka page. You can bring them into this list from there."
        >
          <div className="row">
            <Button kind="main" onClick={() => s.go("discover")}>
              Discover mods
            </Button>
            <Button onClick={() => s.go("vodka")}>Vodka page</Button>
          </div>
        </Empty>
      )}
      {removing && <Remove mod={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}
