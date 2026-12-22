import { useEffect, useState } from "react";
import { ChevronDown, FolderOpen, SlidersHorizontal } from "lucide-react";
import { api, type GameMod } from "../api";
import { Button, Empty, useStore } from "../ui";
import { Options } from "./Installed";
import { t, tn } from "../i18n";

const base = (p: string) => p.replace(/^.*[\\/]/, "");

/** What kind of mod it is, in the words of its place in the game's folder. */
const about = (m: GameMod) =>
  m.kind === "stand-in"
    ? t("It stands in for the game's {file}; the original is kept beside it.", { file: base(m.lib) })
    : m.kind === "loader"
      ? t("Its library {file} is loaded with the game.", { file: base(m.lib) })
      : t("Its file {file} lies in the game's folder.", { file: base(m.lib) });

/**
 * Mods that live in the game's own folder, such as one that takes the place of a library there.
 * Their own installers put them in and take them out; Palm shows them, their files and their settings.
 */
export function GameMods() {
  const s = useStore();
  const [list, setList] = useState<GameMod[]>([]);
  const [shown, setShown] = useState("");
  const [editing, setEditing] = useState<GameMod | null>(null);
  useEffect(() => void api.gameMods().then(setList, () => setList([])), [s.tick, s.catalogue, s.boot.settings.gameDir]);
  if (!list.length) return <Empty title={t("Nothing in the game's folder")} text={t("Mods that install themselves into the game show up here.")} />;
  return (
    <section>
      <p className="soft">{t("These mods are installed into the game itself, not into the runner. Palm did not put them there: their own installers add and remove them.")}</p>
      <ul className="mods">
        {list.map((m) => {
          const open = shown === m.id;
          return (
            <li key={m.id} className={`mod loose ${open ? "open" : ""}`}>
              <div className="line">
                <div className="who">
                  <b>{m.listed?.name ?? m.name}</b>
                  <small>{[m.version && (/^\d/.test(m.version) ? `v${m.version}` : m.version), about(m), tn(m.files.length, "1 file", "{n} files")].filter(Boolean).join(" · ")}</small>
                </div>
                <button
                  type="button"
                  className="icon box"
                  disabled={!m.settings.length}
                  aria-label={t("Settings of {name}", { name: m.name })}
                  title={m.settings.length ? t("Mod settings") : t("This mod has no settings file")}
                  onClick={() => setEditing(m)}
                >
                  <SlidersHorizontal size={17} />
                </button>
                <button type="button" className="icon" aria-expanded={open} aria-label={t("Details of {name}", { name: m.name })} onClick={() => setShown(open ? "" : m.id)}>
                  <ChevronDown size={18} />
                </button>
              </div>
              {open && (
                <div className="more">
                  <ul className="paths">
                    {m.files.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                  <div className="row">
                    {m.listed && <Button onClick={() => s.openMod(m.listed!.uid)}>{t("Details")}</Button>}
                    <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(m.folder))}>
                      {t("Open folder")}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing && <Options id={editing.id} name={editing.listed?.name ?? editing.name} paths={editing.settings} onClose={() => setEditing(null)} />}
    </section>
  );
}
