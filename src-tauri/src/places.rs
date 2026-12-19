//! One place per file. Which loader picks up which file depends only on its folder and its
//! extension, so Palm checks the runner's folders all the time, not only while installing:
//!
//! | Folder           | Loaded by                                                     |
//! |------------------|---------------------------------------------------------------|
//! | `mods\*.dll`     | the runner                                                    |
//! | `mods\*.asi`     | ViceHook when it sits in the same folder, else the runner     |
//! | `plugins\*.asi`  | VISE                                                          |
//! | `scripts\*.luau` | VISE, through its `vise-luau.asi`                             |
//!
//! From that follow three findings, each with one way out: the same file loads twice, a file
//! lies where nothing loads it, and two ViceHooks are active at once.

use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::Serialize;

use crate::{foundation::VISE, library::Record, pe, runner::Runner};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "action", rename_all = "camelCase")]
pub enum Fix {
    /// Switch this copy off.
    Park { path: PathBuf },
    /// Move this file to the folder that loads it.
    Move { path: PathBuf, to: PathBuf },
    /// Install the loader that would pick it up.
    Get { uid: String, name: String },
    /// Choose between VISE's ViceHook and the one in the mods folder.
    Hosts { hook: PathBuf },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Spot {
    /// `twice`, `nowhere` or `hosts`.
    pub kind: &'static str,
    pub title: String,
    pub detail: String,
    pub files: Vec<PathBuf>,
    pub fix: Fix,
}

/// Active files with one of `exts` directly in `dir`. Parked copies (`x.off`, `.disabled\x`) load nowhere.
fn active(dir: &Path, exts: &[&str]) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && p.extension().is_some_and(|e| exts.iter().any(|x| e.eq_ignore_ascii_case(x))))
        .collect();
    out.sort();
    out
}

fn name(p: &Path) -> String {
    p.file_name().unwrap_or_default().to_string_lossy().to_lowercase()
}

fn is_vise_part(p: &Path) -> bool {
    let n = name(p);
    n.starts_with("vise-") && n.ends_with(".asi")
}

/// A plugin written for VISE, rather than a plain .asi.
fn for_vise(p: &Path) -> bool {
    pe::inspect(p).is_some_and(|x| x.exports("vise_plugin_init"))
}

pub fn check(r: &Runner, records: &[Record]) -> Vec<Spot> {
    if r.custom {
        return vec![]; // Palm cannot tell which program loads a custom folder.
    }
    let owned = |p: &Path| records.iter().any(|x| x.owns(p));
    let (plugins_rel, scripts_rel) = r.vise.as_ref().map_or(("plugins".to_string(), "scripts".to_string()), |v| (v.plugins.clone(), v.scripts.clone()));
    let native: Vec<PathBuf> = r.native_dirs.iter().flat_map(|d| active(d, &["asi", "dll"])).collect();
    let plugins: Vec<PathBuf> = active(&r.dir.join(&plugins_rel), &["asi"]).into_iter().filter(|p| !is_vise_part(p)).collect();
    let scripts = active(&r.dir.join(&scripts_rel), &["luau"]);
    let vise_on = r.vise.as_ref().is_some_and(|v| v.enabled);
    let mut out = vec![];

    // The same .asi in mods and in plugins: the runner or ViceHook loads one, VISE the other.
    if vise_on {
        for p in &plugins {
            let Some(n) = native.iter().find(|m| name(m) == name(p)) else { continue };
            let park = if for_vise(p) { n.clone() } else { p.clone() };
            out.push(Spot {
                kind: "twice",
                title: "Loads twice".into(),
                detail: format!("{} is in mods and in plugins, so two loaders start it.", p.file_name().unwrap_or_default().to_string_lossy()),
                files: vec![n.clone(), p.clone()],
                fix: Fix::Park { path: park },
            });
        }
    }

    // Plugins and scripts without VISE, or scripts without its Luau part.
    let get_vise = || Fix::Get { uid: VISE.into(), name: "VISE".into() };
    if r.vise.is_none() {
        for p in &plugins {
            let fix = if !owned(p) && !for_vise(p) { Fix::Move { path: p.clone(), to: r.native_dir.join(p.file_name().unwrap_or_default()) } } else { get_vise() };
            out.push(Spot {
                kind: "nowhere",
                title: "Lies where nothing loads it".into(),
                detail: "Only VISE loads files in plugins, and VISE is not installed.".into(),
                files: vec![p.clone()],
                fix,
            });
        }
    }
    if !scripts.is_empty() && !r.vise.as_ref().is_some_and(|v| v.has_luau) {
        out.push(Spot {
            kind: "nowhere",
            title: "Lies where nothing loads it".into(),
            detail: "Only VISE runs the scripts in scripts, through its vise-luau.asi, and that is missing.".into(),
            files: scripts,
            fix: get_vise(),
        });
    }

    // ViceHook in the mods folder and VISE's own copy, both active.
    if vise_on && r.vise.as_ref().is_some_and(|v| v.has_vicehook)
        && let Some(hook) = native.iter().find(|p| name(p) == "vicehook.dll")
    {
        out.push(Spot {
            kind: "hosts",
            title: "Two loaders for the same files".into(),
            detail: "ViceHook in mods and the ViceHook that VISE brings are both active. Mods may attach to either one, which often ends in a crash.".into(),
            files: vec![hook.clone(), r.dir.join("ViceHook.dll")],
            fix: Fix::Hosts { hook: hook.clone() },
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::{self, tests::fixture};

    fn spots(exe: &Path) -> Vec<Spot> {
        check(&runner::inspect(exe, None, None).unwrap(), &[])
    }

    #[test]
    fn the_same_file_in_two_loaders_is_parked_where_it_does_not_belong() {
        let (_t, exe) = fixture();
        let dir = exe.parent().unwrap();
        fs::write(dir.join("mods/a.asi"), "MZ").unwrap();
        fs::write(dir.join("plugins/a.asi"), "MZ").unwrap();
        let s = spots(&exe);
        assert_eq!(s.len(), 1, "{s:#?}");
        assert_eq!((s[0].kind, &s[0].fix), ("twice", &Fix::Park { path: dir.join("plugins/a.asi") }));
        // VISE switched off loads nothing, so nothing loads twice.
        runner::toggle_vise(&runner::inspect(&exe, None, None).unwrap(), false).unwrap();
        assert!(spots(&exe).is_empty());
    }

    #[test]
    fn plugins_and_scripts_without_vise_lie_where_nothing_loads_them() {
        let (_t, exe) = fixture();
        let dir = exe.parent().unwrap();
        fs::remove_file(dir.join("vise_core.dll")).unwrap();
        fs::write(dir.join("plugins/plain.asi"), "MZ").unwrap();
        fs::write(dir.join("scripts/s.luau"), "").unwrap();
        let s = spots(&exe);
        assert!(s.iter().all(|x| x.kind == "nowhere") && s.len() == 2, "{s:#?}");
        assert_eq!(s[0].fix, Fix::Move { path: dir.join("plugins/plain.asi"), to: dir.join("mods/plain.asi") });
        assert!(matches!(&s[1].fix, Fix::Get { uid, .. } if uid == VISE));
    }

    #[test]
    fn two_vicehooks_at_once_ask_for_a_choice() {
        let (_t, exe) = fixture();
        let dir = exe.parent().unwrap();
        assert!(spots(&exe).is_empty(), "VISE alone is fine");
        fs::write(dir.join("mods/ViceHook.dll"), "MZ").unwrap();
        let s = spots(&exe);
        assert_eq!((s.len(), s[0].kind), (1, "hosts"));
        fs::rename(dir.join("mods/ViceHook.dll"), dir.join("mods/ViceHook.dll.disabled")).unwrap();
        assert!(spots(&exe).is_empty());
    }
}
