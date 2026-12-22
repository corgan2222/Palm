import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { ago, api, size, type RunnerSaves, type SaveCopy } from "../api";
import { Button, Modal, Switch, useStore } from "../ui";
import { Transfer, Way } from "./Transfer";
import { locale, t, tn, tr } from "../i18n";

const FEW = 5;
const when = (r: RunnerSaves) => (r.saves?.last ? Date.parse(r.saves.last) : 0);

/** Copy one runner's saves to another. What gets replaced and which mods are missing shows before the click. */
function CopySaves({ running }: { running: boolean }) {
  const s = useStore();
  const [list, setList] = useState<RunnerSaves[] | null>(null);
  const [way, setWay] = useState<{ from: string; to: string } | null>(null);
  const [mods, setMods] = useState<string[] | null>(null);
  const [copying, setCopying] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.runnerSaves().then(setList, () => setList([])), [s.tick]);

  // At first: from the runner played last, to the one in use or else the next.
  const latest = list?.reduce((a, b) => (when(b) > when(a) ? b : a), list[0]);
  const from = list?.find((r) => r.exe === way?.from) ?? latest;
  const to = list?.find((r) => r.exe === way?.to && r !== from) ?? list?.find((r) => r !== from);
  useEffect(() => {
    let live = true;
    setMods(null);
    if (from?.saves && to)
      api.savesMissingMods(from.exe, to.exe).then(
        (m) => live && setMods(m.map((x) => x.name)),
        () => live && setMods([]),
      );
    return () => void (live = false);
  }, [from?.exe, to?.exe, s.tick]);

  if (!list) return <p className="soft">{t("Looking for saves…")}</p>;
  if (!from || !to) return <p className="soft">{t("Set up two runners to copy saves between them.")}</p>;
  const run = async () => {
    setBusy(true);
    await s.attempt(() => api.importSaves(from.exe, to.exe), t("{from} saves are now in {to}", { from: from.name, to: to.name }));
    await s.reload();
    setBusy(false);
  };
  const sub = (r: RunnerSaves) =>
    r.saves ? [r.saves.slots ? tn(r.saves.slots, "1 slot", "{n} slots") : t("Saves found"), r.saves.last && t("saved {when}", { when: ago(r.saves.last) })].filter(Boolean).join(" · ") : t("No saves yet");
  return (
    <>
      <Way options={list.map((r) => ({ exe: r.exe, name: r.name, sub: sub(r) }))} from={from.exe} to={to.exe} disabled={busy} onChange={(from, to) => setWay({ from, to })} />
      {from.saves && mods && mods.length > 0 && (
        <div className="note">
          <p>
            {tn(mods.length, "This save may need 1 mod that {name} does not have: {list}", "This save may need {n} mods that {name} does not have: {list}", { name: to.name, list: mods.join(", ") })}
          </p>
          <Button disabled={busy} onClick={() => setCopying(true)}>
            {t("Copy mods first")}
          </Button>
        </div>
      )}
      <div className="set">
        <p className="soft">
          {!from.saves
            ? t("{name} has no saves to copy.", { name: from.name })
            : to.saves
              ? t("This replaces the saves in {name}. Palm backs them up first.", { name: to.name })
              : t("{name} has no saves yet, so nothing is replaced.", { name: to.name })}
        </p>
        <Button kind="main" busy={busy} disabled={running || !from.saves || !mods} onClick={() => void run()}>
          {t("Copy saves to {name}", { name: to.name })}
        </Button>
      </div>
      {copying && <Transfer start={{ from: from.exe, to: to.exe }} onClose={() => setCopying(false)} />}
    </>
  );
}

/** Palm's copies of the saves: make one, go back to one, delete one. */
function Backups({ running }: { running: boolean }) {
  const s = useStore();
  const [list, setList] = useState<SaveCopy[] | null>(null);
  const [all, setAll] = useState(false);
  const [ask, setAsk] = useState<{ copy: SaveCopy; restore: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.saves().then(setList, () => setList([])), [s.tick]);
  const time = (c: { at: string }) => new Date(c.at).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
  const run = async (what: "saves" | "settings" | "delete") => {
    if (!ask) return;
    const { id } = ask.copy;
    setBusy(true);
    const ok = await s.attempt(
      () => (what === "delete" ? api.forgetSave(id) : api.restoreSave(id, what === "settings")),
      what === "delete" ? t("Backup deleted") : what === "settings" ? t("Settings restored") : t("Saves restored"),
    );
    await s.reload();
    setBusy(false);
    if (ok) setAsk(null);
  };
  const set = s.boot.settings;
  return (
    <section className="panel">
      <div className="set">
        <h2>{t("Save backups")}</h2>
        <Button
          disabled={running}
          onClick={() =>
            void s.attempt(async () => {
              s.toast((await api.saveNow()) ? t("Saves backed up") : t("The newest backup is already the same"));
              await s.reload();
            })
          }
        >
          {t("Back up now")}
        </Button>
      </div>
      <div className="set">
        <div>
          <b>{t("Back up before mods change")}</b>
          <small>{t("Your settings are backed up too. Palm keeps the last 20 of these, and every backup you make yourself.")}</small>
        </div>
        <Switch on={set.saveCopies} label={t("Back up before mods change")} onChange={(saveCopies) => void s.attempt(async () => s.setBoot(await api.saveSettings({ ...set, saveCopies })))} />
      </div>
      {list?.length === 0 && <p className="soft">{t("No backups yet.")}</p>}
      {list?.slice(0, all ? undefined : FEW).map((c) => (
        <div className="set" key={c.id}>
          <div>
            <b>{[c.runner, time(c)].filter(Boolean).join(" · ")}</b>
            <small>
              {[tr(c.why), c.slots.length > 0 && tn(c.slots.length, "1 saved game, last: {name}", "{n} saved games, last: {name}", { name: c.slots[0].name || t("No name") }), size(c.size)].filter(Boolean).join(" · ")}
            </small>
          </div>
          <div className="row">
            <Button disabled={running} onClick={() => setAsk({ copy: c, restore: true })}>
              {t("Restore")}
            </Button>
            <button type="button" className="icon" aria-label={t("Delete backup")} title={t("Delete backup")} onClick={() => setAsk({ copy: c, restore: false })}>
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
      {list && list.length > FEW && !all && (
        <Button kind="quiet" onClick={() => setAll(true)}>
          {t("Show all {n}", { n: list.length })}
        </Button>
      )}
      {ask && (
        <Modal
          title={ask.restore ? t("Restore this backup?") : t("Delete this backup?")}
          onClose={() => setAsk(null)}
          locked={busy}
          foot={
            <>
              <Button disabled={busy} onClick={() => setAsk(null)}>
                {t("Cancel")}
              </Button>
              {ask.restore && ask.copy.settings.length > 0 && (
                <Button disabled={busy} onClick={() => void run("settings")}>
                  {t("Restore settings")}
                </Button>
              )}
              <Button kind={ask.restore ? "main" : "danger"} busy={busy} onClick={() => void run(ask.restore ? "saves" : "delete")}>
                {ask.restore ? t("Restore saves") : t("Delete backup")}
              </Button>
            </>
          }
        >
          <p>
            <b>{[ask.copy.runner, time(ask.copy)].filter(Boolean).join(" · ")}</b>
          </p>
          {ask.copy.slots.length > 0 && (
            <div className="slots">
              {ask.copy.slots.map((g, i) => (
                <div className="slot" key={i}>
                  {g.name || t("No name")}
                  {g.at && <span className="soft num">{time({ at: g.at })}</span>}
                </div>
              ))}
            </div>
          )}
          <p>
            {ask.restore
              ? t("Saves and settings are restored separately. Palm backs up what you have now first, so you can return to it.")
              : t("Your game's own saves stay. This cannot be undone.")}
          </p>
        </Modal>
      )}
    </section>
  );
}

/** Everything about saves in one place. Shown under Runners and under Settings. */
export function Saves() {
  const s = useStore();
  const running = s.boot.targets.some((x) => x.running);
  return (
    <>
      {running && <p className="note">{t("Close the game first.")}</p>}
      <section className="panel">
        <h2>{t("Copy saves to another runner")}</h2>
        <CopySaves running={running} />
      </section>
      <Backups running={running} />
    </>
  );
}
