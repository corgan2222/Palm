import { RefreshCw } from "lucide-react";
import { VISE } from "../api";
import { Button, Empty, Findings, Head, useStore, VerdictBar, VodkaTag } from "../ui";

const order = { red: 0, yellow: 1, green: 2 };

export function Compatibility() {
  const s = useStore();
  const list = [...s.installed].sort((a, b) => order[a.health.verdict] - order[b.health.verdict]);
  const { runner, gameBuild } = s.boot;
  const vise = runner?.vise;
  return (
    <>
      <Head title="Compatibility" text="Palm checks every mod before it is installed, and again here against your current setup.">
        <Button icon={<RefreshCw size={16} />} onClick={() => void s.reload()}>
          Check again
        </Button>
      </Head>
      <div className="two">
        <section className="panel">
          <h2>Checked against</h2>
          <dl className="facts">
            <dt>Game build</dt>
            <dd>{gameBuild ?? "unknown"}</dd>
            <dt>Vodka</dt>
            <dd>{runner ? (runner.version ?? "version unknown") : "not set"}</dd>
            <dt>VISE</dt>
            <dd>{vise ? `${vise.version ?? "version unknown"}${vise.enabled ? "" : ", off"}` : "not installed"}</dd>
            <dt>ViceHook</dt>
            <dd>{runner?.vicehookNative ? "in your mods folder" : vise?.hasVicehook ? "through VISE" : "not installed"}</dd>
          </dl>
          {runner?.warnings.map((w) => (
            <p key={w} className="bad-text">
              {w}
            </p>
          ))}
        </section>
        <section className="panel">
          <h2>What the colours mean</h2>
          <ul className="legend">
            <li>
              <span className="dot ok" />
              <b>No known issues detected.</b> Nothing Palm can check is wrong. It is not proof that the mod works.
            </li>
            <li>
              <span className="dot warn" />
              <b>Possible problems.</b> You can install after reading them.
            </li>
            <li>
              <span className="dot bad" />
              <b>Conflict found.</b> Palm will not install until it is solved.
            </li>
          </ul>
        </section>
      </div>
      {list.map((m) => (
        <section key={m.record.id} className="panel">
          <div className="bar">
            <h2>
              {m.record.info.name} <small>{m.record.version}</small>
            </h2>
            <VodkaTag word={m.vodka} />
          </div>
          <VerdictBar report={m.health} />
          <Findings list={m.health.findings} onFix={() => s.openMod(VISE)} />
        </section>
      ))}
      {!list.length && (
        <Empty
          title="Nothing to check yet"
          text="Install a mod, or bring the ones you added by hand into Palm from the Vodka page."
        />
      )}
    </>
  );
}
