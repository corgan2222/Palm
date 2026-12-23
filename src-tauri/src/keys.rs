//! Hotkeys named in a mod's settings files, so two mods on the same key can be pointed out.
//! Only what a file states is read. Keys fixed inside a mod's code stay unknown.

use std::{fs, path::Path, sync::LazyLock};

use regex::Regex;

/// Larger files hold data or translations, not a handful of options.
const MOST: u64 = 64 << 10;

static LINE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"^"?([A-Za-z_][\w .-]*?)"?\s*[=:]\s*(.+)$"#).unwrap());
static COMMENT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\s+(?:;|#|//).*$").unwrap());
/// `toggleKey`, `menu_hotkey`, `overlay_vk`; not `monkey` or `keyword`.
static NAMES_KEY: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?:^|[_ .-])(?i:key|keys|hotkey|hotkeys|keybind|keybinds|bind|vk)(?:$|[_ .\d-])|(?:Key|Hotkey|HotKey|Keybind|KeyBind|Bind|VK)(?:$|[A-Z_\d])").unwrap());
static NOT_KEYBOARD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)pad|controller|button|joystick|wheel|mouse").unwrap());

/// Every menu uses these while it is open, so sharing them means nothing.
const SHARED: [&str; 10] = ["Up", "Down", "Left", "Right", "Enter", "Esc", "Space", "Backspace", "Tab", "None"];

/// Letters and digits often count only in one situation, such as near a pool table.
pub fn is_plain(key: &str) -> bool {
    key.chars().count() == 1
}

pub(crate) fn from_code(vk: u32) -> Option<String> {
    Some(match vk {
        0x30..=0x39 | 0x41..=0x5A => char::from_u32(vk)?.to_string(),
        0x60..=0x69 => format!("Num {}", vk - 0x60),
        0x70..=0x87 => format!("F{}", vk - 0x6F),
        _ => match vk {
            0x08 => "Backspace",
            0x09 => "Tab",
            0x0D => "Enter",
            0x13 => "Pause",
            0x1B => "Esc",
            0x20 => "Space",
            0x21 => "Page Up",
            0x22 => "Page Down",
            0x23 => "End",
            0x24 => "Home",
            0x25 => "Left",
            0x26 => "Up",
            0x27 => "Right",
            0x28 => "Down",
            0x2D => "Insert",
            0x2E => "Delete",
            0x6A => "Num *",
            0x6B => "Num +",
            0x6D => "Num -",
            0x6E => "Num .",
            0x6F => "Num /",
            _ => return None,
        }
        .into(),
    })
}

/// Added to a key code for a modifier held with it.
pub const CTRL: u32 = 0x100;
pub const SHIFT: u32 = 0x200;
pub const ALT: u32 = 0x400;

/// The name of a pressed key, a key code with its modifiers: `Ctrl+F7`, and `?` for the character
/// the user's keyboard types with it. `None` for Esc alone, which closes menus, and for an unknown key.
pub fn pressed(code: u32) -> Option<String> {
    let (vk, mut shift) = (code & 0xFF, code & SHIFT != 0);
    if code >= ALT << 1 || code == 0x1B {
        return None;
    }
    let key = match from_code(vk) {
        Some(k) => k,
        None => {
            // The character already says that Shift is held.
            let typed = layout::typed(vk, shift)?;
            shift = false;
            typed.to_string()
        }
    };
    Some([(code & CTRL != 0, "Ctrl+"), (shift, "Shift+"), (code & ALT != 0, "Alt+")].iter().filter(|(on, _)| *on).map(|(_, n)| *n).collect::<String>() + &key)
}

/// The key codes one pressed key may have. A key such as German `ß` has another code when the game runs
/// with another of the user's keyboard layouts, so all of them count.
pub fn codes(vk: u32) -> Vec<u32> {
    let mut all = vec![vk];
    if from_code(vk).is_none() {
        for twin in layout::twins(vk) {
            if !all.contains(&twin) {
                all.push(twin);
            }
        }
    }
    all
}

/// A key that types something: its place, its key code, and what it types alone and with Shift.
pub type Typed = (u32, u32, String, String);

/// The user's keyboard layouts by language, the one in use first, each with the keys that type something.
pub fn layouts() -> Vec<(String, Vec<Typed>)> {
    layout::list()
}

/// The key left of 1, by the name it has on the user's keyboard.
pub fn left_of_one() -> Option<String> {
    layout::list().first().and_then(|(_, keys)| keys.iter().find(|k| k.0 == 0x29)).and_then(|k| pressed(k.1))
}

#[cfg(windows)]
mod layout {
    use windows_sys::Win32::Globalization::LCIDToLocaleName;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetKeyboardLayout, GetKeyboardLayoutList, HKL, MAPVK_VK_TO_VSC, MAPVK_VSC_TO_VK, MapVirtualKeyExW, ToUnicodeEx};

    /// The user's keyboard layouts, the one in use first.
    fn all() -> Vec<HKL> {
        let mut list: [HKL; 16] = [std::ptr::null_mut(); 16];
        // SAFETY: the list is as long as said.
        let (own, n) = unsafe { (GetKeyboardLayout(0), GetKeyboardLayoutList(16, list.as_mut_ptr())) };
        std::iter::once(own).chain(list.into_iter().take(n.max(0) as usize)).collect()
    }

    pub fn typed(vk: u32, shift: bool) -> Option<char> {
        all().into_iter().find_map(|l| typed_on(l, vk, shift))
    }

    fn typed_on(l: HKL, vk: u32, shift: bool) -> Option<char> {
        let mut held = [0u8; 256];
        held[0x10] = if shift { 0x80 } else { 0 };
        let mut out = [0u16; 8];
        // SAFETY: the buffers are as long as said. Flag 4: the keyboard's state stays as it is. A dead key gives -1 and its sign.
        let n = unsafe { ToUnicodeEx(vk, MapVirtualKeyExW(vk, MAPVK_VK_TO_VSC, l), held.as_ptr(), out.as_mut_ptr(), 8, 4, l) };
        let c = (n != 0).then(|| char::decode_utf16(out).next()?.ok())??;
        (!c.is_control() && !c.is_whitespace()).then_some(c)
    }

    pub fn list() -> Vec<(String, Vec<super::Typed>)> {
        let mut seen: Vec<HKL> = vec![];
        for l in all() {
            if !l.is_null() && !seen.contains(&l) {
                seen.push(l);
            }
        }
        // The rows from left to right, then the key beside the left Shift and the ones only Brazilian and Japanese keyboards have.
        let places = || [0x29].into_iter().chain(0x02..=0x0D).chain(0x10..=0x1B).chain(0x1E..=0x28).chain([0x2B]).chain(0x2C..=0x35).chain([0x56, 0x73, 0x7D]);
        seen.into_iter()
            .map(|l| {
                let mut tag = [0u16; 85];
                // SAFETY: the buffer is as long as said. The low word of a layout is its language.
                let n = unsafe { LCIDToLocaleName(l as usize as u32 & 0xFFFF, tag.as_mut_ptr(), 85, 0) };
                let keys = places()
                    .filter_map(|scan| {
                        // SAFETY: a plain call.
                        let vk = unsafe { MapVirtualKeyExW(scan, MAPVK_VSC_TO_VK, l) };
                        let base = typed_on(l, vk, false).filter(|_| vk != 0)?;
                        Some((scan, vk, base.to_string(), typed_on(l, vk, true).map(String::from).unwrap_or_default()))
                    })
                    .collect();
                (String::from_utf16_lossy(&tag[..(n.max(1) - 1) as usize]), keys)
            })
            .collect()
    }

    pub fn twins(vk: u32) -> Vec<u32> {
        let all = all();
        // SAFETY: plain calls without pointers.
        let place = unsafe { MapVirtualKeyExW(vk, MAPVK_VK_TO_VSC, all[0]) };
        if place == 0 {
            return vec![];
        }
        all.into_iter().map(|l| unsafe { MapVirtualKeyExW(place, MAPVK_VSC_TO_VK, l) }).filter(|k| *k != 0).collect()
    }
}
#[cfg(not(windows))]
mod layout {
    pub fn typed(_: u32, _: bool) -> Option<char> {
        None
    }
    pub fn twins(_: u32) -> Vec<u32> {
        vec![]
    }
    pub fn list() -> Vec<(String, Vec<super::Typed>)> {
        vec![]
    }
}

fn one(word: &str) -> Option<String> {
    let w = word.trim().to_ascii_uppercase();
    if let Some(hex) = w.strip_prefix("0X") {
        return from_code(u32::from_str_radix(hex, 16).ok()?);
    }
    let w = w.strip_prefix("VK_").unwrap_or(&w).replace([' ', '_'], "");
    if let Some(n) = w.strip_prefix('F').and_then(|n| n.parse::<u32>().ok()) {
        return (1..=24).contains(&n).then(|| format!("F{n}"));
    }
    if let Some(n) = w.strip_prefix("NUMPAD").or(w.strip_prefix("NUM")).and_then(|n| n.parse::<u32>().ok()) {
        return (n <= 9).then(|| format!("Num {n}"));
    }
    let code = match w.as_str() {
        "INSERT" | "INS" => 0x2D,
        "DELETE" | "DEL" => 0x2E,
        "HOME" => 0x24,
        "END" => 0x23,
        "PAGEUP" | "PGUP" | "PRIOR" => 0x21,
        "PAGEDOWN" | "PGDN" | "NEXT" => 0x22,
        "PAUSE" => 0x13,
        "MULTIPLY" | "NUMMULTIPLY" | "NUMPADMULTIPLY" => 0x6A,
        "ADD" | "NUMPLUS" | "NUMADD" | "NUMPADADD" => 0x6B,
        "SUBTRACT" | "NUMMINUS" | "NUMSUBTRACT" | "NUMPADSUBTRACT" => 0x6D,
        "DECIMAL" | "NUMPADDECIMAL" => 0x6E,
        "DIVIDE" | "NUMDIVIDE" | "NUMPADDIVIDE" => 0x6F,
        // A bare number may be a key code or the key itself, so it is left out.
        _ if w.len() == 1 && w.as_bytes()[0].is_ascii_uppercase() => u32::from(w.as_bytes()[0]),
        _ => return None,
    };
    from_code(code)
}

/// A key as Palm writes it: `F7`, `Insert`, `Num 5`, a letter. `None` for a word Palm has no name for, such as `Mouse2`.
pub fn known(word: &str) -> Option<String> {
    one(word)
}

/// `Ctrl+F7`, `0x75`, `VK_F5` and `"Insert"` in one spelling each.
fn combo(value: &str) -> Option<String> {
    let mut parts: Vec<&str> = value.split('+').map(str::trim).collect();
    let key = one(parts.pop()?)?;
    let (mut ctrl, mut shift, mut alt) = (false, false, false);
    for p in parts {
        match p.to_ascii_lowercase().as_str() {
            "ctrl" | "control" | "lctrl" | "rctrl" => ctrl = true,
            "shift" | "lshift" | "rshift" => shift = true,
            "alt" | "lalt" | "ralt" => alt = true,
            _ => return None,
        }
    }
    Some([(ctrl, "Ctrl+"), (shift, "Shift+"), (alt, "Alt+")].iter().filter(|(on, _)| *on).map(|(_, n)| *n).collect::<String>() + &key)
}

/// Every key a settings text states, once each.
pub fn read(text: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for (_, key) in bindings(text) {
        if !out.contains(&key) {
            out.push(key);
        }
    }
    out
}

/// The options of a settings text that name a key, as (option, key).
pub fn bindings(text: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = vec![];
    let mut in_keys = false;
    for line in text.lines() {
        let line = line.trim().trim_start_matches('\u{feff}');
        if let Some(head) = line.strip_prefix('[') {
            let head = head.trim_end_matches(']');
            in_keys = NAMES_KEY.is_match(head) || head.to_ascii_lowercase().contains("keyboard");
            continue;
        }
        if line.starts_with([';', '#', '/']) {
            continue;
        }
        let Some(c) = LINE.captures(line) else { continue };
        let value = COMMENT.replace(&c[2], "");
        let value = value.trim().trim_end_matches(',').trim_matches(['"', '\'']);
        let (name, Some(key)) = (&c[1], combo(value)) else { continue };
        // "F3" is a key whatever the option is called. "E" or "End" needs a name that says so.
        let clear = key.rsplit('+').next().is_some_and(|k| k.starts_with('F') && k.len() > 1) && !value.to_ascii_lowercase().starts_with("0x");
        if NOT_KEYBOARD.is_match(name) || !(clear || in_keys || NAMES_KEY.is_match(name)) || SHARED.contains(&key.as_str()) || out.iter().any(|(n, k)| n == name && *k == key) {
            continue;
        }
        out.push((name.to_string(), key));
    }
    out
}

/// A key written in running text: `F5`, `Ctrl+F7`, `Numpad 5`, or a named key that is marked as one,
/// such as `` `Insert` `` or "press Home". A bare "Home" or "End" is a word, not a key.
static MENTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)(?:\b(?:ctrl|control|shift|alt)\s?\+\s?)+(?:f\d{1,2}|[a-z0-9]|insert|delete|home|end|numpad\s?\d)\b|\bf(?:[1-9]|1\d|2[0-4])\b|\bnumpad\s?[0-9]\b|(?:`|<kbd>|\[)\s*(?:insert|ins|delete|del|home|end|page ?up|page ?down|pgup|pgdn|pause)\s*(?:`|</kbd>|\])|\b(?:press|pressing|hold|holding|hit|tap|key|hotkey|taste)\s+(?:the\s+)?(?:insert|delete|home|end|page ?up|page ?down)\b",
    )
    .unwrap()
});
static WRAP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^(?:press|pressing|hold|holding|hit|tap|key|hotkey|taste)\s+(?:the\s+)?|</?kbd>|[`\[\]]").unwrap());

/// Markup that only looks like text: tags, pictures and the addresses of links.
static MARKUP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<[^>]*>|!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)").unwrap());
/// "F1 to F24" lists what can be chosen, not what is set.
static RANGE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\bf\d{1,2}\s*(?:to|through|bis|[-–—‑]|\.\.)\s*f\d{1,2}\b").unwrap());
/// Words that make a sentence one about using a key, in the languages mod pages are written in.
static USES: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)\b(?:press\w*|hold\w*|hit|tap|toggle\w*|open\w*|close\w*|hotkey\w*|keybind\w*|bound|default\w*|shortcut\w*|appuy\w*|touche\w*|ouvr\w*|drück\w*|taste\w*|öffn\w*)\b").unwrap());
/// The key leads its line: "F6: quick save", "- F4 — menu".
static LEADS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[\s*+-]*$").unwrap());

/// Keys a description or README names, as (key, the words around it). Each key once, the first place it shows.
/// Only where the text is about using the key: a sentence with a word such as "press", a row of a
/// table, or a line the key leads. Code blocks and lists of keys one could choose are left out.
pub fn mentions(text: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = vec![];
    let mut code = false;
    for raw in text.lines() {
        if raw.trim_start().starts_with("```") {
            code = !code;
            continue;
        }
        if code {
            continue;
        }
        // <kbd> marks a key, so it stays as a bracket before the other tags go.
        let line = raw.replace("<kbd>", "[").replace("</kbd>", "]");
        let line = MARKUP.replace_all(&line, " ");
        let line = line.as_ref();
        let row = line.trim_start().starts_with('|');
        for m in MENTION.find_iter(line) {
            let word = WRAP.replace_all(m.as_str(), "");
            let Some(key) = combo(&word.replace(' ', "").replace("++", "+")).or_else(|| combo(word.trim())) else { continue };
            if SHARED.contains(&key.as_str()) || out.iter().any(|(k, _)| *k == key) || RANGE.is_match(line) {
                continue;
            }
            let said = if row { line.split('|').map(str::trim).filter(|c| !c.is_empty()).collect::<Vec<_>>().join(" · ") } else { around(line, m.start(), m.end()) };
            let said = clean(&said);
            if row || USES.is_match(&said) || LEADS.is_match(&line[..m.start()]) {
                out.push((key, said));
            }
        }
    }
    out
}

fn clean(text: &str) -> String {
    let plain: String = text.chars().filter(|c| !matches!(c, '`' | '*' | '#' | '>' | '<' | '_' | '[' | ']')).collect();
    let plain = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    let plain = plain.trim_matches(|c: char| c == '-' || c == ':' || c == ' ').to_string();
    if plain.chars().count() > 110 { plain.chars().take(107).collect::<String>() + "…" } else { plain }
}

/// The sentence a key stands in, without markup, cut to what fits a row.
fn around(line: &str, start: usize, end: usize) -> String {
    let stop = |c: char| matches!(c, '.' | '!' | '?' | '|');
    let from = line[..start].rfind(stop).map_or(0, |i| i + 1);
    let to = line[end..].find(stop).map_or(line.len(), |i| end + i);
    line[from..to].to_string()
}

/// A file written the other way round, `W = MOVE_UP`: the key leads the line and what it does follows.
/// Each key once, with the first thing it does and the section that is in, as (what it does, key).
pub fn assignments(text: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = vec![];
    let mut section = String::new();
    for line in text.lines() {
        let line = line.trim().trim_start_matches('\u{feff}');
        if let Some(head) = line.strip_prefix('[') {
            section = head.trim_end_matches(']').split(':').next().unwrap_or_default().trim().to_string();
            continue;
        }
        if line.starts_with([';', '#', '/']) {
            continue;
        }
        let Some(c) = LINE.captures(line) else { continue };
        let value = COMMENT.replace(&c[2], "");
        let value = value.trim();
        let Some(key) = combo(&c[1]) else { continue };
        if value.is_empty() || combo(value).is_some() || SHARED.contains(&key.as_str()) || out.iter().any(|(_, k)| *k == key) {
            continue;
        }
        let what: String = value.chars().take(60).collect();
        out.push((if section.is_empty() { what } else { format!("{section}: {what}") }, key));
    }
    out
}

/// The keys one settings file states, whichever way round it is written.
pub fn keyed_file(path: &Path) -> Vec<(String, String)> {
    let named = bindings_file(path);
    let kind = path.extension().is_some_and(|e| ["ini", "toml", "cfg", "conf"].iter().any(|x| e.eq_ignore_ascii_case(x)));
    if named.len() >= 3 || !kind || fs::metadata(path).map_or(true, |m| m.len() > MOST) {
        return named;
    }
    let led = fs::read_to_string(path).map(|t| assignments(&t)).unwrap_or_default();
    if led.len() > named.len() { led } else { named }
}

/// Settings files of mods whose keys all belong to their own map or menu, as their pages say.
const INSIDE: [&str; 1] = ["LeonidaNativeMap.ini"];

/// Which of a file's keys work only inside the mod. A file that also names the keys for up and down
/// describes a menu: just the ones that open it work in the game.
pub fn inside(path: &Path, named: &[(String, String)]) -> Vec<bool> {
    let whole = path.file_name().is_some_and(|n| INSIDE.iter().any(|i| n.eq_ignore_ascii_case(i)));
    let has = |word: &str| named.iter().any(|(n, _)| n.trim_end_matches(|c: char| c.is_ascii_digit()).eq_ignore_ascii_case(word));
    let menu = has("up") && has("down");
    named
        .iter()
        .map(|(n, _)| {
            let n = n.to_ascii_lowercase();
            whole || menu && !["open", "menu", "toggle"].iter().any(|w| n.contains(w))
        })
        .collect()
}

/// The options that name a key in one file; nothing for files that are not short text options.
pub fn bindings_file(path: &Path) -> Vec<(String, String)> {
    let kind = path.extension().is_some_and(|e| ["ini", "toml", "cfg", "conf", "json"].iter().any(|x| e.eq_ignore_ascii_case(x)));
    if !kind || fs::metadata(path).map_or(true, |m| m.len() > MOST) {
        return vec![];
    }
    fs::read_to_string(path).map(|t| bindings(&t)).unwrap_or_default()
}

/// Keys in one file; nothing for files that are not short text options.
pub fn read_file(path: &Path) -> Vec<String> {
    let kind = path.extension().is_some_and(|e| ["ini", "toml", "cfg", "conf", "json"].iter().any(|x| e.eq_ignore_ascii_case(x)));
    if !kind || fs::metadata(path).map_or(true, |m| m.len() > MOST) {
        return vec![];
    }
    fs::read_to_string(path).map(|t| read(&t)).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_whose_lines_start_with_the_key_is_read_too() {
        let a = assignments("[options]\nhost_pad = auto\n[native]\nSpace = JUMP\nLCtrl = DUCK DIVE   # swimming\nF = ENTER QUICK_SWAP_WEAPON\n[foot]\nF = key:F21\nX = tap:key:Tab\nF5 = F6\n");
        assert_eq!(a, [("native: ENTER QUICK_SWAP_WEAPON".to_string(), "F".to_string()), ("foot: tap:key:Tab".into(), "X".into())], "each key once; keys every mod shares and lines whose value is a key are left out");
    }

    #[test]
    fn options_keep_their_names_and_descriptions_give_up_their_keys() {
        let b = bindings("[keys]\nopen=F4\nsave_key = 0x75\n[menu]\ngod=1\nReloadKey=Insert\n");
        assert_eq!(b, [("open".to_string(), "F4".to_string()), ("save_key".into(), "F6".into()), ("ReloadKey".into(), "Insert".into())]);
        let text = "# Quick Save\nPress **F6** to save anywhere. Hold `Ctrl + F7` for the ring.\n\n| Key | Does |\n| <kbd>Insert</kbd> | reload | \nGo Home and rest at the End. Numpad 5 selects. Works with F6 too.\n- F9: photo mode\n<img src=\"x.jpg\" alt=\"F11 shot\">\nAny key from F1 to F24 can be the hotkey.\n```\nif pressed(\"F8\") then\n```\nOuvrez le menu avec F3.";
        let m = mentions(text);
        assert_eq!(m.iter().map(|(k, _)| k.as_str()).collect::<Vec<_>>(), ["F6", "Ctrl+F7", "Insert", "F9", "F3"]);
        assert_eq!(m[0].1, "Press F6 to save anywhere");
        assert_eq!(m[1].1, "Hold Ctrl + F7 for the ring");
        assert_eq!(m[2].1, "Insert · reload");
        assert_eq!(m[3].1, "F9: photo mode");
        assert!(mentions("Version 2 of the FSR mod, 60 fps, a new home.").is_empty());
        // A mod page's own words: the menu key is named twice, once in a list
        let page = "Mod that add real keyboard and mouse native controls with a custom UI on F2 that let you live rebind anything.\n\n- **F2** opens the menu: rebind while playing  \n- Fix for smooth aim through scopes, with the ability to hold shift to reduce sensitivity.";
        assert_eq!(mentions(page).iter().map(|(k, _)| k.as_str()).collect::<Vec<_>>(), ["F2"]);
    }

    #[test]
    fn reads_the_ways_real_mods_write_keys() {
        for (text, key) in [
            ("ToggleKey=0x75", "F6"),
            ("MenuKey=Ctrl+F7", "Ctrl+F7"),
            ("key = F6", "F6"),
            ("menu = \"F3\"", "F3"),
            ("toggle_overlay_vk = 0x21   # PageUp", "Page Up"),
            ("ActivateKey = E ; Keyboard key to turn slow motion on or off", "E"),
            ("key_next_track=END", "End"),
            ("  \"menuKey\": \"VK_INSERT\",", "Insert"),
            ("[Keys]\r\nToggle=0x54\r\n", "T"),
            ("hotkey = shift + ctrl + f2", "Ctrl+Shift+F2"),
        ] {
            assert_eq!(read(text), [key], "{text}");
        }
    }

    #[test]
    fn leaves_out_what_is_not_clearly_a_hotkey() {
        for text in [
            "; key_toggle=F8",
            "# menu = F3",
            "pad_toggle=LB+B",
            "controller_key=A",
            "pedals_as_keys=1",
            "key = 0",
            "key=",
            "Toggle=0x54",
            "mode = e",
            "monkey = B",
            "PhoneOpenKey=0x26",
            "\"temp_entry_char_key_off\": \"0x04\",",
            "list_key_file = \"\"",
            "tagline: Pick Jason's and Lucia's profile",
        ] {
            assert!(read(text).is_empty(), "{text}: {:?}", read(text));
        }
    }

    #[test]
    fn keys_that_only_work_in_a_mods_own_menu_are_told_apart() {
        let look = |file: &str, text: &str| {
            let named = bindings(text);
            inside(Path::new(file), &named).into_iter().zip(named).map(|(i, (n, _))| format!("{n} {i}")).collect::<Vec<_>>()
        };
        assert_eq!(look("ViceMenu.ini", "[keys]\nopen=F4\nup=NUMPAD8\ndown=NUMPAD2\nhotkey2=HOME\n"), ["open false", "up true", "down true", "hotkey2 true"]);
        assert_eq!(look("LeonidaNativeMap.ini", "[keys]\nmenu_key=N\n"), ["menu_key true"]);
        assert_eq!(look("other.ini", "[keys]\nmenu_key=N\nup=J\n"), ["menu_key false", "up false"]);
    }

    #[test]
    fn a_pressed_key_has_a_name_with_its_modifiers() {
        assert_eq!(pressed(0x7A).as_deref(), Some("F11"));
        assert_eq!(pressed(0x7A | CTRL | SHIFT | ALT).as_deref(), Some("Ctrl+Shift+Alt+F11"));
        assert_eq!(pressed(0x1B | SHIFT).as_deref(), Some("Shift+Esc"));
        assert_eq!((pressed(0x1B), pressed(0x10), pressed(0x800 | 0x7A)), (None, None, None));
        assert_eq!(codes(0x7A), [0x7A]);
        // A sign key is named by what this PC's keyboard types, so only its form is known here.
        #[cfg(windows)]
        {
            let (bare, held) = (pressed(0xDB).unwrap(), pressed(0xDB | SHIFT).unwrap());
            assert!(bare.chars().count() == 1 && held.chars().count() == 1 && bare != held, "{bare} {held}");
            assert_eq!(codes(0xDB)[0], 0xDB);
            println!("0xDB: {bare} {held} {:X?}", codes(0xDB));
        }
    }
}
