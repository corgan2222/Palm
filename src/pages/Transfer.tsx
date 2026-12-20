import { useEffect, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { api, type Copied, type CopyItem } from "../api";
import { Button, Modal, useStore } from "../ui";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What copying one mod will do, in a line. */
function sum(i: CopyItem) {
  const parts = [
    i.add && `${count(i.add, "new file")}`,
    i.replace.length && `${count(i.replace.length, "file")} replaced`,
    i.same && `${count(i.same, "file")} already the same`,
    i.keep.length && `${count(i.keep.length, "setting")} kept as they are there`,
  ].filter(Boolean);
  return parts.join(", ") || "Nothing to change";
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
  const name = (exe: string) => targets.find((t) => t.exe === exe)?.name ?? `the old runner (${exe})`;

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
      s.toast(failed.length ? `Undone, except: ${failed.join("; ")}` : `${name(to)} is back to how it was`);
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
      title={done ? "Copy finished" : `Copy mods to ${name(to)}`}
      onClose={onClose}
      locked={busy}
      foot={
        done ? (
          <>
            {ok.length > 0 && (
              <Button busy={busy} onClick={undo}>
                Undo the copy
              </Button>
            )}
            <Button kind="main" disabled={busy} onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button kind="main" busy={busy} disabled={!picked.size} onClick={copy}>
              Copy {count(picked.size, "mod")}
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
      {done ? (
        <>
          <p>
            Copied {count(ok.length, "mod")} to {name(to)}. Undo puts back every file it replaced and removes what it added.
          </p>
          {failed.length > 0 && (
            <ul className="paths">
              {failed.map((f) => (
                <li key={f.id} className="bad-text">
                  {f.name}: {f.error}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          {targets.length > 2 && (
            <div className="row">
              <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Copy from">
                {targets.filter((t) => t.exe !== to).map((t) => (
                  <option key={t.exe} value={t.exe}>
                    From {t.name}
                  </option>
                ))}
              </select>
              <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Copy to">
                {targets.filter((t) => t.exe !== from).map((t) => (
                  <option key={t.exe} value={t.exe}>
                    To {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="row">
            <p className="soft">
              From {name(from)} to {name(to)}. Palm backs up every file it replaces, keeps the settings already in {name(to)}, and never
              copies saves or logs.
            </p>
            <Button kind="quiet" icon={<ArrowLeftRight size={15} />} disabled={busy} onClick={() => (setFrom(to), setTo(from))}>
              Other way round
            </Button>
          </div>
          {items === null && !error && <p className="soft">Comparing the two folders…</p>}
          {items?.length === 0 && <p>Palm tracks no mods in {name(from)} yet.</p>}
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
                          {[i.version, i.there && `${name(to)} has ${i.there}`, i.blocked ?? sum(i)].filter(Boolean).join(" · ")}
                        </small>
                      </span>
                    </label>
                  </div>
                  {(i.replace.length > 0 || i.keep.length > 0 || i.skipped.length > 0) && (
                    <details>
                      <summary>Which files</summary>
                      {i.replace.length > 0 && (
                        <>
                          <p className="soft">Replaced, after a backup:</p>
                          <ul className="paths">{i.replace.map((p) => <li key={p}>{p}</li>)}</ul>
                        </>
                      )}
                      {i.keep.length > 0 && (
                        <>
                          <p className="soft">Settings kept as they are in {name(to)}:</p>
                          <ul className="paths">{i.keep.map((p) => <li key={p}>{p}</li>)}</ul>
                        </>
                      )}
                      {i.skipped.length > 0 && (
                        <>
                          <p className="soft">Not copied:</p>
                          <ul className="paths">
                            {i.skipped.map(([p, why]) => (
                              <li key={p}>
                                {p}. {why}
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
