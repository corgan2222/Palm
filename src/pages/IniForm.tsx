import { Switch } from "../ui";
import { t } from "../i18n";
import { fields, flip, NO, setValue, YES } from "../ini";

export { fields };

/** A settings file as a form: one row per option, grouped by section. Unknown lines stay untouched. */
export function IniForm({ text, onChange }: { text: string; onChange: (now: string) => void }) {
  const all = fields(text);
  const sections = [...new Set(all.map((f) => f.section))];
  return (
    <div className="ini">
      {sections.map((sec) => (
        <section key={sec}>
          {sec && <h3>{sec}</h3>}
          {all
            .filter((f) => f.section === sec)
            .map((f) => {
              const low = f.value.toLowerCase();
              const bool = YES.includes(low) || NO.includes(low);
              return (
                <label key={f.line} className="opt">
                  <span>
                    <b>{f.name}</b>
                    {f.hint && <small>{f.hint}</small>}
                  </span>
                  {bool ? (
                    <Switch on={YES.includes(low)} label={f.name} onChange={(on) => onChange(setValue(text, f, flip(f.value, on)))} />
                  ) : (
                    <input value={f.value} spellCheck={false} aria-label={f.name} onChange={(e) => onChange(setValue(text, f, e.target.value))} />
                  )}
                </label>
              );
            })}
        </section>
      ))}
      <p className="soft">{t("Comments and lines Palm does not understand stay as they are.")}</p>
    </div>
  );
}
