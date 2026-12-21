//! Reads a Windows library's headers without loading it.

use std::{fs, path::Path};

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
