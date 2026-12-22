//! Asks Windows Security about a download before Palm opens it.

use std::{os::windows::process::CommandExt, path::{Path, PathBuf}, process::Command};

const NO_WINDOW: u32 = 0x0800_0000;

/// The threat's name if Microsoft Defender flags the file. `None` is no proof of safety:
/// Defender may be off or replaced by another antivirus, which then guards the files itself.
pub fn scan(file: &Path) -> Option<String> {
    let tool = PathBuf::from(std::env::var_os("ProgramFiles")?).join(r"Windows Defender\MpCmdRun.exe");
    let stamp = || file.metadata().ok().map(|m| (m.len(), m.modified().ok()));
    let before = stamp();
    // Without -DisableRemediation: with it Defender ignores the user's exclusions and lists nothing
    // in Protection history, so there was nothing the user could allow.
    let out = Command::new(tool)
        .args(["-Scan", "-ScanType", "3", "-File"])
        .arg(file)
        .creation_flags(NO_WINDOW)
        .output()
        .ok()?;
    verdict(out.status.code(), &String::from_utf8_lossy(&out.stdout), before == stamp())
}

/// What Defender wrote to its own log about this file in the last minutes: the threat's name and,
/// for a file inside an archive, that file's path.
pub fn logged(file: &Path) -> Option<(String, Option<String>)> {
    let out = Command::new("wevtutil.exe")
        .args(["qe", "Microsoft-Windows-Windows Defender/Operational", "/q:*[System[(EventID=1116) and TimeCreated[timediff(@SystemTime) <= 600000]]]", "/c:20", "/rd:true", "/f:xml"])
        .creation_flags(NO_WINDOW)
        .output()
        .ok()?;
    entry(&String::from_utf8_lossy(&out.stdout), &file.to_string_lossy())
}

/// The newest entry that names `file`, also while it was still a `.part`.
fn entry(log: &str, file: &str) -> Option<(String, Option<String>)> {
    log.split("<Event ").find_map(|e| {
        let of = |name: &str| {
            let at = e.split_once(&format!("<Data Name='{name}'>"))?.1;
            Some(at.split_once("</Data>")?.0.replace("&gt;", ">").replace("&lt;", "<").replace("&apos;", "'").replace("&quot;", "\"").replace("&amp;", "&"))
        };
        let path = of("Path")?;
        let rest = path.split(';').filter_map(|p| p.split_once(file)).map(|(_, rest)| rest.strip_prefix(".part").unwrap_or(rest));
        // `x.zip2` is another file than `x.zip`.
        let inner: Vec<&str> = rest.filter(|r| r.is_empty() || r.starts_with("->")).collect();
        let inside = inner.iter().find_map(|r| r.strip_prefix("->")).map(str::to_owned);
        (!inner.is_empty()).then(|| Some((of("Threat Name")?, inside)))?
    })
}

/// Defender answers 0 when it found nothing and also when it removed the threat, so a file that is
/// gone or changed after the scan counts as flagged.
fn verdict(code: Option<i32>, report: &str, untouched: bool) -> Option<String> {
    match (code, threat(report)) {
        (Some(2), Some(name)) => Some(name),
        (_, name) if !untouched => Some(name.unwrap_or_else(|| "a threat".into())),
        _ => None,
    }
}

/// Exit code 2 also means "the scan failed", so only a named threat counts.
fn threat(report: &str) -> Option<String> {
    report.lines().find_map(|l| Some(l.strip_prefix("Threat")?.trim_start().strip_prefix(':')?.trim().to_string()))
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_a_named_threat_counts() {
        let found = "Scan finished.\r\nThreat information\r\nThreat                  : Trojan:Win32/Posilod.CA!cl\r\nResources : 4 total";
        assert_eq!(super::threat(found).as_deref(), Some("Trojan:Win32/Posilod.CA!cl"));
        assert_eq!(super::threat("CmdTool: Failed with hr = 0x80508023"), None);
    }

    #[test]
    fn the_log_names_the_threat_and_the_file_inside() {
        let log = "<Event xmlns='x'><EventData><Data Name='Threat Name'>Trojan:Win32/Other</Data><Data Name='Path'>file:_C:\\dl\\a.zip2</Data></EventData></Event>\
                   <Event xmlns='x'><EventData><Data Name='Threat Name'>Trojan:Win32/Bearfoos.A!ml</Data><Data Name='Path'>containerfile:_C:\\dl\\a.zip; file:_C:\\dl\\a.zip-&gt;V/plugins/vise-luau.asi</Data></EventData></Event>";
        assert_eq!(super::entry(log, r"C:\dl\a.zip"), Some(("Trojan:Win32/Bearfoos.A!ml".into(), Some("V/plugins/vise-luau.asi".into()))));
        assert_eq!(super::entry(log, r"C:\dl\b.zip"), None);
        assert_eq!(super::entry(&log.replace("a.zip2", "c.dll.part"), r"C:\dl\c.dll"), Some(("Trojan:Win32/Other".into(), None)));
    }

    #[test]
    fn a_file_defender_removed_is_flagged_and_an_allowed_one_is_not() {
        let found = "Threat                  : Trojan:Win32/Wacatac.B!ml";
        assert_eq!(super::verdict(Some(2), found, true).as_deref(), Some("Trojan:Win32/Wacatac.B!ml"));
        assert_eq!(super::verdict(Some(0), found, false).as_deref(), Some("Trojan:Win32/Wacatac.B!ml"));
        assert_eq!(super::verdict(Some(0), "", false).as_deref(), Some("a threat"));
        assert_eq!(super::verdict(Some(0), "found no threats", true), None);
        assert_eq!(super::verdict(Some(2), "CmdTool: Failed with hr = 0x80508023", true), None);
    }
}