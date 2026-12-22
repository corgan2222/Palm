import { useEffect, useState } from "react";
import { ArrowLeftRight, CircleCheck } from "lucide-react";
import { api, type Copied, type CopyItem } from "../api";
import { Button, Modal, useStore } from "../ui";
import { t, tn, tr } from "../i18n";

/** From one runner to another: two boxes and a button that swaps them. */
export function Way({ options, from, to, onChange, disabled }: { options: { exe: string; name: string; sub: string }[]; from: string; to: string; onChange: (from: string, to: string) => void; disabled?: boolean }) {
  const box = (label: string, value: string, pick: (exe: string) => void) => (
    <div>
      <small>{label}</small>
      <select value={value} disabled={disabled} aria-label={label} onChange={(e) => pick(e.target.value)}>
        {options.map((o) => (
          <option key={o.exe} value={o.exe}>
            {o.name}
          </option>
        ))}
      </select>
      <small>{options.find((o) => o.exe === value)?.sub}</small>
    </div>
  );
  // Choosing the runner on the other side swaps the two.
  return (
    <div className="move-way">
      {box(t("From"), from, (exe) => onChange(exe, exe === to ? from : to))}
      <button type="button" className="icon" disabled={disabled} aria-label={t("Swap")} title={t("Swap")} onClick={() => onChange(to, from)}>
        <ArrowLeftRight size={18} />
      </button>
      {box(t("To"), to, (exe) => onChange(exe === from ? to : from, exe))}
    </div>
  );
}

const changes = (i: CopyItem) => i.add + i.replace.length > 0;
/** Already in the other runner, with nothing to add or replace. */
const upToDate = (i: CopyItem) => !i.blocked && i.there !== null && !changes(i);

/** What will happen to a mod, in a word or two. */
function label(i: CopyItem) {
  if (i.there === null) return i.replace.length ? t("Replace") : t("New");
  return i.version && i.there !== i.version ? t("Update to {version}", { version: i.version }) : t("Replace");
}

/** Copy the mods Palm tracks in one runner into another, such as Vodka into Shadder. */
export function Transfer({ onClose, start }: { onClose: () => void; start?: { from: string; to: string } }) {
  const s = useStore();
  const targets = s.boot.targets;
  const [{ from, to }, setWay] = useState(start ?? { from: targets[0]?.exe ?? "", to: targets[1]?.exe ?? "" });
  const [items, setItems] = useState<CopyItem[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Copied[] | null>(null);
  const [error, setError] = useState("");
  const name = targets.find((x) => x.exe === to)?.name ?? "";
  // A runner that was just replaced is no longer in the list, but its mods can still be copied.
  const options = [from, to]
    .filter((exe) => !targets.some((x) => x.exe === exe))
    .map((exe) => ({ exe, name: t("the old runner ({exe})", { exe }), sub: "" }))
    .concat(targets.map((x) => ({ exe: x.exe, name: x.name, sub: tn(x.mods, "1 mod", "{n} mods") })));

  useEffect(() => {
    let live = true;
    setItems(null);
    setPicked(new Set());
    setError("");
    api.copyPreview(from, to).then(
      (list) => {
        if (!live) return;
        setItems(list);
        setPicked(new Set(list.filter((i) => !i.blocked && !upToDate(i)).map((i) => i.id)));
      },
      (e) => live && setError(String(e)),
    );
    return () => void (live = false);
  }, [from, to]);

  const copy = async () => {
    setBusy(true);
    setError("");
    try {
      setDone(await api.copyMods(from, to, [...picked]));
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
      s.toast(failed.length ? t("Undone, except: {list}", { list: failed.map(tr).join("; ") }) : t("{name} is back to how it was", { name }));
      await s.reload();
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const ok = done?.filter((d) => !d.error) ?? [];
  const failed = done?.filter((d) => d.error) ?? [];
  const ready = items?.filter((i) => !i.blocked && !upToDate(i)) ?? [];
  const same = items?.filter(upToDate) ?? [];
  const blocked = items?.filter((i) => i.blocked) ?? [];
  const touched = ready.filter((i) => picked.has(i.id) && (i.replace.length || i.keep.length || i.skipped.length));
  const flip = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  return (
    <Modal
      wide
      title={done ? t("Copy finished") : t("Copy mods")}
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
              {picked.size ? tn(picked.size, "Copy 1 mod to {name}", "Copy {n} mods to {name}", { name }) : t("Nothing to copy")}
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
          {ok.length > 0 && (
            <p className="note good">
              <span>
                <CircleCheck size={16} aria-hidden /> {tn(ok.length, "1 mod is now in {name}.", "{n} mods are now in {name}.", { name })}
              </span>
            </p>
          )}
          {failed.length > 0 && (
            <>
              <p>{t("Not copied:")}</p>
              <ul className="paths">
                {failed.map((f) => (
                  <li key={f.id} className="bad-text">
                    {f.name}: {tr(f.error)}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <>
          <Way options={options} from={from} to={to} disabled={busy} onChange={(from, to) => setWay({ from, to })} />
          {items === null && !error && <p className="soft">{t("Comparing the two folders…")}</p>}
          {items?.length === 0 && <p>{t("There are no mods to copy here yet.")}</p>}
          {items && items.length > 0 && !ready.length && !blocked.length && <p>{t("{name} already has all of these mods.", { name })}</p>}
          {ready.length > 0 && (
            <>
              {ready.length > 1 && (
                <label className="check copy-all">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={picked.size === ready.length}
                    onChange={(e) => setPicked(new Set(e.target.checked ? ready.map((i) => i.id) : []))}
                  />
                  {t("All mods")}
                </label>
              )}
              <ul className="mods tight">
                {ready.map((i) => (
                  <li key={i.id} className="mod">
                    <label className="line check">
                      <input type="checkbox" disabled={busy} checked={picked.has(i.id)} onChange={() => flip(i.id)} />
                      <b className="grow">{i.name}</b>
                      {i.replace.length > 0 && <small className="soft">{tn(i.replace.length, "Replaces 1 file", "Replaces {n} files")}</small>}
                      <span className="tag">{label(i)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="soft">{t("Your settings in {name} stay. Replaced files are backed up, and you can undo the copy.", { name })}</p>
            </>
          )}
          {blocked.length > 0 && (
            <details open={!ready.length}>
              <summary>{tn(blocked.length, "1 mod can't be copied", "{n} mods can't be copied")}</summary>
              <ul className="paths">
                {blocked.map((i) => (
                  <li key={i.id}>
                    <b>{i.name}</b>: {tr(i.blocked)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {same.length > 0 && (
            <details>
              <summary>{tn(same.length, "1 mod is already there", "{n} mods are already there")}</summary>
              <p className="soft">{same.map((i) => i.name).join(", ")}</p>
            </details>
          )}
          {touched.length > 0 && (
            <details>
              <summary>{t("Which files change")}</summary>
              {touched.map((i) => (
                <div key={i.id}>
                  <b>{i.name}</b>
                  <ul className="paths">
                    {i.replace.map((p) => (
                      <li key={p}>{t("Replaced: {path}", { path: p })}</li>
                    ))}
                    {i.keep.map((p) => (
                      <li key={p}>{t("Kept as it is: {path}", { path: p })}</li>
                    ))}
                    {i.skipped.map(([p, why]) => (
                      <li key={p}>
                        {t("Not copied: {path}", { path: p })}. {tr(why)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </Modal>
  );
}
