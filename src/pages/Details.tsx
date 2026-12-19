import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { ago, api, day, size, SOURCES, thumb, type ModInfo, type Release, type Report } from "../api";
import { byFeatured } from "./Discover";
import { Art, Button, Category, Empty, Fav, Findings, Get, Link, ModCard, Tabs, useStore, verdictLook, verdictText, VodkaTag } from "../ui";

const RAW: Record<string, (r: string) => string> = {
  github: (r) => `https://raw.githubusercontent.com/${r}/HEAD/`,
  codeberg: (r) => `https://codeberg.org/${r}/raw/HEAD/`,
  codefloe: (r) => `https://codefloe.com/${r}/raw/HEAD/`,
  gitlab: (r) => `https://gitlab.com/${r}/-/raw/HEAD/`,
};
const absolute = (url: string | undefined, base: string) => {
  try {
    return new URL(url ?? "", base).href;
  } catch {
    return "";
  }
};

/** Text written by mod authors: no HTML, links open in the browser, pictures go through the cache. */
function Text({ body, mod }: { body: string; mod: ModInfo }) {
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[gfm]}
        skipHtml
        components={{
          a: ({ href, children }) => {
            const url = absolute(href, `${mod.repoUrl}/blob/HEAD/`);
            return href?.startsWith("#") || !url.startsWith("https://") ? <span>{children}</span> : <Link url={url}>{children}</Link>;
          },
          img: ({ src, alt }) => {
            const url = absolute(typeof src === "string" ? src : "", RAW[mod.forge]?.(mod.repo) ?? "https://invalid/");
            return url ? <img src={thumb(url)} alt={alt ?? ""} loading="lazy" onError={(e) => (e.currentTarget.hidden = true)} /> : null;
          },
        }}
      >
        {body}
      </Markdown>
    </div>
  );
}

export function Details({ uid, onBack }: { uid: string; onBack: () => void }) {
  const s = useStore();
  const here = s.installed.find((i) => i.record.info.uid === uid);
  const listed = s.catalogue?.mods.find((m) => m.uid === uid);
  const mod = listed ?? here?.record.info;
  const repo = mod?.repo;
  /** Its page lists versions, but only a person may download there. */
  const byHand = !repo && (mod?.source === "gta6mods" || mod?.source === "gta6modsfr");
  /** Its description is read from its page, like a README. */
  const told = !!repo || mod?.source === "gta6modsfr";
  const [rels, setRels] = useState<Release[] | null>(null);
  const [relError, setRelError] = useState("");
  const [tag, setTag] = useState("");
  const [about, setAbout] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [view, setView] = useState("about");

  useEffect(() => {
    if (!repo && !byHand) return setRels([]);
    api
      .releases(uid)
      .then((r) => {
        setRels(r);
        setTag((r.find((x) => !x.prerelease && x.assets.some((a) => !a.unusable)) ?? r[0])?.tag ?? "");
      })
      .catch((e) => setRelError(String(e)));
    if (!told) return;
    api
      .readme(uid)
      .then(setAbout)
      .catch((e) => setAbout(`Could not load the description: ${e}`));
  }, [uid, repo, byHand, told]);
  useEffect(() => void api.precheck(uid).then(setReport, () => {}), [uid, s.tick]);

  if (!mod)
    return (
      <Empty title="Mod not found" text="It may have been removed from its source, or the list is still loading.">
        <Button onClick={onBack}>Back</Button>
      </Empty>
    );
  const rel = rels?.find((r) => r.tag === tag);
  const busy = !!s.jobs[uid];
  const rest = (s.catalogue?.mods ?? []).filter((m) => m.uid !== uid).sort(byFeatured);
  const author = mod.author ? rest.filter((m) => m.author === mod.author).slice(0, 3) : [];
  const alike = ["other", "unsorted"].includes(mod.category) ? [] : rest.filter((m) => m.category === mod.category && !author.includes(m)).slice(0, 3);
  const watch = report?.findings.filter((f) => f.level === "warn" || f.level === "block").length;

  return (
    <div className="details">
      <Button kind="quiet" icon={<ArrowLeft size={16} />} onClick={onBack}>
        Back
      </Button>
      <div className="lead">
        <Art mod={mod} big />
        <div>
          <Category id={mod.category} />
          <h1>{mod.name}</h1>
          <p className="soft">by {mod.author || "unknown"}</p>
          <p>{mod.summary || (told && !repo ? "" : "The author has not written a summary.")}</p>
          <div className="row">
            <Get mod={mod} big />
            <Fav mod={mod} />
          </div>
          {report && (
            <p className={`health ${report.verdict} ${verdictLook(report)}`}>
              <span className={`dot ${verdictLook(report)}`} />
              {verdictText(report)}
            </p>
          )}
        </div>
      </div>
      <Tabs
        label="About this mod"
        value={view}
        onChange={setView}
        items={[
          ["about", "Description"],
          ["versions", "Versions and files"],
          ["checks", "Checks", watch],
        ]}
      />
      <div className="split">
        <section className="panel">
          {view === "versions" ? (
            relError ? (
              <p className="bad-text">{relError}</p>
            ) : !rels ? (
              <p className="soft">Looking up versions.</p>
            ) : !rel ? (
              <p className="soft">{repo ? "No releases." : byHand ? "The mod's page lists no versions. Its files are there." : "Its files are on the mod's own page."}</p>
            ) : (
              <>
                <div className="bar">
                  <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Version">
                    {rels.map((r) => (
                      <option key={r.tag} value={r.tag}>
                        {r.tag}
                        {r.prerelease ? " (test version)" : ""}
                      </option>
                    ))}
                  </select>
                  <small>Released {day(rel.at)}</small>
                </div>
                <ul className="assets">
                  {rel.assets.map((a) => (
                    <li key={a.name} className={a.unusable ? "off" : ""}>
                      <div>
                        <b className="path">{a.name}</b>
                        <small>{[a.size ? size(a.size) : "", a.unusable ?? ""].filter(Boolean).join(". ")}</small>
                      </div>
                      {!a.unusable && (
                        <Button
                          disabled={busy || !s.boot.runner}
                          onClick={() => s.install({ key: uid, name: mod.name, tag: rel.tag, asset: a.name })}
                        >
                          Install
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {byHand && (
                  <div className="row">
                    {rel === rels[0] ? (
                      <p className="soft">This is the newest version.</p>
                    ) : (
                      <>
                        <p className="soft">An older version. GTA6-Mods.io links only to the newest file, so you can read about this one but not install it.</p>
                        <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(`${mod.page}#changelog`))}>
                          See it on the page
                        </Button>
                      </>
                    )}
                  </div>
                )}
                {rel.notes && (
                  <>
                    <h2>What changed</h2>
                    <Text body={rel.notes} mod={mod} />
                  </>
                )}
              </>
            )
          ) : view === "checks" ? (
            <>
              {report ? <Findings list={report.findings} /> : <p className="soft">Checking.</p>}
              {mod.works.length > 0 && (
                <>
                  <h2>Test results</h2>
                  <dl className="facts">
                    {mod.works.map((w) => (
                      <div key={w.build}>
                        <dt>{w.name || w.build}</dt>
                        <dd>
                          {w.yes} of {w.n} say it works
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </>
          ) : about === null && told ? (
            <p className="soft">Loading the description.</p>
          ) : about ? (
            <Text body={about} mod={mod} />
          ) : (
            <p className="soft">{told ? "The author has not written a description." : "The full description is on the mod's page."}</p>
          )}
        </section>
        <aside className="panel">
          <dl className="facts">
            <dt>Version</dt>
            <dd>{here?.record.version ? `${here.record.version} installed` : (rel?.tag ?? mod.version ?? "unknown")}</dd>
            <dt>Updated</dt>
            <dd>{ago(mod.updated)}</dd>
            <dt>Licence</dt>
            <dd>{mod.licence ?? "not stated"}</dd>
            <dt>Listed by</dt>
            <dd>{SOURCES[mod.source] ?? mod.source}</dd>
          </dl>
          <div className="row">
            {listed && <VodkaTag word={listed.vodka} />}
            {mod.archived && <span className="tag">No longer maintained</span>}
          </div>
          <div className="row">
            {mod.page && (
              <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(mod.page))}>
                Original page
              </Button>
            )}
            {mod.repoUrl && mod.repoUrl !== mod.page && (
              <Button icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(mod.repoUrl))}>
                Repository
              </Button>
            )}
            {mod.source === "link" && (
              <Button
                kind="quiet"
                onClick={() =>
                  void s.attempt(async () => {
                    await api.removeLink(uid);
                    await s.refreshCatalogue(false);
                    onBack();
                  })
                }
              >
                Remove my link
              </Button>
            )}
          </div>
        </aside>
      </div>
      {[[`More by ${mod.author}`, author] as const, ["Similar mods", alike] as const].map(
        ([title, list]) =>
          list.length > 0 && (
            <section key={title}>
              <h2>{title}</h2>
              <div className="grid">
                {list.map((m) => (
                  <ModCard key={m.uid} mod={m} />
                ))}
              </div>
            </section>
          ),
      )}
    </div>
  );
}