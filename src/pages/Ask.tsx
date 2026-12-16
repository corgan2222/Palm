import { useState } from "react";
import { Ban, ExternalLink, TriangleAlert } from "lucide-react";
import { api, size, type Place, type Review } from "../api";
import type { Ask } from "../install";
import { Button, Findings, Modal, useStore } from "../ui";

const OVERLAP = ["Another mod uses the same files", "Replaces files already there", "Would replace part of Vodka"];
const CHOOSE = "Choose a version";

export function AskDialog({ ask }: { ask: Ask }) {
  return ask.review ? <Problem ask={ask} first={ask.review} /> : <ByHand ask={ask} />;
}

/** The author shares the mod in a way Palm must not automate, so the user takes over. */
function ByHand({ ask }: { ask: Ask }) {
  const s = useStore();
  const mod = s.catalogue?.mods.find((m) => m.uid === ask.uid);
  const close = () => ask.answer(null);
  return (
    <Modal
      title="This one needs you"
      onClose={close}
      foot={
        <>
          <Button onClick={close}>Close</Button>
          {mod?.page && (
            <Button kind="main" icon={<ExternalLink size={15} />} onClick={() => void s.attempt(() => api.openUrl(mod.page)).then(close)}>
              Open its page
            </Button>
          )}
        </>
      }
    >
      <p>
        Palm cannot download {ask.name} for you. {ask.manual}
      </p>
      <p className="soft">If you get a zip, asi or dll from its page, add it with "Install from file" in Installed.</p>
    </Modal>
  );
}

function Problem({ ask, first }: { ask: Ask; first: Review }) {
  const s = useStore();
  const [r, setR] = useState(first);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place>("auto");
  const { verdict, findings } = r.report;
  const serious = findings.filter((f) => f.level === "block" || f.level === "warn");
  const overlap = serious.filter((f) => OVERLAP.includes(f.title));
  const files = overlap.reduce((n, f) => n + f.files.length, 0);
  const others = [...new Set(overlap.flatMap((f) => f.mods))];
  const pick = findings.some((f) => f.title === CHOOSE);
  const vise = serious.some((f) => f.fix === "vise");
  const only = serious[0];
  const stop = () => ask.answer(null);
  const go = () => ask.answer({ token: r.token });
  const choose = (variant: string | null, p: Place) => {
    setPlace(p);
    void s.attempt(async () => setR(await api.choose(r.token, variant, p)));
  };
  const Icon = verdict === "red" ? Ban : TriangleAlert;
  // Only a bare library leaves the loader open; folders in an archive already decide it.
  const bare =
    !r.plan.framework && r.plan.files.some((f) => /\.(asi|dll)$/i.test(f.src)) && !r.plan.files.some((f) => /(^|\/)(mods|plugins|scripts)\//i.test(f.src));

  const title = overlap.length ? "Potential conflict detected" : pick ? "Which version do you want?" : vise ? "This mod needs VISE" : "Check this first";
  return (
    <Modal
      title={title}
      wide={open}
      onClose={stop}
      foot={
        <>
          <Button onClick={stop}>Cancel installation</Button>
          {vise ? (
            <Button kind="main" onClick={() => ask.answer("vise")}>
              Install VISE too
            </Button>
          ) : verdict === "green" ? (
            <Button kind="main" onClick={go}>
              Install
            </Button>
          ) : !open && !pick ? (
            <Button kind="main" onClick={() => setOpen(true)}>
              Review conflict
            </Button>
          ) : verdict === "yellow" ? (
            <Button kind="danger" onClick={go}>
              Install anyway
            </Button>
          ) : null}
        </>
      }
    >
      {pick || r.plan.variants.length > 0 ? (
        <label className="field">
          {ask.name} comes in several versions. Pick the one for your setup.
          <select value={r.plan.variant ?? "?"} onChange={(e) => choose(e.target.value, place)}>
            <option value="?" disabled>
              Choose one
            </option>
            {r.plan.variants.map((v) => (
              <option key={v} value={v}>
                {v || "Top folder"}
              </option>
            ))}
          </select>
        </label>
      ) : vise ? (
        <p>{ask.name} is loaded by VISE, which you do not have yet. Palm can install both, VISE first.</p>
      ) : (
        <p>{overlap.length ? (others.length ? "This mod may overwrite files used by another installed mod." : "This mod may overwrite files that are already there.") : only?.detail}</p>
      )}
      {!pick && !vise && verdict !== "green" && (
        <dl className={`risk ${verdict}`}>
          {overlap.length > 0 ? (
            <>
              <dt>Affected mod</dt>
              <dd>{others.join(", ") || "Not installed with Palm"}</dd>
              <dt>Conflicting files</dt>
              <dd>{files}</dd>
            </>
          ) : (
            <>
              <dt>Found</dt>
              <dd>{serious.map((f) => f.title).join(", ")}</dd>
            </>
          )}
          <dt>Risk level</dt>
          <dd>
            <Icon size={15} /> {verdict === "red" ? "High" : "Medium"}
          </dd>
        </dl>
      )}
      {open && (
        <>
          <Findings list={serious} />
          {bare && verdict !== "red" && s.boot.runner?.vise && (
            <label className="field">
              Load with
              <select value={place} onChange={(e) => choose(r.plan.variant, e.target.value as Place)}>
                <option value="auto">Let Palm decide</option>
                <option value="native">Vodka (mods folder)</option>
                <option value="plugin">VISE (plugins folder)</option>
              </select>
            </label>
          )}
          <details>
            <summary>
              {r.asset}: {r.plan.files.length} files ({size(r.plan.files.reduce((n, f) => n + f.size, 0))})
            </summary>
            <ul className="paths">
              {r.targets.map((t) => (
                <li key={t}>{t}</li>
              ))}
              {r.plan.skipped.map(([f, why]) => (
                <li key={f}>
                  Left out: {f}. {why}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </Modal>
  );
}