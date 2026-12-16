//! Asks Windows Security about a download before Palm opens it.

use std::{os::windows::process::CommandExt, path::{Path, PathBuf}, process::Command};

const NO_WINDOW: u32 = 0x0800_0000;

/// The threat's name if Microsoft Defender flags the file. `None` is no proof of safety:
/// Defender may be off or replaced by another antivirus, which then guards the files itself.
pub fn scan(file: &Path) -> Option<String> {
    let tool = PathBuf::from(std::env::var_os("ProgramFiles")?).join(r"Windows Defender\MpCmdRun.exe");
    // Palm removes a flagged file itself, so Defender only reports here.
    let out = Command::new(tool)
        .args(["-Scan", "-ScanType", "3", "-DisableRemediation", "-File"])
        .arg(file)
        .creation_flags(NO_WINDOW)
        .output()
        .ok()?;
    (out.status.code() == Some(2)).then(|| threat(&String::from_utf8_lossy(&out.stdout))).flatten()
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
}