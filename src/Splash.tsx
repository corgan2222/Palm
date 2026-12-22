import { useEffect, useState } from "react";
import { t } from "./i18n";
import logo from "./logo.svg";

/** What Palm is waiting for right now. Each one is a real answer from its core. */
export type Stage = "setup" | "mods" | "ready";

/** The first thing on screen. It covers the app only while Palm loads: once everything is there it
 * fades out over the finished page, which can already be used. */
export function Splash({ stage }: { stage: Stage }) {
  const [gone, setGone] = useState(false);
  const [slow, setSlow] = useState(false);
  const ready = stage === "ready";
  useEffect(() => {
    if (!ready) {
      const late = setTimeout(() => setSlow(true), 8000);
      return () => clearTimeout(late);
    }
    const end = setTimeout(() => setGone(true), 520);
    return () => clearTimeout(end);
  }, [ready]);
  if (gone) return null;
  return (
    <div className={ready ? "splash out" : "splash"} role="status" aria-hidden={ready}>
      <i className="sun" aria-hidden />
      <i className="haze" aria-hidden />
      <div className="splash-in">
        <img src={logo} alt="" width={112} height={112} />
        <b>Palm</b>
        <small>{t("Mods for GTA VI")}</small>
        <span className="steps-bar" aria-hidden>
          <i className={stage === "setup" ? "now" : "done"} />
          <i className={stage === "mods" ? "now" : ready ? "done" : ""} />
        </span>
        <p>{stage === "setup" ? t("Checking your settings, runner and game") : t("Loading your mods")}</p>
        {slow && <p className="soft">{t("This takes longer than usual. A drive may still be waking up.")}</p>}
      </div>
    </div>
  );
}
