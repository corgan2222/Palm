import { Wrench } from "lucide-react";
import type { Installed } from "../api";
import { Button, useStore } from "../ui";
import { again } from "../install";
import { t, tn } from "../i18n";

const names = (list: Installed[]) => list.map((m) => m.record.info.name).join(", ");

/** Mods whose files are gone, as after an update of the runner that replaced its folders, and one press to put them back. */
export function GoneNote() {
  const s = useStore();
  const gone = s.installed.filter((m) => m.state === "damaged");
  const back = gone.filter((m) => again(m, s.items));
  const rest = gone.filter((m) => !back.includes(m));
  if (!gone.length) return null;
  return (
    <div className="note bad">
      <p>
        <b>{tn(gone.length, "1 mod has missing files: {names}.", "{n} mods have missing files: {names}.", { names: names(gone) })}</b>{" "}
        {t("This happens when an update of the runner replaces its folders, or when Windows Security removes a file.")}{" "}
        {back.length > 0 && t("Palm can put back the version you had. Settings files that are still there stay as they are.")}{" "}
        {rest.length > 0 && t("Install these again yourself: {names}.", { names: names(rest) })}
      </p>
      {back.length > 0 && (
        <Button kind="fix" icon={<Wrench size={15} />} disabled={s.boot.runner?.running || back.some((m) => s.jobs[m.record.info.uid])} onClick={() => s.putBack(back)}>
          {t("Put the files back")}
        </Button>
      )}
    </div>
  );
}
