import { useEffect, useMemo, useState } from "react";
import {
  Car,
  Gamepad2,
  Grid2x2,
  LayoutGrid,
  Link2,
  List,
  type LucideIcon,
  Map as MapIcon,
  Plug,
  Radio,
  RefreshCw,
  Rows3,
  Search,
  Shapes,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { ago, api, CATEGORIES, SOURCES, type Listed } from "../api";
import { Button, Empty, Ghosts, isNew, isToday, markSeen, Modal, ModCard, ModRow, ModWide, RunnerPick, shownList, Tabs, useStore } from "../ui";
import { en, t, tn, tr } from "../i18n";

const proof = (m: Listed) => ({ works: 6, early: 3, author: 2, none: 1, mixed: 0, broken: -6 })[m.vodka.kind];
const score = (m: Listed) => (m.image ? 8 : 0) + proof(m) + Math.log2(1 + m.stars + m.likes * 2 + m.vodka.yes);
export const byFeatured = (a: Listed, b: Listed) => score(b) - score(a);

const liked = (m: Listed) => m.stars + m.likes;
const SORTS: Record<string, [string, (a: Listed, b: Listed) => number]> = {
  featured: [en("Featured"), byFeatured],
  // Only GTA6-Mods.io counts downloads; the rest follow by how liked they are.
  downloads: [en("Most downloaded"), (a, b) => b.downloads - a.downloads || liked(b) - liked(a)],
  popular: [en("Most liked"), (a, b) => liked(b) - liked(a)],
  updated: [en("Recently updated"), (a, b) => (b.updated ?? "").localeCompare(a.updated ?? "")],
  listed: [en("Newest"), (a, b) => (b.listed ?? "").localeCompare(a.listed ?? "")],
  name: [en("Name"), (a, b) => a.name.localeCompare(b.name)],
};
const group = (c: string) => (c === "unsorted" ? "other" : c);
const ICONS: Record<string, LucideIcon> = {
  "": LayoutGrid,
  fun: Gamepad2,
  graphics: Sparkles,
  vehicles: Car,
  characters: Shirt,
  audio: Radio,
  maps: MapIcon,
  menus: SlidersHorizontal,
  hooks: Plug,
  fixes: Wrench,
  multiplayer: Users,
  other: Shapes,
};

/** How Discover lays its mods out. Kept across starts: it is a matter of taste, not of the moment. */
type View = "rows" | "tiles" | "wide" | "big";
const VIEWS: [View, string, LucideIcon][] = [
  ["rows", en("Compact list"), List],
  ["tiles", en("Tiles"), LayoutGrid],
  ["wide", en("List with pictures"), Rows3],
  ["big", en("Large tiles with the summary"), Grid2x2],
];
const VIEW_KEY = "palm.discover.view";

// Kept while the app runs, so going back from a mod lands on the same list.
const kept = { q: "", cat: "", sort: "listed", works: false, saved: false, fresh: false, today: false, hide: false, list: "", source: "" };
/** Open Discover on one filter alone. */
export const showOnly = (f: "saved" | "fresh") => Object.assign(kept, { q: "", cat: "", works: false, saved: false, fresh: false, today: false, hide: false, list: "", source: "", [f]: true });

export function Discover() {
  const s = useStore();
  const [q, setQ] = useState(kept.q);
  const [cat, setCat] = useState(kept.cat);
  const [sort, setSort] = useState(kept.sort);
  const [works, setWorks] = useState(kept.works);
  const [saved, setSaved] = useState(kept.saved);
  const [fresh, setFresh] = useState(kept.fresh);
  const [today, setToday] = useState(kept.today);
  const [hide, setHide] = useState(kept.hide);
  const lists = s.boot.settings.lists ?? {};
  const [list, setList] = useState(kept.list in lists ? kept.list : "");
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  // Only sources that are switched on, and your own links when there are any.
  const { settings } = s.boot;
  const used = s.boot.sources.filter((x) => (x.optional ? settings.sourcesOn.includes(x.id) : !settings.sourcesOff.includes(x.id))).map((x) => [x.id, x.name]);
  const sources = [...used, ...(settings.links.length ? [["link", t(SOURCES.link)]] : [])];
  const [source, setSource] = useState(sources.some(([id]) => id === kept.source) ? kept.source : "");
  Object.assign(kept, { q, cat, sort, works, saved, fresh, today, hide, list, source });

  const favs = s.boot.settings.favourites;
  const all = useMemo(() => s.catalogue?.mods ?? [], [s.catalogue]);
  // Every filter except the type, so each type's count says what choosing it would show.
  const matching = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const here = new Set(s.installed.map((i) => i.record.info.uid));
    return all
      .filter((m) => !works || m.vodka.kind === "works")
      .filter((m) => !saved || favs.includes(m.uid))
      .filter((m) => !fresh || isNew(m))
      .filter((m) => !today || isToday(m))
      .filter((m) => !hide || !here.has(m.uid))
      .filter((m) => !list || (lists[list] ?? []).includes(m.uid))
      .filter((m) => !source || m.source === source)
      .filter((m) => words.every((w) => `${m.name} ${m.summary} ${m.author}`.toLowerCase().includes(w)))
      .sort(SORTS[sort][1]);
  }, [all, q, sort, works, saved, fresh, today, hide, list, lists, source, favs, s.installed]);
  const shown = matching.filter((m) => !cat || group(m.category) === cat);
  shownList.uids = shown.map((m) => m.uid);
  useEffect(() => () => void (shownList.uids = []), []);
  // What is listed from now on counts as new the next time Palm starts.
  useEffect(() => markSeen, []);
  const cats = Object.keys(CATEGORIES).filter((c) => c !== "unsorted" && all.some((m) => group(m.category) === c));
  const filters: [name: string, on: boolean, set: (v: boolean) => void, title: string][] = [
    [t("New in 24 h"), today, setToday, t("First listed in the last 24 hours")],
    [t("New this week"), fresh, setFresh, t("First listed in the last seven days")],
    [t("Proven on Vodka"), works, setWorks, t("At least three testers, three in four say it works")],
    [t("Saved"), saved, setSaved, t("Mods you marked with the heart")],
    [t("Hide installed"), hide, setHide, t("Leave out mods you already have")],
  ];
  const reset = () => {
    setQ("");
    setCat("");
    setWorks(false);
    setSaved(false);
    setFresh(false);
    setToday(false);
    setHide(false);
    setList("");
    setSource("");
  };

  const add = async () => {
    setBusy(true);
    const ok = await s.attempt(async () => {
      const m = await api.addLink(link);
      await s.refreshCatalogue(false);
      s.openMod(m.uid);
    });
    setBusy(false);
    if (ok) setAdding(false);
  };

  const rail = !s.boot.settings.classicLayout;
  // Until one is chosen, each layout keeps the view it came with.
  const [picked, setPicked] = useState(localStorage.getItem(VIEW_KEY));
  const view: View = VIEWS.find(([id]) => id === picked)?.[0] ?? (rail ? "rows" : "tiles");
  const count = (c: string) => (c ? matching.filter((m) => group(m.category) === c).length : matching.length);
  const tools = (
    <div className="tools">
      {rail && <h1 className="ttl">{t("Discover")}</h1>}
      <label className="search">
        <Search size={19} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={all.length ? t("Search {n} GTA VI mods", { n: all.length }) : t("Search GTA VI mods")} aria-label={t("Search mods")} />
        {q && (
          <button type="button" className="icon" aria-label={t("Clear search")} onClick={() => setQ("")}>
            <X size={16} />
          </button>
        )}
      </label>
      {rail && <RunnerPick />}
      <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t("Sort by")} title={t("Sort by")}>
        {Object.entries(SORTS).map(([id, [name]]) => (
          <option key={id} value={id}>
            {t(name)}
          </option>
        ))}
      </select>
      {sources.length > 1 && (
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label={t("Source")}>
          <option value="">{t("All sources")}</option>
          {sources.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}
      {Object.keys(lists).length > 0 && (
        <select value={list} onChange={(e) => setList(e.target.value)} aria-label={t("Show a list")}>
          <option value="">{t("All mods, no list")}</option>
          {Object.keys(lists).map((l) => (
            <option key={l} value={l}>
              {t("List: {name}", { name: l })}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="icon box" aria-label={t("Add a mod by link")} title={t("Add a mod by link")} onClick={() => setAdding(true)}>
        <Link2 size={18} />
      </button>
      <button type="button" className="icon box" aria-label={t("Refresh")} title={t("Refresh")} disabled={s.loading} onClick={() => void s.refreshCatalogue(true)}>
        <RefreshCw size={18} className={s.loading ? "spin" : ""} />
      </button>
      <div className="views" role="group" aria-label={t("View")}>
        {VIEWS.map(([id, name, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            aria-label={t(name)}
            title={t(name)}
            onClick={() => {
              localStorage.setItem(VIEW_KEY, id);
              setPicked(id);
            }}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
    </div>
  );
  const chips = (
    <div className="chips" role="group" aria-label={t("Filters")}>
      {filters.map(([name, on, set, title]) => (
        <button key={name} type="button" aria-pressed={on} title={title} onClick={() => set(!on)}>
          {name}
        </button>
      ))}
      {(q || cat || list || source || filters.some((f) => f[1])) && (
        <Button kind="quiet" onClick={reset}>
          {t("Clear filters")}
        </Button>
      )}
      {rail && <small className="apart">{tn(shown.length, "1 mod", "{n} mods")}</small>}
    </div>
  );
  const notes = s.catalogue?.sources
    .filter((x) => x.error || x.stale)
    .map((x) => (
      <div key={x.id} className="note">
        <p>
          {x.error
            ? t("{source} could not be read: {why}", { source: s.boot.sources.find((i) => i.id === x.id)?.name ?? x.id, why: tr(x.error) })
            : t("{source} cannot be reached. Showing the list from {when}.", { source: s.boot.sources.find((i) => i.id === x.id)?.name ?? x.id, when: ago(x.fetchedAt) })}
        </p>
      </div>
    ));
  const results = shown.length ? (
    view === "rows" ? (
      <div className="mlist">
        <div className="mhead" aria-hidden>
          <span />
          <span>{t("Mod")}</span>
          <span>{t("Type")}</span>
          <span>{t("Version")}</span>
          <span>{t("Popularity")}</span>
          <span>{t("Updated")}</span>
        </div>
        {shown.map((m) => (
          <ModRow key={m.uid} mod={m} />
        ))}
      </div>
    ) : view === "wide" ? (
      <div className="rows">
        {shown.map((m) => (
          <ModWide key={m.uid} mod={m} />
        ))}
      </div>
    ) : (
      <div className={view === "big" ? "grid big" : "grid"}>
        {shown.map((m) => (
          <ModCard key={m.uid} mod={m} full={view === "big"} />
        ))}
      </div>
    )
  ) : s.loading || !s.catalogue ? (
    view === "rows" ? (
      <div className="mlist" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="mrow ghost" />
        ))}
      </div>
    ) : (
      <Ghosts n={9} />
    )
  ) : all.length ? (
    <Empty title={t("No mods match")} text={saved && !favs.length ? t("Press the heart on a mod to save it for later.") : t("Try fewer words or another category.")}>
      <Button onClick={reset}>{t("Show all mods")}</Button>
    </Empty>
  ) : (
    <Empty title={t("No mods to show")} text={t("No source could be read. Check your connection and refresh.")} />
  );

  return (
    <>
      {rail ? (
        <div className="disc">
          <section className="disc-main">
            {tools}
            <div className="cats" role="group" aria-label={t("Type of mod")}>
              {["", ...cats].map((c) => {
                const Icon = ICONS[c] ?? Shapes;
                return (
                  <button key={c || "all"} type="button" aria-pressed={cat === c} className={c ? `c-${c}` : ""} onClick={() => setCat(c)}>
                    <Icon size={17} aria-hidden />
                    <span>{c ? t(CATEGORIES[c]) : t("All mods")}</span>
                    <small>{count(c)}</small>
                  </button>
                );
              })}
            </div>
            {chips}
            {notes}
            {results}
          </section>
        </div>
      ) : (
        <>
          {tools}
          <Tabs label={t("Type of mod")} value={cat} onChange={setCat} items={["", ...cats].map((c) => [c, c ? t(CATEGORIES[c]) : t("All"), count(c)])} />
          {chips}
          {notes}
          {results}
        </>
      )}
      {adding && (
        <Modal
          title={t("Add a mod from GitHub")}
          onClose={() => setAdding(false)}
          foot={
            <Button kind="main" busy={busy} disabled={!link.trim()} onClick={add}>
              {t("Add mod")}
            </Button>
          }
        >
          <label className="field">
            {t("Repository address")}
            <input data-focus value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://github.com/author/mod" />
          </label>
          <p className="soft">{t("Nobody has reviewed mods you add yourself. Only add ones you trust.")}</p>
        </Modal>
      )}
    </>
  );
}
