//! Which key is taken by which mod, shown in the game: a small script VISE runs draws the list the
//! Key bindings page reads, on a key the user chose.

use std::{collections::BTreeMap, fs, path::{Path, PathBuf}};

use anyhow::{Context, Result, ensure};

use crate::{app::{KeyUse, ModKeys, Settings}, fsx, keys, runner::Runner};

/// F1 to F24 first, in order, then the rest by name. A combination follows its own key.
fn place(key: &str) -> (u32, String, String) {
    let base = key.rsplit('+').next().unwrap_or(key);
    (base.strip_prefix('F').and_then(|n| n.parse().ok()).unwrap_or(99), base.into(), key.into())
}

/// The script Palm puts into VISE's scripts folder. `runner::scan` leaves it out: it is no mod.
pub const SCRIPT: &str = "palm_keys.luau";
const TEMPLATE: &str = include_str!("keylist.luau");

/// Where the script goes; `None` when this runner has no VISE that runs scripts.
fn script_path(r: &Runner) -> Option<PathBuf> {
    r.vise.as_ref().filter(|v| v.has_luau).map(|v| r.dir.join(&v.scripts).join(SCRIPT))
}

/// Whether this runner can show the list in the game.
pub fn able(r: &Runner) -> bool {
    script_path(r).is_some()
}

/// Put the script there, bring it up to date, or take it away. VISE loads a change even while the game runs.
pub fn set_in_game(r: &Runner, on: bool, all: &[ModKeys], set: &Settings) -> Result<()> {
    let path = script_path(r).context("Showing keys in the game needs VISE with its script part, vise-luau.asi.")?;
    if on {
        return write(&path, all, &set.language, set.keys_in_game_key);
    }
    ours(&path)?;
    if path.exists() { Ok(fs::remove_file(&path)?) } else { Ok(()) }
}

/// F11, until the user chooses another key.
pub const KEY: u32 = 0x7A;

/// The key that shows the list, as code with modifiers and as name. A code from a hand-edited settings file may be anything.
pub fn opening_key(code: u32) -> (u32, String) {
    keys::pressed(code).map_or((KEY, "F11".into()), |name| (code, name))
}

fn ours(path: &Path) -> Result<()> {
    let head = TEMPLATE.split(':').next().unwrap_or_default();
    ensure!(!path.exists() || fs::read(path)?.starts_with(head.as_bytes()), "{} is not Palm's file, so Palm leaves it alone.", path.display());
    Ok(())
}

fn write(path: &Path, all: &[ModKeys], language: &str, vk: u32) -> Result<()> {
    ours(path)?;
    let now = script(all, german(language), vk);
    if fs::read(path).is_ok_and(|was| was == now.as_bytes()) { Ok(()) } else { fsx::write_atomic(path, now.as_bytes()) }
}

fn german(language: &str) -> bool {
    #[cfg(windows)]
    // SAFETY: a plain call. The low ten bits are the language, 7 is German.
    let windows = unsafe { windows_sys::Win32::Globalization::GetUserDefaultUILanguage() } & 0x3FF == 7;
    #[cfg(not(windows))]
    let windows = false;
    language == "de" || (language == "auto" && windows)
}

/// Text from mod pages goes into the script, so nothing in it may end the string it stands in.
fn quoted(text: &str) -> String {
    let safe: String = text.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    format!("\"{}\"", safe.replace('\\', "\\\\").replace('"', "\\\""))
}

/// The keys that do something right now, one row each.
fn script(all: &[ModKeys], german: bool, vk: u32) -> String {
    let mut keys: BTreeMap<_, Vec<(&ModKeys, &KeyUse)>> = BTreeMap::new();
    for m in all.iter().filter(|m| m.on) {
        for k in m.keys.iter().filter(|k| !k.off && !k.inside && !k.key.is_empty()) {
            let uses = keys.entry(place(&k.key)).or_default();
            // One mod may state a key twice, in its settings and as a loader's menu: the menu says more.
            match uses.iter_mut().find(|(o, _)| o.uid == m.uid) {
                Some(u) if k.origin == "loader" => u.1 = k,
                Some(_) => {}
                None => uses.push((m, k)),
            }
        }
    }
    let rows: String = keys
        .iter()
        .map(|((_, _, key), uses)| {
            let said: Vec<String> = uses
                .iter()
                .map(|(m, k)| {
                    let what = if k.origin == "settings" { k.action.replace('_', " ") } else { k.action.clone() };
                    // The mod page's sentence may be long, and an option called "key" says nothing.
                    if what.eq_ignore_ascii_case("key") { short(&m.name, 32) } else { format!("{}: {}", short(&m.name, 32), short(&what, 44)) }
                })
                .collect();
            format!("    {{ {}, {}, {} }},\n", quoted(&key_name(key, german)), quoted(&said.join("  |  ")), uses.len() > 1)
        })
        .collect();
    let (vk, key) = opening_key(vk);
    let key = key_name(&key, german);
    let (title, foot, hint) = if german {
        ("Tastenbelegung", "schließt die Liste.   Rot: mehrere Mods auf einer Taste.", "Mod Tastenbelegung")
    } else {
        ("Key bindings", "closes the list.   Red: several mods on one key.", "Show all Keybindings")
    };
    TEMPLATE
        // Git may have checked the template out with Windows line ends.
        .replace("\r\n", "\n")
        .replace("@LOOK@", &format!("{}, {}, {}", quoted(title), quoted(&format!("{key}  {foot}")), quoted(&format!("{hint}: {key}"))))
        .replace("@KEY@", &{
            let codes: Vec<String> = keys::codes(vk & 0xFF).iter().map(|k| format!("{k:#04X}")).collect();
            format!("{}, {{ {} }}, {}, {}, {}", quoted(&key), codes.join(", "), vk & keys::CTRL != 0, vk & keys::SHIFT != 0, vk & keys::ALT != 0)
        })
        .replace("@ROWS@", &rows)
}

fn short(text: &str, most: usize) -> String {
    if text.chars().count() > most { text.chars().take(most - 3).collect::<String>().trim_end().to_string() + "..." } else { text.into() }
}

/// The name printed on the key, as in the window (`keyLabel`).
fn key_name(key: &str, german: bool) -> String {
    let one = |k: &str| {
        match k {
            "Insert" => "Einfg",
            "Delete" => "Entf",
            "Home" => "Pos1",
            "End" => "Ende",
            "Page Up" => "Bild auf",
            "Page Down" => "Bild ab",
            "Scroll Lock" => "Rollen",
            "Ctrl" => "Strg",
            "Shift" => "Umschalt",
            _ => k,
        }
        .to_string()
    };
    if german { key.split('+').map(one).collect::<Vec<_>>().join("+") } else { key.into() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_in_the_game_shows_live_keys_and_keeps_text_from_mod_pages_inside_its_string() {
        let k = |key: &str, action: &str, origin, off| KeyUse { key: key.into(), action: action.into(), origin, file: None, path: None, editable: false, off, inside: action == "in its menu", ..Default::default() };
        let m = |uid: &str, on, keys| ModKeys { uid: uid.into(), name: uid.into(), record: None, on, keys, idle_file: None };
        let t = script(
            &[
                m("one", true, vec![k("Insert", "open", "settings", false), k("Insert", "One Menu", "loader", false), k("F5", "x", "runner", true), k("F8", "in its menu", "settings", false)]),
                m("two", true, vec![k("Insert", "key", "settings", false), k("F2", "a\" }, os.exit() --\\", "text", false)]),
                m("three", false, vec![k("F9", "x", "text", false)]),
            ],
            true,
            0x24 | keys::CTRL | keys::ALT,
        );
        assert!(t.contains("= \"Strg+Alt+Pos1\", { 0x24 }, true, false, true\n") && t.contains("\"Strg+Alt+Pos1  schließt"), "{t}");
        // Esc closes menus, so alone it is no choice.
        assert_eq!(opening_key(0x1B), (KEY, "F11".to_string()));
        assert!(t.contains("local TITLE, FOOT, HINT = \"Tastenbelegung\", ") && t.contains(", \"Mod Tastenbelegung: Strg+Alt+Pos1\"\n"), "{t}");
        assert!(t.contains("{ \"Einfg\", \"one: One Menu  |  two\", true },"), "{t}");
        assert!(t.contains(r#"{ "F2", "two: a\" }, os.exit() --\\", false },"#), "{t}");
        assert!(!t.contains("\"F5\"") && !t.contains("\"F8\"") && !t.contains("\"F9\"") && !t.contains('@'));
    }

    #[test]
    fn a_file_that_is_not_palms_stays() {
        let t = tempfile::tempdir().unwrap();
        let p = t.path().join(SCRIPT);
        fs::write(&p, "-- mine").unwrap();
        assert!(write(&p, &[], "en", KEY).is_err());
        assert_eq!(fs::read_to_string(&p).unwrap(), "-- mine");
        fs::remove_file(&p).unwrap();
        write(&p, &[], "en", KEY).unwrap();
        write(&p, &[], "de", KEY).unwrap();
        assert!(fs::read_to_string(&p).unwrap().contains("Tastenbelegung"));
    }
}
