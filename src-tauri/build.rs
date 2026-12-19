use std::{path::Path, process::Command};

fn main() {
    // The commit a copy was built from, so a self-built Palm can be told from an official one.
    println!("cargo:rustc-env=PALM_COMMIT={}", git(&["rev-parse", "--short", "HEAD"]));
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
