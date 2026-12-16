//! GTA6-Mods.io. Its terms allow automated reading as far as robots.txt does, and that
//! allows every page but closes `/api/`. So Palm reads the mod sitemap and the structured
//! data in each public mod page, and reads a page again only when the sitemap says it
//! changed. File downloads go through `/api/`: those are left to the user's browser.

use anyhow::Result;
use futures_util::{StreamExt, future::BoxFuture};
use regex::Regex;
use serde_json::Value;

use super::{Listing, ModInfo, Source, SourceInfo, github::category};
use crate::net::{Net, unix};

pub const ID: &str = "gta6mods";
const SITEMAP: &str = "https://gta6-mods.io/hub-sitemap.xml";
const PAGES: &str = "https://gta6-mods.io/mods/";
/// shortcut: only the first pages of the sitemap are read, raise it when the site outgrows this.
const MOST: usize = 200;

pub struct Gta6Mods;

/// Mod page addresses with the time of their last change.
fn pages(sitemap: &str) -> Vec<(String, u64)> {
    let re = Regex::new(r"<url>\s*<loc>([^<]+)</loc>(?:\s*<lastmod>([^<]+)</lastmod>)?").unwrap();
    re.captures_iter(sitemap)
        .filter(|c| c[1].strip_prefix(PAGES).is_some_and(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')))
        .map(|c| {
            let at = c.get(2).and_then(|d| chrono::DateTime::parse_from_rfc3339(d.as_str()).ok());
            (c[1].to_string(), at.map_or(0, |d| d.timestamp().max(0) as u64))
        })
        .take(MOST)
        .collect()
}

fn convert(url: &str, html: &str) -> Option<ModInfo> {
    let re = Regex::new(r#"(?s)<script[^>]+application/ld\+json[^>]*>(.*?)</script>"#).unwrap();
    let app = re
        .captures_iter(html)
        .filter_map(|c| serde_json::from_str::<Value>(&c[1]).ok())
        .flat_map(|v| v["@graph"].as_array().cloned().unwrap_or_default())
        .find(|n| n["@type"] == "SoftwareApplication")?;
    let s = |v: &Value| v.as_str().unwrap_or_default().trim().to_string();
    let some = |v: &Value| Some(s(v)).filter(|t| !t.is_empty());
    let (name, summary, kind) = (s(&app["name"]), s(&app["description"]), s(&app["applicationSubCategory"]));
    // Saves are not mods, and the site could open sections for other games.
    if name.is_empty() || !super::facts::names_gta_vi(&kind) || name.to_lowercase().contains("save game") {
        return None;
    }
    let author_url = s(&app["author"]["url"]);
    Some(ModInfo {
        uid: format!("{ID}:{}", url.strip_prefix(PAGES)?),
        source: ID.into(),
        category: match category(&format!("{name} {summary}")) {
            "fun" if !kind.contains("script") => "other",
            c => c,
        }
        .into(),
        name,
        summary,
        author: s(&app["author"]["name"]),
        version: some(&app["softwareVersion"]),
        updated: some(&app["dateModified"]),
        listed: some(&app["datePublished"]),
        image: some(&app["image"]).filter(|u| u.starts_with("https://media.gta6-mods.io/")),
        page: url.into(),
        // Set only for mods the site links to on GitHub; tells `same` whose repository it is.
        repo_url: if author_url.starts_with("https://github.com/") { author_url } else { String::new() },
        ..Default::default()
    })
}

/// Is `m`, linked from this site to GitHub, already listed straight from its repository?
pub fn same(m: &ModInfo, other: &ModInfo) -> bool {
    let plain = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase();
    // Files hosted on the site itself always carry a version; the rest are links elsewhere.
    if m.source != ID || m.version.is_some() {
        return false;
    }
    let (a, b) = (plain(&m.name), plain(other.repo.rsplit('/').next().unwrap_or_default()));
    match m.repo_url.strip_prefix("https://github.com/") {
        Some(owner) => {
            let owns = other.repo.split('/').next().is_some_and(|o| o.eq_ignore_ascii_case(owner));
            owns && !b.is_empty() && (a.contains(&b) || b.contains(&a))
        }
        None => b.len() > 5 && a.starts_with(&b),
    }
}

impl Source for Gta6Mods {
    fn info(&self) -> SourceInfo {
        SourceInfo {
            id: ID,
            name: "GTA6-Mods.io",
            home: "https://gta6-mods.io/mods",
            access: "Reads the site's public mod pages, which its rules allow. Its downloads are for people only, so Palm opens the page and installs the file you get there.",
            browsable: true,
            checked: super::CHECKED,
        }
    }
    fn list<'a>(&'a self, net: &'a Net, fresh: bool) -> BoxFuture<'a, Result<Listing>> {
        Box::pin(async move {
            let map = net.get(SITEMAP, 6 * 3600, 4 << 20, fresh).await?;
            let todo = pages(&String::from_utf8_lossy(&map.bytes));
            let found: Vec<Option<ModInfo>> = futures_util::stream::iter(todo)
                .map(|(url, changed)| async move {
                    // A copy read after the last change is still good, however old.
                    let body = net.get(&url, unix().saturating_sub(changed), 4 << 20, false).await.ok()?;
                    convert(&url, &String::from_utf8_lossy(&body.bytes))
                })
                .buffered(3)
                .collect()
                .await;
            Ok(Listing { mods: found.into_iter().flatten().collect(), fetched_at: map.fetched_at, stale: map.stale })
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_sitemap_and_the_page_data() {
        let map = "<url><loc>https://gta6-mods.io/mods</loc></url><url><loc>https://gta6-mods.io/mods/category/tools</loc></url>\n<url><loc>https://gta6-mods.io/mods/real-handling</loc><lastmod>2026-12-15T19:14:11.918Z</lastmod></url><url><loc>https://gta6-mods.io/u/maf</loc></url>";
        let p = pages(map);
        assert_eq!((p.len(), p[0].0.as_str()), (1, "https://gta6-mods.io/mods/real-handling"));
        assert!(p[0].1 > 1_700_000_000);

        let page = |name: &str, kind: &str, author: &str| {
            let version = if author.contains("github") { "" } else { "1.0.0" };
            format!(r#"<script type="application/ld+json">{{"@graph":[{{"@type":"WebSite"}}]}}</script><script type="application/ld+json">{{"@graph":[{{"@type":"SoftwareApplication","name":"{name}","description":"Cars grip","image":"https://media.gta6-mods.io/covers/a.webp","applicationSubCategory":"{kind}","softwareVersion":"{version}","author":{{"name":"maf","url":"{author}"}}}}]}}</script>"#)
        };
        let m = convert(&p[0].0, &page("Real Handling", "GTA 6 script mod", "https://gta6-mods.io/u/maf")).unwrap();
        assert_eq!((m.uid.as_str(), m.version.as_deref(), m.category.as_str()), ("gta6mods:real-handling", Some("1.0.0"), "fun"));
        assert!(m.image.is_some() && m.repo_url.is_empty());
        assert!(convert(&p[0].0, &page("100% Save Game", "GTA 6 misc mod", "")).is_none());
        assert!(convert(&p[0].0, &page("Old", "GTA 5 script mod", "")).is_none());

        let hook = convert(&p[0].0, &page("Menyoo DX12", "GTA 6 script mod", "https://github.com/joe")).unwrap();
        let repo = |r: &str| ModInfo { repo: r.into(), ..Default::default() };
        assert!(same(&hook, &repo("Joe/menyoo-dx12")));
        assert!(!same(&hook, &repo("joe/other")) && !same(&hook, &repo("ann/menyoo-dx12")) && !same(&m, &repo("maf/real-handling")));
    }
}