//! Repositories their authors tagged for GTA VI, through GitHub's documented search API.
//! Nobody reviews these, so the app labels them as unreviewed.

use anyhow::Result;
use futures_util::future::BoxFuture;
use serde::Deserialize;

use super::{Listing, ModInfo, Source, SourceInfo};
use crate::net::Net;

const QUERIES: &[&str] = &["topic:gta6-mods", "topic:vicehook", "topic:vise+gta"];

pub struct GitHub;

#[derive(Deserialize)]
struct Page {
    items: Vec<Repo>,
}

#[derive(Deserialize)]
pub struct Repo {
    full_name: String,
    name: String,
    description: Option<String>,
    html_url: String,
    stargazers_count: u32,
    pushed_at: Option<String>,
    created_at: Option<String>,
    archived: bool,
    #[serde(default)]
    topics: Vec<String>,
    owner: Owner,
    license: Option<Licence>,
}
#[derive(Deserialize)]
struct Owner {
    login: String,
}
#[derive(Deserialize)]
struct Licence {
    spdx_id: Option<String>,
}

pub fn convert(r: Repo, source: &str) -> ModInfo {
    ModInfo {
        uid: format!("github:{}", r.full_name.to_lowercase()),
        source: source.into(),
        name: r.name.replace(['-', '_'], " "),
        summary: r.description.unwrap_or_default(),
        author: r.owner.login,
        category: "unsorted".into(),
        updated: r.pushed_at,
        listed: r.created_at,
        stars: r.stargazers_count,
        licence: r.license.and_then(|l| l.spdx_id).filter(|l| l != "NOASSERTION"),
        page: r.html_url.clone(),
        repo_url: r.html_url,
        forge: "github".into(),
        repo: r.full_name,
        archived: r.archived,
        ..Default::default()
    }
}

/// Topics like `vise` are shared with unrelated projects.
fn is_gta_vi(r: &Repo) -> bool {
    // VIper mods only come through VIper's own launcher, and templates are not mods.
    if r.owner.login.eq_ignore_ascii_case("viper-mods") || r.name.to_lowercase().contains("template") {
        return false;
    }
    let text = format!("{} {} {}", r.full_name, r.description.as_deref().unwrap_or_default(), r.topics.join(" ")).to_lowercase();
    ["gta vi", "gta 6", "gta6", "gta-6", "gtavi", "gta-vi", "grand theft auto vi"].iter().any(|w| text.contains(w))
}

impl Source for GitHub {
    fn info(&self) -> SourceInfo {
        SourceInfo {
            id: "github",
            name: "GitHub",
            home: "https://github.com/topics/gta6-mods",
            access: "Uses GitHub's public search API for repositories tagged as GTA VI mods. Not reviewed by anyone.",
            browsable: true,
        }
    }
    fn list<'a>(&'a self, net: &'a Net, fresh: bool) -> BoxFuture<'a, Result<Listing>> {
        Box::pin(async move {
            let mut out = Listing { mods: vec![], fetched_at: u64::MAX, stale: None };
            for q in QUERIES {
                let url = format!("https://api.github.com/search/repositories?q={q}&per_page=100");
                let (page, body) = net.json::<Page>(&url, 6 * 3600, fresh).await?;
                out.fetched_at = out.fetched_at.min(body.fetched_at);
                out.stale = out.stale.or(body.stale);
                for r in page.items.into_iter().filter(is_gta_vi) {
                    let m = convert(r, "github");
                    if !out.mods.iter().any(|o| o.uid == m.uid) {
                        out.mods.push(m);
                    }
                }
            }
            Ok(out)
        })
    }
}
