import { useEffect, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { api, type Copied, type CopyItem } from "../api";
import { Button, Modal, useStore } from "../ui";
import { t, tn, tr } from "../i18n";

/** What copying one mod will do, in a line. */
function sum(i: CopyItem) {
  const parts = [
    i.add && tn(i.add, "1 new file", "{n} new files"),
    i.replace.length && tn(i.replace.length, "1 file replaced", "{n} files replaced"),
    i.same && tn(i.same, "1 file already the same", "{n} files already the same"),
    i.keep.length && tn(i.keep.length, "1 setting kept as it is there", "{n} settings kept as they are there"),
  ].filter(Boolean);
  return parts.join(", ") || t("Nothing to change");
}

/** Copy the mods Palm tracks in one runner into another, such as Vodka into Shadder. */
export function Transfer({ onClose, start }: { onClose: () => void; start?: { from: string; to: string } }) {
  const s = useStore();
  const targets = s.boot.targets;
  const [from, setFrom] = useState(start?.from ?? targets[0]?.exe ?? "");
  const [to, setTo] = useState(start?.to ?? targets[1]?.exe ?? "");
  const [items, setItems] = useState<CopyItem[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Copied[] | null>(null);
  const [error, setError] = useState("");
  const name = (exe: string) => targets.find((x) => x.exe === exe)?.name ?? t("the old runner ({exe})", { exe });

  useEffect(() => {
    setItems(null);
    setError("");
    api.copyPreview(from, to).then(
      (list) => {
        setItems(list);
        setPicked(new Set(list.filter((i) => !i.blocked).map((i) => i.id)));
      },
      (e) => setError(String(e)),
    );
  }, [from, to]);

  const copy = async () => {
    setBusy(true);
    setError("");
    try {
      const out = await api.copyMods(from, to, [...picked]);
      setDone(out);
      await s.reload();
    } catch (e) {
      setError(String(e));
    }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    try {
      const failed = await api.copyUndo(to, done!);
      s.toast(failed.length ? t("Undone, except: {list}", { list: failed.map(tr).join("; ") }) : t("{name} is back to how it was", { name: name(to) }));
      await s.reload();
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const ok = done?.filter((d) => !d.error) ?? [];
  const failed = done?.filter((d) => d.error) ?? [];
  return (
    <Modal
      wide
      title={done ? t("Copy finished") : t("Copy mods to {name}", { name: name(to) })}
      onClose={onClose}
      locked={busy}
      foot={
        done ? (
          <>
            {ok.length > 0 && (
              <Button busy={busy} onClick={undo}>
                {t("Undo the copy")}
              </Button>
            )}
            <Button kind="main" disabled={busy} onClick={onClose}>
              {t("Done")}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose} disabled={busy}>
              {t("Cancel")}
            </Button>
            <Button kind="main" busy={busy} disabled={!picked.size} onClick={copy}>
              {tn(picked.size, "Copy 1 mod", "Copy {n} mods")}
            </Button>
          </>
        )
      }
    >
      {error && (
        <p className="bad-text" role="alert">
          {tr(error)}
        </p>
      )}
      {done ? (
        <>
          <p>
            {tn(ok.length, "Copied 1 mod to {name}. Undo puts back every file it replaced and removes what it added.", "Copied {n} mods to {name}. Undo puts back every file it replaced and removes what it added.", { name: name(to) })}
          </p>
          {failed.length > 0 && (
            <ul className="paths">
              {failed.map((f) => (
                <li key={f.id} className="bad-text">
                  {f.name}: {tr(f.error)}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          {targets.length > 2 && (
            <div className="row">
              <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t("Copy from")}>
                {targets.filter((x) => x.exe !== to).map((x) => (
                  <option key={x.exe} value={x.exe}>
                    {t("From {name}", { name: x.name })}
                  </option>
                ))}
              </select>
              <select value={to} onChange={(e) => setTo(e.target.value)} aria-label={t("Copy to")}>
                {targets.filter((x) => x.exe !== from).map((x) => (
                  <option key={x.exe} value={x.exe}>
                    {t("To {name}", { name: x.name })}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="row">
            <p className="soft">
              {t("From {from} to {to}. Palm backs up every file it replaces, keeps the settings already in {to}, and never copies saves or logs.", { from: name(from), to: name(to) })}
            </p>
            <Button kind="quiet" icon={<ArrowLeftRight size={15} />} disabled={busy} onClick={() => (setFrom(to), setTo(from))}>
              {t("Other way round")}
            </Button>
          </div>
          {items === null && !error && <p className="soft">{t("Comparing the two folders…")}</p>}
          {items?.length === 0 && <p>{t("Palm tracks no mods in {name} yet.", { name: name(from) })}</p>}
          {items && items.length > 0 && (
            <ul className="mods tight">
              {items.map((i) => (
                <li key={i.id} className={`mod ${i.blocked ? "dim" : ""}`}>
                  <div className="line">
                    <label className="check">
                      <input
                        type="checkbox"
                        disabled={!!i.blocked || busy}
                        checked={picked.has(i.id)}
                        onChange={(e) => {
                          const next = new Set(picked);
                          if (e.target.checked) next.add(i.id);
                          else next.delete(i.id);
                          setPicked(next);
                        }}
                      />
                      <span className="who">
                        <b>{i.name}</b>
                        <small>
                          {[i.version, i.there && t("{name} has {version}", { name: name(to), version: i.there }), i.blocked ? tr(i.blocked) : sum(i)].filter(Boolean).join(" · ")}
                        </small>
                      </span>
                    </label>
                  </div>
                  {(i.replace.length > 0 || i.keep.length > 0 || i.skipped.length > 0) && (
                    <details>
                      <summary>{t("Which files")}</summary>
                      {i.replace.length > 0 && (
                        <>
                          <p className="soft">{t("Replaced, after a backup:")}</p>
                          <ul className="paths">{i.replace.map((p) => <li key={p}>{p}</li>)}</ul>
                        </>
                      )}
                      {i.keep.length > 0 && (
                        <>
                          <p className="soft">{t("Settings kept as they are in {name}:", { name: name(to) })}</p>
                          <ul className="paths">{i.keep.map((p) => <li key={p}>{p}</li>)}</ul>
                        </>
                      )}
                      {i.skipped.length > 0 && (
                        <>
                          <p className="soft">{t("Not copied:")}</p>
                          <ul className="paths">
                            {i.skipped.map(([p, why]) => (
                              <li key={p}>
                                {p}. {tr(why)}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  );
}
