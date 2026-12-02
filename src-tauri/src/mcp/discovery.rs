//! `{appData}/taudesign/mcp-gateway.json` discovery file.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const DISCOVERY_VERSION: u32 = 1;
pub const APP_IDENTIFIER: &str = "com.taudesign.studio";

/// Resolve TauDesign app data dir (override with `TAUDESIGN_APP_DATA`).
pub fn default_app_data_dir() -> PathBuf {
    if let Ok(p) = std::env::var("TAUDESIGN_APP_DATA") {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
        return PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join(APP_IDENTIFIER);
    }
    #[cfg(target_os = "windows")]
    {
        let base = std::env::var("APPDATA").unwrap_or_else(|_| ".".into());
        return PathBuf::from(base).join(APP_IDENTIFIER);
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME") {
            let trimmed = xdg.trim();
            if !trimmed.is_empty() {
                return PathBuf::from(trimmed).join(APP_IDENTIFIER);
            }
        }
        let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
        PathBuf::from(home)
            .join(".local")
            .join("share")
            .join(APP_IDENTIFIER)
    }
}

pub fn default_discovery_path() -> PathBuf {
    DiscoveryFile::discovery_path(&default_app_data_dir())
}

pub fn load_discovery_file(path: &Path) -> Result<DiscoveryFile, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("read discovery {}: {e}", path.display()))?;
    serde_json::from_str(&raw).map_err(|e| format!("parse discovery: {e}"))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryFile {
    pub version: u32,
    pub pid: u32,
    pub port: u16,
    pub base_url: String,
    pub token: String,
    pub enabled: bool,
    pub write_enabled: bool,
    pub open_in_ui: bool,
    pub ui_open_project_id: Option<String>,
    /// Spec alias: set to `ui_open_project_id` when `open_in_ui`, else null.
    pub active_project_id: Option<String>,
    pub updated_at: String,
}

impl DiscoveryFile {
    pub fn taudesign_dir(app_data: &Path) -> PathBuf {
        app_data.join("taudesign")
    }

    pub fn discovery_path(app_data: &Path) -> PathBuf {
        Self::taudesign_dir(app_data).join("mcp-gateway.json")
    }

    pub fn write_atomic(&self, app_data: &Path) -> Result<(), String> {
        let dir = Self::taudesign_dir(app_data);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = Self::discovery_path(app_data);
        let tmp = path.with_extension("json.tmp");
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        fs::write(&tmp, json).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
        Ok(())
    }
}

pub fn now_iso8601() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovery_write_contains_port_and_token() {
        let app_data = std::env::temp_dir().join(format!("td-mcp-disc-{}", std::process::id()));
        let _ = fs::remove_dir_all(&app_data);
        let file = DiscoveryFile {
            version: DISCOVERY_VERSION,
            pid: 1,
            port: 41737,
            base_url: "http://127.0.0.1:41737".into(),
            token: "deadbeef".into(),
            enabled: true,
            write_enabled: false,
            open_in_ui: false,
            ui_open_project_id: None,
            active_project_id: None,
            updated_at: now_iso8601(),
        };
        file.write_atomic(&app_data).expect("write");
        let raw = fs::read_to_string(DiscoveryFile::discovery_path(&app_data)).unwrap();
        let parsed: DiscoveryFile = serde_json::from_str(&raw).unwrap();
        assert_eq!(parsed.port, 41737);
        assert_eq!(parsed.token, "deadbeef");
        assert!(parsed.base_url.contains("127.0.0.1"));
        let _ = fs::remove_dir_all(&app_data);
    }
}