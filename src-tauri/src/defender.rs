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
    fn a_file_defender_removed_is_flagged_and_an_allowed_one_is_not() {
        let found = "Threat                  : Trojan:Win32/Wacatac.B!ml";
        assert_eq!(super::verdict(Some(2), found, true).as_deref(), Some("Trojan:Win32/Wacatac.B!ml"));
        assert_eq!(super::verdict(Some(0), found, false).as_deref(), Some("Trojan:Win32/Wacatac.B!ml"));
        assert_eq!(super::verdict(Some(0), "", false).as_deref(), Some("a threat"));
        assert_eq!(super::verdict(Some(0), "found no threats", true), None);
        assert_eq!(super::verdict(Some(2), "CmdTool: Failed with hr = 0x80508023", true), None);
    }
}