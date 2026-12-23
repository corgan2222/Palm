//! What the keyboard on the Key bindings page needs: what is printed on the user's keys, for each
//! keyboard layout Windows has for them, and which key does what in the game itself.

use std::fs;

use serde::Serialize;

use crate::{keys, runner::Runner};

/// One key that types something. Its place never changes; what it types is the layout's choice.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Cap {
    pub scan: u32,
    pub vk: u32,
    /// As Palm writes the key elsewhere: `Y`, `7`, or the sign it types.
    pub name: String,
    pub base: String,
    pub shift: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Layout {
    /// The language, such as `de-DE`.
    pub tag: String,
    pub caps: Vec<Cap>,
}

/// One line of the controls: an action in the file's own words and the keys on it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Control {
    pub name: String,
    pub keys: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Board {
    /// The one in use comes first.
    pub layouts: Vec<Layout>,
    /// The game's own controls; empty when no file on this PC states them.
    pub game: Vec<Control>,
}

pub fn board(r: Option<&Runner>) -> Board {
    let layouts = keys::layouts()
        .into_iter()
        .map(|(tag, caps)| Layout { tag, caps: caps.into_iter().map(|(scan, vk, base, shift)| Cap { scan, vk, name: keys::from_code(vk).unwrap_or_else(|| base.clone()), base, shift }).collect() })
        .collect();
    Board { layouts, game: r.map(game).unwrap_or_default() }
}

/// JF PC Native Controls gives the game its keys and keeps them all in one file.
fn game(r: &Runner) -> Vec<Control> {
    let Some(dir) = r.native_dirs.iter().find(|d| d.join("native_input.dll").is_file()).map(|d| d.join("native-input")) else { return vec![] };
    let phone_only = fs::read_to_string(dir.join("native-input.ini")).is_ok_and(|t| controls(&t).iter().any(|c| c.name == "PhoneOnly" && c.keys == ["1"]));
    if phone_only { vec![] } else { fs::read_to_string(dir.join("native-bindings.ini")).map(|t| controls(&t)).unwrap_or_default() }
}

/// `INPUT_VEH_HORN = none, E`, `Axis X = Numpad5, Numpad8`, `INPUT_DUCK = Ctrl @ INPUT_JUMP`.
fn controls(text: &str) -> Vec<Control> {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.starts_with(['#', ';']))
        .filter_map(|l| l.split_once('='))
        .map(|(name, value)| Control {
            name: name.trim().trim_start_matches("Axis ").to_string(),
            keys: value.split('@').next().unwrap_or_default().split(',').map(str::trim).filter(|k| !k.is_empty() && !k.eq_ignore_ascii_case("none")).map(named).collect(),
        })
        .collect()
}

fn named(key: &str) -> String {
    let (held, last) = key.rsplit_once('+').map_or(("", key), |(h, k)| (h, k));
    let code = last.to_ascii_lowercase().strip_prefix("0x").and_then(|h| u32::from_str_radix(h, 16).ok());
    let name = match code {
        Some(0x14) => "Caps Lock".into(),
        Some(0x10) => "Shift".into(),
        Some(0x11) => "Ctrl".into(),
        Some(0x12) => "Alt".into(),
        Some(vk) => keys::pressed(vk).unwrap_or_else(|| last.into()),
        None => keys::known(last).unwrap_or_else(|| last.into()),
    };
    if held.is_empty() { name } else { format!("{held}+{name}") }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_games_controls_are_read_with_their_keys_in_palms_spelling() {
        let c = controls("# Horn = X\nMoveUp = W\nINPUT_VEH_HORN = none, E\nAxis INPUT_VEH_FLY_PITCH_UD = Numpad5, Numpad8\nINPUT_DUCK = Ctrl @ INPUT_JUMP\nINPUT_SPECIAL_ABILITY = none, 0x14\nItemMask = Shift+2\nINPUT_VEH_ROOF = none\nRT = Mouse1\n");
        let said: Vec<String> = c.iter().map(|c| format!("{}: {}", c.name, c.keys.join(" "))).collect();
        assert_eq!(said, ["MoveUp: W", "INPUT_VEH_HORN: E", "INPUT_VEH_FLY_PITCH_UD: Num 5 Num 8", "INPUT_DUCK: Ctrl", "INPUT_SPECIAL_ABILITY: Caps Lock", "ItemMask: Shift+2", "INPUT_VEH_ROOF: ", "RT: Mouse1"]);
    }

    /// Whatever keyboards this PC has, every letter is on each of them once.
    #[cfg(windows)]
    #[test]
    fn every_layout_has_each_letter_once() {
        let b = board(None);
        assert!(!b.layouts.is_empty());
        for l in &b.layouts {
            for c in 'A'..='Z' {
                assert_eq!(l.caps.iter().filter(|k| k.name == c.to_string()).count(), 1, "{} {c}", l.tag);
            }
            println!("{}: {}", l.tag, l.caps.iter().map(|c| format!("{:X}{}{}", c.scan, c.base, c.shift)).collect::<Vec<_>>().join(" "));
        }
    }
}
