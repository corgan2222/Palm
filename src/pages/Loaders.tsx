import { useEffect, useState } from "react";
import { Check, CircleDashed, Download, RefreshCw, ShieldCheck, Trash2, Wrench } from "lucide-react";
import { api, type Foundation, type Installed } from "../api";
import { Button, Get, useStore } from "../ui";
import { Remove } from "./Installed";
import { en, t } from "../i18n";

const WHAT = { vise: en("loads plugins and scripts"), vicehook: en("loads .asi files in mods") };

/** VISE and ViceHook in the current runner: what is there, and one click to install, update, manage or remove each.
 * Shown while setting Palm up and in Settings. A copy that is already there is never replaced without a click. */
export function Loaders() {
  const s = useStore();
  const [list, setList] = useState<Foundation[]>([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Installed | null>(null);
  useEffect(() => void api.foundations().then(setList, () => setList([])), [s.tick]);
  if (!s.boot.runner) return <p className="soft">{t("Set up a runner first.")}</p>;
  const running = s.boot.runner.running;
  const adopt = async (id: string) => {
    setBusy(true);
    await s.attempt(() => api.adoptBase(id), t("Palm now manages it"));
    await s.reload();
    setBusy(false);
  };
  return (
    <>
      <ul className="loaders">
        {list.map((f) => {
          const mod = s.installed.find((m) => m.record.id === f.record);
          const update = mod ? s.updates?.updates[mod.record.id] ?? s.updates?.kept?.[mod.record.id] : s.updates?.updates[`foundation:${f.id}`];
          const bridge = f.id === "vicehook" && f.viaVise;
          // VISE is there, but the file the runner loads it through is gone: it cannot be switched on.
          const broken = f.id === "vise" && f.present && !f.files.some((p) => /xinput1_4\.dll/i.test(p));
          const state = !f.present
            ? bridge
              ? t("Not installed by itself. VISE brings a ViceHook bridge, so mods that need ViceHook still load.")
              : t("Not installed")
            : [
                f.version ?? t("version unknown"),
                mod ? (mod.record.adopted ? t("managed by Palm") : t("installed by Palm")) : t("installed by hand"),
                broken ? t("Its loader file xinput1_4.dll is missing, so it cannot load") : !f.enabled && t("Turned off"),
                update && t("{version} available", { version: update.tag }),
              ]
                .filter(Boolean)
                .join(" · ");
          const stop = busy || running || !!s.jobs[f.uid];
          return (
            <li key={f.id}>
              {f.present ? <Check size={20} className="ok" aria-hidden /> : <CircleDashed size={20} aria-hidden />}
              <div className="who">
                <b>
                  {f.name} <small>{t(WHAT[f.id])}</small>
                </b>
                <small>{state}</small>
              </div>
              {s.jobs[f.uid] || !f.present ? (
                <Get mod={{ uid: f.uid, name: f.name }} />
              ) : (
                <>
                  {broken && (
                    <Button kind="fix" icon={<Wrench size={15} />} disabled={stop} onClick={() => s.install({ key: f.uid, name: f.name })}>
                      {t("Repair")}
                    </Button>
                  )}
                  {update && (
                    <Button kind="main" icon={<Download size={15} />} disabled={stop} onClick={() => s.install({ key: f.uid, name: f.name })}>
                      {t("Update to {version}", { version: update.tag })}
                    </Button>
                  )}
                  {!mod && f.enabled && (
                    <Button kind="fix" icon={<Wrench size={15} />} disabled={stop} title={t("Palm then manages {name} like a mod it installed: with uninstall, backups and undo. No file is changed.", { name: f.name })} onClick={() => void adopt(f.id)}>
                      {t("Let Palm manage it")}
                    </Button>
                  )}
                  {mod && (
                    <Button kind="danger" icon={<Trash2 size={15} />} disabled={stop} onClick={() => setRemoving(mod)}>
                      {t("Uninstall")}
                    </Button>
                  )}
                  {!update && (
                    <button type="button" className="icon box" disabled={stop} aria-label={t("Install {name} again", { name: f.name })} title={t("Install {name} again", { name: f.name })} onClick={() => s.install({ key: f.uid, name: f.name })}>
                      <RefreshCw size={17} />
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className="soft safe">
        <ShieldCheck size={16} aria-hidden /> {t("Palm takes only the author's own release and checks it before installing. It backs up what is there first, and you can undo the step in Settings.")}
      </p>
      {removing && <Remove mod={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}
