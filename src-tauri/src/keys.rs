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

/// A key code written as a plain number: `119` is F8. Only an option that ends in `key` or the like has one,
/// and from 33 on, so that a count or a delay is not taken for a key.
fn number(value: &str) -> Option<String> {
    (value.len() > 1 && value.bytes().all(|b| b.is_ascii_digit())).then(|| value.parse().ok().filter(|n| *n > 0x20).and_then(from_code)).flatten()
}
static ENDS_IN_KEY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?:^|[_ .-])(?i:hot)?(?i:key|vk)$|(?:Key|VK)$").unwrap());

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
        let (name, Some(key)) = (&c[1], combo(value).or_else(|| number(value).filter(|_| ENDS_IN_KEY.is_match(&c[1])))) else { continue };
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
            if LIKE.is_match(&line[..m.start()]) || SHARED.contains(&key.as_str()) || out.iter().any(|(k, _)| *k == key) || RANGE.is_match(line) {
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

/// "The same close command as Alt+F4", "a key such as F5": no key of the mod.
static LIKE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:as|like)\s+\W*$").unwrap());

/// Controller buttons held together, as text writes them: `RB + D-pad left`, `L1/LB + X`, "hold R3 and press D-pad down".
static HELD: LazyLock<Regex> = LazyLock::new(|| {
    let one = r"(?:[LR][123BTS]|(?:left|right)[ -]stick[ -]click|d-?pad[ _-]?(?:up|down|left|right)|up|down|left|right|view|menu|start|select|cross|circle|square|triangle|[ABXY])";
    let one = format!(r"{one}\b(?:/{one}\b)?");
    Regex::new(&format!(r"(?i)\b{one}(?:\s?(?:\+|and press|and tap)\s?{one})+")).unwrap()
});
/// "Do not give a hotkey R3 + Up" names buttons to stay away from.
static WARNS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(?:do not|don['’]?t|not taken|no longer|avoid)\b").unwrap());
static JOIN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\s?(?:\+|and press|and tap)\s?").unwrap());

/// Controller combinations a description names, as (`Pad RB+Left`, the words around it). One of the buttons
/// is at the shoulder or a stick: that is how mods keep clear of the game, and it tells a combination from prose.
pub fn mentions_pad(text: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = vec![];
    let mut code = false;
    for raw in text.lines() {
        if raw.trim_start().starts_with("```") {
            code = !code;
        }
        if code {
            continue;
        }
        let line: String = MARKUP.replace_all(raw, "").chars().filter(|c| !matches!(c, '`' | '*' | '[' | ']')).collect();
        for m in HELD.find_iter(&line) {
            let word = JOIN.split(m.as_str()).map(|b| b.split('/').next().unwrap_or_default().trim().to_ascii_lowercase().replace("left stick click", "ls").replace("right stick click", "rs").replace("d-pad", "dpad")).collect::<Vec<_>>().join("+");
            let Some(key) = buttons(&word).filter(|_| !LIKE.is_match(&line[..m.start()])) else { continue };
            let held = key.trim_start_matches("Pad ").split('+').any(|b| ["LB", "RB", "LT", "RT", "LS", "RS"].contains(&b));
            let said = clean(&around(&line, m.start(), m.end()));
            if held && !WARNS.is_match(&said) && !out.iter().any(|(k, _)| *k == key) {
                out.push((key, said));
            }
        }
    }
    out
}

/// `name` in code marks, its default and more, as a row of a table.
static ROW: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\s*\|\s*`([A-Za-z_][\w.-]*)`\s*\|\s*`?([^|`]+?)`?\s*\|").unwrap());

/// Key options a README lists for the settings file `file`, with their defaults. Some mods write that file only
/// when something is changed in the game, so until then the README is the one place that names the option.
pub fn documented(readme: &str, file: &str) -> Vec<Stated> {
    if !readme.to_lowercase().contains(&file.to_lowercase()) {
        return vec![];
    }
    let mut out: Vec<Stated> = vec![];
    for c in readme.lines().filter_map(|l| ROW.captures(l)) {
        let (name, value) = (&c[1], &c[2]);
        let pad = NAMES_PAD.is_match(name);
        if SECRET.is_match(name) || !pad && !NAMES_KEY.is_match(name) || out.iter().any(|x| x.name == name) {
            continue;
        }
        if let Some(key) = named(value, pad).filter(|k| !SHARED.contains(&k.as_str())) {
            out.push(Stated { name: name.into(), key, value: value.into(), pad, can: true, ..Default::default() });
        }
    }
    out
}

/// The settings text with these options written out, each at its default. They go under `[section]`,
/// which is made when the text has no sections at all.
pub fn completed(text: &str, section: &str, more: &[Stated]) -> String {
    let has = options(text);
    let more: String = more.iter().filter(|m| !has.iter().any(|o| o.name == m.name)).map(|m| format!("{}={}\r\n", m.name, m.value)).collect();
    if more.is_empty() {
        return text.into();
    }
    let head = text.split_inclusive('\n').scan(0, |at, l| {
        *at += l.len();
        Some((*at, l))
    });
    match head.into_iter().find(|(_, l)| l.trim().trim_start_matches('\u{feff}').eq_ignore_ascii_case(&format!("[{section}]"))) {
        Some((at, l)) => format!("{}{}{more}{}", &text[..at], if l.ends_with('\n') { "" } else { "\r\n" }, &text[at..]),
        None => {
            let gap = if text.is_empty() || text.ends_with('\n') { "" } else { "\r\n" };
            let head = if has.is_empty() || text.lines().any(|l| l.trim_start().starts_with('[')) { format!("[{section}]\r\n") } else { String::new() };
            format!("{text}{gap}{head}{more}")
        }
    }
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
            whole && !n.starts_with("pad_menu") || menu && !["open", "menu", "toggle"].iter().any(|w| n.contains(w))
        })
        .collect()
}

/// The options that name a key in one file; nothing for files that are not short text options.
pub fn bindings_file(path: &Path) -> Vec<(String, String)> {
    let kind = path.extension().is_some_and(|e| ["ini", "toml", "cfg", "conf", "json"].iter().any(|x| e.eq_ignore_ascii_case(x)));
    if !kind || fs::metadata(path).map_or(true, |m| m.len() > MOST) {
        return vec![];
    }
    let json = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("json"));
    // Mods write their JSON on one line; one option a line reads like any other settings file.
    fs::read_to_string(path).map(|t| bindings(&if json { t.replace('{', "{\n").replace(',', ",\n").replace('}', "\n}") } else { t })).unwrap_or_default()
}

/// A controller option by its name. `DpadUp = Up` in a keyboard layout names a button, but holds a key;
/// so does `INPUT_SCRIPT_PAD_DOWN = Down`, one of the game's own controls.
static NAMES_PAD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)(?:^|[^d])pad|controller|button|joystick").unwrap());
/// `api_key` is no key to press.
static SECRET: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)api|token|secret|licen[sc]e|auth|passw|public|private").unwrap());
/// `name = value`, the value also empty: what leads it, the name, the value, a comment after it.
static OPTION: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"^(\s*"?([A-Za-z_][\w .-]*?)"?\s*[=:][ \t]*)(.*?)((?:\s+(?:;|#|//).*)?\s*)$"#).unwrap());
static NONE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\bnone\b").unwrap());
static NEVER_NONE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)(?:can['’]?t|can ?not|must not|may not|never)(?: be)? none").unwrap());

/// Controller buttons held together, in one order and spelling: `Pad LS+RB`. `None` for anything else.
fn buttons(value: &str) -> Option<String> {
    let mut all: Vec<&str> = value
        .split('+')
        .map(|b| {
            let b = b.trim().to_ascii_uppercase().replace([' ', '-'], "_");
            Some(match b.strip_prefix("DPAD").map_or(b.as_str(), |d| d.trim_start_matches('_')) {
                "A" | "CROSS" => "A",
                "B" | "CIRCLE" => "B",
                "X" | "SQUARE" => "X",
                "Y" | "TRIANGLE" => "Y",
                "LB" | "L1" => "LB",
                "RB" | "R1" => "RB",
                "LT" | "L2" => "LT",
                "RT" | "R2" => "RT",
                "LS" | "L3" => "LS",
                "RS" | "R3" => "RS",
                "MENU" | "START" => "Menu",
                "VIEW" | "BACK" | "SELECT" => "View",
                "UP" => "Up",
                "DOWN" => "Down",
                "LEFT" => "Left",
                "RIGHT" => "Right",
                _ => return None,
            })
        })
        .collect::<Option<_>>()?;
    all.sort_unstable();
    Some(format!("Pad {}", all.join("+")))
}

/// A key or controller option of a settings file, also one that names no key right now.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Stated {
    pub name: String,
    /// Empty when the option names none.
    pub key: String,
    /// The value as the file has it, without quotes.
    pub value: String,
    pub pad: bool,
    /// Says itself that it is off. An empty value does not: many mods then take their own default.
    pub off: bool,
    /// The one option of its name, so Palm can switch it.
    pub can: bool,
    /// A yes-or-no option of its own switches this one, so nothing has to be remembered.
    pub flips: bool,
    /// What to write to switch it on when nothing is remembered. Empty when unknown.
    pub home: String,
    /// The key each value stands for, where the mod's script says so: `down` is R3 + Down.
    pub says: Vec<(String, String)>,
}

struct Opt<'a> {
    line: usize,
    name: &'a str,
    value: &'a str,
    in_keys: bool,
    /// The comment right above.
    hint: String,
}

fn options(text: &str) -> Vec<Opt<'_>> {
    let (mut out, mut in_keys, mut hint) = (vec![], false, String::new());
    for (line, raw) in text.lines().enumerate() {
        let s = raw.trim().trim_start_matches('\u{feff}');
        if let Some(head) = s.strip_prefix('[') {
            let head = head.trim_end_matches(']');
            in_keys = NAMES_KEY.is_match(head) || head.to_ascii_lowercase().contains("keyboard");
            hint.clear();
        } else if s.starts_with([';', '#', '/']) {
            hint.push_str(s);
            hint.push('\n');
        } else {
            if let Some(c) = OPTION.captures(raw) {
                out.push(Opt { line, name: c.get(2).map_or("", |m| m.as_str()), value: bare(c.get(3).map_or("", |m| m.as_str())), in_keys, hint: std::mem::take(&mut hint) });
            }
            hint.clear();
        }
    }
    out
}

/// A value without its quotes. A comment straight after `=` leaves none.
fn bare(value: &str) -> &str {
    if value.starts_with([';', '#']) { "" } else { value.trim().trim_end_matches(',').trim_matches(['"', '\'']) }
}

/// The yes-or-no option a longer name starts with: `pad_menu` for `pad_menu_combo`.
fn switch_of<'a>(all: &'a [Opt<'a>], name: &str) -> Option<&'a Opt<'a>> {
    all.iter().find(|o| name.strip_prefix(o.name).is_some_and(|rest| rest.starts_with('_')) && turned(o.value).is_some())
}

/// A yes-or-no value: whether it is on, and the other one in the same spelling.
fn turned(value: &str) -> Option<(bool, &'static str)> {
    Some(match value {
        "1" => (true, "0"),
        "0" => (false, "1"),
        "true" => (true, "false"),
        "false" => (false, "true"),
        "True" => (true, "False"),
        "False" => (false, "True"),
        "on" => (true, "off"),
        "off" => (false, "on"),
        _ => return None,
    })
}

/// The key or the controller buttons a value names, `None` when it names neither.
pub fn named(value: &str, pad: bool) -> Option<String> {
    if pad { buttons(value) } else { combo(value).or_else(|| number(value)) }
}

/// Every key and controller option of a settings text: what `bindings` finds, controller buttons,
/// and the ones that are empty or `none`.
pub fn stated(text: &str) -> Vec<Stated> {
    let keys = bindings(text);
    let all = options(text);
    let mut out: Vec<Stated> = vec![];
    for o in &all {
        let pad = NAMES_PAD.is_match(o.name) && !o.name.contains("INPUT_");
        let none = o.value.eq_ignore_ascii_case("none");
        let key = named(o.value, pad).filter(|k| pad || keys.iter().any(|(n, x)| n == o.name && x == k));
        let open = (none || o.value.is_empty()) && (pad || (o.in_keys || NAMES_KEY.is_match(o.name)) && !NOT_KEYBOARD.is_match(o.name)) && !SECRET.is_match(o.name);
        if key.is_none() && !open {
            continue;
        }
        let flip = switch_of(&all, o.name).filter(|_| pad);
        let s = Stated {
            name: o.name.into(),
            key: key.unwrap_or_default(),
            value: o.value.into(),
            pad,
            off: none || flip.and_then(|f| turned(f.value)).is_some_and(|(on, _)| !on),
            can: all.iter().filter(|x| x.name == o.name).count() == 1,
            flips: flip.is_some(),
            ..Default::default()
        };
        if !out.iter().any(|x| x.name == s.name && x.key == s.key) {
            out.push(s);
        }
    }
    out
}

/// `stated` for one file; nothing for files that are not short text options.
pub fn stated_file(path: &Path) -> Vec<Stated> {
    let kind = path.extension().is_some_and(|e| ["ini", "toml", "cfg", "conf"].iter().any(|x| e.eq_ignore_ascii_case(x)));
    if !kind || fs::metadata(path).map_or(true, |m| m.len() > MOST) {
        if let Some(script) = script_of(path) {
            let found = fs::read_to_string(path).map(|t| scripted(&t, &script)).unwrap_or_default();
            if !found.is_empty() {
                return found;
            }
        }
        // Other JSON is read, never switched: nothing says which word means off.
        return bindings_file(path).into_iter().map(|(name, key)| Stated { name, key, ..Default::default() }).collect();
    }
    fs::read_to_string(path).map(|t| stated(&t)).unwrap_or_default()
}

/// One option of a settings table in a mod's script: `{ id = "key", name = "Shortcut", start = "F3", choices = { { "F3", "F3" }, ... } }`.
static DECLARED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"\{\s*id\s*=\s*"(\w+)""#).unwrap());
static CALLED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"\bname\s*=\s*"([^"\\]*)""#).unwrap());
static STARTS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"\bstart\s*=\s*"([^"\\]*)""#).unwrap());
static CHOICE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"\{\s*"([^"\\]*)"\s*,\s*"([^"\\]*)""#).unwrap());

/// The script a `.data/name.json` belongs to. VISE keeps there what `name.luau` saves.
pub fn script_of(path: &Path) -> Option<String> {
    let dir = path.parent().filter(|d| d.ends_with(".data"))?.parent()?;
    ["luau", "lua"].iter().map(|e| dir.join(path.file_name().unwrap_or_default()).with_extension(e)).find(|p| fs::metadata(p).is_ok_and(|m| m.len() <= 4 << 20)).and_then(|p| fs::read_to_string(p).ok())
}

fn is_off(value: &str) -> bool {
    value.eq_ignore_ascii_case("off") || value.eq_ignore_ascii_case("none")
}

/// Where the saved text holds an option's value: its range, `None` unless it is there exactly once.
fn saved(text: &str, id: &str) -> Option<std::ops::Range<usize>> {
    let re = Regex::new(&format!(r#""{}"\s*:\s*"([^"\\]*)""#, regex::escape(id))).ok()?;
    let mut all = re.captures_iter(text);
    let (one, None) = (all.next()?, all.next()) else { return None };
    one.get(1).map(|m| m.range())
}

/// The key and controller options a script declares, as (id, option), with what its saved settings hold.
/// `can` only where the script itself offers "off": it would throw away any other word.
/// ponytail: knows the one table shape above; add others when a mod brings one.
fn declared(text: &str, script: &str) -> Vec<(String, Stated)> {
    let heads: Vec<_> = DECLARED.captures_iter(script).map(|c| (c.get(0).map_or(0, |m| m.start()), c[1].to_string())).collect();
    let mut out: Vec<(String, Stated)> = vec![];
    for (i, (at, id)) in heads.iter().enumerate() {
        let pad = NAMES_PAD.is_match(id);
        if !pad && !NAMES_KEY.is_match(id) || out.iter().any(|(x, _)| x == id) {
            continue;
        }
        let block = &script[*at..heads.get(i + 1).map_or(script.len(), |h| h.0)];
        let block = block.split("\n}").next().unwrap_or(block);
        let first = |re: &Regex| re.captures(block).map(|c| c[1].to_string());
        let choices: Vec<(String, String)> = CHOICE.captures_iter(block).map(|c| (c[1].to_string(), c[2].to_string())).collect();
        let says: Vec<(String, String)> = choices.iter().filter_map(|(v, l)| Some((v.clone(), named(l, pad).or_else(|| named(v, pad))?))).collect();
        let key_of = |v: &str| says.iter().find(|(x, _)| x == v).map(|(_, k)| k.clone()).unwrap_or_default();
        let start = first(&STARTS).unwrap_or_default();
        if says.is_empty() {
            continue;
        }
        let here = saved(text, id);
        // The script takes its own start value for one it does not know.
        let value = here.clone().map(|r| text[r].to_string()).filter(|v| choices.iter().any(|(x, _)| x == v)).unwrap_or_else(|| start.clone());
        let off = is_off(&value);
        let home = if is_off(&start) { String::new() } else { start };
        let s = Stated {
            name: first(&CALLED).unwrap_or_else(|| id.clone()),
            key: key_of(if off { &home } else { &value }),
            value,
            pad,
            off,
            can: here.is_some() && choices.iter().any(|(v, _)| is_off(v)),
            flips: false,
            home,
            says,
        };
        out.push((id.clone(), s));
    }
    out
}

fn scripted(text: &str, script: &str) -> Vec<Stated> {
    declared(text, script).into_iter().map(|(_, s)| s).collect()
}

/// `switched` for what a script saved, by the option's name.
pub fn switched_script(text: &str, script: &str, name: &str, on: bool, was: Option<&str>) -> Option<(String, String, String)> {
    let all = declared(text, script);
    let mut same = all.iter().filter(|(_, s)| s.name == name && s.can);
    let ((id, s), None) = (same.next()?, same.next()) else { return None };
    let new = if on {
        was.filter(|w| s.says.iter().any(|(v, _)| v == w)).or(Some(s.home.as_str()).filter(|h| !h.is_empty()))?.to_string()
    } else {
        CHOICE.captures_iter(&script[script.find(&format!("\"{id}\""))?..]).map(|c| c[1].to_string()).find(|v| is_off(v))?
    };
    let at = saved(text, id)?;
    let old = text[at.clone()].to_string();
    Some((format!("{}{new}{}", &text[..at.start], &text[at.end..]), old, new))
}

/// What switches this option off. The file's own word is `none` when it speaks of it. Some mods take
/// their default key instead of a word they do not know, so without that it is F24, a key keyboards
/// do not have.
/// ponytail: a macro pad that sends F24 still reaches the mod; then choose another key there.
fn off_word(all: &[Opt], text: &str, o: &Opt, pad: bool) -> &'static str {
    let says = all.iter().any(|x| x.value.eq_ignore_ascii_case("none")) || text.lines().any(|l| l.trim_start().starts_with([';', '#', '/']) && NONE.is_match(l));
    let low = o.value.to_ascii_lowercase();
    // A mod that reads a number may not know the word, unless the comment on this very option names it.
    let code = low.starts_with("0x") || number(&low).is_some();
    if pad || says && !NEVER_NONE.is_match(&o.hint) && (!code || NONE.is_match(&o.hint)) {
        return "none";
    }
    if low.starts_with("0x") {
        "0x87"
    } else if low.starts_with("vk_") {
        "VK_F24"
    } else if number(&low).is_some() {
        "135"
    } else {
        "F24"
    }
}

/// The text with one key option switched. `was`: what to write to switch it on again. Also gives the
/// value before and after. Only that one value changes; `None` when there is not exactly one such option.
pub fn switched(text: &str, name: &str, on: bool, was: Option<&str>) -> Option<(String, String, String)> {
    let all = options(text);
    let mut same = all.iter().filter(|o| o.name == name);
    let (mut o, None) = (same.next()?, same.next()) else { return None };
    let pad = NAMES_PAD.is_match(name);
    let new = match switch_of(&all, name).filter(|_| pad) {
        Some(f) => {
            o = f;
            let (is, other) = turned(f.value)?;
            if is == on { f.value } else { other }
        }
        None if on => was?,
        None => off_word(&all, text, o, pad),
    };
    let mut out = String::with_capacity(text.len() + 8);
    for (i, raw) in text.split_inclusive('\n').enumerate() {
        let end = raw.trim_end_matches(['\r', '\n']);
        match OPTION.captures(end).filter(|_| i == o.line) {
            Some(c) => {
                let old = &c[3];
                out.push_str(&c[1]);
                if o.value.is_empty() {
                    // Empty quotes take the word between them; a comment straight after `=` stays one.
                    let quote = old.chars().next().filter(|q| matches!(q, '"' | '\'')).map(String::from).unwrap_or_default();
                    out.push_str(&format!("{quote}{new}{quote}"));
                    if old.starts_with([';', '#']) {
                        out.push_str(&format!(" {old}"));
                    }
                } else {
                    out.push_str(&old.replacen(o.value, new, 1));
                }
                out.push_str(&c[4]);
                out.push_str(&raw[end.len()..]);
            }
            None => out.push_str(raw),
        }
    }
    Some((out, o.value.to_string(), new.to_string()))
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
    fn what_a_script_saved_is_read_and_switched() {
        let script = r#"local SETTINGS = {
    { id = "key", name = "Keyboard Shortcut", start = "F3", choices = { { "F3", "F3" }, { "HOME", "Home" } } },
    { id = "pad", name = "Controller Shortcut", start = "down", hint = "Hold \"it\".",
        choices = { { "off", "Off" }, { "down", "R3 + Down" }, { "up", "R3 + Up" } } },
    { id = "near_key", name = "Nearest: Keyboard", start = "off", choices = { { "off", "Off" }, { "F8", "F8" } } },
    { id = "glyphs", name = "Button Names", start = "auto", choices = { { "auto", "Automatic" } } },
}
local other = { { "off", "F9" } }
"#;
        let json = r#"{"last":{"n":"p:pad=1"},"settings":{"key":"HOME","near_key":"off","pad":"off","glyphs":"auto"}}"#;
        let got: Vec<_> = scripted(json, script).into_iter().map(|s| (s.name, s.key, s.pad, s.off, s.can)).collect();
        let row = |n: &str, k: &str, pad, off, can| (n.to_string(), k.to_string(), pad, off, can);
        assert_eq!(got, [row("Keyboard Shortcut", "Home", false, false, false), row("Controller Shortcut", "Pad Down+RS", true, true, true), row("Nearest: Keyboard", "", false, true, true)]);
        let turn = |t: &str, n, on, was| switched_script(t, script, n, on, was);
        assert!(turn(json, "Keyboard Shortcut", false, None).is_none(), "this script offers no off");
        assert!(turn(json, "Nearest: Keyboard", true, None).is_none(), "nothing says which key");
        assert_eq!(turn(json, "Nearest: Keyboard", true, Some("F8")).unwrap().0, json.replace(r#""near_key":"off""#, r#""near_key":"F8""#));
        let (up, old, new) = turn(json, "Controller Shortcut", true, Some("up")).unwrap();
        assert_eq!((up.as_str(), old.as_str(), new.as_str()), (json.replace(r#""pad":"off""#, r#""pad":"up""#).as_str(), "off", "up"));
        assert_eq!(turn(&up, "Controller Shortcut", false, None).unwrap().0, json);
        assert!(turn(json, "Controller Shortcut", true, Some("gone")).unwrap().0.contains(r#""pad":"down""#));
    }

    #[test]
    fn a_key_code_stays_a_number_when_only_another_option_speaks_of_none() {
        let off = |t: &str| switched(t, "open_key", false, None).unwrap().2;
        assert_eq!(off("open_key=119\n; two buttons, or none\nPadButtons = RB+LS\n"), "135");
        assert_eq!(off("open_key=0x77\nOtherKey = none\n"), "0x87");
        assert_eq!(off("; a key code, or none\nopen_key=119\n"), "none");
    }

    #[test]
    fn a_key_and_a_controller_button_switch_off_and_on_again() {
        let sprint = "; Key: F1..F24, or none.\nToggleKey = none\r\n; opens with Ctrl + this key (it can't be none).\nSettingsKey = F\r\n; two buttons joined by +, or none\nSettingsButtons = RB+RS ; pad\nFastTravelKey = \napi_key =\n";
        let got: Vec<_> = stated(sprint).into_iter().map(|s| (s.name, s.key, s.pad, s.off, s.can)).collect();
        let row = |n: &str, k: &str, pad, off| (n.to_string(), k.to_string(), pad, off, true);
        assert_eq!(got, [row("ToggleKey", "", false, true), row("SettingsKey", "F", false, false), row("SettingsButtons", "Pad RB+RS", true, false), row("FastTravelKey", "", false, false)], "an empty value is not off");
        let off = |t: &str, n| switched(t, n, false, None).unwrap();
        let (text, was, now) = off(sprint, "SettingsKey");
        assert_eq!((was.as_str(), now.as_str()), ("F", "F24"), "this mod takes its default for none");
        assert_eq!(text, sprint.replace("SettingsKey = F\r\n", "SettingsKey = F24\r\n"), "nothing else changes");
        assert_eq!(switched(&text, "SettingsKey", true, Some("F")).unwrap().0, sprint);
        assert!(off(sprint, "SettingsButtons").0.contains("SettingsButtons = none ; pad\n"));
        assert!(off(sprint, "FastTravelKey").0.contains("FastTravelKey = none\n"));
        // No word about none: a key no keyboard has, in the file's own spelling and quotes.
        assert_eq!(off("[quicksave]\nkey = F6\n", "key").0, "[quicksave]\nkey = F24\n");
        assert_eq!(off("menu_key = \"0x75\"", "menu_key").0, "menu_key = \"0x87\"");
        assert_eq!(off("menu_key = \"\"\nb_key=none", "menu_key").0, "menu_key = \"none\"\nb_key=none");
        // A switch of its own is used instead of the buttons.
        let map = "pad_menu=1\npad_menu_combo=down\n";
        assert_eq!(off(map, "pad_menu_combo").0, "pad_menu=0\npad_menu_combo=down\n");
        assert!(stated("pad_menu=0\npad_menu_combo=down\n")[0].off);
        assert_eq!(switched("pad_menu=0\npad_menu_combo=down\n", "pad_menu_combo", true, None).unwrap().0, map);
        // Not one option: Palm cannot tell which is meant. And a keyboard layout names buttons without being one.
        assert!(switched("[a]\nkey=F1\n[b]\nkey=F2\n", "key", false, None).is_none());
        assert_eq!(stated("DpadUp = Up\nINPUT_SCRIPT_PAD_DOWN = Down\nRB = Q\nAutoPadLayout = 1\n"), []);
    }

    #[test]
    fn an_option_only_the_readme_names_can_be_switched() {
        let readme = "It saves to `x3console.ini`.\n| Setting | Default | Meaning |\n| --- | --- | --- |\n| `open_key` | 119 | A key code. 119 is F8. |\n| `height` | 45 | Percent. |\n| Key | F9 | no option |\n| `api_key` | F7 | |\n";
        let more = documented(readme, "x3Console.ini");
        assert_eq!(more.iter().map(|m| (m.name.as_str(), m.key.as_str())).collect::<Vec<_>>(), [("open_key", "F8")]);
        assert!(documented(readme, "other.ini").is_empty());
        let new = completed("", "x3Console", &more);
        assert_eq!(new, "[x3Console]\r\nopen_key=119\r\n");
        assert_eq!(completed("a=1\n[X3CONSOLE]\nheight=45\n", "x3Console", &more), "a=1\n[X3CONSOLE]\nopen_key=119\r\nheight=45\n");
        assert_eq!(completed("height=45", "x3Console", &more), "height=45\r\nopen_key=119\r\n");
        assert_eq!(completed(&new, "x3Console", &more), new);
        assert_eq!(stated(&new)[0].key, "F8");
        let (off, was, _) = switched(&new, "open_key", false, None).unwrap();
        assert_eq!((off.as_str(), was.as_str()), ("[x3Console]\r\nopen_key=135\r\n", "119"));
        assert_eq!(switched(&off, "open_key", true, Some(&was)).unwrap().0, new);
        assert!(stated("key_delay = 50\nkey = 30\nhold_key_ms = 119\n").is_empty(), "a number is a key only where the name ends in key");
    }

    #[test]
    fn descriptions_give_up_their_controller_buttons() {
        let pads = |t: &str| mentions_pad(t).into_iter().map(|(k, _)| k).collect::<Vec<_>>();
        assert_eq!(pads("Open the menu with F3 on PC, or hold **R3** and press D-pad down."), ["Pad Down+RS"]);
        assert_eq!(pads("**`LB/L1 + D-Pad Right`** / **`RB + D-Pad Left`** opens it"), ["Pad LB+Right", "Pad Left+RB"]);
        assert_eq!(pads("press F12 (or RB + left stick click), R1 + Square"), ["Pad LS+RB", "Pad RB+X"]);
        assert!(pads("Turn left and press A. Up + Down move. LB / RB change the page. Do not use R3 + Up. Buttons joined with +, like LB+RB+Down.\n```\nLB + A\n```").is_empty());
        assert!(mentions("Confirming sends the same close command as `Alt+F4`; press Enter to open it.").is_empty());
    }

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
