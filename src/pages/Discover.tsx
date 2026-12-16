import { useMemo, useState } from "react";
import { Link2, RefreshCw, Search, X } from "lucide-react";
import { ago, api, CATEGORIES, type Listed } from "../api";
import { Button, Empty, Ghosts, Modal, ModCard, useStore } from "../ui";

const proof = (m: Listed) => ({ works: 6, early: 3, author: 2, none: 1, mixed: 0, broken: -6 })[m.vodka.kind];
const score = (m: Listed) => (m.image ? 8 : 0) + proof(m) + Math.log2(1 + m.stars + m.likes * 2 + m.vodka.yes);
export const byFeatured = (a: Listed, b: Listed) => score(b) - score(a);

const SORTS: Record<string, [string, (a: Listed, b: Listed) => number]> = {
  featured: ["Featured", byFeatured],
  updated: ["Recently updated", (a, b) => (b.updated ?? "").localeCompare(a.updated ?? "")],
  listed: ["Newest", (a, b) => (b.listed ?? "").localeCompare(a.listed ?? "")],
  name: ["Name", (a, b) => a.name.localeCompare(b.name)],
};
const group = (c: string) => (c === "unsorted" ? "other" : c);

// Kept while the app runs, so going back from a mod lands on the same list.
const kept = { q: "", cat: "", sort: "featured", works: false, saved: false };

export function Discover() {
  const s = useStore();
  const [q, setQ] = useState(kept.q);
  const [cat, setCat] = useState(kept.cat);
  const [sort, setSort] = useState(kept.sort);
  const [works, setWorks] = useState(kept.works);
  const [saved, setSaved] = useState(kept.saved);
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  Object.assign(kept, { q, cat, sort, works, saved });

  const favs = s.boot.settings.favourites;
  const all = useMemo(() => s.catalogue?.mods ?? [], [s.catalogue]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all
      .filter((m) => !cat || group(m.category) === cat)
      .filter((m) => !works || m.vodka.kind === "works")
      .filter((m) => !saved || favs.includes(m.uid))
      .filter((m) => words.every((w) => `${m.name} ${m.summary} ${m.author}`.toLowerCase().includes(w)))
      .sort(SORTS[sort][1]);
  }, [all, q, cat, sort, works, saved, favs]);
  const cats = Object.keys(CATEGORIES).filter((c) => c !== "unsorted" && all.some((m) => group(m.category) === c));
  const reset = () => {
    setQ("");
    setCat("");
    setWorks(false);
    setSaved(false);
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

  return (
    <>
      <div className="tools">
        <label className="search">
          <Search size={19} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${all.length || ""} GTA VI mods`} aria-label="Search mods" />
          {q && (
            <button type="button" className="icon" aria-label="Clear search" onClick={() => setQ("")}>
              <X size={16} />
            </button>
          )}
        </label>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
          {Object.entries(SORTS).map(([id, [name]]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <button type="button" className="icon box" aria-label="Add a mod by link" title="Add a mod by link" onClick={() => setAdding(true)}>
          <Link2 size={18} />
        </button>
        <button type="button" className="icon box" aria-label="Refresh" title="Refresh" disabled={s.loading} onClick={() => void s.refreshCatalogue(true)}>
          <RefreshCw size={18} className={s.loading ? "spin" : ""} />
        </button>
      </div>
      <div className="chips" role="group" aria-label="Filters">
        {["", ...cats].map((c) => (
          <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>
            {c ? CATEGORIES[c] : "All"}
          </button>
        ))}
        <button type="button" className="apart" aria-pressed={saved} onClick={() => setSaved(!saved)} title="Mods you marked with the heart">
          Saved
        </button>
        <button type="button" aria-pressed={works} onClick={() => setWorks(!works)} title="At least three testers, three in four say it works">
          Proven on Vodka
        </button>
      </div>
      {s.catalogue?.sources
        .filter((x) => x.error || x.stale)
        .map((x) => (
          <div key={x.id} className="note">
            <p>
              {s.boot.sources.find((i) => i.id === x.id)?.name}{" "}
              {x.error ? `could not be read: ${x.error}` : `cannot be reached. Showing the list from ${ago(x.fetchedAt)}.`}
            </p>
          </div>
        ))}
      {shown.length ? (
        <div className="grid">
          {shown.map((m) => (
            <ModCard key={m.uid} mod={m} />
          ))}
        </div>
      ) : s.loading || !s.catalogue ? (
        <Ghosts n={9} />
      ) : all.length ? (
        <Empty title="No mods match" text={saved && !favs.length ? "Press the heart on a mod to save it for later." : "Try fewer words or another category."}>
          <Button onClick={reset}>Show all mods</Button>
        </Empty>
      ) : (
        <Empty title="No mods to show" text="No source could be read. Check your connection and refresh." />
      )}
      {adding && (
        <Modal
          title="Add a mod from GitHub"
          onClose={() => setAdding(false)}
          foot={
            <Button kind="main" busy={busy} disabled={!link.trim()} onClick={add}>
              Add mod
            </Button>
          }
        >
          <label className="field">
            Repository address
            <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://github.com/author/mod" />
          </label>
          <p className="soft">Nobody has reviewed mods you add yourself. Only add ones you trust.</p>
        </Modal>
      )}
    </>
  );
}