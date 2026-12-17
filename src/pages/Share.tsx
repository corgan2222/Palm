import { useState } from "react";
import { Copy } from "lucide-react";
import { Button, Modal, Tabs, useStore } from "../ui";

const tidy = (u: string) =>
  u
    .toLowerCase()
    .replace(/[).,;]+$/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");

/** A plain text list of mods: names and links, nothing about this PC. */
export function Share({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [view, setView] = useState("mine");
  const [text, setText] = useState("");
  const linked = s.installed.map((i) => i.record).filter((r) => r.info.repoUrl || r.info.page);
  const mine = ["Palm mod list", ...linked.map((r) => [r.info.name, r.version, r.info.repoUrl || r.info.page].filter(Boolean).join("  "))].join("\n");

  const links = [...new Set((text.match(/https:\/\/\S+/g) ?? []).map(tidy))];
  const found = links.map((l) => s.catalogue?.mods.find((m) => [m.repoUrl, m.page].some((u) => u && tidy(u) === l)));
  const known = [...new Map(found.flatMap((m) => (m ? [[m.uid, m] as const] : []))).values()];
  const unknown = links.filter((_, i) => !found[i]);
  const fresh = known.filter((m) => !s.installed.some((i) => i.record.info.uid === m.uid) && !s.jobs[m.uid]);

  return (
    <Modal
      title="Share a mod list"
      onClose={onClose}
      foot={
        view === "mine" ? (
          <Button
            kind="main"
            icon={<Copy size={15} />}
            disabled={!linked.length}
            onClick={() => void s.attempt(() => navigator.clipboard.writeText(mine), "Mod list copied")}
          >
            Copy list
          </Button>
        ) : (
          <Button
            kind="main"
            disabled={!fresh.length || !s.boot.runner || s.boot.runner.running}
            onClick={() => {
              fresh.forEach((m) => s.install({ key: m.uid, name: m.name }));
              onClose();
            }}
          >
            Install {fresh.length || ""} {fresh.length === 1 ? "mod" : "mods"}
          </Button>
        )
      }
    >
      <Tabs
        label="Mod list"
        value={view}
        onChange={setView}
        items={[
          ["mine", "My list"],
          ["paste", "Use a list"],
        ]}
      />
      {view === "mine" ? (
        <>
          <pre className="log listing">{linked.length ? mine : "No installed mod has a link to share."}</pre>
          {linked.length < s.installed.length && (
            <p className="soft">Left out, because Palm has no link for them: {s.installed.length - linked.length}.</p>
          )}
        </>
      ) : (
        <>
          <textarea
            className="edit small"
            spellCheck={false}
            autoFocus
            aria-label="Mod list"
            placeholder="Paste a list someone sent you"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {links.length > 0 && (
            <p>
              {fresh.length ? `To install: ${fresh.map((m) => m.name).join(", ")}.` : "Nothing new to install."}
              {known.length > fresh.length && ` Already here: ${known.length - fresh.length}.`}
            </p>
          )}
          {unknown.length > 0 && (
            <div>
              <p className="soft">Not in Discover, so Palm skips these:</p>
              <ul className="paths">
                {unknown.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="soft">Palm installs the newest version of each mod, with the same checks as always.</p>
        </>
      )}
    </Modal>
  );
}
