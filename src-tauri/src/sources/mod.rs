//! Mod sources. To add one: implement `Source`, then list it in `all()`.
//! A site that offers no permitted automated access goes in `LINKS` instead.

pub mod facts;
pub mod forge;
mod github;
mod portwatch;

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
    pub licence: Option<String>,
    pub image: Option<String>,
    /// The mod's page on the site that lists it.
    pub page: String,
    pub repo_url: String,
    /// github | codeberg | codefloe | gitlab, when downloads can be looked up.
    pub forge: String,
    pub repo: String,
    pub works: Vec<Works>,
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
}

pub struct Listing {
    pub mods: Vec<ModInfo>,
    pub fetched_at: u64,
    pub stale: Option<String>,
}

pub trait Source: Send + Sync {
    fn info(&self) -> SourceInfo;
    fn list<'a>(&'a self, net: &'a Net, fresh: bool) -> BoxFuture<'a, Result<Listing>>;
}

pub fn all() -> Vec<Box<dyn Source>> {
    vec![Box::new(portwatch::PortWatch), Box::new(github::GitHub)]
}

/// Every site in this registry was opened and inspected on this day: it lists real GTA VI
/// mods, and automated downloads are either supported or the site is link-only. Sites for
/// older GTA games do not belong here.
const CHECKED: &str = "2026-12-16T12:00:00Z";

/// Sites Palm only links to, with the reason.
pub const LINKS: &[SourceInfo] = &[
    SourceInfo {
        id: "gta6-mods",
        name: "GTA6-Mods.io",
        home: "https://gta6-mods.io",
        access: "Link only. Its robots.txt closes the API, and its terms forbid automated access beyond that.",
        browsable: false,
        checked: CHECKED,
    },
    SourceInfo {
        id: "gamebanana",
        name: "GameBanana",
        home: "https://gamebanana.com/games/26449",
        access: "Link only for now. It has a GTA VI section, but nobody has uploaded a mod there yet.",
        browsable: false,
        checked: CHECKED,
    },
    SourceInfo {
        id: "modland",
        name: "ModLand",
        home: "https://modland.net",
        access: "Link only. A bot check blocks programs.",
        browsable: false,
        checked: CHECKED,
    },
    SourceInfo {
        id: "libertycity",
        name: "LibertyCity",
        home: "https://libertycity.net",
        access: "Link only. Its public API covers older GTA games but not GTA VI.",
        browsable: false,
        checked: CHECKED,
    },
];
