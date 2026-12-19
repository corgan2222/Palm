use std::{path::Path, process::Command};

fn main() {
    #[cfg(debug_assertions)]
    github_addresses();
    // The commit and the repository a copy was built from, so a self-built Palm can be told from an official one
    // and its source code link leads to where it came from.
    println!("cargo:rustc-env=PALM_COMMIT={}", git(&["rev-parse", "--short", "HEAD"]));
    let homepage = std::fs::read_to_string("tauri.conf.json").ok().and_then(|c| quoted_after(&c, "\"homepage\"")).unwrap_or_default();
    let repo = github(&git(&["remote", "get-url", "origin"])).or_else(|| github(&homepage)).unwrap_or_default();
    println!("cargo:rustc-env=PALM_REPO={repo}");
    // Only HEAD and the branch it points at, so a commit rebuilds this and nothing else does.
    for path in [git(&["rev-parse", "--git-path", "HEAD"]), git(&["rev-parse", "--git-path", &git(&["symbolic-ref", "-q", "HEAD"])])] {
        if !path.is_empty() && Path::new(&path).is_file() {
            println!("cargo:rerun-if-changed={path}");
        }
    }
    tauri_build::build()
}

/// Empty when git or the repository is missing.
fn git(args: &[&str]) -> String {
    Command::new("git")
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

/// The string value after a JSON key, enough for one flat entry such as "homepage".
fn quoted_after(json: &str, key: &str) -> Option<String> {
    let rest = &json[json.find(key)? + key.len()..];
    let rest = &rest[rest.find('"')? + 1..];
    Some(rest[..rest.find('"')?].to_string())
}

/// A GitHub repository as https://github.com/owner/name. Anything else, including addresses with a login in them, gives None.
fn github(remote: &str) -> Option<String> {
    let r = remote.trim().trim_end_matches('/');
    let r = r.strip_suffix(".git").unwrap_or(r);
    let path = r.strip_prefix("https://github.com/").or_else(|| r.strip_prefix("git@github.com:")).or_else(|| r.strip_prefix("ssh://git@github.com/"))?;
    let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
    match path.split('/').collect::<Vec<_>>()[..] {
        [owner, name] if ok(owner) && ok(name) => Some(format!("https://github.com/{owner}/{name}")),
        _ => None,
    }
}

/// Runs with every debug build; a build script has no test harness of its own.
#[cfg(debug_assertions)]
fn github_addresses() {
    assert_eq!(github("https://github.com/a-b/Palm.git").as_deref(), Some("https://github.com/a-b/Palm"));
    assert_eq!(github("git@github.com:a/b.git\n").as_deref(), Some("https://github.com/a/b"));
    assert_eq!(github("ssh://git@github.com/a/b/").as_deref(), Some("https://github.com/a/b"));
    for bad in ["", "https://user:token@github.com/a/b", "https://gitlab.com/a/b", "https://github.com/a", "https://github.com/a/b/c", "http://github.com/a/b"] {
        assert_eq!(github(bad), None, "{bad}");
    }
}
