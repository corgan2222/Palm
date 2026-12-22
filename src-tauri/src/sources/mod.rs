//! Mod sources. To add one: implement `Source`, then list it in `all()`.
//! Only sites that permit automated reading belong here: check robots.txt and the terms.

pub mod facts;
pub mod forge;
mod github;
pub mod gta6mods;
pub mod gta6modsfr;
mod portwatch;
pub mod said;

use anyhow::Result;
use futures_util::future::BoxFuture;
use serde::{Deserialize, Serialize};

use crate::net::Net;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ModInfo {
    /// Stable across refreshes and unique across sources.
    pub uid: String,
    pub source: String,
    pub name: String,
    pub summary: String,
    pub author: String,
    pub category: String,
    pub version: Option<String>,
    pub updated: Option<String>,
    pub listed: Option<String>,
    pub stars: u32,
    pub likes: u32,
    /// Downloads the listing site counted, when it says.
    pub downloads: u32,
    pub licence: Option<String>,
    pub image: Option<String>,
    /// The mod's page on the site that lists it.
    pub page: String,
    pub repo_url: String,
    /// github | codeberg | codefloe | gitlab, when downloads can be looked up.
    pub forge: String,
    pub repo: String,
    pub works: Vec<Works>,
    /// What the author states about each runner.
    pub said: Vec<said::Said>,
    /// The picture of the same mod on another site, for one whose own page shows none.
    pub spare: Option<String>,
    pub archived: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Works {
    pub build: String,
    pub name: String,
    pub yes: u32,
    pub n: u32,
    /// One of the answers is the developer's own.
    pub dev: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub home: &'static str,
    /// How Palm reads it, in plain words.
    pub access: &'static str,
    pub browsable: bool,
    /// When someone last opened the site and confirmed the above.
    pub checked: &'static str,
    /// Used only once the user turns it on.
    pub optional: bool,
}

pub struct Listing {
    pub mods: Vec<ModInfo>,
    pub fetched_at: u64,
    pub stale: Option<String>,
}

pub trait Source: Send + Sync {
    fn info(&self) -> SourceInfo;
    fn list<'a>(&'a self, net: &'a Net, fresh: bool) -> BoxFuture<'a, Result<Listing>>;
    /// The mod's own GitHub repository, as its author names it on the mod's page. For sites whose
    /// own files are closed to programs: the same mod is often released there, for everyone.
    fn home<'a>(&'a self, _net: &'a Net, _m: &'a ModInfo) -> BoxFuture<'a, Result<Option<String>>> {
        Box::pin(async { Ok(None) })
    }
}

pub async fn home(net: &Net, m: &ModInfo) -> Result<Option<String>> {
    match all().into_iter().find(|s| s.info().id == m.source) {
        Some(s) => s.home(net, m).await,
        None => Ok(None),
    }
}

pub fn all() -> Vec<Box<dyn Source>> {
    vec![Box::new(portwatch::PortWatch), Box::new(github::GitHub), Box::new(gta6mods::Gta6Mods), Box::new(gta6modsfr::Gta6ModsFr)]
}

/// A site with GTA VI mod pages of its own. GitHub search finds any repository, and a pasted link anything.
pub fn is_mod_site(id: &str) -> bool {
    ["portwatch", "gta6mods", "gta6modsfr"].contains(&id)
}

/// Sorts mods the sites only call "scripts" or "other" by what they change, from their own
/// words. Trainers, loaders, fixes and multiplayer keep their kind: compat and policy use it.
pub fn genre(m: &mut ModInfo) {
    if !["fun", "other", "unsorted"].contains(&m.category.as_str()) {
        return;
    }
    let name = m.name.to_lowercase();
    let about = m.summary.to_lowercase();
    let hits = |text: &str, list: &[&str]| {
        let words: Vec<&str> = text.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
        list.iter().filter(|w| if w.contains(' ') { text.contains(*w) } else { words.contains(w) }).count()
    };
    // A word in the name counts double: one passing mention in the description, such as a
    // Discord status that shows your car, is not what the mod is about.
    let score = |list: &[&str]| 2 * hits(&name, list) + hits(&about, list);
    let kinds: [(&str, &[&str]); 6] = [
        ("fixes", &["fix", "fixes", "fps", "performance", "crash", "stutter", "bugfix", "optimization", "optimisation"]),
        ("vehicles", &["vehicle", "vehicles", "car", "cars", "handling", "drift", "bike", "bikes", "motorcycle", "helicopter", "plane", "planes", "boat", "tuning", "livery", "liveries"]),
        ("characters", &["ped", "peds", "outfit", "outfits", "clothing", "clothes", "shirt", "shirts", "jersey", "character", "skin", "skins", "hair", "tattoo", "tattoos", "player model", "appearance"]),
        ("audio", &["radio", "sound", "sounds", "audio", "music", "voice", "soundtrack"]),
        ("maps", &["map", "interior", "interiors", "mlo", "location", "locations", "building", "buildings"]),
        ("graphics", &["graphics", "visual", "visuals", "reshade", "enb", "lighting", "shader", "shaders", "texture", "textures", "hdr", "weather", "sky", "4k"]),
    ];
    // The best match wins, the earlier kind on a tie; it needs two points.
    let best = kinds.iter().map(|(kind, w)| (score(w), *kind)).fold((0, ""), |a, b| if b.0 > a.0 { b } else { a });
    if best.0 >= 2 {
        m.category = best.1.into();
    }
}

/// Every site in this registry was opened and inspected on this day: it lists real GTA VI
/// mods, and its rules permit how Palm reads it. Sites for
/// older GTA games do not belong here.
const CHECKED: &str = "2026-12-16T12:00:00Z";

#[cfg(test)]
mod tests {
    use super::*;

    fn kind(category: &str, name: &str) -> String {
        let mut m = ModInfo { category: category.into(), name: name.into(), ..Default::default() };
        genre(&mut m);
        m.category
    }

    #[test]
    fn sorts_by_what_the_mod_changes() {
        assert_eq!(kind("fun", "Real Handling for cars"), "vehicles");
        assert_eq!(kind("other", "Gremio jersey pack"), "characters");
        assert_eq!(kind("fun", "Custom Radio Station"), "audio");
        assert_eq!(kind("other", "Night lighting overhaul"), "graphics");
        assert_eq!(kind("fun", "Character editor"), "characters");
        assert_eq!(kind("fun", "Bounty hunter missions"), "fun");
        // One passing word in the description is not enough.
        let mut m = ModInfo { category: "fun".into(), name: "GTA VI Rich Presence".into(), summary: "Shows your car and area on Discord".into(), ..Default::default() };
        genre(&mut m);
        assert_eq!(m.category, "fun");
        let mut m = ModInfo { category: "fun".into(), name: "Persistent Cars".into(), summary: "Keeps your car where you parked it".into(), ..Default::default() };
        genre(&mut m);
        assert_eq!(m.category, "vehicles");
        // Whole words only: "scar" is not a car.
        assert_eq!(kind("other", "Scarface tribute"), "other");
        // Kinds other code relies on stay put.
        assert_eq!(kind("menus", "Car spawner trainer"), "menus");
        assert_eq!(kind("graphics", "Car reflections"), "graphics");
    }
}
