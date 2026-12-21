//! Mod sources. To add one: implement `Source`, then list it in `all()`.
//! Only sites that permit automated reading belong here: check robots.txt and the terms.

pub mod facts;
pub mod forge;
mod github;
pub mod gta6mods;
pub mod gta6modsfr;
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
    /// Downloads as the listing site counts them, where it shows them on pages Palm reads anyway.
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
}

pub fn all() -> Vec<Box<dyn Source>> {
    vec![Box::new(portwatch::PortWatch), Box::new(github::GitHub), Box::new(gta6mods::Gta6Mods), Box::new(gta6modsfr::Gta6ModsFr)]
}

/// Every site in this registry was opened and inspected on this day: it lists real GTA VI
/// mods, and its rules permit how Palm reads it. Sites for
/// older GTA games do not belong here.
const CHECKED: &str = "2026-12-16T12:00:00Z";
