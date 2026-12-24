import { useEffect, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import { api, day, type Release } from "../api";
import { Link, Modal, useStore } from "../ui";
import { t, tr } from "../i18n";

const bare = (tag: string) => tag.replace(/^v/, "");
/** Releases up to 0.6.0 had their lines joined into one; split the points apart again. */
const tidy = (raw: string) => {
  const t = raw.replace(/\s*Download \*\*Palm-setup\.exe\*\*[\s\S]*$/, "").trim();
  return t.includes("\n") ? t : t.replace(/ - (?=[A-Z"'`])/g, "\n- ");
};

/** Links open in the browser, never in Palm's own window. */
const parts: Components = { a: ({ href, children }) => (href?.startsWith("https://") ? <Link url={href}>{children}</Link> : <span>{children}</span>) };

/** What changed in Palm: the running version first, then older ones folded away. */
export function Notes({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [list, setList] = useState<Release[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const has = (l: Release[]) => l.some((r) => bare(r.tag) === s.boot.version);
    // The list kept from before an update does not have the new version yet.
    void api.palmNotes().then((l) => (has(l) ? l : api.palmNotes(true).catch(() => l))).then(setList, (e) => setError(String(e)));
  }, []);
  const now = list?.find((r) => bare(r.tag) === s.boot.version);
  const rest = list?.filter((r) => r !== now && !r.prerelease) ?? [];
  return (
    <Modal glass wide title={t("What's new in Palm {version}", { version: s.boot.version })} onClose={onClose}>
      {error && <p className="soft">{t("Palm could not load the release notes: {why}", { why: tr(error) })}</p>}
      {!list && !error && <p className="soft">{t("Loading…")}</p>}
      {list && (
        <div className="notes">
          {now ? (
            <article>
              <small>{now.at ? day(now.at) : ""}</small>
              <Markdown components={parts}>{tidy(now.notes) || t("No notes for this version.")}</Markdown>
            </article>
          ) : (
            <p className="soft">{t("No notes for this version yet.")}</p>
          )}
          {rest.length > 0 && <h3>{t("Earlier versions")}</h3>}
          {rest.map((r) => (
            <details key={r.tag}>
              <summary>
                {r.tag}
                {r.at && <small> · {day(r.at)}</small>}
              </summary>
              <Markdown components={parts}>{tidy(r.notes) || t("No notes.")}</Markdown>
            </details>
          ))}
        </div>
      )}
    </Modal>
  );
}
