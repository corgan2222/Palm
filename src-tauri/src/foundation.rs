//! VISE and ViceHook, the loaders mods run on. Palm shows each one as a single package with all
//! its files, whether Palm installed it or not, and names the installed mods that need it.

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::{
    library::Record,
    runner::{self, Runner},
    sources::ModInfo,
};

pub const VISE: &str = "github:letilav0/vise";
pub const VICEHOOK: &str = "github:0x000null/vicehook";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Foundation {
    /// `vise` or `vicehook`, as in a record's `needs`.
    pub id: &'static str,
    pub uid: &'static str,
    pub name: &'static str,
    pub present: bool,
    pub enabled: bool,
    pub version: Option<String>,
    /// The record, when Palm installed it.
    pub record: Option<String>,
    pub files: Vec<PathBuf>,
    /// Installed mods in this runner that need it.
    pub needed_by: Vec<String>,
    /// ViceHook only: VISE brings its own copy, so mods that need ViceHook still load.
    pub via_vise: bool,
}

/// What Palm knows about a foundation when no source lists it right now.
pub fn info(uid: &str) -> Option<ModInfo> {
    let (name, repo) = match uid {
        VISE => ("VISE", "letilav0/vise"),
        VICEHOOK => ("ViceHook", "0x000NULL/vicehook"),
        _ => return None,
    };
    Some(ModInfo {
        uid: uid.into(),
        source: "github".into(),
        name: name.into(),
        category: "hooks".into(),
        forge: "github".into(),
        repo: repo.into(),
        repo_url: format!("https://github.com/{repo}"),
        page: format!("https://github.com/{repo}"),
        ..Default::default()
    })
}

/// A file and its parked forms (`x.off`, `x.disabled`, `.disabled\x`), where they exist.
fn forms(dir: &Path, name: &str) -> Vec<PathBuf> {
    [dir.join(name), dir.join(format!("{name}.off")), dir.join(format!("{name}.disabled")), dir.join(".disabled").join(name)]
        .into_iter()
        .filter(|p| p.is_file())
        .collect()
}

fn is_vise_plugin(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    let n = n.trim_end_matches(".off").trim_end_matches(".disabled");
    n.starts_with("vise-") && n.ends_with(".asi")
}

/// VISE and ViceHook in this runner, VISE first.
pub fn list(r: &Runner, records: &[Record]) -> Vec<Foundation> {
    let here: Vec<&Record> = records.iter().filter(|x| runner::same_path(&x.runner_dir, &r.dir)).collect();
    let needing = |id: &str| here.iter().filter(|x| x.needs.iter().any(|n| n == id)).map(|x| x.info.name.clone()).collect::<Vec<_>>();

    let vise_rec = here.iter().find(|x| x.info.uid == VISE || x.framework.as_deref() == Some("vise"));
    let mut vise_files = vec![];
    if let Some(v) = &r.vise {
        for n in ["xinput1_4.dll", "vise_core.dll", "ViceHook.dll", "vise.ini", "vise-bundle.json"] {
            vise_files.extend(forms(&r.dir, n));
        }
        let plugins = r.dir.join(&v.plugins);
        for dir in [plugins.clone(), plugins.join(".disabled")] {
            for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
                if e.path().is_file() && is_vise_plugin(&e.file_name().to_string_lossy()) {
                    vise_files.push(e.path());
                }
            }
        }
    }
    let vise = Foundation {
        id: "vise",
        uid: VISE,
        name: "VISE",
        present: r.vise.is_some(),
        enabled: r.vise.as_ref().is_some_and(|v| v.enabled),
        version: r.vise.as_ref().and_then(|v| v.version.clone()).or_else(|| vise_rec.and_then(|x| x.version.clone())),
        record: vise_rec.map(|x| x.id.clone()),
        files: vise_files,
        needed_by: needing("vise"),
        via_vise: false,
    };

    let hook_files: Vec<PathBuf> = r.native_dirs.iter().flat_map(|d| forms(d, "ViceHook.dll")).collect();
    // A copy a mod brought along stays that mod's file; only ViceHook's own release is the package.
    let hook_rec = here.iter().find(|x| x.framework.as_deref() == Some("vicehook"));
    let hook = Foundation {
        id: "vicehook",
        uid: VICEHOOK,
        name: "ViceHook",
        present: !hook_files.is_empty(),
        enabled: r.vicehook_native,
        version: hook_rec.and_then(|x| x.version.clone()),
        record: hook_rec.map(|x| x.id.clone()),
        files: hook_files,
        needed_by: needing("vicehook"),
        via_vise: r.vise.as_ref().is_some_and(|v| v.has_vicehook),
    };
    vec![vise, hook]
}

/// The foundation a file belongs to, if any.
pub fn owner<'a>(path: &Path, all: &'a [Foundation]) -> Option<&'a Foundation> {
    all.iter().find(|f| f.files.iter().any(|p| runner::same_path(p, path)))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::runner::tests::fixture;

    #[test]
    fn vise_and_vicehook_own_their_files_and_name_who_needs_them() {
        let (_t, exe) = fixture();
        let dir = exe.parent().unwrap();
        fs::write(dir.join("mods/ViceHook.dll"), "MZ hook").unwrap();
        fs::create_dir_all(dir.join("plugins/.disabled")).unwrap();
        fs::write(dir.join("plugins/.disabled/vise-menu.asi"), "MZ").unwrap();
        fs::write(dir.join("plugins/mine.asi"), "MZ").unwrap();
        let r = runner::inspect(&exe, None, None).unwrap();
        let rec: Record = serde_json::from_value(serde_json::json!({
            "id": "1", "change": "1", "info": { "uid": "a", "name": "Trainer" }, "version": null, "asset": "", "runnerDir": r.dir,
            "installedAt": "", "updatedAt": "", "files": [], "dirs": [], "framework": null, "manifestId": null,
            "needs": ["vicehook"], "adopted": false, "report": null
        }))
        .unwrap();
        let all = list(&r, &[rec]);
        let (vise, hook) = (&all[0], &all[1]);
        assert!(vise.present && vise.enabled && vise.version.as_deref() == Some("0.6.2") && vise.needed_by.is_empty());
        for f in ["xinput1_4.dll", "vise_core.dll", "ViceHook.dll", "plugins/vise-luau.asi", "plugins/.disabled/vise-menu.asi"] {
            assert_eq!(owner(&dir.join(f), &all).map(|o| o.id), Some("vise"), "{f}");
        }
        assert!(owner(&dir.join("plugins/mine.asi"), &all).is_none());
        assert!(hook.present && hook.enabled && hook.via_vise && hook.needed_by == ["Trainer"]);
        assert_eq!(owner(&dir.join("mods/ViceHook.dll"), &all).map(|o| o.id), Some("vicehook"));
        fs::rename(dir.join("mods/ViceHook.dll"), dir.join("mods/ViceHook.dll.disabled")).unwrap();
        let r = runner::inspect(&exe, None, None).unwrap();
        let hook = &list(&r, &[])[1];
        assert!(hook.present && !hook.enabled);
    }
}
