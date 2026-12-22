//! Reads a Windows library's headers without loading it.

use std::{collections::BTreeSet, fs, path::Path};

use regex::bytes::Regex;

#[derive(Debug, Clone, Default)]
pub struct PeInfo {
    pub x64: bool,
    pub imports: Vec<String>,
    pub exports: Vec<String>,
}

impl PeInfo {
    pub fn imports_from(&self, dll: &str) -> bool {
        self.imports.iter().any(|i| i.eq_ignore_ascii_case(dll))
    }
    pub fn exports(&self, name: &str) -> bool {
        self.exports.iter().any(|e| e == name)
    }
}

/// The product version a library states about itself, such as `0.19.0`. `None` when it states none.
pub fn version(path: &Path) -> Option<String> {
    if fs::metadata(path).ok()?.len() > 512 << 20 {
        return None;
    }
    version_in(&fs::read(path).ok()?)
}

fn version_in(bytes: &[u8]) -> Option<String> {
    // The version resource holds UTF-16 pairs: the key, a terminator, padding to four bytes, the value.
    let key: Vec<u8> = "ProductVersion".encode_utf16().flat_map(u16::to_le_bytes).collect();
    let at = bytes.windows(key.len()).position(|w| w == key)? + key.len();
    let units: Vec<u16> = bytes[at..].chunks_exact(2).take(64).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    let value: String = char::decode_utf16(units.into_iter().skip_while(|u| *u == 0).take_while(|u| *u != 0)).filter_map(Result::ok).collect();
    let value = value.trim().to_string();
    (value.chars().next()?.is_ascii_digit() && value.len() <= 32).then_some(value)
}

/// The version a mod's library states next to its own name, such as `KeepMyHUD 1.0.1 ready` in a
/// log line or `phone-kit`, `0.3.0` in what it registers with VISE. `names` are what the mod may
/// be called. Else the product version, when it is the library's own and not that of a library
/// packed inside it. `None` when it states none, or several.
pub fn stated(path: &Path, names: &[&str]) -> Option<String> {
    if fs::metadata(path).ok()?.len() > 64 << 20 {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    let found = beside_name(&bytes, names);
    if !found.is_empty() {
        return found.first().filter(|_| found.len() == 1).cloned();
    }
    let pe = goblin::pe::PE::parse(&bytes).ok()?;
    let own = pe.sections.iter().find(|s| s.name().is_ok_and(|n| n == ".rsrc"))?;
    let from = own.pointer_to_raw_data as usize;
    version_in(bytes.get(from..from.checked_add(own.size_of_raw_data as usize)?)?)
}

fn beside_name(bytes: &[u8], names: &[&str]) -> BTreeSet<String> {
    let names: BTreeSet<String> = names
        .iter()
        .map(|n| n.chars().filter(char::is_ascii_alphanumeric).map(|c| c.to_ascii_lowercase()).collect::<String>())
        .filter(|n| (4..=60).contains(&n.len()))
        // "phone-kit", "phone_kit" and "Phone Kit" are one name.
        .map(|n| n.chars().map(String::from).collect::<Vec<_>>().join("[-_. ]?"))
        .collect();
    if names.is_empty() {
        return BTreeSet::new();
    }
    // Something must stand between name and version and after it: Rust packs its texts without a
    // gap, so in `NativeQuit0.2.40xAuro` nobody can tell where the version ends.
    let names = names.into_iter().collect::<Vec<_>>().join("|");
    let text = format!(r"(?i-u)(?:{names})[\]:]?(?:[ \x00]{{1,8}}|/)(?:version )?v?([0-9]{{1,5}}(?:\.[0-9]{{1,5}}){{1,3}}(?:-[a-z]+(?:[.-]?[0-9]+)?)?)(?:[\x00\s,;:)\]]|$)");
    let Ok(find) = Regex::new(&text) else { return BTreeSet::new() };
    find.captures_iter(bytes).map(|c| String::from_utf8_lossy(&c[1]).into_owned()).collect()
}

/// `None` when the file is missing, too large to be a mod library, or not a readable PE.
pub fn inspect(path: &Path) -> Option<PeInfo> {
    if fs::metadata(path).ok()?.len() > 512 << 20 {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    let pe = goblin::pe::PE::parse(&bytes).ok()?;
    Some(PeInfo {
        x64: pe.header.coff_header.machine == goblin::pe::header::COFF_MACHINE_X86_64,
        imports: pe.libraries.iter().map(|s| s.to_ascii_lowercase()).collect(),
        exports: pe.exports.iter().filter_map(|e| e.name.map(str::to_owned)).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_mod_states_its_version_beside_its_name() {
        let one = |bytes: &[u8], names: &[&str]| beside_name(bytes, names).into_iter().collect::<Vec<_>>();
        // As real mods write it: a log line in Rust, and name and version as separate texts in C++.
        assert_eq!(one(b"mouse=\xc0\x00KeepMyHUD 1.0.1 ready; hudKeepMyHUD 1.0.1 startup", &["KeepMyHUD"]), ["1.0.1"]);
        assert_eq!(one(b"\0phone-kit\0\0\x000.3.0\0\0dazacode\0", &["phone_kit.asi", "Phone Kit"]), ["0.3.0"]);
        assert_eq!(one(b"= \0ExtendedShops \x001.2.1\0mod", &["ExtendedShops"]), ["1.2.1"]);
        assert_eq!(one(b"MERITLINE 1.7.0 ADAPTIVE", &["Achievements", "Meritline"]), ["1.7.0"]);
        assert_eq!(one(b"[Radio] v2.0.0-rc.1\n", &["Radio"]), ["2.0.0-rc.1"]);
        // The end of the version cannot be told, another mod's version, none, and a short name.
        assert!(one(b"NativeQuit0.2.40xAuro", &["NativeQuit"]).is_empty());
        assert!(one(b"NativeQuit 0.2.40xAuro", &["NativeQuit"]).is_empty());
        assert!(one(b"needs VISE 0.9.5 or newer", &["Radio"]).is_empty());
        assert!(one(b"Radio 7 ready", &["Radio"]).is_empty());
        assert!(one(b"HUD 1.0.0 ", &["HUD", ""]).is_empty());
        assert_eq!(one(b"Radio 1.0.0 \0Radio 1.1.0 ", &["Radio"]).len(), 2);
    }

    #[test]
    fn a_library_that_states_two_versions_states_none() {
        let t = tempfile::tempdir().unwrap();
        let file = t.path().join("Radio.asi");
        fs::write(&file, b"MZ Radio 1.0.0 \0").unwrap();
        assert_eq!(stated(&file, &["Radio"]).as_deref(), Some("1.0.0"));
        fs::write(&file, b"MZ Radio 1.0.0 \0 Radio 1.1.0 \0").unwrap();
        assert_eq!(stated(&file, &["Radio"]), None);
        fs::write(&file, b"MZ").unwrap();
        assert_eq!(stated(&file, &["Radio"]), None);
    }

    #[test]
    fn a_library_states_its_version() {
        let wide = |s: &str| s.encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<u8>>();
        let mut bytes = b"MZ junk".to_vec();
        bytes.push(0);
        bytes.extend(wide("ProductVersion"));
        bytes.extend([0, 0, 0, 0]);
        bytes.extend(wide("0.19.0"));
        bytes.extend([0, 0]);
        assert_eq!(version_in(&bytes).as_deref(), Some("0.19.0"));
        assert_eq!(version_in(b"MZ nothing here"), None);
        bytes.truncate(bytes.len() - 14);
        bytes.extend(wide("dev"));
        assert_eq!(version_in(&bytes[..]), None);
    }
}
