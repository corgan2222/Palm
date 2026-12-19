import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Button, Modal } from "../ui";
import { t } from "../i18n";

/** Shown when Palm starts, until the user turns it off: Palm never provides the game. */
export function Legal({ onClose }: { onClose: (hide: boolean) => void }) {
  const [hide, setHide] = useState(false);
  return (
    <Modal
      title={t("Before you start")}
      glass
      wide
      onClose={() => onClose(hide)}
      foot={
        <>
          <label className="check">
            <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            {t("Don't show this when Palm starts")}
          </label>
          <Button kind="main" data-focus onClick={() => onClose(hide)}>
            {t("I understand")}
          </Button>
        </>
      }
    >
      <div className="legal">
        <p className="lead-in">
          <ShieldAlert size={22} aria-hidden />
          <b>{t("Palm does not include GTA VI, and never gives you access to its files.")}</b>
        </p>
        <ul>
          <li>{t("You supply your own game files, from a copy you own. Palm only installs mods into folders you choose.")}</li>
          <li>{t("Palm never includes, downloads, shares or links to the game's files or to copies of the game, and it will not help get them.")}</li>
          <li>{t("Palm does not unlock paid content or get around any purchase.")}</li>
          <li>{t("Mods are made by other people. Install them at your own risk, and keep your saves backed up.")}</li>
          <li>
            {t("Palm is an independent, fan-made tool. It is not made, approved or supported by Rockstar Games or Take-Two Interactive. Grand Theft Auto and its names belong to their owners.")}
          </li>
        </ul>
        <p className="tip">
          <b>{t("Recommended:")}</b> {t("when the official PC version of GTA VI comes out, you can use Palm with your own copy of it too. That is the way we recommend playing with mods.")}
        </p>
      </div>
    </Modal>
  );
}
