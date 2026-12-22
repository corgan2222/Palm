import { useEffect, useState, type ReactNode } from "react";
import { Boxes, Check, Copy, Download, ExternalLink, FolderOpen, FolderSearch, Gamepad2, Keyboard, Layers, Package, RefreshCw, Search, Share2, SlidersHorizontal, Trash2, TriangleAlert, Wrench, X } from "lucide-react";
import { api, CATEGORIES, day, pickMod, SOURCES, VICEHOOK, VISE, type Foundation, type Installed, type Loose, type ModInfo, type Spot } from "../api";
import { Art, Button, Category, Empty, Findings, gameMoved, Get, Head, Modal, Switch, Tabs, useStore, verdictText, VodkaTag } from "../ui";
import { GameMods } from "./GameMods";
import { Base, Keep, Note, Options, Own, Places, Remove, Sets, Unmanaged, WhatsNew } from "./Installed";
import { clashes, Keys } from "./Keys";
import { KeyClash } from "./Loaders";
import { Share } from "./Share";
import { Transfer } from "./Transfer";
import { en, t, tn, tr } from "../i18n";

const NEEDS: Record<string, string> = { vise: "VISE", vicehook: "ViceHook", "scripthook-vi": "ScriptHook VI" };
const SORTS: Record<string, string> = { name: en("Name"), changed: en("Last changed"), type: en("Type of mod"), attention: en("Problems first") };
const VERDICT = { red: 0, yellow: 1, green: 2 };
const TABS = ["all", "enabled", "disabled", "updates"];
const TOOLS = ["tools", "sets", "keys", "loaders", "folders", "game", "share", "copy"];
// Kept while the app runs.
const kept = { sort: "name", tab: "all" };

const typeOf = (m: Installed) => t(CATEGORIES[m.record.info.category] ?? "Other");
const isVise = (m: Installed) => m.record.info.uid === VISE || m.record.framework === "vise";
const asks = (m: Installed) => m.health.verdict !== "green";

/** Whether the mod's files are switched on. Whether the runner loads them is `active`, which the backend reads from the disk. */
function useSwitch(mod: Installed) {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const [needy, setNeedy] = useState<string[]>([]);
  const { record: r, state } = mod;
  const vise = isVise(mod) && s.boot.runner?.vise;
  const on = vise ? vise.enabled : state !== "off";
  const run = async (v: boolean) => {
    setNeedy([]);
    setBusy(true);
    await s.attempt(() => (vise ? api.toggleVise(v) : api.setEnabled(r.id, v)));
    await s.reload();
    setBusy(false);
  };
  const flip = async (v: boolean) => {
    // Turning a loader off stops every mod that needs it, so those are named first.
    const base = !v && r.framework ? (await api.foundations().catch(() => [])).find((f) => f.record === r.id) : undefined;
    if (base?.neededBy.length) setNeedy(base.neededBy);
    else await run(v);
  };
  const can = !!vise || (state !== "fixed" && state !== "damaged");
  return {
    on,
    can,
    control: can && (
      <Switch on={on} disabled={busy || s.boot.runner?.running} label={on ? t("Turn off {name}", { name: r.info.name }) : t("Turn on {name}", { name: r.info.name })} onChange={(v) => void flip(v)} />
    ),
    confirm: needy.length > 0 && (
      <Modal
        title={t("Turn off {name}?", { name: r.info.name })}
        onClose={() => setNeedy([])}
        foot={
          <>
            <Button onClick={() => setNeedy([])}>{t("Cancel")}</Button>
            <Button kind="danger" onClick={() => void run(false)}>
              {t("Turn off anyway")}
            </Button>
          </>
        }
      >
        <p>{t("These mods need {name} and stop working until you turn it back on:", { name: r.info.name })}</p>
        <ul className="paths">
          {needy.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </Modal>
    ),
  };
}

/** Enabled only when the runner loads it. One that is switched on but not loaded says so. */
function Status({ mod, on }: { mod: Installed; on: boolean }) {
  const [look, word] = mod.active ? ["on", t("Enabled")] : on ? ["idle", t("Not loading")] : ["", t("Disabled")];
  return (
    <span className={`mod-status ${look}`} title={on && mod.idle ? tr(mod.idle) : undefined}>
      {word}
    </span>
  );
}

function Tile({ mod, update, onOpen }: { mod: Installed; update: boolean; onOpen: () => void }) {
  const s = useStore();
  const { record: r } = mod;
  const sw = useSwitch(mod);
  return (
    <article className={`card own ${mod.active ? "" : "dim"}`}>
      <Art mod={r.info} />
      <div className="info">
        <Category id={r.info.category} />
        <h3>
          <button type="button" title={r.info.name} onClick={onOpen}>
            {r.info.name}
          </button>
        </h3>
        <small className="author">{r.info.author || (r.info.source === "file" ? t("Own mod") : t("Unknown author"))}</small>
        <div className="by">
          <span className="row">
            <Status mod={mod} on={sw.on} />
            {sw.on && asks(mod) && <TriangleAlert size={15} className={mod.health.verdict} aria-label={verdictText(mod.health)} />}
          </span>
          {s.jobs[r.info.uid] ? (
            <Get mod={r.info} />
          ) : update ? (
            <Button kind="main" disabled={s.boot.runner?.running} onClick={() => s.install({ key: r.info.uid, name: r.info.name })}>
              {t("Update")}
            </Button>
          ) : (
            sw.control
          )}
        </div>
      </div>
      {sw.confirm}
    </article>
  );
}

/** Everything about one mod: what people look for first, the rest under Advanced. */
function Panel({ mod, onClose }: { mod: Installed; onClose: () => void }) {
  const s = useStore();
  const { record: r, health, options, state } = mod;
  const sw = useSwitch(mod);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const own = r.info.source === "file";
  // An own mod may be a listed one: Palm looks for a listing by its name.
  const [matches, setMatches] = useState<ModInfo[]>([]);
  useEffect(() => {
    if (own) void api.ownMatches(r.id).then(setMatches, () => setMatches([]));
    else setMatches([]);
  }, [own, r.id, s.catalogue]);
  const running = s.boot.runner?.running;
  const fresh = s.updates?.updates[r.id] ?? s.updates?.kept?.[r.id];
  const page = r.info.page || r.info.repoUrl;
  const open = (f: () => Promise<unknown>) => void s.attempt(f);
  const problems = health.findings.filter((f) => f.level === "block" || f.level === "warn");
  const notes = health.findings.filter((f) => f.level === "unknown");
  const listed = (id: string) => s.catalogue?.mods.find((m) => m.uid === `gta6mods:${id}` || m.uid === `gta6modsfr:${id}` || m.uid.endsWith(`/${id}`));
  const needs = r.needs
    .filter((n) => !n.startsWith("file:") && !n.startsWith("program:"))
    .map((n) => (n.startsWith("mod:") ? (listed(n.slice(4))?.name ?? n.slice(4)) : (NEEDS[n] ?? n)));
  const missing = problems.filter((f) => f.fix === "mods").flatMap((f) => f.mods).map(listed).filter((m) => !!m);
  const stillWorks = gameMoved(mod) && (
    <Button icon={<Check size={15} />} onClick={() => void s.attempt(() => api.stillWorks([r.id]), t("Noted")).then(s.reload)}>
      {t("It still works")}
    </Button>
  );
  const moved = problems.some((f) => f.fix === "seen");
  const folder = r.files[0]?.path.replace(/[\\/][^\\/]+$/, "");
  return (
    <Modal
      side
      glass
      title={r.info.name}
      onClose={onClose}
      foot={
        <>
          <Button kind="danger" icon={<Trash2 size={15} />} disabled={running} onClick={() => setRemoving(true)}>
            {t("Uninstall")}
          </Button>
          {options.length > 0 && (
            <Button icon={<SlidersHorizontal size={15} />} onClick={() => setEditing(true)}>
              {t("Mod settings")}
            </Button>
          )}
        </>
      }
    >
      <Art mod={r.info} />
      <div className="state">
        <div>
          <Status mod={mod} on={sw.on} />
          <p className="soft">
            {mod.active
              ? state === "fixed"
                ? t("It has no switch: it is active while it is installed.")
                : state === "partly"
                  ? t("Part of it is switched off.")
                  : s.boot.runner?.custom
                    ? t("Its files are in place and switched on in your folder.")
                    : t("{name} loads it when the game starts.", { name: s.boot.runner?.name ?? "" })
              : sw.on
                ? t("It is switched on, but it does not load: {why}.", { why: tr(mod.idle) })
                : t("It stays installed and does nothing until you turn it on.")}
          </p>
        </div>
        {sw.control}
      </div>
      {fresh && (
        <div className="state update">
          <div>
            <b>{t("Version {version} is out", { version: fresh.tag })}</b>
            <p className="soft">{t("You have {version}.", { version: r.version ?? t("an unknown version") })}</p>
          </div>
          <WhatsNew mod={mod} />
          {s.jobs[r.info.uid] ? (
            <Get mod={r.info} />
          ) : (
            <Button kind="main" icon={<Download size={15} />} disabled={running} onClick={() => s.install({ key: r.info.uid, name: r.info.name })}>
              {t("Update")}
            </Button>
          )}
        </div>
      )}
      {sw.on && problems.length > 0 && (
        <>
          <Findings list={problems} />
          <div className="row">
            {problems.some((f) => f.fix === "vise") && <Get mod={{ uid: VISE, name: "VISE" }} />}
            {problems.some((f) => f.fix === "vicehook") && <Get mod={{ uid: VICEHOOK, name: "ViceHook" }} />}
            {missing.map((m) => (
              <Button key={m.uid} icon={<Download size={15} />} disabled={!!s.jobs[m.uid]} onClick={() => s.install({ key: m.uid, name: m.name })}>
                {t("Get {name}", { name: m.name })}
              </Button>
            ))}
            {moved && stillWorks}
          </div>
        </>
      )}
      {r.info.summary && <p>{r.info.summary}</p>}
      <dl className="facts">
        <dt>{t("Version")}</dt>
        <dd>{r.version ?? t("unknown")}</dd>
        <dt>{t("Author")}</dt>
        <dd>{r.info.author || t("unknown")}</dd>
        <dt>{t("Source")}</dt>
        <dd>
          {page ? (
            <button type="button" className="src-link" onClick={() => open(() => api.openUrl(page))}>
              {t(SOURCES[r.info.source] ?? r.info.source)} <ExternalLink size={13} aria-hidden />
            </button>
          ) : own ? (
            t("A file from this PC")
          ) : (
            t(SOURCES[r.info.source] ?? r.info.source)
          )}
        </dd>
        <dt>{t("Dependencies")}</dt>
        <dd>{needs.join(", ") || t("None known")}</dd>
        <dt>{t("Installed")}</dt>
        <dd>
          {day(r.installedAt)}
          {r.adopted ? `, ${t("installed by hand")}` : ""}
        </dd>
        <dt>{t("Type of mod")}</dt>
        <dd>{typeOf(mod)}</dd>
      </dl>
      <Note uid={r.info.uid} name={r.info.name} />
      {matches.length > 0 && <Own rec={r} matches={matches} />}
      <details>
        <summary>{t("Advanced")}</summary>
        <div className="advanced">
          <div className="row">
            <VodkaTag word={mod.vodka} />
            {r.info.repo && <Button onClick={() => s.openMod(r.info.uid)}>{t("Full page")}</Button>}
            {folder && (
              <Button icon={<FolderOpen size={15} />} onClick={() => open(() => api.reveal(folder))}>
                {t("Open folder")}
              </Button>
            )}
          </div>
          {r.adopted && <p className="soft">{t("This was already in your mods folder. Palm tracks this one file, but not any extra files the mod may use.")}</p>}
          {own && !matches.length && <Own rec={r} matches={matches} />}
          <Keep rec={r} />
          <h3>{tn(r.files.length, "1 file", "{n} files")}</h3>
          {r.files.some((f) => f.game) && <p className="soft">{t("Some are in your game folder. They stay replaced until you uninstall this mod.")}</p>}
          <ul className="paths">
            {r.files.map((f) => (
              <li key={f.path}>
                {f.path}
                {f.backup ? ` ${t("(original kept)")}` : ""}
              </li>
            ))}
          </ul>
          {notes.length > 0 && (
            <>
              <h3>{t("Notes")}</h3>
              <Findings list={notes} />
              {!moved && stillWorks}
            </>
          )}
        </div>
      </details>
      {sw.confirm}
      {editing && <Options id={r.id} name={r.info.name} paths={options} onClose={() => setEditing(false)} />}
      {removing && <Remove mod={mod} onClose={() => setRemoving(false)} />}
    </Modal>
  );
}

export function Library() {
  const s = useStore();
  const [shown, setShown] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState(kept.sort);
  const [loose, setLoose] = useState<Loose[]>([]);
  const [bases, setBases] = useState<Foundation[]>([]);
  const [spots, setSpots] = useState<Spot[]>([]);
  // Keys two mods share.
  const [shared, setShared] = useState(0);
  useEffect(() => void api.placeCheck().then(setSpots, () => setSpots([])), [s.tick]);
  useEffect(() => void api.modFiles().then((f) => setLoose(f.filter((x) => !x.owner)), () => setLoose([])), [s.tick]);
  useEffect(() => void api.foundations().then(setBases, () => setBases([])), [s.tick]);
  useEffect(() => void api.keybindings().then((k) => setShared(clashes(k).length), () => setShared(0)), [s.tick, s.catalogue]);
  // An own mod may be a listed one. Finding that out needs the catalogue, which Discover loads; here it is asked for.
  const anyOwn = s.installed.some((m) => m.record.info.source === "file");
  useEffect(() => {
    if (anyOwn && !s.catalogue && !s.loading) void s.refreshCatalogue(false);
  }, [anyOwn, s.catalogue, s.loading]);

  // One name says what the page shows: a tab, a tool open over it, or "attention", all mods with problems first.
  const asked = s.views.installed ?? "all";
  const tool = TOOLS.includes(asked) ? asked : "";
  const view = TABS.includes(asked) ? asked : tool ? kept.tab : "all";
  const order = asked === "attention" ? "attention" : sort;
  [kept.tab, kept.sort] = [view, sort];
  const show = (v: string) => s.setView("installed", v);
  const back = () => show(view);

  const update = (m: Installed) => !!(s.updates?.updates[m.record.id] ?? s.updates?.kept?.[m.record.id]);
  const baseUpdates = bases.filter((f) => f.present && !f.record && s.updates?.updates[`foundation:${f.id}`]);
  const tabs: Record<string, Installed[]> = {
    all: s.installed,
    enabled: s.installed.filter((m) => m.active),
    disabled: s.installed.filter((m) => !m.active),
    updates: s.installed.filter(update),
  };
  // By name: a few kinds share the name Other.
  const types = [...new Set(s.installed.map(typeOf))].sort((a, b) => a.localeCompare(b));
  const kind = types.includes(type) ? type : "";
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (m: Installed) => [m.record.info.name, m.record.info.author, typeOf(m), s.boot.settings.notes[m.record.info.uid]].join(" ").toLowerCase();
  const by: Record<string, (a: Installed, b: Installed) => number> = {
    name: () => 0,
    changed: (a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt),
    type: (a, b) => typeOf(a).localeCompare(typeOf(b)),
    attention: (a, b) => VERDICT[a.health.verdict] - VERDICT[b.health.verdict],
  };
  const list = tabs[view]
    .filter((m) => (!kind || typeOf(m) === kind) && words.every((w) => text(m).includes(w)))
    .sort((a, b) => by[order](a, b) || a.record.info.name.localeCompare(b.record.info.name));
  const waiting = s.installed.filter((m) => s.updates?.updates[m.record.id] && !s.jobs[m.record.info.uid] && !(s.boot.settings.loadersByHand && m.record.framework));
  const picked = s.installed.find((m) => m.record.id === shown);
  const strays = spots.length + loose.length;
  const none: Record<string, [string, string]> = {
    enabled: [t("No mods are enabled"), t("Turn a mod on and it shows up here once your runner loads it.")],
    disabled: [t("No mods are disabled"), t("Mods you turn off wait here until you want them back.")],
    updates: [t("No updates waiting"), t("Press Check for updates to ask again.")],
  };
  const fromFile = async () => {
    const p = await pickMod();
    if (p) s.install({ key: p, name: p.replace(/^.*[\\/]/, ""), from: { file: p } });
  };
  const other = s.boot.targets.length > 2 ? t("Copy to another runner") : t("Copy to {name}", { name: s.boot.targets.find((x) => !x.current)?.name ?? "" });
  const tools: [id: string, name: string, about: string, icon: ReactNode, count?: number][] = [
    ["sets", t("Mod sets"), t("Switch a whole selection of mods at once."), <Layers size={18} />],
    ["keys", t("Key bindings"), t("Which key opens what, and keys two mods share."), <Keyboard size={18} />, shared],
    ["loaders", t("Loaders"), t("VISE and ViceHook, which other mods run on."), <Boxes size={18} />, baseUpdates.length],
    ["folders", t("Files in your folders"), t("Mods put there by hand and files in the wrong place."), <FolderSearch size={18} />, strays],
    ["game", t("In the game's folder"), t("Mods with their own installer, such as graphics add-ons."), <Gamepad2 size={18} />],
    ["share", t("Share list"), t("Your mods as a list for a friend."), <Share2 size={18} />],
    ...(s.boot.targets.length > 1 ? [["copy", other, t("Take your mods along to another runner."), <Copy size={18} />] as [string, string, string, ReactNode]] : []),
  ];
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
        <Button icon={<Package size={16} />} onClick={() => void fromFile()}>
          {t("Install from file")}
        </Button>
        <Button icon={<Wrench size={16} />} onClick={() => show("tools")}>
          {t("Tools")}
        </Button>
      </Head>
      <Tabs
        label={t("Show")}
        value={view}
        onChange={show}
        items={[
          ["all", t("All mods"), tabs.all.length],
          ["enabled", t("Enabled"), tabs.enabled.length],
          ["disabled", t("Disabled"), tabs.disabled.length],
          ["updates", t("Updates"), tabs.updates.length + baseUpdates.length],
        ]}
      />
      {s.installed.length > 0 && (
        <div className="tools slim">
          <label className="search">
            <Search size={17} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search your mods")} aria-label={t("Search installed mods")} />
            {q && (
              <button type="button" className="icon" aria-label={t("Clear search")} onClick={() => setQ("")}>
                <X size={16} />
              </button>
            )}
          </label>
          {types.length > 1 && (
            <select value={kind} onChange={(e) => setType(e.target.value)} aria-label={t("Type of mod")}>
              <option value="">{t("All types")}</option>
              {types.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <select
            value={order}
            aria-label={t("Sort by")}
            onChange={(e) => {
              setSort(e.target.value);
              back();
            }}
          >
            {Object.entries(SORTS).map(([id, name]) => (
              <option key={id} value={id}>
                {t(name)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div key={view} className="page-swap">
        {view === "updates" && (
          <div className="row">
            <Button
              icon={<RefreshCw size={16} />}
              busy={busy}
              disabled={!s.installed.length && !bases.some((f) => f.present)}
              onClick={async () => {
                setBusy(true);
                await s.checkUpdates();
                setBusy(false);
              }}
            >
              {t("Check for updates")}
            </Button>
            {waiting.length > 1 && (
              <Button kind="main" icon={<Download size={16} />} disabled={s.boot.runner?.running} onClick={() => waiting.forEach((m) => s.install({ key: m.record.info.uid, name: m.record.info.name }))}>
                {t("Update all ({n})", { n: waiting.length })}
              </Button>
            )}
          </div>
        )}
        {view === "updates" && baseUpdates.length > 0 && (
          <ul className="mods">
            {baseUpdates.map((f) => (
              <Base key={f.id} f={f} />
            ))}
          </ul>
        )}
        {view === "all" && strays > 0 && !words.length && !kind && (
          <button type="button" className="strays" onClick={() => show("folders")}>
            <FolderSearch size={16} aria-hidden /> {tn(strays, "1 file in your mod folders is not managed by Palm yet", "{n} files in your mod folders are not managed by Palm yet")}
          </button>
        )}
        {list.length > 0 ? (
          <div className="grid">
            {list.map((m) => (
              <Tile key={m.record.id} mod={m} update={view === "updates"} onOpen={() => setShown(m.record.id)} />
            ))}
          </div>
        ) : tabs[view].length ? (
          <Empty title={t("No mods match")} text={t("Try fewer words, another type or another tab.")}>
            <Button
              onClick={() => {
                setQ("");
                setType("");
              }}
            >
              {t("Clear search")}
            </Button>
          </Empty>
        ) : view !== "all" ? (
          !(view === "updates" && baseUpdates.length) && <Empty title={none[view][0]} text={none[view][1]} />
        ) : (
          <Empty title={t("Nothing installed yet")} text={t("Mods you install appear here, where you can switch them off or remove them. You can also drop a mod file on this window.")}>
            <Button kind="main" onClick={() => s.go("discover")}>
              {t("Discover mods")}
            </Button>
          </Empty>
        )}
      </div>
      {picked && <Panel key={picked.record.id} mod={picked} onClose={() => setShown("")} />}
      {tool === "share" ? (
        <Share onClose={back} />
      ) : tool === "copy" ? (
        <Transfer onClose={back} />
      ) : (
        tool && (
          <Modal key={tool} glass wide={tool !== "tools"} title={tools.find(([id]) => id === tool)?.[1] ?? t("Tools")} onClose={back}>
            {tool === "tools" && (
              <ul className="toolbox">
                {tools.map(([id, name, about, icon, count]) => (
                  <li key={id}>
                    <button type="button" onClick={() => show(id)}>
                      {icon}
                      <span>
                        <b>{name}</b>
                        <small>{about}</small>
                      </span>
                      {!!count && <i>{count}</i>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {tool === "sets" && <Sets />}
            {tool === "keys" && <Keys />}
            {tool === "loaders" && (
              <>
                <ul className="mods">
                  {bases
                    .filter((f) => f.present || f.neededBy.length > 0 || f.id === "vise")
                    .map((f) => (
                      <Base key={f.id} f={f} />
                    ))}
                </ul>
                <KeyClash list={bases} />
              </>
            )}
            {tool === "folders" &&
              (strays ? (
                <>
                  <Places list={spots} />
                  <Unmanaged list={loose} />
                </>
              ) : (
                <Empty title={t("Everything is in its place")} text={t("Palm manages every mod file in your folders.")} />
              ))}
            {tool === "game" && <GameMods />}
          </Modal>
        )
      )}
    </>
  );
}
