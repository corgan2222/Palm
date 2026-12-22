import { useEffect, useState } from "react";
import { ArrowRight, Check, Save, Truck } from "lucide-react";
import { api, size, type MovePart, type MovePreview } from "../api";
import { Button, Modal, useStore } from "../ui";
import { en, t, tn, tr } from "../i18n";

const version = (v: string | null) => (v ? ` ${v}` : "");

/** What each part of a move is, in the order Palm offers them. */
const PARTS: Record<MovePart, [name: string, hint: string]> = {
  loaders: [en("VISE and ViceHook"), en("with what they need to load")],
  mods: [en("Your mods"), en("switched on or off as they are")],
  settings: [en("Settings"), en("of mods and loaders, and the runner's key bindings")],
  other: [en("Other files in the mod folders"), en("a mod's data, textures and saved state")],
};

/** The dialog: where the runner went, what goes along, and the button that does it. */
function MoveDialog({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const o = s.boot.moved!;
  const [pre, setPre] = useState<MovePreview | null>(null);
  const [error, setError] = useState("");
  const [on, setOn] = useState<Record<MovePart, boolean>>({ loaders: true, mods: true, settings: true, other: true });
  const [open, setOpen] = useState<MovePart | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void api.movePreview(o.from, o.to).then(setPre, (e) => setError(String(e))), [o.from, o.to]);
  const chosen = (Object.keys(on) as MovePart[]).filter((p) => on[p]);
  const files = pre?.parts.filter((p) => on[p.part]).reduce((n, p) => n + p.files, 0) ?? 0;
  const run = async () => {
    setBusy(true);
    const ok = await s.attempt(async () => s.setBoot(await api.moveRunner(o.from, o.to, chosen)), t("Your mods are in {name} now", { name: `${tr(o.name)}${version(o.version)}` }));
    setBusy(false);
    if (ok) {
      await s.reload();
      onClose();
    }
  };
  return (
    <Modal
      wide
      title={t("Take your mods along to {name}", { name: `${tr(o.name)}${version(o.version)}` })}
      onClose={onClose}
      locked={busy}
      foot={
        <>
          <Button disabled={busy} onClick={() => void s.attempt(async () => s.setBoot(await api.saveSettings({ ...s.boot.settings, moveSkipped: o.to }))).then(onClose)}>
            {t("Later")}
          </Button>
          <Button kind="main" busy={busy} disabled={!pre || !chosen.length} onClick={() => void run()}>
            {t("Take the mods along")}
          </Button>
        </>
      }
    >
      <div className="move-way">
        <div>
          <small>{o.gone ? t("Before, no longer there") : t("Before")}</small>
          <span className="path">{o.fromDir}</span>
        </div>
        <ArrowRight size={18} aria-hidden />
        <div>
          <small>{t("Now")}</small>
          <span className="path">{o.toDir}</span>
        </div>
      </div>
      {error && (
        <p className="bad-text" role="alert">
          {tr(error)}
        </p>
      )}
      {!pre && !error && <p className="soft">{t("Looking at what is in the old folder.")}</p>}
      {pre && (
        <ul className="move-parts">
          {pre.parts
            .filter((p) => p.files > 0 || p.names.length > 0)
            .map((p) => (
              <li key={p.part}>
                <label className="check">
                  <input type="checkbox" checked={on[p.part]} disabled={busy} onChange={(e) => setOn({ ...on, [p.part]: e.target.checked })} />
                  <span>
                    <b>{t(PARTS[p.part][0])}</b>
                    <small>
                      {p.part === "loaders" || p.part === "mods" ? p.names.map(tr).join(", ") : t(PARTS[p.part][1])}
                    </small>
                  </span>
                </label>
                <button type="button" className="src-link" aria-expanded={open === p.part} onClick={() => setOpen(open === p.part ? null : p.part)}>
                  {tn(p.files, "1 file", "{n} files")}
                </button>
                {open === p.part && (
                  <p className="soft path">{p.part === "loaders" || p.part === "mods" ? t(PARTS[p.part][1]) : p.names.join(" · ") + (p.files > p.names.length ? " …" : "")}</p>
                )}
              </li>
            ))}
        </ul>
      )}
      {pre && (
        <p className="soft">
          {o.gone
            ? t("The old folder holds no runner any more. Palm tracks your mods in the new one from now on.")
            : t("Palm copies and leaves the old folder as it is. Your saves are copied first, and one click undoes the move.")}{" "}
          {files > 0 && t("To copy: {size}.", { size: size(pre.bytes) })}{" "}
          {pre.there > 0 && tn(pre.there, "1 file is already in the new folder.", "{n} files are already in the new folder.")}{" "}
          {pre.differs > 0 && tn(pre.differs, "1 file of the same name is there already and is kept.", "{n} files of the same name are there already and are kept.")}{" "}
          {pre.missing > 0 && tn(pre.missing, "1 file of a mod is in neither folder.", "{n} files of mods are in neither folder.")}
        </p>
      )}
    </Modal>
  );
}

/** Home's word that the runner moved, and what the last move did while it can be undone. */
export function MoveNote() {
  const s = useStore();
  const [asking, setAsking] = useState(false);
  const { moved: o, moveDone: d, shared: sh } = s.boot;
  return (
    <>
      {o && (
        <div className="note">
          <p>
            <Truck size={17} aria-hidden />{" "}
            <b>{t("{name} has moved.", { name: tr(o.name) })}</b>{" "}
            {o.gone
              ? tn(o.mods, "1 mod is still tracked in its old folder.", "{n} mods are still tracked in its old folder.")
              : tn(o.mods, "It is in a new folder now, and 1 mod is still in the old one.", "It is in a new folder now, and {n} mods are still in the old one.")}
          </p>
          <Button onClick={() => setAsking(true)}>{t("Take the mods along")}</Button>
        </div>
      )}
      {d && (
        <div className="note good">
          <p>
            <Check size={17} aria-hidden />{" "}
            <b>{t("The move is done.")}</b> {tn(d.mods, "1 mod is in {name} now.", "{n} mods are in {name} now.", { name: `${tr(d.name)}${version(d.version)}` })}{" "}
            {d.oldThere && t("The old folder is still there.")}
          </p>
          <div className="row">
            {d.oldThere && <Button onClick={() => void s.attempt(async () => s.setBoot(await api.moveUndo()), t("The move is undone")).then(s.reload)}>{t("Undo")}</Button>}
            {d.oldThere && <Button onClick={() => void s.attempt(() => api.reveal(d.fromDir))}>{t("Open the old folder")}</Button>}
            <Button kind="quiet" onClick={() => void s.attempt(async () => s.setBoot(await api.moveKeep()))}>
              {t("Keep it")}
            </Button>
          </div>
        </div>
      )}
      {sh && (
        <div className="note">
          <p>
            <Save size={17} aria-hidden />{" "}
            <b>{t("The Americas Launcher looks for {name}'s saves in a folder that is gone.", { name: tr(sh.name) })}</b>{" "}
            {t("It will not start the game with shared saves until its list names the folder they are in now. Your saves are not touched, and the list as it was is kept beside it.")}
            <br />
            <span className="soft path">
              {sh.old} <ArrowRight size={13} aria-hidden /> {sh.new}
            </span>
          </p>
          <Button onClick={() => void s.attempt(async () => s.setBoot(await api.shareSaves()), t("The launcher's list names the new folder now"))}>{t("Name the new folder")}</Button>
        </div>
      )}
      {asking && o && <MoveDialog onClose={() => setAsking(false)} />}
    </>
  );
}
