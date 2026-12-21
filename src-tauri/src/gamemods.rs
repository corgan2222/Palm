//! Mods that live in the game's own folder instead of the runner's: a library put in the place of
//! one of the game's (its original kept beside it under another name), a loader under a name
//! Windows looks for, or an .asi. Their installers put them there; Palm neither installs nor
//! changes them. It finds them, so that what runs is in the list.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::LazyLock,
};

use regex::Regex;
use serde::Serialize;

use crate::pe;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameMod {
    pub name: String,
    /// `stand-in`: it took the place of one of the game's libraries. `loader`: a library under a
    /// name Windows loads by itself. `plugin`: an .asi.
    pub kind: &'static str,
    pub lib: PathBuf,
    /// The game's own library, where the mod's installer kept it.
    pub original: Option<PathBuf>,
    pub version: Option<String>,
    /// Its settings files, the one that carries its name first.
    pub settings: Vec<PathBuf>,
    /// Everything of it in the game folder.
    pub files: Vec<PathBuf>,
}

/// More than this is no mod's library or text file.
const MOST: u64 = 64 << 20;

/// Names under which a library in a game's folder is loaded in place of Windows' own.
const LOADERS: &[&str] = &[
    "dinput8.dll", "version.dll", "winmm.dll", "dxgi.dll", "d3d11.dll", "d3d12.dll", "dsound.dll", "winhttp.dll", "wininet.dll", "xinput1_3.dll",
    "xinput1_4.dll", "xinput9_1_0.dll", "dbghelp.dll", "dwmapi.dll", "iphlpapi.dll", "bcrypt.dll", "userenv.dll",
];

/// The name a library had before its original was put aside: `x_original.dll` and `x.dll.bak` are `x.dll`.
fn kept_for(name: &str) -> Option<String> {
    let low = name.to_ascii_lowercase();
    for s in ["_original.dll", ".original.dll", "_orig.dll", ".orig.dll", "_real.dll"] {
        if low.ends_with(s) && low.len() > s.len() {
            return Some(format!("{}.dll", &name[..name.len() - s.len()]));
        }
    }
    [".dll.original", ".dll.orig", ".dll.bak", ".dll.old"].iter().find(|s| low.ends_with(*s)).map(|s| name[..name.len() - (s.len() - 4)].to_string())
}

fn ext(name: &str) -> String {
    name.rsplit_once('.').map_or(String::new(), |(_, e)| e.to_ascii_lowercase())
}

fn is_text(name: &str) -> bool {
    ["ini", "toml", "cfg", "conf", "json"].contains(&ext(name).as_str())
}

/// What a mod keeps beside its library: settings, logs, dumps, pictures. The game's archives are none of these.
fn is_companion(name: &str) -> bool {
    ["ini", "toml", "cfg", "conf", "json", "txt", "log", "gfx", "xml", "yaml", "yml", "tsv", "dat", "png"].contains(&ext(name).as_str())
}

/// Looks for the first byte, then compares: fast enough for a few names in a library of some megabytes.
fn contains(hay: &[u8], needle: &[u8]) -> bool {
    let Some(&first) = needle.first() else { return false };
    let mut at = 0;
    while let Some(i) = hay[at..].iter().position(|b| *b == first) {
        at += i;
        if hay[at..].starts_with(needle) {
            return true;
        }
        at += 1;
    }
    false
}

static VERSION: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?mi)^version\s*[=: ]\s*v?(\d+\.\d+(?:\.\d+)?[\w.-]*)\s*$").unwrap());

/// Every mod found in the game's folder. Only the folder itself is read, not what lies below it.
pub fn scan(dir: &Path) -> Vec<GameMod> {
    let all: Vec<(String, PathBuf, u64)> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let meta = fs::symlink_metadata(e.path()).ok()?;
            meta.is_file().then(|| Some((e.file_name().into_string().ok()?, e.path(), meta.len()))).flatten()
        })
        .collect();
    let find = |name: &str| all.iter().find(|(n, ..)| n.eq_ignore_ascii_case(name));
    let mut libs: Vec<(&'static str, &(String, PathBuf, u64), Option<PathBuf>)> = vec![];
    for (name, path, _) in &all {
        if let Some(lib) = kept_for(name).and_then(|base| find(&base)) {
            libs.push(("stand-in", lib, Some(path.clone())));
        }
    }
    for f in &all {
        let low = f.0.to_ascii_lowercase();
        let taken = libs.iter().any(|(_, l, _)| l.1 == f.1);
        if !taken && LOADERS.contains(&low.as_str()) {
            libs.push(("loader", f, None));
        } else if !taken && low.ends_with(".asi") {
            libs.push(("plugin", f, None));
        }
    }
    let mut out: Vec<GameMod> = vec![];
    for (kind, (lib_name, lib, size), original) in libs {
        let bytes = if *size <= MOST { fs::read(lib).unwrap_or_default() } else { vec![] };
        // A library names the files it reads and writes: those found in it are its own.
        let wide = |s: &str| s.encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<u8>>();
        let mut mine: Vec<&(String, PathBuf, u64)> =
            all.iter().filter(|(n, _, s)| is_companion(n) && n.len() >= 6 && *s <= MOST && (contains(&bytes, n.as_bytes()) || contains(&bytes, &wide(n)))).collect();
        let stem = lib_name.rsplit_once('.').map_or(lib_name.as_str(), |(s, _)| s);
        // Its settings file says what it is called; a stand-in carries the game's name, not its own.
        let named = mine.iter().filter(|(n, ..)| is_text(n)).map(|(n, ..)| n.rsplit_once('.').unwrap().0.to_string()).min_by_key(String::len);
        let name = named.unwrap_or_else(|| stem.to_string());
        if name.len() >= 4 && !name.eq_ignore_ascii_case(stem) {
            // Whatever else carries that name is its own too: logs, dumps, pictures.
            let token = name.to_ascii_lowercase();
            for f in all.iter().filter(|(n, p, _)| p != lib && n.to_ascii_lowercase().contains(&token)) {
                if !mine.iter().any(|m| m.1 == f.1) {
                    mine.push(f);
                }
            }
        }
        mine.sort_by(|a, b| a.0.to_ascii_lowercase().cmp(&b.0.to_ascii_lowercase()));
        let told = || {
            mine.iter().filter(|(n, _, s)| *s <= 8 << 10 && ["txt", "ini", "toml", "json"].contains(&ext(n).as_str())).find_map(|(_, p, _)| {
                let text = fs::read_to_string(p).ok()?;
                Some(VERSION.captures(&text)?[1].to_string())
            })
        };
        let mut settings: Vec<PathBuf> = mine.iter().filter(|(n, ..)| is_text(n)).map(|(_, p, _)| p.clone()).collect();
        settings.sort_by_key(|p| !p.file_stem().is_some_and(|s| s.eq_ignore_ascii_case(name.as_str())));
        let mut files = vec![lib.clone()];
        files.extend(original.clone());
        files.extend(mine.iter().map(|(_, p, _)| p.clone()));
        out.push(GameMod { name, kind, lib: lib.clone(), original, version: pe::version(lib).or_else(told), settings, files });
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game() -> tempfile::TempDir {
        let t = tempfile::tempdir().unwrap();
        for f in ["game_scarlett_master.exe", "XCurl.dll", "amd_fidelityfx_upscaler_xbox.dll", "common.rpf", "appxmanifest.xml"] {
            fs::write(t.path().join(f), "the game's own").unwrap();
        }
        fs::create_dir_all(t.path().join("data")).unwrap();
        t
    }

    #[test]
    fn the_games_own_files_are_no_mod() {
        let t = game();
        assert!(scan(t.path()).is_empty());
        // An original kept beside nothing, and a folder, are not one either
        fs::write(t.path().join("loader_original.dll"), "MZ").unwrap();
        fs::create_dir_all(t.path().join("dinput8.dll")).unwrap();
        assert!(scan(t.path()).is_empty());
        assert!(scan(&t.path().join("no such folder")).is_empty());
    }

    #[test]
    fn a_library_in_place_of_the_games_is_found_with_what_it_names() {
        let t = game();
        let d = t.path();
        // The mod's library stands where the game's was; it names its settings and status files
        fs::write(d.join("amd_fidelityfx_loader_xbox.dll"), b"MZ\0\0 reads keymod.ini and writes keymod-status.txt \0\0".to_vec()).unwrap();
        fs::write(d.join("amd_fidelityfx_loader_xbox_original.dll"), "MZ the game's").unwrap();
        fs::write(d.join("keymod.ini"), "[mouse]\nsensitivity = 1.0\n").unwrap();
        fs::write(d.join("keymod-status.txt"), "# status\nversion 0.6.2\nloads 1\n").unwrap();
        fs::write(d.join("keymod-dump-1.txt"), "x").unwrap();
        fs::write(d.join("input_icons_keymod.gfx"), "x").unwrap();
        fs::write(d.join("bindings.ini"), "Enabled = 0\n").unwrap();
        let found = scan(d);
        assert_eq!(found.len(), 1, "{found:#?}");
        let m = &found[0];
        assert_eq!((m.name.as_str(), m.kind, m.version.as_deref()), ("keymod", "stand-in", Some("0.6.2")));
        assert_eq!(m.original.as_deref(), Some(d.join("amd_fidelityfx_loader_xbox_original.dll").as_path()));
        assert_eq!(m.settings, [d.join("keymod.ini")]);
        let names: Vec<String> = m.files.iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
        assert_eq!(
            names,
            ["amd_fidelityfx_loader_xbox.dll", "amd_fidelityfx_loader_xbox_original.dll", "input_icons_keymod.gfx", "keymod-dump-1.txt", "keymod-status.txt", "keymod.ini"],
            "what carries its name is its own; a file it does not name and the game's files are not"
        );
    }

    #[test]
    fn a_loader_and_an_asi_are_found_under_their_own_names() {
        let t = game();
        let d = t.path();
        let wide: Vec<u8> = "hookmod.toml".encode_utf16().flat_map(u16::to_le_bytes).collect();
        fs::write(d.join("dinput8.dll"), [b"MZ ".as_slice(), &wide].concat()).unwrap();
        fs::write(d.join("hookmod.toml"), "version = \"1.2.0\"\n").unwrap();
        fs::write(d.join("Trainer.asi"), "MZ").unwrap();
        fs::write(d.join("version.dll.bak"), "MZ").unwrap();
        fs::write(d.join("version.dll"), "MZ").unwrap();
        let found = scan(d);
        let got: Vec<(&str, &str)> = found.iter().map(|m| (m.name.as_str(), m.kind)).collect();
        assert_eq!(got, [("hookmod", "loader"), ("Trainer", "plugin"), ("version", "stand-in")]);
        assert_eq!(found[0].settings, [d.join("hookmod.toml")]);
        assert_eq!(found[2].original.as_deref(), Some(d.join("version.dll.bak").as_path()));
    }
}
