import { useMemo, useState } from "react";
import { ExternalLink, Link2, Package, RefreshCw, Search } from "lucide-react";
import { ago, api, CATEGORIES, pickMod, type Listed } from "../api";
import { Button, Empty, Head, Modal, ModCard, useStore } from "../ui";

const rank = (m: Listed) => ["broken", "none", "mixed", "author", "early", "works"].indexOf(m.vodka.kind);
const SORTS: Record<string, [string, (a: Listed, b: Listed) => number]> = {
  updated: ["Recently updated", (a, b) => (b.updated ?? "").localeCompare(a.updated ?? "")],
  vodka: ["Best Vodka results", (a, b) => rank(b) - rank(a) || b.vodka.yes - a.vodka.yes],
  stars: ["Most stars", (a, b) => b.stars - a.stars],
  listed: ["Newest", (a, b) => (b.listed ?? "").localeCompare(a.listed ?? "")],
  name: ["Name", (a, b) => a.name.localeCompare(b.name)],
};

// Kept while the app runs, so going back from a mod lands on the same list.
const kept = { q: "", cat: "", sort: "updated" };

export function Discover() {
  const s = useStore();
  const [q, setQ] = useState(kept.q);
  const [cat, setCat] = useState(kept.cat);
  const [sort, setSort] = useState(kept.sort);
  const [vodka, setVodka] = useState(s.filter);
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  Object.assign(kept, { q, cat, sort });

  const all = useMemo(() => s.catalogue?.mods ?? [], [s.catalogue]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all
      .filter((m) => !cat || m.category === cat)
      .filter((m) => !vodka || (vodka === "works" ? m.vodka.kind === "works" : m.vodka.total > 0))
      .filter((m) => words.every((w) => `${m.name} ${m.summary} ${m.author}`.toLowerCase().includes(w)))
      .sort(SORTS[sort][1]);
  }, [all, q, cat, sort, vodka]);
  const cats = Object.keys(CATEGORIES).filter((c) => all.some((m) => m.category === c));
  const names = s.boot.sources.filter((x) => !s.boot.settings.sourcesOff.includes(x.id)).map((x) => x.name);
  const times = (s.catalogue?.sources ?? []).flatMap((x) => x.fetchedAt ?? []);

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
      <Head
        title="Discover mods"
        text={
          names.length
            ? `${all.length} mods from ${names.join(" and ")}${times.length ? `, updated ${ago(Math.min(...times))}` : ""}`
            : "Every source is switched off in Settings."
        }
      >
        <Button icon={<Package size={16} />} onClick={() => void pickMod().then((p) => p && s.review({ file: p }))}>
          Install from file
        </Button>
        <Button icon={<Link2 size={16} />} onClick={() => setAdding(true)}>
          Add link
        </Button>
        <Button icon={<RefreshCw size={16} />} busy={s.loading} onClick={() => void s.refreshCatalogue(true)}>
          Refresh
        </Button>
      </Head>
      <div className="tools">
        <label className="search">
          <Search size={17} aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search mods, authors, descriptions"
            aria-label="Search mods"
          />
        </label>
        <select value={vodka} onChange={(e) => setVodka(e.target.value)} aria-label="Vodka results">
          <option value="">Any Vodka result</option>
          <option value="works">Works on Vodka (3+ testers)</option>
          <option value="tested">Tested on Vodka by anyone</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
          {Object.entries(SORTS).map(([id, [name]]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="chips" role="group" aria-label="Category">
        {["", ...cats].map((c) => (
          <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>
            {c ? CATEGORIES[c] : "All"}
          </button>
        ))}
      </div>
      {s.catalogue?.sources
        .filter((x) => x.error || x.stale)
        .map((x) => (
          <div key={x.id} className="note">
            <p>
              <b>{s.boot.sources.find((i) => i.id === x.id)?.name}</b>{" "}
              {x.error ? `could not be read: ${x.error}` : `is showing a saved copy from ${ago(x.fetchedAt)}: ${x.stale}`}
            </p>
          </div>
        ))}
      {shown.length ? (
        <div className="grid">
          {shown.map((m) => (
            <ModCard key={m.uid} mod={m} />
          ))}
        </div>
      ) : s.loading ? (
        <div className="grid">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="card ghost" />
          ))}
        </div>
      ) : (
        <Empty
          title="No mods match"
          text={all.length ? "Try fewer words or another category." : "No source could be read. Check your connection and refresh."}
        />
      )}
      <section className="panel">
        <h2>Other mod sites</h2>
        <p className="soft">
          These sites do not allow or support programs, so Palm only links to them. Download a mod there, then use "Install from
          file".
        </p>
        <div className="row">
          {s.boot.links.map((l) => (
            <Button
              key={l.id}
              icon={<ExternalLink size={15} />}
              title={l.access}
              onClick={() => void s.attempt(() => api.openUrl(l.home))}
            >
              {l.name}
            </Button>
          ))}
        </div>
      </section>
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
