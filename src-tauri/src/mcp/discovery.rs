//! `{appData}/taudesign/mcp-gateway.json` discovery file.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const DISCOVERY_VERSION: u32 = 1;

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