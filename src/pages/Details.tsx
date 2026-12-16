import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import { ago, api, CATEGORIES, day, size, SOURCES, thumb, VISE, type ModInfo, type Release, type Report } from "../api";
import { Art, Button, Empty, Link, ReportView, useStore, VodkaTag } from "../ui";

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
  const [rels, setRels] = useState<Release[] | null>(null);
  const [relError, setRelError] = useState("");
  const [tag, setTag] = useState("");
  const [about, setAbout] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    if (!repo) return setRels([]);
    api
      .releases(uid)
      .then((r) => {
        setRels(r);
        // Prefer the newest full release that holds something Palm can open.
        const ok = r.filter((x) => x.assets.some((a) => !a.unusable));
        setTag((ok.find((x) => !x.prerelease) ?? ok[0] ?? r[0])?.tag ?? "");
      })
      .catch((e) => setRelError(String(e)));
    api
      .readme(uid)
      .then(setAbout)
      .catch((e) => setAbout(`Could not load the description: ${e}`));
  }, [uid, repo]);
  useEffect(() => void api.precheck(uid).then(setReport, () => {}), [uid, s.tick]);

  if (!mod)
    return (
      <Empty title="Mod not found" text="It may have been removed from its source, or the list is still loading.">
        <Button onClick={onBack}>Back</Button>
      </Empty>
    );
  const rel = rels?.find((r) => r.tag === tag);
  const busy = s.items.some((i) => i.info.uid === uid && (i.state === "active" || i.state === "queued"));
  const refused = report?.findings.some((f) => f.level === "block" && f.title.startsWith("Palm does not"));

  return (
    <div className="details">
      <Button kind="quiet" icon={<ArrowLeft size={16} />} onClick={onBack}>
        Back
      </Button>
      <div className="lead">
        <Art mod={mod} big />
        <div>
          <h1>{mod.name}</h1>
          <p>{mod.summary || "No description."}</p>
          <div className="row">
            {listed && <VodkaTag word={listed.vodka} />}
            {here && <span className="tag in">Installed {here.record.version ?? ""}</span>}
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
        </div>
      </div>
      <div className="split">
        <div>
          <section className="panel">
            <div className="bar">
              <h2>Download</h2>
              {rels && rels.length > 0 && (
                <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Version">
                  {rels.map((r) => (
                    <option key={r.tag} value={r.tag}>
                      {r.tag}
                      {r.prerelease ? " (test version)" : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {relError ? (
              <p className="bad-text">{relError}</p>
            ) : !rels ? (
              <p className="soft">Looking up versions.</p>
            ) : !rel ? (
              <p className="soft">This mod has no downloadable release. Open its page to see how the author shares it.</p>
            ) : (
              <>
                <p className="soft">Released {day(rel.at)}</p>
                <ul className="assets">
                  {rel.assets.map((a) => (
                    <li key={a.name} className={a.unusable ? "off" : ""}>
                      <div>
                        <b className="path">{a.name}</b>
                        <small>
                          {[
                            a.size ? size(a.size) : "",
                            a.unusable ?? (a.recommended ? "Best match for Vodka on Windows, judging by its name" : ""),
                            !a.unusable && !a.sha256 ? "No checksum published" : "",
                          ]
                            .filter(Boolean)
                            .join(". ")}
                        </small>
                      </div>
                      {!a.unusable && (
                        <Button
                          kind={a.recommended ? "main" : "plain"}
                          icon={<Download size={16} />}
                          busy={busy}
                          disabled={refused || !s.boot.runner}
                          onClick={() => void s.fetchMod(uid, rel.tag, a.name)}
                        >
                          {!here ? "Install" : here.record.version === rel.tag ? "Reinstall" : "Change version"}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {!rel.assets.length && <p className="soft">This version has no files attached.</p>}
                {rel.notes && (
                  <details>
                    <summary>What changed in {rel.tag}</summary>
                    <Text body={rel.notes} mod={mod} />
                  </details>
                )}
              </>
            )}
          </section>
          <section className="panel">
            <h2>About</h2>
            {about === null && repo ? (
              <p className="soft">Loading.</p>
            ) : about ? (
              <Text body={about} mod={mod} />
            ) : (
              <p className="soft">The author has not written a description.</p>
            )}
          </section>
        </div>
        <aside>
          <section className="panel">
            <h2>Before you download</h2>
            {report ? <ReportView report={report} onFix={() => s.openMod(VISE)} /> : <p className="soft">Checking.</p>}
            <p className="soft">Palm checks the files themselves after the download, before anything is installed.</p>
          </section>
          <section className="panel">
            <h2>Details</h2>
            <dl className="facts">
              <dt>Author</dt>
              <dd>{mod.author || "unknown"}</dd>
              <dt>Category</dt>
              <dd>{CATEGORIES[mod.category] ?? mod.category}</dd>
              <dt>Listed by</dt>
              <dd>{SOURCES[mod.source] ?? mod.source}</dd>
              <dt>Updated</dt>
              <dd>{ago(mod.updated)}</dd>
              <dt>Licence</dt>
              <dd>{mod.licence ?? "not stated"}</dd>
              <dt>Stars</dt>
              <dd>{mod.stars}</dd>
            </dl>
            {mod.works.length > 0 && (
              <>
                <h3>Test results by runner</h3>
                <dl className="facts">
                  {mod.works.map((w) => (
                    <div key={w.build}>
                      <dt>{w.name || w.build}</dt>
                      <dd>
                        {w.yes} of {w.n} say it works{w.dev ? ", author included" : ""}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
