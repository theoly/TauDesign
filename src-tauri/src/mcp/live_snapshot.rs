//! Live project snapshot on disk (Sprint A3). Prefer over disk reads when projectId matches.

use crate::mcp::project_read::{load_whitelist_cache, ProjectReadError};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

pub const LIVE_SNAPSHOT_FILE: &str = "live-snapshot.json";

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveSnapshot {
    pub revision: u64,
    pub project_id: String,
    #[serde(default)]
    pub folder_path: Option<String>,
    #[serde(default)]
    pub dirty: bool,
    #[serde(default)]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub settings: Value,
    #[serde(default)]
    pub design_system: Value,
    #[serde(default)]
    pub screen_order: Value,
    #[serde(default)]
    pub screens: Value,
    #[serde(default)]
    pub overrides: Value,
    #[serde(default)]
    pub selection: Value,
    #[serde(default)]
    pub class_whitelist: Vec<String>,
    #[serde(default)]
    pub whitelist_partial: bool,
}

pub fn live_snapshot_path(app_data: &Path) -> PathBuf {
    app_data.join("taudesign").join(LIVE_SNAPSHOT_FILE)
}

pub fn load_live_snapshot(app_data: &Path) -> Option<LiveSnapshot> {
    let path = live_snapshot_path(app_data);
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn write_live_snapshot(app_data: &Path, snap: &LiveSnapshot) -> Result<(), ProjectReadError> {
    let path = live_snapshot_path(app_data);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    }
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string(snap).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    fs::write(&tmp, json).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    fs::rename(&tmp, &path).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    Ok(())
}

pub fn clear_live_snapshot(app_data: &Path) -> Result<(), ProjectReadError> {
    let path = live_snapshot_path(app_data);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    }
    Ok(())
}

pub fn live_for_project(app_data: &Path, project_id: &str) -> Option<LiveSnapshot> {
    let snap = load_live_snapshot(app_data)?;
    if snap.project_id == project_id {
        Some(snap)
    } else {
        None
    }
}

pub fn overview_from_live(
    snap: &LiveSnapshot,
    open_in_ui: bool,
    ui_open_id: Option<&str>,
    registry_revision: Option<u64>,
) -> Value {
    let open = open_in_ui && ui_open_id == Some(snap.project_id.as_str());
    let mut screens = Vec::new();
    if let Some(order) = snap.screen_order.as_array() {
        for id_val in order {
            if let Some(id) = id_val.as_str() {
                let name = snap
                    .screens
                    .get(id)
                    .and_then(|s| s.get("name"))
                    .and_then(|n| n.as_str())
                    .unwrap_or(id);
                screens.push(json!({ "id": id, "name": name }));
            }
        }
    }

    let (cache_wl, cache_partial) = (snap.class_whitelist.clone(), snap.whitelist_partial);
    let whitelist_partial = cache_partial || cache_wl.is_empty();

    json!({
        "projectId": snap.project_id,
        "name": snap.name,
        "folderPath": snap.folder_path,
        "deviceProfile": snap.settings.get("deviceProfile"),
        "frameWidth": snap.settings.get("frameWidth"),
        "colorMode": snap.settings.get("colorMode"),
        "screenOrder": snap.screen_order,
        "screens": screens,
        "designSystem": snap.design_system,
        "overrides": snap.overrides,
        "classWhitelist": cache_wl,
        "whitelistPartial": whitelist_partial,
        "openInUi": open,
        "source": "memory",
        "dirty": snap.dirty,
        "liveRevision": snap.revision,
        "registryRevision": registry_revision,
        "selection": if open {
            snap.selection.clone()
        } else {
            Value::Null
        }
    })
}

pub fn screen_from_live(snap: &LiveSnapshot, screen_id: &str) -> Result<Value, ProjectReadError> {
    let screen = snap
        .screens
        .get(screen_id)
        .ok_or_else(|| ProjectReadError::NotFound(format!("screen not in live snapshot: {screen_id}")))?;
    let html = screen
        .get("htmlContent")
        .and_then(|v| v.as_str())
        .ok_or_else(|| ProjectReadError::NotFound(format!("live screen missing html: {screen_id}")))?;
    let name = screen
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(screen_id);

    Ok(json!({
        "projectId": snap.project_id,
        "screenId": screen_id,
        "name": name,
        "htmlContent": html,
        "openInUi": true,
        "source": "memory",
        "dirty": snap.dirty,
        "liveRevision": snap.revision
    }))
}

/// Merge FE whitelist into snap if empty using disk cache (optional helper for tests).
#[allow(dead_code)]
pub fn enrich_whitelist(app_data: &Path, snap: &mut LiveSnapshot) {
    if snap.class_whitelist.is_empty() {
        let (wl, partial) = load_whitelist_cache(app_data, &snap.project_id);
        snap.class_whitelist = wl;
        snap.whitelist_partial = partial;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefer_matching_project_only() {
        let app_data = std::env::temp_dir().join(format!("td-live-{}", std::process::id()));
        let _ = fs::remove_dir_all(&app_data);
        fs::create_dir_all(app_data.join("taudesign")).unwrap();

        let snap = LiveSnapshot {
            revision: 2,
            project_id: "p1".into(),
            folder_path: None,
            dirty: true,
            updated_at: None,
            name: Some("Live".into()),
            settings: json!({ "deviceProfile": "pc", "frameWidth": 1440 }),
            design_system: json!({}),
            screen_order: json!(["s1"]),
            screens: json!({
                "s1": { "id": "s1", "name": "Home", "htmlContent": "<div data-nid=\"x\">live</div>" }
            }),
            overrides: json!({}),
            selection: json!({ "activeScreenId": "s1", "selectedNid": "x" }),
            class_whitelist: vec!["btn".into()],
            whitelist_partial: false,
        };
        write_live_snapshot(&app_data, &snap).unwrap();

        assert!(live_for_project(&app_data, "p1").is_some());
        assert!(live_for_project(&app_data, "other").is_none());

        let screen = screen_from_live(&snap, "s1").unwrap();
        assert_eq!(screen["source"], "memory");
        assert!(screen["htmlContent"].as_str().unwrap().contains("live"));

        clear_live_snapshot(&app_data).unwrap();
        assert!(load_live_snapshot(&app_data).is_none());
        let _ = fs::remove_dir_all(&app_data);
    }
}
