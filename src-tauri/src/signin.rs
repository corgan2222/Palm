//! Optional GitHub sign-in. Anonymous API calls are limited to 60 an hour, signed-in ones to
//! 5,000. The token lives in the Windows Credential Manager: never in settings.json, the log,
//! the diagnostics text or anything the interface receives.

use std::path::{Path, PathBuf};

use anyhow::{Result, bail};
use serde::Deserialize;
use serde_json::Value;

/// The OAuth app's client id for "Sign in with GitHub". While it is empty that button is
/// hidden and only a pasted token works.
pub const GITHUB_CLIENT_ID: &str = "";

/// A debug build keeps its sign-in apart from the installed Palm's.
const TARGET: &str = if cfg!(debug_assertions) { "Palm-debug/github.com" } else { "Palm/github.com" };

#[derive(Debug, Clone, PartialEq)]
pub struct Auth {
    pub login: String,
    pub token: String,
}

/// Where the token is kept: the Credential Manager on Windows, an owner-only file elsewhere.
pub struct Vault {
    #[cfg_attr(not(windows), allow(dead_code))]
    target: String,
    #[cfg_attr(windows, allow(dead_code))]
    file: PathBuf,
}

impl Vault {
    pub fn new(data: &Path) -> Self {
        Self::named(TARGET, data)
    }
    pub fn named(target: &str, data: &Path) -> Self {
        Self { target: target.into(), file: data.join("github-sign-in") }
    }
}

#[cfg(windows)]
impl Vault {
    pub fn read(&self) -> Option<Auth> {
        use windows_sys::Win32::Security::Credentials::{CRED_TYPE_GENERIC, CREDENTIALW, CredFree, CredReadW};
        let name = wide(&self.target);
        let mut c: *mut CREDENTIALW = std::ptr::null_mut();
        // SAFETY: CredReadW fills `c` with a block that CredFree releases; it is read before that.
        unsafe {
            if CredReadW(name.as_ptr(), CRED_TYPE_GENERIC, 0, &mut c) == 0 || c.is_null() {
                return None;
            }
            let cred = &*c;
            let token = std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize);
            let token = String::from_utf8(token.to_vec()).ok();
            let login = (!cred.UserName.is_null()).then(|| {
                let n = (0..).take_while(|&i| *cred.UserName.add(i) != 0).count();
                String::from_utf16_lossy(std::slice::from_raw_parts(cred.UserName, n))
            });
            CredFree(c.cast());
            Some(Auth { login: login?, token: token? })
        }
    }
    pub fn write(&self, a: &Auth) -> Result<()> {
        use windows_sys::Win32::Security::Credentials::{CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredWriteW};
        let (mut name, mut user, mut blob) = (wide(&self.target), wide(&a.login), a.token.clone().into_bytes());
        let c = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: name.as_mut_ptr(),
            UserName: user.as_mut_ptr(),
            CredentialBlob: blob.as_mut_ptr(),
            CredentialBlobSize: blob.len() as u32,
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            ..Default::default()
        };
        // SAFETY: every pointer refers to a buffer that outlives the call.
        if unsafe { CredWriteW(&c, 0) } == 0 {
            bail!("Windows could not store the sign-in: {}", std::io::Error::last_os_error());
        }
        Ok(())
    }
    pub fn delete(&self) -> Result<()> {
        use windows_sys::Win32::Security::Credentials::{CRED_TYPE_GENERIC, CredDeleteW};
        let name = wide(&self.target);
        // SAFETY: `name` is a NUL-terminated buffer that outlives the call.
        if unsafe { CredDeleteW(name.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0 {
            let e = std::io::Error::last_os_error();
            // ERROR_NOT_FOUND: nothing was stored, which is what was wanted.
            if e.raw_os_error() != Some(1168) {
                bail!("Windows could not remove the sign-in: {e}");
            }
        }
        Ok(())
    }
}

#[cfg(windows)]
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

#[cfg(not(windows))]
impl Vault {
    pub fn read(&self) -> Option<Auth> {
        let text = std::fs::read_to_string(&self.file).ok()?;
        let (login, token) = text.split_once('\n')?;
        Some(Auth { login: login.into(), token: token.trim().into() })
    }
    pub fn write(&self, a: &Auth) -> Result<()> {
        use std::{io::Write, os::unix::fs::OpenOptionsExt};
        let _ = std::fs::remove_file(&self.file);
        let mut f = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&self.file)?;
        f.write_all(format!("{}\n{}", a.login, a.token).as_bytes())?;
        Ok(())
    }
    pub fn delete(&self) -> Result<()> {
        match std::fs::remove_file(&self.file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
}

/// What GitHub's device flow hands out first: a code for the user to type on its page.
#[derive(Debug, Clone, Deserialize)]
pub struct Device {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, PartialEq)]
pub enum Step {
    Done(String),
    /// Ask again after this many seconds.
    Wait(u64),
    Fail(String),
}

/// What to do after one answer from GitHub's token address. `slow_down` raises the interval for good.
pub fn step(answer: &Value, interval: &mut u64) -> Step {
    if let Some(t) = answer["access_token"].as_str().filter(|t| !t.is_empty()) {
        return Step::Done(t.into());
    }
    match answer["error"].as_str() {
        Some("authorization_pending") => Step::Wait(*interval),
        Some("slow_down") => {
            *interval = answer["interval"].as_u64().unwrap_or(*interval + 5).max(*interval);
            Step::Wait(*interval)
        }
        Some("expired_token") => Step::Fail("The code expired before it was entered. Start the sign-in again.".into()),
        Some("access_denied") => Step::Fail("The sign-in was cancelled on GitHub.".into()),
        other => Step::Fail(format!(
            "GitHub did not sign you in: {}",
            answer["error_description"].as_str().or(other).unwrap_or("unexpected answer")
        )),
    }
}

/// The first request of the device flow, without any scope: Palm only reads public data.
pub fn device_request(client_id: &str) -> String {
    format!("client_id={client_id}&scope=")
}

pub fn token_request(client_id: &str, device_code: &str) -> String {
    format!("client_id={client_id}&device_code={device_code}&grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_device_flow_follows_githubs_answers() {
        let mut every = 5;
        assert_eq!(step(&json!({"error": "authorization_pending"}), &mut every), Step::Wait(5));
        assert_eq!(step(&json!({"error": "slow_down", "interval": 10}), &mut every), Step::Wait(10));
        // Once slowed down, it stays slow.
        assert_eq!(step(&json!({"error": "authorization_pending"}), &mut every), Step::Wait(10));
        assert_eq!(step(&json!({"error": "slow_down"}), &mut every), Step::Wait(15));
        assert!(matches!(step(&json!({"error": "expired_token"}), &mut every), Step::Fail(t) if t.contains("expired")));
        assert!(matches!(step(&json!({"error": "access_denied"}), &mut every), Step::Fail(t) if t.contains("cancelled")));
        assert!(matches!(step(&json!({"error": "incorrect_client_credentials", "error_description": "bad id"}), &mut every), Step::Fail(t) if t.ends_with("bad id")));
        assert!(matches!(step(&json!({}), &mut every), Step::Fail(_)));
        assert_eq!(step(&json!({"access_token": "gho_x", "token_type": "bearer", "scope": ""}), &mut every), Step::Done("gho_x".into()));
    }

    #[test]
    fn the_device_code_answer_is_read_and_asks_for_no_scope() {
        let d: Device = serde_json::from_value(json!({
            "device_code": "3584d", "user_code": "WDJB-MJHT", "verification_uri": "https://github.com/login/device",
            "expires_in": 900, "interval": 5
        }))
        .unwrap();
        assert_eq!((d.user_code.as_str(), d.interval, d.expires_in), ("WDJB-MJHT", 5, 900));
        assert_eq!(device_request("abc"), "client_id=abc&scope=");
        assert!(token_request("abc", "3584d").contains("device_code=3584d&grant_type=urn%3Aietf"));
    }

    #[cfg(windows)]
    #[test]
    fn the_credential_manager_keeps_and_forgets_a_sign_in() {
        let t = tempfile::tempdir().unwrap();
        let v = Vault::named("Palm-test/github.com (unit test, safe to delete)", t.path());
        let a = Auth { login: "octo".into(), token: "test-token-not-real".into() };
        v.write(&a).unwrap();
        assert_eq!(v.read(), Some(a));
        v.delete().unwrap();
        assert_eq!(v.read(), None);
        v.delete().unwrap();
    }
}
