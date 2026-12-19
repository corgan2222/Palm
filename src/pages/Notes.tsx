import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import { api, day, type Release } from "../api";
import { Modal, useStore } from "../ui";
import { t, tr } from "../i18n";

const bare = (tag: string) => tag.replace(/^v/, "");
/** Releases up to 0.6.0 had their lines joined into one; split the points apart again. */
const tidy = (raw: string) => {
  const t = raw.replace(/\s*Download \*\*Palm-setup\.exe\*\*[\s\S]*$/, "").trim();
  return t.includes("\n") ? t : t.replace(/ - (?=[A-Z"'`])/g, "\n- ");
};

/** What changed in Palm: the running version first, then older ones folded away. */
export function Notes({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [list, setList] = useState<Release[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => void api.palmNotes().then(setList, (e) => setError(String(e))), []);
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
              <Markdown>{tidy(now.notes) || t("No notes for this version.")}</Markdown>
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
              <Markdown>{tidy(r.notes) || t("No notes.")}</Markdown>
            </details>
          ))}
        </div>
      )}
    </Modal>
  );
}
