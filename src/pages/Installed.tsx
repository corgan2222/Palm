import { useEffect, useState } from "react";
import { ArrowUpCircle, Check, ChevronDown, Copy, Download, ExternalLink, FolderOpen, Info, Package, RefreshCw, Search, Share2, SlidersHorizontal, Trash2, Wrench, X } from "lucide-react";
import { api, CATEGORIES, day, pickMod, size, SOURCES, VISE, type ModInfo, type Foundation, type Installed, type Loose, type ModSets, type Preview, type Rec, type Release, type Spot } from "../api";
import { Art, Button, Category, Empty, Findings, gameMoved, Get, Head, Modal, Switch, Tabs, useStore, verdictText, VodkaTag } from "../ui";
import { Text } from "./Details";
import { GameMods } from "./GameMods";
import { fields, IniForm } from "./IniForm";
import { clashes, Keys } from "./Keys";
import { KeyClash, Menus } from "./Loaders";
import { Share } from "./Share";
import { Transfer } from "./Transfer";
import { en, t, tn, tr } from "../i18n";

const STATE = { on: en("On"), off: en("Off"), partly: en("Partly on"), fixed: en("Always on"), damaged: en("Files missing") };
const NEEDS: Record<string, string> = { vise: "VISE", vicehook: "ViceHook", "scripthook-vi": "ScriptHook VI" };
const base = (p: string) => p.replace(/^.*[\\/]/, "");
const bare = (v: string | null) => (v ?? "").replace(/^v/i, "");

/** What the waiting update brings: the notes of every version newer than the installed one. */
function WhatsNew({ mod }: { mod: Installed }) {
  const s = useStore();
  const r = mod.record;
  const to = s.updates?.updates[r.id] ?? s.updates?.kept?.[r.id];
  const [open, setOpen] = useState(false);
  const [rels, setRels] = useState<Release[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) api.releases(r.info.uid).then(setRels, (e) => setError(String(e)));
  }, [open, r.info.uid]);
  if (!to) return null;
  const first = Math.max(0, rels?.findIndex((x) => bare(x.tag) === bare(to.tag)) ?? 0);
  const have = rels?.findIndex((x) => bare(x.tag) === bare(r.version)) ?? -1;
  // Up to the installed version; when that one is not listed, the new version alone.
  const news = rels?.slice(first, have > first ? have : first + 1) ?? [];
  const title = t("What is new in {version}", { version: to.tag });
  return (
    <>
      <button type="button" className="icon box" aria-label={title} title={title} onClick={() => setOpen(true)}>
        <Info size={18} />
      </button>
      {open && (
        <Modal
          wide
          title={`${r.info.name}: ${title}`}
          onClose={() => setOpen(false)}
          foot={
            <Button
              kind="main"
              disabled={!!s.jobs[r.info.uid]}
              onClick={() => {
                setOpen(false);
                s.install({ key: r.info.uid, name: r.info.name });
              }}
            >
              {t("Update")}
            </Button>
          }
        >
          <p className="soft">{t("You have {version}.", { version: r.version ?? t("an unknown version") })}</p>
          {error ? (
            <p className="bad-text">{error}</p>
          ) : !rels ? (
            <p className="soft">{t("Looking up versions.")}</p>
          ) : !news.length ? (
            <p className="soft">{t("The source lists no notes for this version.")}</p>
          ) : (
            news.map((x) => (
              <section key={x.tag}>
                <h2>
                  {x.tag} {x.at && <small className="soft">{day(x.at)}</small>}
                </h2>
                {x.notes ? <Text body={x.notes} mod={r.info} /> : <p className="soft">{t("The source lists no notes for this version.")}</p>}
              </section>
            ))
          )}
        </Modal>
      )}
    </>
  );
}

const files = (n: number) => tn(n, "1 file", "{n} files");
export function Remove({ mod, onClose }: { mod: Installed; onClose: () => void }) {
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
      s.toast(kept.length ? tn(kept.length, "Uninstalled. 1 file changed since the install stayed in place.", "Uninstalled. {n} files changed since the install stayed in place.") : t("Uninstalled"));
      onClose();
      await s.reload();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t("Uninstall {name}?", { name: info.name })}
      onClose={onClose}
      locked={busy}
      foot={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button kind="danger" busy={busy} disabled={!p} onClick={go}>
            {t("Uninstall")}
          </Button>
        </>
      }
    >
      {error && (
        <p className="bad-text" role="alert">
          {tr(error)}
        </p>
      )}
      {p && (
        <>
          {p.dependents.length > 0 && (
            <p className="bad-text">{t("These mods need it and will stop working: {list}", { list: p.dependents.join(", ") })}</p>
          )}
          <p>
            {p.restore.length
              ? t("{remove} will be removed, and the originals of {restore} put back. Palm keeps a backup, so you can undo this in Settings.", { remove: files(p.remove.length), restore: files(p.restore.length) })
              : t("{remove} will be removed. Palm keeps a backup, so you can undo this in Settings.", { remove: files(p.remove.length) })}
          </p>
          {p.kept.length > 0 && <p className="soft">{t("{files} in your game folder changed since, probably through a game update, so Palm leaves them as they are.", { files: files(p.kept.length) })}</p>}
      {p.missing.length > 0 && <p className="soft">{t("Already gone: {files}.", { files: files(p.missing.length) })}</p>}
          {p.changed.length > 0 && (
            <>
              <p>{t("Changed since install, by you or by the mod:")}</p>
              <ul className="paths">
                {p.changed.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <label className="check">
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {t("Remove these too")}
              </label>
            </>
          )}
        </>
      )}
    </Modal>
  );
}

/** Edit the text files a mod keeps its options in. */
export function Options({ id, name, paths, onClose }: { id: string; name: string; paths: string[]; onClose: () => void }) {
  const s = useStore();
  const [path, setPath] = useState(paths[0]);
  const [was, setWas] = useState<string | null>(null);
  const [now, setNow] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // A form where the file is a list of options; the plain text is always one click away.
  const [plain, setPlain] = useState(false);
  const form = !plain && /\.(ini|cfg|conf|toml)$/i.test(path) && fields(now).length > 0;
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
      s.toast(t("{name} saved", { name: base(path) }));
      onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      wide
      title={t("{name} settings", { name })}
      onClose={onClose}
      locked={busy}
      foot={
        <>
          <Button onClick={onClose} disabled={busy}>
            {changed ? t("Discard changes") : t("Close")}
          </Button>
          <Button kind="main" busy={busy} disabled={!changed} onClick={save}>
            {t("Save")}
          </Button>
        </>
      }
    >
      {paths.length > 1 && (
        <select value={path} disabled={changed} onChange={(e) => setPath(e.target.value)} aria-label={t("File")}>
          {paths.map((p) => (
            <option key={p} value={p}>
              {base(p)}
            </option>
          ))}
        </select>
      )}
      {error && (
        <p className="bad-text" role="alert">
          {tr(error)}
        </p>
      )}
      {was !== null && /\.(ini|cfg|conf|toml)$/i.test(path) && fields(now).length > 0 && (
        <div className="row">
          <small className="path">{path}</small>
          <Button kind="quiet" onClick={() => setPlain(!plain)}>
            {plain ? t("Show as a form") : t("Edit as text")}
          </Button>
        </div>
      )}
      {was !== null && (form ? <IniForm key={path} text={now} onChange={setNow} /> : <textarea className="edit" spellCheck={false} aria-label={base(path)} value={now} onChange={(e) => setNow(e.target.value)} />)}
      <p className="soft">{t("Most mods read this when the game starts. What each line does is up to the mod's author.")}</p>
    </Modal>
  );
}

/** An own mod, one no source lists: its name, and other own mods to fold into it. */
function Own({ rec, matches }: { rec: Rec; matches: ModInfo[] }) {
  const s = useStore();
  const [name, setName] = useState(rec.info.name);
  const others = s.installed.filter((m) => m.record.id !== rec.id && m.record.info.source === "file" && m.record.runnerDir === rec.runnerDir);
  const after = async (f: () => Promise<unknown>, done: string) => {
    await s.attempt(f, done);
    await s.reload();
  };
  const save = () => {
    const now = name.trim();
    if (now && now !== rec.info.name) void after(() => api.renameMod(rec.id, now), t("Renamed"));
  };
  return (
    <div className="keep">
      <p className="soft">{t("Your own mod: Palm did not get it from a source. It still has a switch, a note, backups and undo, and updates once you enter where they come from below.")}</p>
      {matches.length > 0 && (
        <div className="match">
          <b>{t("Palm lists a mod by this name")}</b>
          <p className="soft">{t("If this is it, link them: the mod then has its page, its checks and its updates. Your files stay as they are, and the next update check offers the newest version.")}</p>
          <div className="row">
            {matches.map((m) => (
              <Button
                key={m.uid}
                kind="fix"
                icon={<Wrench size={15} />}
                title={m.repoUrl || m.page}
                onClick={() =>
                  void after(() => api.linkMod(rec.id, m.uid), t("Linked to {name}", { name: m.name }))
                    // Its version is unknown, so its source is asked at once: the row then shows what is out.
                    .then(() => s.checkUpdates())
                }
              >
                {t("This is {name} ({source})", { name: m.name, source: t(SOURCES[m.source] ?? m.source) })}
              </Button>
            ))}
          </div>
        </div>
      )}
      <label className="field">
        {t("Name")}
        <input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      </label>
      {others.length > 0 && (
        <label className="field">
          {t("Add the files of another own mod")}
          <select
            value=""
            onChange={(e) => {
              const o = others.find((m) => m.record.id === e.target.value);
              if (o) void after(() => api.mergeMods(rec.id, [o.record.id]), t("{name} is now part of {into}", { name: o.record.info.name, into: rec.info.name }));
            }}
          >
            <option value="" disabled>
              {t("Choose one")}
            </option>
            {others.map((m) => (
              <option key={m.record.id} value={m.record.id}>
                {m.record.info.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** Who decides about updates: "Keep this version", and "Change source" for another repository such as a fork. */
function Keep({ rec }: { rec: Rec }) {
  const s = useStore();
  const now = rec.updateFrom?.repoUrl ?? "";
  const [link, setLink] = useState(now);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    await s.attempt(f, done);
    await s.reload();
    setBusy(false);
  };
  return (
    <div className="keep">
      <div className="row">
        <Switch
          on={rec.keep}
          disabled={busy}
          label={t("Keep this version")}
          onChange={(v) => void run(() => api.setKeep(rec.id, v), v ? t("Palm keeps this version") : t("Updates for this mod are back on"))}
        />
        <b>{t("Keep this version")}</b>
      </div>
      <p className="soft">
        {rec.selfBuilt
          ? t("Its files changed since Palm installed them, for example a translation or your own build. Palm keeps this version and asks before any update.")
          : t("Leaves it out of Update all. A new version shows as a hint, and updating asks first.")}
      </p>
      <label className="field">
        {t("Updates come from")}
        <input value={link} placeholder={rec.info.repoUrl || "https://github.com/owner/name"} aria-label={t("Updates come from")} onChange={(e) => setLink(e.target.value)} />
      </label>
      <div className="row">
        <Button disabled={busy || !link.trim() || link.trim() === now} onClick={() => void run(() => api.setSource(rec.id, link.trim()), t("Updates now come from {link}", { link: link.trim() }))}>
          {t("Change source")}
        </Button>
        {now && (
          <Button
            kind="quiet"
            disabled={busy}
            onClick={() => {
              setLink("");
              void run(() => api.setSource(rec.id, null), t("Updates come from the mod's own listing again"));
            }}
          >
            {t("Use the original source")}
          </Button>
        )}
      </div>
      <p className="soft">{t("Paste a GitHub link, for example a fork with a translation. Palm then looks for updates there.")}</p>
    </div>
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
  if (!all || !s.boot.runner) return null;
  const stop = busy || s.boot.runner.running;
  const free = (name ?? "").trim();
  const save = () => void run("save", free, t("{name} saved", { name: free })).then((ok) => ok && setName(null));
  return (
    <div className="sets" role="group" aria-label={t("Mod sets")}>
      <b>{t("Mod sets")}</b>
      <Button
        kind={all.paused ? "main" : "plain"}
        disabled={stop}
        onClick={() => void (all.paused ? run("back", "", t("Your mods are back on")) : run("off", "", t("All mods are off. Turn them back on here.")))}
      >
        {all.paused ? t("Turn mods back on") : t("Turn all mods off")}
      </Button>
      <div className="chips">
        {all.sets.map((x) => (
          <span key={x.name} className="chip">
            <button type="button" aria-pressed={x.active} disabled={stop} title={t("Turn on only the mods in {name}", { name: x.name })} onClick={() => void run("use", x.name, t("{name} is on", { name: x.name }))}>
              {x.name}
            </button>
            {!brief && (
              <button type="button" className="icon" aria-label={t("Delete the set {name}", { name: x.name })} onClick={() => setDrop(x.name)}>
                <X size={13} />
              </button>
            )}
          </span>
        ))}
      </div>
      {!brief && (
        <Button kind="quiet" disabled={busy} onClick={() => setName("")}>
          {t("Save as a set")}
        </Button>
      )}
      {name !== null && (
        <Modal
          title={t("Save as a set")}
          onClose={() => setName(null)}
          foot={
            <Button kind="main" busy={busy} disabled={!free} onClick={save}>
              {all.sets.some((x) => x.name === free) ? t("Replace set") : t("Save set")}
            </Button>
          }
        >
          <label className="field">
            {t("Name")}
            <input data-focus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && free && save()} placeholder={t("Realistic")} />
          </label>
          <p className="soft">{t("Palm remembers which mods are on now. Choosing the set later turns exactly those on and every other mod off, including mods you add after today.")}</p>
        </Modal>
      )}
      {drop && (
        <Modal
          title={t("Delete the set {name}?", { name: drop })}
          onClose={() => setDrop("")}
          foot={
            <>
              <Button onClick={() => setDrop("")}>{t("Cancel")}</Button>
              <Button kind="danger" busy={busy} onClick={() => void run("delete", drop).then(() => setDrop(""))}>
                {t("Delete set")}
              </Button>
            </>
          }
        >
          <p>{t("Your mods stay installed and stay as they are.")}</p>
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
    void s.attempt(async () => s.setBoot(await api.saveSettings({ ...settings, notes })), now ? t("Note saved") : t("Note removed"));
  };
  return (
    <label className="field">
      {t("Your note")}
      <input
        maxLength={200}
        value={text}
        aria-label={t("Your note on {name}", { name })}
        placeholder={t("For example, the key that opens its menu")}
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
  const [editing, setEditing] = useState(false);
  const { record: r, state, health, options } = mod;
  // An own mod may be a listed one: Palm looks for a listing by its name, and the row says so.
  const own = r.info.source === "file";
  const [matches, setMatches] = useState<ModInfo[]>([]);
  useEffect(() => {
    // Once it is linked it is no longer an own mod, and the offer goes with that.
    if (own) void api.ownMatches(r.id).then(setMatches, () => setMatches([]));
    else setMatches([]);
  }, [own, r.id, s.catalogue]);
  const running = s.boot.runner?.running;
  const vise = r.info.uid === VISE && s.boot.runner?.vise;
  const on = isOn(mod, vise || null);
  const note = s.boot.settings.notes[r.info.uid];
  const hint = s.updates?.kept?.[r.id];
  const fresh = s.updates?.updates[r.id] ?? hint;
  return (
    <li className={`mod ${open ? "open" : ""} ${on ? "" : "dim"} ${fresh ? "has-update" : ""}`}>
      <div className="line">
        {r.info.repo ? (
          <button type="button" className="art-btn" title={t("Details of {name}", { name: r.info.name })} aria-label={t("Details of {name}", { name: r.info.name })} onClick={() => s.openMod(r.info.uid)}>
            <Art mod={r.info} />
          </button>
        ) : (
          <Art mod={r.info} />
        )}
        <div className="who">
          <b>
            {r.info.name}
            {(r.info.page || r.info.repoUrl) && (
              <button type="button" className="out" title={t("Original page")} aria-label={t("Original page of {name}", { name: r.info.name })} onClick={() => void s.attempt(() => api.openUrl(r.info.page || r.info.repoUrl))}>
                <ExternalLink size={14} />
              </button>
            )}
            {fresh && (
              <button type="button" className="pill" disabled={running || !!s.jobs[r.info.uid]} title={t("Update {name}", { name: r.info.name })} onClick={() => s.install({ key: r.info.uid, name: r.info.name })}>
                <ArrowUpCircle size={13} aria-hidden /> {t("Update: {version}", { version: fresh.tag })}
              </button>
            )}
          </b>
          <small>
            {[
              // A listed mod whose version nobody knows, such as one linked by hand, says so.
              r.version ?? (r.info.repo ? t("version unknown") : null),
              r.info.author || (r.info.source === "file" ? t("Own mod") : r.adopted && t("installed by hand")),
              r.selfBuilt ? t("Changed or self-built") : r.keep && t("Version kept"),
              on && mod.vodka.kind === "none" && t("Not tested on Vodka"),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          {note && <small className="mine">{note}</small>}
        </div>
        {matches.length > 0 && (
          <button type="button" className="health as-btn found" aria-expanded={open} title={t("Palm lists a mod by this name. Open to link them.")} onClick={() => setOpen(!open)}>
            <Wrench size={14} aria-hidden />
            {t("Mod recognised")}
            <ChevronDown size={14} aria-hidden />
          </button>
        )}
        {on && health.verdict !== "green" && (
          <button type="button" className={`health as-btn ${health.verdict}`} aria-expanded={open} title={open ? t("Hide what Palm found") : t("Show what Palm found")} onClick={() => setOpen(!open)}>
            <span className={`dot ${health.verdict === "red" ? "bad" : "warn"}`} />
            {verdictText(health)}
            <ChevronDown size={14} aria-hidden />
          </button>
        )}
        <WhatsNew mod={mod} />
        {(s.updates?.updates[r.id] || s.jobs[r.info.uid]) && <Get mod={r.info} />}
        {!vise && (state === "fixed" || state === "damaged" || state === "partly") && <small>{t(STATE[state])}</small>}
        {/* Always there, so the rows line up: a mod without a settings file has it greyed out. */}
        <button
          type="button"
          className="icon box"
          disabled={!options.length}
          aria-label={t("Settings of {name}", { name: r.info.name })}
          title={options.length ? t("Mod settings") : t("This mod has no settings file")}
          onClick={() => setEditing(true)}
        >
          <SlidersHorizontal size={17} />
        </button>
        {(vise || (state !== "fixed" && state !== "damaged")) && (
          <Switch
            on={on}
            disabled={busy || running}
            label={on ? t("Turn off {name}", { name: r.info.name }) : t("Turn on {name}", { name: r.info.name })}
            onChange={async (v) => {
              setBusy(true);
              await s.attempt(() => (vise ? api.toggleVise(v) : api.setEnabled(r.id, v)));
              await s.reload();
              setBusy(false);
            }}
          />
        )}
        <button type="button" className="icon" aria-expanded={open} aria-label={t("Details of {name}", { name: r.info.name })} onClick={() => setOpen(!open)}>
          <ChevronDown size={18} />
        </button>
      </div>
      {open && (
        <div className="more">
          <div className="row">
            <Category id={r.info.category} />
            <VodkaTag word={mod.vodka} />
            <small>{t("Installed {date}", { date: day(r.installedAt) })}</small>
          </div>
          {r.adopted && (
            <p className="soft">{t("This was already in your mods folder. Palm tracks this one file, but not any extra files the mod may use.")}</p>
          )}
          {r.needs.length > 0 && <p className="soft">{t("Needs {list}", { list: r.needs.map((n) => NEEDS[n] ?? n).join(", ") })}</p>}
          <Findings list={health.findings.filter((f) => f.level === "block" || f.level === "warn")} />
          {gameMoved(mod) && (
            <Button icon={<Check size={15} />} onClick={() => void s.attempt(() => api.stillWorks([r.id]), t("Noted")).then(s.reload)}>
              {t("It still works")}
            </Button>
          )}
          {own && <Own rec={r} matches={matches} />}
          <Note uid={r.info.uid} name={r.info.name} />
          <Keep rec={r} />
          <details>
            <summary>
              {r.files.some((f) => f.game)
                ? t("{files}, some in your game folder. They stay replaced until you uninstall this mod", { files: files(r.files.length) })
                : files(r.files.length)}
            </summary>
            <ul className="paths">
              {r.files.map((f) => (
                <li key={f.path}>
                  {f.path}
                  {f.backup ? ` ${t("(original kept)")}` : ""}
                </li>
              ))}
            </ul>
          </details>
          <div className="row">
            {r.info.repo && <Button onClick={() => s.openMod(r.info.uid)}>{t("Details")}</Button>}
            {r.info.page && (
              <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(r.info.page))}>
                {t("Original page")}
              </Button>
            )}
            {r.files[0] && (
              <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(r.files[0].path.replace(/[\\/][^\\/]+$/, "")))}>
                {t("Open folder")}
              </Button>
            )}
            <Button kind="danger" icon={<Trash2 size={15} />} onClick={onRemove} disabled={running}>
              {t("Uninstall")}
            </Button>
          </div>
        </div>
      )}
      {editing && <Options id={r.id} name={r.info.name} paths={options} onClose={() => setEditing(false)} />}
    </li>
  );
}

/** A record that is VISE or ViceHook itself: shown as a foundation, not as a mod. */
const isBase = (r: Rec) => r.info.uid === VISE || r.framework === "vise" || r.framework === "vicehook";

/** VISE or ViceHook as one package: version, update, on or off, and which mods need it. */
function Base({ f }: { f: Foundation }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = s.boot.runner?.running;
  const rec = s.installed.find((m) => m.record.id === f.record)?.record;
  const update = rec ? s.updates?.updates[rec.id] ?? s.updates?.kept?.[rec.id] : s.updates?.updates[`foundation:${f.id}`];
  const needed = f.neededBy.length > 0;
  const switchTo = async (on: boolean) => {
    setAsk(false);
    setBusy(true);
    await s.attempt(async () => {
      if (f.id === "vise") return api.toggleVise(on);
      if (rec) return api.setEnabled(rec.id, on);
      // The copy that is on, or the one parked, by its exact name.
      const file = f.files.find((p) => (on ? /\.(off|disabled)$/i.test(p) || /[\\/]\.disabled[\\/]/.test(p) : /[\\/]vicehook\.dll$/i.test(p)));
      if (file) await api.toggleFile(file, on);
    });
    await s.reload();
    setBusy(false);
  };
  const adopt = async () => {
    setBusy(true);
    await s.attempt(() => api.adoptBase(f.id), t("Palm now manages it"));
    await s.reload();
    setBusy(false);
  };
  const state = !f.present
    ? f.id === "vicehook" && f.viaVise
      ? t("Not installed by itself. VISE brings a ViceHook bridge, so mods that need ViceHook still load.")
      : t("Not installed")
    : [f.version ?? t("version unknown"), rec ? (rec.adopted ? t("managed by Palm") : t("installed by Palm")) : t("installed by hand")].join(" · ");
  return (
    <li className={`mod base ${open ? "open" : ""} ${f.present && !f.enabled ? "dim" : ""} ${update && f.present ? "has-update" : ""}`}>
      <div className="line">
        <div className="who">
          <b>
            {f.name}
            {update && f.present && (
              <button type="button" className="pill" disabled={running || !!s.jobs[f.uid]} title={t("Update {name}", { name: f.name })} onClick={() => s.install({ key: f.uid, name: f.name })}>
                <ArrowUpCircle size={13} aria-hidden /> {t("Update: {version}", { version: update.tag })}
              </button>
            )}
          </b>
          <small>{state}</small>
          <small>{needed ? t("Needed by: {list}", { list: f.neededBy.join(", ") }) : t("No installed mod names it as needed.")}</small>
          {f.id === "vicehook" && f.present && f.enabled && f.viaVise && <small>{t("Runs side by side with VISE: VISE notices this ViceHook and leaves its own bridge out.")}</small>}
        </div>
        {update && f.present && (
          <Button kind="main" icon={<Download size={15} />} disabled={running || !!s.jobs[f.uid]} onClick={() => s.install({ key: f.uid, name: f.name })}>
            {t("Update to {version}", { version: update.tag })}
          </Button>
        )}
        {!f.present && (needed || f.id === "vise") && !(f.id === "vicehook" && f.viaVise) && <Get mod={{ uid: f.uid, name: f.name }} />}
        {f.id === "vise" && f.present && !f.files.some((p) => /xinput1_4\.dll/i.test(p)) && (
          <Button kind="fix" icon={<Wrench size={15} />} disabled={busy || running || !!s.jobs[f.uid]} title={t("Its loader file xinput1_4.dll is missing, so it cannot load")} onClick={() => s.install({ key: f.uid, name: f.name })}>
            {t("Repair")}
          </Button>
        )}
        {f.present && !rec && f.enabled && (
          <Button kind="fix" icon={<Wrench size={15} />} disabled={busy || running} title={t("Palm then manages {name} like a mod it installed: with uninstall, backups and undo. No file is changed.", { name: f.name })} onClick={() => void adopt()}>
            {t("Let Palm manage it")}
          </Button>
        )}
        {f.present && (
          <Switch
            on={f.enabled}
            disabled={busy || running}
            label={f.enabled ? t("Turn off {name}", { name: f.name }) : t("Turn on {name}", { name: f.name })}
            onChange={(v) => (!v && needed ? setAsk(true) : void switchTo(v))}
          />
        )}
        {f.present && (
          <button type="button" className="icon" aria-expanded={open} aria-label={t("Details of {name}", { name: f.name })} onClick={() => setOpen(!open)}>
            <ChevronDown size={18} />
          </button>
        )}
      </div>
      <Menus f={f} />
      {open && (
        <div className="more">
          <p className="soft">{f.id === "vise" ? t("VISE loads the plugins in plugins and the scripts in scripts. It is not a mod but the ground mods stand on.") : t("ViceHook loads the .asi files beside it in mods. It is not a mod but the ground mods stand on.")}</p>
          {!rec && <p className="soft">{t("Installed by hand: Palm shows it and can switch and update it. Let Palm manage it adds uninstall, backups and undo, and changes no file.")}</p>}
          <details open>
            <summary>{files(f.files.length)}</summary>
            <ul className="paths">
              {f.files.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </details>
          <div className="row">
            <Button onClick={() => s.openMod(f.uid)}>{t("Details")}</Button>
            <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(`https://github.com/${f.uid.replace(/^github:/, "")}`))}>
              {t("Original page")}
            </Button>
            {f.files[0] && (
              <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(dirOf(f.files[0])))}>
                {t("Open folder")}
              </Button>
            )}
          </div>
        </div>
      )}
      {ask && (
        <Modal
          title={t("Turn off {name}?", { name: f.name })}
          onClose={() => setAsk(false)}
          foot={
            <>
              <Button onClick={() => setAsk(false)}>{t("Cancel")}</Button>
              <Button kind="danger" onClick={() => void switchTo(false)}>
                {t("Turn off anyway")}
              </Button>
            </>
          }
        >
          <p>{t("These mods need {name} and stop working until you turn it back on:", { name: f.name })}</p>
          <ul className="paths">
            {f.neededBy.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Modal>
      )}
    </li>
  );
}

const dirOf = (p: string) => p.replace(/[\\/][^\\/]+$/, "");
const folderOf = (p: string) => p.replace(/[\\/][^\\/]+$/, "").replace(/^.*[\\/]/, "");

/** The standing check of the runner's folders: one place per file. */
export function Places({ list }: { list: Spot[] }) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    await s.attempt(f, done);
    await s.reload();
    setBusy(false);
  };
  if (!list.length) return null;
  const stop = busy || s.boot.runner?.running;
  const button = (fix: Spot["fix"]) => {
    switch (fix.action) {
      case "park":
        return <Button disabled={stop} onClick={() => void run(() => api.toggleFile(fix.path, false), t("That copy is off"))}>{t("Turn off the copy in {folder}", { folder: folderOf(fix.path) })}</Button>;
      case "move":
        return <Button disabled={stop} onClick={() => void run(() => api.moveFile(fix.path), t("Moved"))}>{t("Move to {folder}", { folder: folderOf(fix.to) })}</Button>;
      case "get":
        return <Button kind="main" disabled={stop || !!s.jobs[fix.uid]} onClick={() => s.install({ key: fix.uid, name: fix.name })}>{t("Get {name}", { name: fix.name })}</Button>;
    }
  };
  return (
    <section>
      <h2>{t("Your folders")}</h2>
      <ul className="findings">
        {list.map((x, i) => (
          <li key={i} className="warn">
            <div>
              <b>{tr(x.title)}</b>
              <p>{tr(x.detail)}</p>
              <ul className="paths">
                {x.files.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <div className="row">{button(x.fix)}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Files in the runner's folders that Palm does not manage yet. Not a list of their own: each is a row in
 * Your mods with one click to resolve it. Files recognised as the same mod form one row. */
function Unmanaged({ list }: { list: Loose[] }) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState("");
  const run = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    await s.attempt(f, done);
    await s.reload();
    setBusy(false);
  };
  if (!list.length) return null;
  const stop = busy || s.boot.runner?.running;
  const by = new Map<string, Loose[]>();
  for (const f of list) by.set(f.known?.uid ?? f.path, [...(by.get(f.known?.uid ?? f.path) ?? []), f]);
  const groups = [...by.values()];
  return (
    <ul className="mods" aria-label={t("Not managed yet")}>
        {groups.map((g) => {
          const [f] = g;
          const k = f.known;
          const on = g.some((x) => x.enabled);
          const about = k
            ? k.exact
              ? k.version
                ? t("Version {version}. Manage it to get updates.", { version: k.version })
                : t("Matches a release Palm knows.")
              : t("Changed or self-built: it matches no release Palm knows. Managing it keeps this version.")
            : t("Not managed yet. One click makes it your own mod, with a name, a note, a switch and backups.");
          const open = shown === f.path;
          return (
            <li key={f.path} className={`mod loose ${open ? "open" : ""} ${on ? "" : "dim"}`}>
              <div className="line">
                <div className="who">
                  <b>{k ? t("{name}, installed by hand", { name: k.name }) : f.name.replace(/\.[^.]+$/, "")}</b>
                  <small>
                    {[about, g.map((x) => x.name).join(", "), size(g.reduce((n, x) => n + x.size, 0)), g.some((x) => x.shadowed) && t("Skipped, because another file has the same name")]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
                <Button kind="fix" icon={<Wrench size={15} />} disabled={stop} title={t("Palm then manages it: with a name, a note, backups, undo and uninstall. No file is changed.")} onClick={() => void run(() => api.adopt(g.map((x) => x.path)), t("Palm now manages it"))}>
                  {k ? t("Manage") : t("Make it my own mod")}
                </Button>
                <Switch
                  on={on}
                  disabled={stop}
                  label={on ? t("Turn off {name}", { name: k?.name ?? f.name }) : t("Turn on {name}", { name: k?.name ?? f.name })}
                  onChange={(v) => void run(async () => {
                    for (const x of g.filter((x) => x.enabled !== v)) await api.toggleFile(x.path, v);
                  })}
                />
                <button type="button" className="icon" aria-expanded={open} aria-label={t("Details of {name}", { name: k?.name ?? f.name })} onClick={() => setShown(open ? "" : f.path)}>
                  <ChevronDown size={18} />
                </button>
              </div>
              {open && (
                <div className="more">
                  <p className="soft">
                    {f.slot === "native"
                      ? t("Palm found this in a mods folder. The runner or ViceHook loads it when the game starts.")
                      : t("Palm found this in a folder VISE loads when the game starts.")}{" "}
                    {t("Palm did not install it, so it knows no version and no source.")}
                  </p>
                  <ul className="paths">
                    {g.map((x) => (
                      <li key={x.path}>{x.path}</li>
                    ))}
                  </ul>
                  <div className="row">
                    {k && <Button onClick={() => s.openMod(k.uid)}>{t("Details")}</Button>}
                    <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(dirOf(f.path)))}>
                      {t("Open folder")}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
    </ul>
  );
}

const SORTS: Record<string, string> = { attention: en("Problems first"), name: en("Name"), changed: en("Last changed"), type: en("Type of mod") };
const VERDICT = { red: 0, yellow: 1, green: 2 };
const typeOf = (m: Installed) => t(CATEGORIES[m.record.info.category] ?? "Other");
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
  const [bases, setBases] = useState<Foundation[]>([]);
  const [spots, setSpots] = useState<Spot[]>([]);
  useEffect(() => void api.placeCheck().then(setSpots, () => setSpots([])), [s.tick]);
  kept.sort = sort;
  useEffect(() => void api.modFiles().then((f) => setLoose(f.filter((x) => !x.owner)), () => setLoose([])), [s.tick]);
  useEffect(() => void api.foundations().then(setBases, () => setBases([])), [s.tick]);
  // An own mod may be a listed one. Finding that out needs the catalogue, which Discover loads; here it is asked for.
  const anyOwn = s.installed.some((m) => m.record.info.source === "file");
  useEffect(() => {
    if (anyOwn && !s.catalogue && !s.loading) void s.refreshCatalogue(false);
  }, [anyOwn, s.catalogue, s.loading]);
  // Keys two mods share: the number on the Key bindings tab.
  const [shared, setShared] = useState(0);
  useEffect(() => void api.keybindings().then((k) => setShared(clashes(k).length), () => setShared(0)), [s.tick, s.catalogue]);
  const shownBases = bases.filter((f) => f.present || f.neededBy.length > 0 || f.id === "vise");
  // Loaders put there by hand that have an update: part of the Updates tab too.
  const baseUpdates = bases.filter((f) => f.present && !f.record && s.updates?.updates[`foundation:${f.id}`]);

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
  const found = s.installed.filter((m) => !isBase(m.record) && words.every((w) => text(m).includes(w))).sort((a, b) => order[sort](a, b) || byName(a, b));
  const hand = loose.filter((f) => words.every((w) => `${f.name} ${f.known?.name ?? ""}`.toLowerCase().includes(w)));
  const parts: Record<string, Installed[]> = {
    all: found,
    attention: found.filter((m) => isOn(m, vise) && m.health.verdict !== "green"),
    updates: found.filter((m) => s.updates?.updates[m.record.id] || s.updates?.kept?.[m.record.id]),
    off: found.filter((m) => !isOn(m, vise)),
    keys: [],
  };
  const view = s.views.installed && s.views.installed in parts ? s.views.installed : "all";
  const list = parts[view];
  const groups = sort === "type" ? [...new Set(list.map(typeOf))].map((t) => [t, list.filter((m) => typeOf(m) === t)] as const) : [["", list] as const];
  const waiting = s.installed.filter((m) => s.updates?.updates[m.record.id] && !s.jobs[m.record.info.uid] && !(s.boot.settings.loadersByHand && isBase(m.record)));
  const none: Record<string, [string, string]> = {
    attention: [spots.length ? t("No mod needs a look") : t("Nothing needs a look"), t("Palm found no problem with the mods that are on.")],
    updates: [t("No updates waiting"), t("Press Check for updates to ask again.")],
    off: [t("No mods are off"), t("Mods you switch off show up here.")],
  };
  const fromFile = async () => {
    const p = await pickMod();
    if (p) s.install({ key: p, name: base(p), from: { file: p } });
  };
  return (
    <>
      <Head
        title={t("Your mods")}
        text={
          s.boot.runner?.running
            ? t("{name} is running. Close the game to change your mods.", { name: s.boot.runner.name })
            : s.boot.targets.length > 1 && s.boot.runner
              ? t("Mods in {name}. Switch runner at the bottom left.", { name: s.boot.runner.name })
              : undefined
        }
      >
        {Object.keys(s.jobs).some((k) => k.includes(":\\")) && <small>{t("Installing your file")}</small>}
        {waiting.length > 1 && (
          <Button
            kind="main"
            icon={<Download size={16} />}
            disabled={s.boot.runner?.running}
            onClick={() => waiting.forEach((m) => s.install({ key: m.record.info.uid, name: m.record.info.name }))}
          >
            {t("Update all ({n})", { n: waiting.length })}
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
          {t("Check for updates")}
        </Button>
        <Button icon={<Package size={16} />} onClick={() => void fromFile()}>
          {t("Install from file")}
        </Button>
        <Button icon={<Share2 size={16} />} onClick={() => setSharing(true)}>
          {t("Share list")}
        </Button>
        {s.boot.targets.length > 1 && (
          <Button icon={<Copy size={16} />} onClick={() => setCopying(true)}>
            {s.boot.targets.length > 2 ? t("Copy to another runner") : t("Copy to {name}", { name: s.boot.targets[1].name })}
          </Button>
        )}
      </Head>
      <Tabs
        label={t("Show")}
        value={view}
        onChange={(v) => s.setView("installed", v)}
        items={[
          ["all", t("All mods"), parts.all.length],
          ["attention", t("Needs a look"), parts.attention.length + spots.length + hand.length],
          ["updates", t("Updates"), parts.updates.length + baseUpdates.length],
          ["off", t("Turned off"), parts.off.length],
          ["keys", t("Key bindings"), shared],
        ]}
      />
      {view === "keys" && <Keys />}
      {(view === "all" || view === "attention") && !words.length && <Places list={spots} />}
      {((view === "all" && shownBases.length > 0) || (view === "updates" && baseUpdates.length > 0)) && !words.length && (
        <section>
          <h2>{t("Foundations")}</h2>
          <ul className="mods">
            {(view === "all" ? shownBases : baseUpdates).map((f) => (
              <Base key={f.id} f={f} />
            ))}
          </ul>
          <KeyClash list={bases} />
        </section>
      )}
      {view === "all" && !words.length && <GameMods />}
      {(view === "all" || view === "off") && <Sets />}
      {view !== "keys" && (s.installed.length > 0 || loose.length > 0) && (
        <div className="tools slim">
          <label className="search">
            <Search size={17} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search your mods and notes")} aria-label={t("Search installed mods")} />
            {q && (
              <button type="button" className="icon" aria-label={t("Clear search")} onClick={() => setQ("")}>
                <X size={16} />
              </button>
            )}
          </label>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t("Sort by")}>
            {Object.entries(SORTS).map(([id, name]) => (
              <option key={id} value={id}>
                {t(name)}
              </option>
            ))}
          </select>
        </div>
      )}
      {(view === "all" || view === "attention") && <Unmanaged list={hand} />}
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
      {!list.length &&
        view !== "keys" &&
        !(hand.length && (view === "all" || view === "attention")) &&
        (q ? (
          <Empty title={t("No mods match")} text={t("Try fewer words or another tab.")}>
            <Button onClick={() => setQ("")}>{t("Clear search")}</Button>
          </Empty>
        ) : view !== "all" ? (
          !(view === "updates" && baseUpdates.length) && <Empty title={none[view][0]} text={none[view][1]} />
        ) : (
          <Empty title={t("Nothing installed yet")} text={t("Mods you install appear here, where you can switch them off or remove them. You can also drop a mod file on this window.")}>
            <Button kind="main" onClick={() => s.go("discover")}>
              {t("Discover mods")}
            </Button>
          </Empty>
        ))}
      {removing && <Remove mod={removing} onClose={() => setRemoving(null)} />}
      {sharing && <Share onClose={() => setSharing(false)} />}
      {copying && <Transfer onClose={() => setCopying(false)} />}
    </>
  );
}
