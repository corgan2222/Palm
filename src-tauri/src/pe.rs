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
