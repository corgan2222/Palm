//! What Palm has established about each listing: that it is for GTA VI, that it has a file
//! Palm can install, and which real picture its author published. Discover shows a mod
//! only once the first two hold. `seed.json` carries the answers known at release time,
//! so a first start does not have to ask every repository.

use std::{collections::HashMap, path::Path, sync::LazyLock};

use futures_util::StreamExt;
use regex::Regex;
use serde::{Deserialize, Serialize};

use super::{ModInfo, forge};
use crate::{
    fsx,
    net::{Net, unix},
};

const KEEP: u64 = 7 * 86_400;
/// GitHub allows 60 anonymous questions an hour. The rest is left for the user's own clicks.
const LOOKUPS: usize = 25;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Fact {
    pub at: u64,
    pub version: Option<String>,
    /// The README names GTA VI.
    pub vi: bool,
    pub image: Option<String>,
    /// Whether a release holds a file Palm can install. `None`: not looked up yet.
    pub files: Option<bool>,
    /// A release that turned out, once opened, to hold nothing Palm can install.
    pub bad: Option<String>,
}

impl Fact {
    fn usable(&self, all: &[forge::Release]) -> bool {
        forge::best(all).is_some_and(|(r, _)| self.bad.as_ref() != Some(&r.tag))
    }
}

pub type Facts = HashMap<String, Fact>;

pub const IMAGE_HOSTS: &[&str] = &[
    "raw.githubusercontent.com", "github.com", "user-images.githubusercontent.com",
    "camo.githubusercontent.com", "codeberg.org", "codefloe.com", "gitlab.com", "media.gta6-mods.io",
    "img.gta6-mods.fr",
];

static GTA_VI: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)(?:\b|_)(?:gta|grand theft auto)[\s_-]*(?:vi|6)(?:\b|[_-])").unwrap());
static IMAGE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?i)!\[[^\]]*\]\(\s*<?([^)\s>]+)|<img[^>]*?\ssrc\s*=\s*["']([^"']+)"#).unwrap());

/// "GTA VI" or "GTA 6", but not "GTA Vice City" or "GTA V".
pub fn names_gta_vi(text: &str) -> bool {
    GTA_VI.is_match(text)
}

pub fn load(path: &Path) -> Facts {
    let shipped: Facts = serde_json::from_str(include_str!("seed.json")).expect("seed.json is checked by a test");
    let mut all = shipped.clone();
    for (uid, f) in fsx::read_json::<Facts>(path).unwrap_or_default() {
        if all.get(&uid).is_none_or(|s| s.at <= f.at) {
            all.insert(uid, f);
        }
    }
    // The shipped answers say "no file" for every mod that is not on GitHub, also for ones whose
    // releases do hold a file. Such an answer, shipped or saved from the shipped one, is dropped,
    // so Palm asks the forge itself. An answer Palm found later has a time of its own and stays.
    for (uid, f) in all.iter_mut() {
        if !uid.starts_with("github:") && f.files == Some(false) && shipped.get(uid).is_some_and(|s| s.at == f.at) {
            f.files = None;
        }
    }
    all
}

/// Is this listing proven to be a GTA VI mod that can be installed?
pub fn verified(m: &ModInfo, f: Option<&Fact>) -> bool {
    if m.source == "link" {
        return true; // the user's own choice
    }
    if m.source == super::gta6mods::ID {
        return true; // the source itself checks the page's GTA 6 label
    }
    if m.source == super::gta6modsfr::ID {
        return true; // the site takes GTA 6 mods only, each with a file
    }
    let vi = names_gta_vi(&format!("{} {} {}", m.name, m.summary, m.repo))
        // Testers only report on builds of GTA VI, so a success there proves the game.
        || m.works.iter().any(|w| w.yes > 0)
        || f.is_some_and(|f| f.vi);
    // PortWatch says when a project has never released anything.
    let files = f.and_then(|f| f.files).unwrap_or(m.source != "portwatch" || m.version.is_some());
    vi && files
}

fn fresh(m: &ModInfo, f: Option<&Fact>) -> bool {
    f.is_some_and(|f| f.files.is_some() && f.version == m.version && unix().saturating_sub(f.at) < KEEP)
}

/// Look up what is missing or out of date. Returns only what it learned.
pub async fn learn(net: &Net, mods: &[ModInfo], known: &Facts) -> Facts {
    let mut due: Vec<&ModInfo> = mods.iter().filter(|m| !m.repo.is_empty() && !fresh(m, known.get(&m.uid))).collect();
    due.sort_by_key(|m| std::cmp::Reverse((known.get(&m.uid).is_none(), m.stars)));
    let due: Vec<_> = due.into_iter().enumerate().map(|(n, m)| (n, m.clone(), known.get(&m.uid).cloned().unwrap_or_default())).collect();
    let jobs = futures_util::stream::iter(due).map(|(n, m, old)| async move {
        let m = &m;
        // Pictures and text stay put when only the file question was open.
        let same_release = old.version == m.version;
        let page_known = same_release && unix().saturating_sub(old.at) < KEEP;
        let mut f = Fact { at: unix(), version: m.version.clone(), ..old };
        if !page_known {
            let readme = forge::readme(net, m).await.ok()?;
            f.vi = names_gta_vi(&readme);
            f.image = picture(net, m, &readme).await;
        }
        let ask = n < LOOKUPS && (m.forge != "github" || net.waiting("api.github.com").is_none());
        f.files = match ask {
            true => forge::releases(net, m, false).await.ok().map(|r| f.usable(&r)),
            false => f.files.filter(|_| same_release),
        };
        Some((m.uid.clone(), f))
    });
    let found: Vec<Option<(String, Fact)>> = jobs.buffer_unordered(8).collect().await;
    found.into_iter().flatten().collect()
}

/// The first published picture that is large enough to be a preview.
async fn picture(net: &Net, m: &ModInfo, readme: &str) -> Option<String> {
    let mut fallback = None;
    for url in m.image.iter().cloned().chain(pictures(readme, m)).take(6) {
        let Ok(b) = net.get(&url, KEEP, 12 << 20, false).await else { continue };
        let Ok(d) = imagesize::blob_size(&b.bytes) else { continue };
        let shape = d.width as f32 / d.height.max(1) as f32;
        if d.width >= 480 && (1.2..=2.6).contains(&shape) {
            return Some(url);
        }
        if fallback.is_none() && d.width >= 200 && d.height >= 120 && shape < 4.0 {
            fallback = Some(url);
        }
    }
    fallback
}

/// Pictures in a README, as full addresses. Leaves out badges and formats Palm does not show.
fn pictures(readme: &str, m: &ModInfo) -> Vec<String> {
    let Some(base) = forge::raw_base(m).and_then(|b| reqwest::Url::parse(&format!("{b}/")).ok()) else { return vec![] };
    let mut out: Vec<String> = vec![];
    for c in IMAGE.captures_iter(readme) {
        let Some(src) = c.get(1).or(c.get(2)) else { continue };
        let Ok(mut u) = base.join(&src.as_str().replace("&amp;", "&")) else { continue };
        if u.host_str() == Some("github.com") && u.path().contains("/blob/") {
            u = match reqwest::Url::parse(&u.as_str().replacen("/blob/", "/raw/", 1)) {
                Ok(u) => u,
                Err(_) => continue,
            };
        }
        let low = u.path().to_lowercase();
        let shown = u.scheme() == "https"
            && u.host_str().is_some_and(|h| IMAGE_HOSTS.contains(&h))
            && !low.ends_with(".svg")
            && !["badge", "/actions/workflows/"].iter().any(|w| low.contains(w));
        if shown && !out.contains(&u.to_string()) {
            out.push(u.into());
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sources::Works;

    #[test]
    fn only_gta_vi_counts() {
        for t in ["A mod for GTA VI.", "gta6-mods", "GTA 6 trainer", "Grand Theft Auto VI", "my_gta-vi_mod", "qub3d2/gta6-radio-wheel"] {
            assert!(names_gta_vi(t), "{t}");
        }
        for t in ["GTA Vice City", "GTA V trainer", "GTA IV", "Vice City for GTA 5", "GTA 64"] {
            assert!(!names_gta_vi(t), "{t}");
        }
    }

    #[test]
    fn a_listing_needs_proof_and_a_file() {
        let m = ModInfo { source: "portwatch".into(), name: "Trainer".into(), version: Some("v1".into()), ..Default::default() };
        assert!(!verified(&m, None));
        assert!(verified(&m, Some(&Fact { vi: true, ..Default::default() })));
        assert!(!verified(&m, Some(&Fact { vi: true, files: Some(false), ..Default::default() })));
        // What ships with Palm never rules out a mod on another forge: Palm looks there itself.
        let t = tempfile::tempdir().unwrap();
        let shipped = load(&t.path().join("none.json"));
        assert!(shipped.iter().all(|(uid, f)| uid.starts_with("github:") || f.files != Some(false)));
        assert!(shipped.iter().any(|(uid, f)| uid.starts_with("github:") && f.files == Some(false)), "GitHub answers stay");
        // The same answer saved to the PC from the shipped one is dropped too; one Palm found later stays.
        let seed: Facts = serde_json::from_str(include_str!("seed.json")).unwrap();
        let (uid, old) = seed.iter().find(|(uid, f)| !uid.starts_with("github:") && f.files == Some(false)).unwrap();
        let file = t.path().join("facts.json");
        fsx::write_json(&file, &Facts::from([(uid.clone(), old.clone())])).unwrap();
        assert_eq!(load(&file)[uid].files, None);
        fsx::write_json(&file, &Facts::from([(uid.clone(), Fact { at: old.at + 60, ..old.clone() })])).unwrap();
        assert_eq!(load(&file)[uid].files, Some(false));
        let tested = ModInfo { works: vec![Works { yes: 1, n: 1, ..Default::default() }], ..m.clone() };
        assert!(verified(&tested, None));
        assert!(!verified(&ModInfo { version: None, ..tested }, None));
        assert!(verified(&ModInfo { source: "link".into(), ..Default::default() }, None));
    }

    #[test]
    fn finds_real_pictures_and_skips_badges() {
        let m = ModInfo { forge: "github".into(), repo: "o/r".into(), ..Default::default() };
        let readme = "![b](https://img.shields.io/x.png) ![ci](https://github.com/o/r/actions/workflows/a/badge.svg)\n\
            <img width=\"9\" src=\"docs/shot.png\"> ![logo](logo.svg) ![two](https://github.com/o/r/blob/main/two.jpg \"t\") ![x](http://a/b.png)";
        assert_eq!(pictures(readme, &m), ["https://raw.githubusercontent.com/o/r/HEAD/docs/shot.png", "https://github.com/o/r/raw/main/two.jpg"]);
    }

    #[test]
    fn the_shipped_seed_is_readable() {
        assert!(load(Path::new("missing")).values().all(|f| f.at > 0));
    }
}
