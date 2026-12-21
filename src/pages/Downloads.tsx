import { FolderOpen, Pause, Play, RotateCcw, X } from "lucide-react";
import { ago, api, size, type Item } from "../api";
import { Art, Button, Empty, Head, Tabs, useStore } from "../ui";

function left(i: Item) {
  if (!i.speed || !i.size) return "";
  const s = Math.ceil((i.size - i.received) / i.speed);
  return s < 60 ? `, ${s} s left` : `, ${Math.ceil(s / 60)} min left`;
}

function Row({ i }: { i: Item }) {
  const s = useStore();
  const act = (a: "start" | "pause" | "cancel") => void s.attempt(() => api.downloadAction(i.id, a));
  const pct = i.size ? Math.min(100, (i.received / i.size) * 100) : 0;
  const done = i.state === "done";
  const here = s.installed.some((m) => m.record.info.uid === i.info.uid && m.record.version === i.version);
  const status = {
    queued: "Waiting for its turn",
    active: `${size(i.received)} of ${i.size ? size(i.size) : "unknown size"}, ${size(i.speed)}/s${left(i)}`,
    paused: `Paused at ${size(i.received)} of ${size(i.size)}`,
    done: `${size(i.size)}, ${ago(i.added)}${i.sha256 ? ", checksum matched" : ""}`,
    failed: i.error ?? "Failed",
  }[i.state];
  return (
    <li className="mod">
      <div className="line">
        <Art mod={i.info} />
        <div className="who">
          <b>
            {i.info.name} {i.version}
          </b>
          <small className="path">{i.file}</small>
          {!done && i.state !== "failed" && <progress max={100} value={pct} aria-label={`${i.info.name} download`} />}
          <small className={i.state === "failed" ? "bad-text" : ""}>{status}</small>
        </div>
        {i.state === "active" && (
          <Button icon={<Pause size={15} />} onClick={() => act("pause")}>
            Pause
          </Button>
        )}
        {i.state === "paused" && (
          <Button icon={<Play size={15} />} onClick={() => act("start")}>
            Resume
          </Button>
        )}
        {i.state === "failed" && i.error?.startsWith("Windows Security") && (
          // The user decides in Windows Security itself; Palm never changes it.
          <Button onClick={() => void s.attempt(() => api.openProtectionHistory())}>Open Protection history</Button>
        )}
        {i.state === "failed" && (
          <Button icon={<RotateCcw size={15} />} onClick={() => act("start")}>
            Retry
          </Button>
        )}
        {done && (
          <>
            <Button
              kind={here ? "plain" : "main"}
              disabled={!!s.jobs[i.info.uid] || !s.boot.runner}
              onClick={() => s.install({ key: i.info.uid, name: i.info.name, from: { download: i.id } })}>
              {here ? "Reinstall" : "Install"}
            </Button>
            <Button icon={<FolderOpen size={15} />} onClick={() => void s.attempt(() => api.reveal(i.path))}>
              Show file
            </Button>
          </>
        )}
        <button
          type="button"
          className="icon"
          aria-label={`${done ? "Remove from list" : "Cancel"}: ${i.info.name}`}
          title={done ? "Remove from list. The file stays." : "Cancel and delete what was downloaded"}
          onClick={() => act("cancel")}
        >
          <X size={17} />
        </button>
      </div>
    </li>
  );
}

export function Downloads() {
  const s = useStore();
  const view = s.views.downloads ?? "all";
  const parts: [id: string, name: string, list: Item[]][] = [
    ["active", "In progress", s.items.filter((i) => i.state !== "done" && i.state !== "failed")],
    ["failed", "Failed", s.items.filter((i) => i.state === "failed")],
    ["done", "Finished", s.items.filter((i) => i.state === "done")],
  ];
  const [active, failed, done] = parts.map((p) => p[2]);
  const going = active.filter((i) => i.state !== "paused");
  const paused = active.filter((i) => i.state === "paused");
  const shown = parts.filter(([id, , list]) => list.length && (view === "all" || view === id));
  const each = (list: Item[], a: "start" | "pause") => void s.attempt(() => Promise.all(list.map((i) => api.downloadAction(i.id, a))));
  return (
    <>
      <Head title="Downloads">
        {going.length > 1 && (
          <Button icon={<Pause size={15} />} onClick={() => each(going, "pause")}>
            Pause all
          </Button>
        )}
        {paused.length > 1 && (
          <Button icon={<Play size={15} />} onClick={() => each(paused, "start")}>
            Resume all
          </Button>
        )}
        {failed.length > 1 && (
          <Button icon={<RotateCcw size={15} />} onClick={() => each(failed, "start")}>
            Retry all
          </Button>
        )}
        {done.length > 0 && <Button onClick={() => void s.attempt(() => api.downloadAction("", "clear"))}>Clear finished</Button>}
        <Button icon={<FolderOpen size={16} />} onClick={() => void s.attempt(() => api.reveal(s.boot.settings.downloadDir))}>
          Open folder
        </Button>
      </Head>
      <Tabs
        label="Show"
        value={view}
        onChange={(v) => s.setView("downloads", v)}
        items={[["all", "All", s.items.length], ...parts.map(([id, name, list]) => [id, name, list.length] as [string, string, number])]}
      />
      {!s.items.length ? (
        <Empty title="No downloads" text="Anything Palm downloads shows up here.">
          <Button kind="main" onClick={() => s.go("discover")}>
            Discover mods
          </Button>
        </Empty>
      ) : (
        !shown.length && <Empty title="Nothing here" text="No download is in this state." />
      )}
      {shown.map(([id, name, list]) => (
        <section key={id}>
          {view === "all" && <h2>{name}</h2>}
          <ul className="mods">
            {list.map((i) => (
              <Row key={i.id} i={i} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}