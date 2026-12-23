//! GTAHub: a Forgejo site for GTA VI projects, read through the same documented API as Codeberg.
//! Most repositories there are game ports, runners and copies of GitHub projects, so Palm lists
//! only the ones picked here. Others can be added by link.

use anyhow::Result;
use futures_util::future::BoxFuture;
use serde::Deserialize;

use super::{Listing, ModInfo, Source, SourceInfo};
use crate::net::Net;

pub const ID: &str = "gtahub";

/// Repository, category, and what to say when its author wrote no description.
const PICKED: &[(&str, &str, &str)] =
    &[("jack/Keywright", "hooks", "A mod loader and SDK for GTA VI story mode. Adds a Mods entry to the pause menu and a quick menu. Formerly modsdk.")];

#[derive(Deserialize)]
struct Repo {
    full_name: String,
    name: String,
    #[serde(default)]
    description: String,
    html_url: String,
    #[serde(default)]
    stars_count: u32,
    created_at: Option<String>,
    updated_at: Option<String>,
    #[serde(default)]
    archived: bool,
}

fn convert(r: Repo, source: &str) -> ModInfo {
    let picked = PICKED.iter().find(|p| p.0.eq_ignore_ascii_case(&r.full_name));
    let summary = if r.description.is_empty() { picked.map_or("", |p| p.2).into() } else { r.description };
    ModInfo {
        uid: format!("{ID}:{}", r.full_name.to_lowercase()),
        source: source.into(),
        category: picked.map_or_else(|| super::github::category(&format!("{} {summary}", r.name)), |p| p.1).into(),
        name: r.name.replace(['-', '_'], " "),
        summary,
        author: r.full_name.split('/').next().unwrap_or_default().into(),
        updated: r.updated_at,
        listed: r.created_at,
        stars: r.stars_count,
        page: r.html_url.clone(),
        repo_url: r.html_url,
        forge: ID.into(),
        repo: r.full_name,
        archived: r.archived,
        ..Default::default()
    }
}

/// `source` is "link" for a repository the user adds.
pub async fn repo(net: &Net, repo: &str, source: &str, fresh: bool) -> Result<(ModInfo, u64, Option<String>)> {
    let (r, body) = net.json::<Repo>(&format!("https://git.gtahub.st/api/v1/repos/{repo}"), 6 * 3600, fresh).await?;
    Ok((convert(r, source), body.fetched_at, body.stale))
}

pub struct GtaHub;

impl Source for GtaHub {
    fn info(&self) -> SourceInfo {
        SourceInfo {
            id: ID,
            name: "GTAHub",
            home: "https://git.gtahub.st/",
            access: "Off until you turn it on. Uses the site's public API for a few projects picked by hand, such as Keywright. Add others by link. Its files come from another address, lucia.st, which some internet providers block.",
            browsable: true,
            checked: "2026-12-23T12:00:00Z",
            optional: true,
        }
    }
    fn list<'a>(&'a self, net: &'a Net, fresh: bool) -> BoxFuture<'a, Result<Listing>> {
        Box::pin(async move {
            let mut out = Listing { mods: vec![], fetched_at: u64::MAX, stale: None };
            for (name, ..) in PICKED {
                let (m, at, stale) = repo(net, name, ID, fresh).await?;
                out.mods.push(m);
                out.fetched_at = out.fetched_at.min(at);
                out.stale = out.stale.or(stale);
            }
            Ok(out)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picked_project_without_a_description_says_what_it_is() {
        let r = serde_json::from_str(r#"{"full_name":"jack/Keywright","name":"Keywright","description":"","html_url":"https://git.gtahub.st/jack/Keywright","stars_count":1}"#).unwrap();
        let m = convert(r, ID);
        assert_eq!((m.uid.as_str(), m.category.as_str(), m.author.as_str(), m.forge.as_str()), ("gtahub:jack/keywright", "hooks", "jack", ID));
        assert!(m.summary.contains("GTA VI"));
    }
}
