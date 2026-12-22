//! Files the user just downloaded in a browser, for mods whose site lets only people
//! download. Looked at only while an install is waiting for one.

use std::{fs, path::{Path, PathBuf}, time::UNIX_EPOCH};

use serde::Serialize;

use crate::sources::ModInfo;

#[derive(Debug, Serialize)]
pub struct Found {
    pub path: PathBuf,
    pub name: String,
    pub size: u64,
    /// Certainly this mod's file. Otherwise the user is asked.
    pub sure: bool,
}

/// A file type Palm can install from.
pub fn is_mod_file(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(_, ext)| ["zip", "rar", "7z", "asi", "dll", "luau", "rpf"].iter().any(|x| ext.eq_ignore_ascii_case(x)))
}

fn plain(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase()
}

/// Windows notes where a browser got a file. Is that this mod's page, or at least not another's?
fn from_page(zone: &str, page: &str) -> Option<bool> {
    let page = reqwest::Url::parse(page).ok()?;
    let urls: Vec<_> = zone.lines().filter_map(|l| l.split_once("Url=")).filter_map(|(_, u)| reqwest::Url::parse(u.trim()).ok()).collect();
    let site = |u: &reqwest::Url| u.host_str().zip(page.host_str()).is_some_and(|(a, b)| a == b || a.ends_with(&format!(".{b}")));
    let slug = page.path().rsplit('/').find(|s| !s.is_empty())?;
    let ours: Vec<_> = urls.iter().filter(|u| site(u)).collect();
    if ours.is_empty() {
        return None;
    }
    // `/mods/<slug>` in an address says which mod it was; a bare site address says nothing.
    let named = ours.iter().filter_map(|u| {
        let mut p = u.path().split('/').skip_while(|s| *s != "mods").skip(1);
        p.next().filter(|s| !s.is_empty() && *s != "category")
    });
    let named: Vec<_> = named.collect();
    Some(named.is_empty() || named.contains(&slug))
}

/// Finished mod files that arrived in `dir` at or after `since` (unix milliseconds).
pub fn arrived(dir: &Path, since: u64, m: &ModInfo) -> Vec<Found> {
    let mut out = vec![];
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let Ok(name) = e.file_name().into_string() else { continue };
        let Ok(meta) = e.metadata() else { continue };
        // Creation time: a zip can carry its author's old date as the modified time.
        let at = meta.created().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
        let Some((stem, _)) = name.rsplit_once('.') else { continue };
        // Firefox keeps an empty file in place until `<name>.part` is done.
        if !meta.is_file() || !is_mod_file(&name) || at < since || meta.len() == 0 || dir.join(format!("{name}.part")).exists() {
            continue;
        }
        let zone = fs::read(format!("{}:Zone.Identifier", e.path().display())).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
        let (a, b) = (plain(stem), plain(&m.name));
        let sure = match from_page(&zone, &m.page) {
            Some(ours) => ours,
            None => b.len() > 4 && a.contains(&b),
        };
        out.push(Found { path: e.path(), name, size: meta.len(), sure });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_new_files_of_this_mod_are_certain() {
        let t = tempfile::tempdir().unwrap();
        let m = ModInfo { name: "Realistic Handling".into(), page: "https://gta6-mods.io/mods/realistic-handling".into(), ..Default::default() };
        let put = |n: &str, zone: &str| {
            fs::write(t.path().join(n), "x").unwrap();
            if !zone.is_empty() {
                fs::write(format!("{}:Zone.Identifier", t.path().join(n).display()), format!("[ZoneTransfer]\r\nZoneId=3\r\n{zone}")).unwrap();
            }
        };
        put("rh.zip", "ReferrerUrl=https://gta6-mods.io/\r\nHostUrl=https://media.gta6-mods.io/x/rh.zip\r\n");
        put("other.zip", "ReferrerUrl=https://gta6-mods.io/mods/gps-companion\r\n");
        put("holiday.zip", "HostUrl=https://example.com/realistic\r\n");
        put("Realistic-Handling_v1.zip", "");
        put("realistic-handling.zip.crdownload", "");
        put("evil.zip", "HostUrl=https://notgta6-mods.io/mods/realistic-handling\r\n");
        let sure: Vec<_> = arrived(t.path(), 0, &m).into_iter().filter(|f| f.sure).map(|f| f.name).collect();
        assert_eq!(sure.len(), 2, "{sure:?}");
        assert!(sure.contains(&"rh.zip".to_string()) && sure.contains(&"Realistic-Handling_v1.zip".to_string()));
        assert_eq!(arrived(t.path(), 0, &m).len(), 5);
        assert!(arrived(t.path(), u64::MAX, &m).is_empty());
    }
}
