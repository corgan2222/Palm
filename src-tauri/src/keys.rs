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

fn from_code(vk: u32) -> Option<String> {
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

pub fn read(text: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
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
        if NOT_KEYBOARD.is_match(name) || !(clear || in_keys || NAMES_KEY.is_match(name)) || SHARED.contains(&key.as_str()) || out.contains(&key) {
            continue;
        }
        out.push(key);
    }
    out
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
}
