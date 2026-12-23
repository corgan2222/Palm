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

/// A program's own icon in its largest size, as an .ico file. The Americas Launcher's is a tiny one, so its logo comes instead, a .png. `None` when it has none.
pub fn icon(path: &Path) -> Option<Vec<u8>> {
    if fs::metadata(path).ok()?.len() > 512 << 20 {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    if let Some(logo) = path.file_name().filter(|n| n.eq_ignore_ascii_case("AmericasLauncher.exe")).and_then(|_| logo_in(&bytes)) {
        return Some(logo.to_vec());
    }
    let pe = goblin::pe::PE::parse(&bytes).ok()?;
    let own = pe.sections.iter().find(|s| s.name().is_ok_and(|n| n == ".rsrc"))?;
    let from = own.pointer_to_raw_data as usize;
    icon_in(bytes.get(from..from.checked_add(own.size_of_raw_data as usize)?)?, own.virtual_address)
}

/// The first see-through .png of a logo's size packed into a program.
fn logo_in(bytes: &[u8]) -> Option<&[u8]> {
    let find = Regex::new(r"(?s-u)\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR(.{4})(.{4})\x08\x06").ok()?;
    let from = find.captures_iter(bytes).find(|c| [1, 2].iter().all(|n| c[*n].try_into().is_ok_and(|b| (64..=1024).contains(&u32::from_be_bytes(b)))))?.get(0)?.start();
    let end = Regex::new(r"(?-u)IEND\xaeB`\x82").ok()?.find(&bytes[from..])?.end();
    bytes.get(from..from + end)
}

/// `res`: the resource section, which lies at `base` once loaded. It is a tree of kind, name and language.
fn icon_in(res: &[u8], base: u32) -> Option<Vec<u8>> {
    let half = |b: &[u8], at: usize| Some(u16::from_le_bytes(b.get(at..at.checked_add(2)?)?.try_into().ok()?));
    let word = |b: &[u8], at: usize| Some(u32::from_le_bytes(b.get(at..at.checked_add(4)?)?.try_into().ok()?));
    // Where an entry of a branch leads: the one with this number, or the first.
    let next = |dir: usize, id: Option<u32>| {
        let count = usize::from(half(res, dir + 12)?) + usize::from(half(res, dir + 14)?);
        (0..count).map(|n| dir + 16 + n * 8).find(|at| id.is_none_or(|id| word(res, *at) == Some(id))).and_then(|at| Some((word(res, at + 4)? & 0x7FFF_FFFF) as usize))
    };
    let leaf = |kind: u32, id: Option<u32>| {
        let at = next(next(next(0, Some(kind))?, id)?, None)?;
        let from = word(res, at)?.checked_sub(base)? as usize;
        res.get(from..from.checked_add(word(res, at + 4)? as usize)?)
    };
    // The list of sizes; 0 stands for 256.
    let sizes = leaf(14, None)?;
    let best = sizes.get(6..)?.chunks_exact(14).max_by_key(|e| (u16::from(e[0].wrapping_sub(1)), half(e, 6)))?;
    let picture = leaf(3, Some(u32::from(half(best, 12)?)))?;
    let mut ico = vec![0, 0, 1, 0, 1, 0];
    ico.extend_from_slice(&best[..8]);
    ico.extend_from_slice(&u32::try_from(picture.len()).ok()?.to_le_bytes());
    ico.extend_from_slice(&22u32.to_le_bytes());
    ico.extend_from_slice(picture);
    Some(ico)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_has_its_largest_icon() {
        // One branch or leaf after the other: kinds 3 and 14, their names, their languages, where the data is, the data.
        let dir = |e: &[(u32, u32)]| [&[0u8; 12][..], &[0, 0, e.len() as u8, 0], &e.iter().flat_map(|(a, b)| [a.to_le_bytes(), b.to_le_bytes()].concat()).collect::<Vec<_>>()].concat();
        let sub = |at: u32| at | 0x8000_0000;
        let mut res = dir(&[(3, sub(32)), (14, sub(64))]);
        res.extend(dir(&[(1, sub(88)), (2, sub(112))]));
        res.extend(dir(&[(9, sub(136))]));
        for leaf in [160u32, 176, 192] {
            res.extend(dir(&[(1033, leaf)]));
        }
        for (at, len) in [(208u32, 5u32), (213, 3), (216, 34)] {
            res.extend([(0x1000 + at).to_le_bytes(), len.to_le_bytes(), [0; 4], [0; 4]].concat());
        }
        res.extend(b"smallbig");
        res.extend([0, 0, 1, 0, 2, 0]);
        res.extend([32, 32, 0, 0, 1, 0, 32, 0, 5, 0, 0, 0, 1, 0]);
        res.extend([0, 0, 0, 0, 1, 0, 32, 0, 3, 0, 0, 0, 2, 0]);
        let ico = icon_in(&res, 0x1000).unwrap();
        assert_eq!(ico, [&[0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 32, 0, 3, 0, 0, 0, 22, 0, 0, 0][..], b"big"].concat());
        for cut in 0..res.len() {
            let _ = icon_in(&res[..cut], 0x1000);
        }
        let png = |w: u8, kind: u8| [&b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0"[..], &[w, 0, 0, 0, 90, 8, kind], b"x\0\0\0\0IEND\xaeB`\x82"].concat();
        // Too small, not see-through, and the logo.
        assert_eq!(logo_in(&[png(16, 6), png(99, 2), png(99, 6), png(98, 6)].concat()), Some(&png(99, 6)[..]));
        assert_eq!(logo_in(&png(99, 6)[..30]), None);
        // Real programs, to look at: files parted by `;`.
        if let Some(all) = std::env::var_os("PALM_ICONS") {
            for (n, p) in std::env::split_paths(&all).enumerate() {
                fs::write(std::env::temp_dir().join(format!("palm-icon-{n}.ico")), icon(&p).unwrap()).unwrap();
            }
        }
    }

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
