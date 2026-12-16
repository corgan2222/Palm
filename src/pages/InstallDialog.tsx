import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, size, VISE, type From, type Place, type Review } from "../api";
import { Button, Modal, ReportView, useStore } from "../ui";

type Step = { done: number; total: number; what: string };

export function InstallDialog({ from, onClose }: { from: From; onClose: () => void }) {
  const s = useStore();
  const [r, setR] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [place, setPlace] = useState<Place>("auto");
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState(false);
  const token = useRef("");

  useEffect(() => {
    let gone = false;
    api
      .prepare(from)
      .then((x) => {
        if (gone) return void api.discard(x.token);
        token.current = x.token;
        setR(x);
      })
      .catch((e) => !gone && setError(String(e)));
    const off = listen<Step>("progress", (e) => setStep((p) => p && e.payload));
    return () => {
      gone = true;
      if (token.current) void api.discard(token.current);
      void off.then((f) => f());
    };
    // The dialog is keyed by `from`, so this runs once per mod.
  }, []);

  const choose = (variant: string | null, p: Place) => {
    setPlace(p);
    setAccepted(false);
    void s.attempt(async () => setR(await api.choose(token.current, variant, p)));
  };
  const install = async () => {
    setStep({ done: 0, total: 1, what: "Starting" });
    setError("");
    try {
      await api.install(token.current, accepted);
      setDone(true);
      await s.reload();
    } catch (e) {
      setError(String(e));
    }
    setStep(null);
  };

  const warn = r?.report.verdict === "yellow";
  const blocked = r?.report.verdict === "red";
  // Only a bare library leaves the loader open; folders in an archive already decide it.
  const bare =
    r &&
    !r.plan.framework &&
    r.plan.files.some((f) => /\.(asi|dll)$/i.test(f.src)) &&
    !r.plan.files.some((f) => /(^|\/)(mods|plugins|scripts)\//i.test(f.src));
  const verb = r?.installed ? "Update" : "Install";

  return (
    <Modal
      wide
      locked={!!step}
      onClose={onClose}
      title={done ? "Installed" : r ? `${verb} ${r.info.name}` : "Checking the mod"}
      foot={
        done ? (
          <>
            <Button
              onClick={() => {
                onClose();
                s.go("installed");
              }}
            >
              See installed mods
            </Button>
            <Button kind="main" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <>
            {warn && (
              <label className="check">
                <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} disabled={!!step} />I have
                read the possible problems
              </label>
            )}
            <Button onClick={onClose} disabled={!!step}>
              Cancel
            </Button>
            <Button kind="main" busy={!!step} disabled={!r || blocked || (warn && !accepted)} onClick={install}>
              {verb}
            </Button>
          </>
        )
      }
    >
      {error && (
        <p className="bad-text" role="alert">
          {error}
        </p>
      )}
      {done && r ? (
        <p>{r.info.name} is installed. Vodka loads it the next time you start the game.</p>
      ) : step ? (
        <div className="stage">
          <b>{step.what}</b>
          <progress max={step.total} value={step.done} />
          <small>If anything goes wrong, Palm puts every file back.</small>
        </div>
      ) : !r ? (
        !error && <p className="soft">Unpacking into a separate folder and checking every file. Nothing is installed yet.</p>
      ) : (
        <>
          <p className="soft">
            {r.asset}
            {r.version ? `, version ${r.version}` : ""}
            {r.installed ? `. Replaces ${r.installed}. Settings files you changed are kept.` : ""}
          </p>
          {r.plan.variants.length > 0 && (
            <label className="field">
              Version for your setup
              <select value={r.plan.variant ?? "?"} onChange={(e) => choose(e.target.value, place)}>
                <option value="?" disabled>
                  Choose one
                </option>
                {r.plan.variants.map((v) => (
                  <option key={v} value={v}>
                    {v || "Top folder"}
                  </option>
                ))}
              </select>
            </label>
          )}
          {bare && s.boot.runner?.vise && (
            <label className="field">
              Load with
              <select value={place} onChange={(e) => choose(r.plan.variant, e.target.value as Place)}>
                <option value="auto">Let Palm decide</option>
                <option value="native">Vodka (mods folder)</option>
                <option value="plugin">VISE (plugins folder)</option>
              </select>
            </label>
          )}
          <ReportView
            report={r.report}
            onFix={() => {
              onClose();
              s.openMod(VISE);
            }}
          />
          {r.plan.files.length > 0 && (
            <details>
              <summary>
                {r.plan.files.length} files will be placed ({size(r.plan.files.reduce((n, f) => n + f.size, 0))})
              </summary>
              <ul className="paths">
                {r.targets.map((t, i) => (
                  <li key={t}>
                    {t}
                    {r.plan.files[i].keepExisting ? " (yours is kept if you have one)" : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {r.plan.skipped.length > 0 && (
            <details>
              <summary>{r.plan.skipped.length} files left out</summary>
              <ul className="paths">
                {r.plan.skipped.map(([f, why]) => (
                  <li key={f}>
                    {f}: {why}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </Modal>
  );
}
