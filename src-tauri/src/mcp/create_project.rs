//! Headless create_project without waiting on the WebView write bridge.
//!
//! Agents were hitting bridge_timeout because FE create + complete often took
//! ≥30s (or complete never arrived). Disk + registry are enough for MCP reads
//! and later upsert_screen when openInUi=false.

use crate::mcp::project_read::{
    default_create_project_folder, extract_class_whitelist, new_project_id, upsert_registry_project,
    write_whitelist_cache, RegistryProject,
};
use crate::project_fs::project_prepare_root;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const BASE_CORE: &str = include_str!("../../../src/styles/base.css");
const BASE_PC: &str = include_str!("../../../src/styles/base.pc.css");
const BASE_MOBILE: &str = include_str!("../../../src/styles/base.mobile.css");

#[derive(Debug)]
pub struct CreatedProject {
    pub project_id: String,
    pub name: String,
    pub device_profile: String,
    pub folder_path: String,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn base_css(device_profile: &str) -> String {
    let slice = if device_profile == "mobile" {
        BASE_MOBILE
    } else {
        BASE_PC
    };
    format!("{BASE_CORE}\n{slice}")
}

fn design_md() -> &'static str {
    "# Design rules\n\nFollow the project Token theme (Neutral Modern). Prefer whitelist utility classes from base.css; do not invent Tailwind-only utilities or literal hex colors in frame HTML.\n"
}

fn empty_project_json(id: &str, name: &str, device_profile: &str, now: u64) -> Value {
    let (frame_width, ref_w, ref_h, ref_id, ref_name) = if device_profile == "mobile" {
        (390, 390, 844, "mobile-standard", "移动标准")
    } else {
        (1440, 1440, 900, "pc-standard", "桌面标准")
    };
    let viewport_guide_height = ((ref_h as f64) * (frame_width as f64) / (ref_w as f64)).round() as u64;
    json!({
        "id": id,
        "name": name,
        "schemaVersion": 1,
        "createdAt": now,
        "savedAt": now,
        "settings": {
            "deviceProfile": device_profile,
            "frameWidth": frame_width,
            "viewportGuideHeight": viewport_guide_height,
            "referenceDevice": {
                "id": ref_id,
                "name": ref_name,
                "deviceProfile": device_profile,
                "width": ref_w,
                "height": ref_h
            },
            "showViewportGuide": true,
            "colorMode": "light",
            "lodBudget": 12,
            "useCustomNavigation": false
        },
        "designSystem": {
            "id": "theme-neutral-modern",
            "name": "Neutral Modern",
            "tokens": {
                "colors": {
                    "primary": {"50":"#eff6ff","100":"#dbeafe","200":"#bfdbfe","500":"#2563eb","600":"#1d4ed8","700":"#1e40af","900":"#1e3a8a"},
                    "neutral": {"50":"#fafbfc","100":"#f1f3f5","200":"#e3e6ea","500":"#64748b","700":"#334155","900":"#0f172a"},
                    "success": "#16a34a",
                    "warning": "#d97706",
                    "danger": "#dc2626",
                    "background": {"light":"#f8fafc","dark":"#090d16"},
                    "surface": {"light":"#ffffff","dark":"#121826"},
                    "surfaceAlt": {"light":"#f1f5f9","dark":"#1a2234"},
                    "textPrimary": {"light":"#0f172a","dark":"#f8fafc"},
                    "textSecondary": {"light":"#64748b","dark":"#94a3b8"},
                    "border": {"light":"#e2e8f0","dark":"#222d42"}
                },
                "typography": {
                    "fontFamilySans": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, \"PingFang SC\", \"Microsoft YaHei\", sans-serif",
                    "fontFamilyMono": "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                    "fontFamilyDisplay": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, \"PingFang SC\", \"Microsoft YaHei\", sans-serif",
                    "sizes": {"xs":12,"sm":14,"md":16,"lg":18,"xl":20,"2xl":24,"3xl":30,"4xl":36,"5xl":48,"6xl":60},
                    "weights": {"normal":400,"medium":500,"semibold":600,"bold":700},
                    "lineHeights": {"tight":1.25,"normal":1.5,"relaxed":1.625}
                },
                "spacing": {"0":0,"1":4,"2":8,"3":12,"4":16,"5":20,"6":24,"8":32,"10":40,"12":48,"16":64},
                "radius": {"none":"0px","sm":"3px","md":"6px","lg":"10px","xl":"14px","full":"9999px"},
                "shadows": {
                    "sm": {"light":"0 1px 2px 0 rgba(15, 23, 42, 0.05)","dark":"0 1px 3px 0 rgba(0, 0, 0, 0.6)"},
                    "md": {"light":"0 4px 6px -1px rgba(15, 23, 42, 0.07), 0 2px 4px -2px rgba(15, 23, 42, 0.05)","dark":"0 4px 10px -2px rgba(0, 0, 0, 0.7)"},
                    "lg": {"light":"0 10px 15px -3px rgba(15, 23, 42, 0.08), 0 4px 6px -4px rgba(15, 23, 42, 0.05)","dark":"0 12px 24px -6px rgba(0, 0, 0, 0.8)"},
                    "soft": {"light":"0 6px 20px -2px rgba(37, 99, 235, 0.08), 0 2px 6px -1px rgba(15, 23, 42, 0.04)","dark":"0 6px 24px -2px rgba(37, 99, 235, 0.25)"},
                    "card": {"light":"0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.05)","dark":"0 1px 4px 0 rgba(0, 0, 0, 0.65)"},
                    "glow": {"light":"0 0 0 1px rgba(37, 99, 235, 0.2), 0 4px 14px -2px rgba(37, 99, 235, 0.25)","dark":"0 0 0 1px rgba(37, 99, 235, 0.4), 0 6px 18px -2px rgba(37, 99, 235, 0.45)"}
                },
                "blur": {"sm":"6px","md":"12px","lg":"20px"},
                "personality": {"density":"standard","borderAlpha":0.55}
            }
        },
        "designSystemOrigin": {
            "kind": "project",
            "sourceId": "theme-neutral-modern",
            "sourceName": "Neutral Modern",
            "updatedAt": now
        },
        "screens": {},
        "screenOrder": [],
        "assets": {},
        "components": {},
        "overrides": {},
        "decisions": []
    })
}

fn write_text(path: &Path, contents: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension(format!(
        "{}.tmp",
        path.extension().and_then(|e| e.to_str()).unwrap_or("txt")
    ));
    fs::write(&tmp, contents).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

/// Create folder project on disk + registry. No WebView round-trip.
pub fn create_folder_project_native(
    app_data: &Path,
    name: &str,
    device_profile: &str,
    folder_path: Option<&str>,
    project_id: Option<&str>,
) -> Result<CreatedProject, String> {
    if device_profile != "pc" && device_profile != "mobile" {
        return Err("deviceProfile must be pc or mobile".into());
    }
    let name = name.trim();
    if name.is_empty() {
        return Err("name required".into());
    }
    let project_id = project_id
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(new_project_id);
    let folder = folder_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| default_create_project_folder(app_data, name, &project_id));
    let folder_str = folder.to_string_lossy().into_owned();

    project_prepare_root(folder_str.clone())?;

    if folder.join("project.json").is_file() {
        return Err(format!("target already has project.json: {folder_str}"));
    }

    let now = now_ms();
    let doc = empty_project_json(&project_id, name, device_profile, now);
    let doc_text = serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?;
    write_text(&folder.join("project.json"), &doc_text)?;
    let css = base_css(device_profile);
    write_text(&folder.join("base.css"), &css)?;
    write_text(&folder.join("DESIGN.md"), design_md())?;
    fs::create_dir_all(folder.join("screens")).map_err(|e| e.to_string())?;
    let classes = extract_class_whitelist(&css);
    let _ = write_whitelist_cache(app_data, &project_id, device_profile, &classes);

    let frame_width = if device_profile == "mobile" { 390 } else { 1440 };
    upsert_registry_project(
        app_data,
        RegistryProject {
            id: project_id.clone(),
            name: name.to_string(),
            device_profile: Some(device_profile.to_string()),
            frame_width: Some(frame_width),
            folder_path: Some(folder_str.clone()),
            updated_at: Some(now),
            screen_count: Some(0),
        },
    )
    .map_err(|e| e.message())?;

    Ok(CreatedProject {
        project_id,
        name: name.to_string(),
        device_profile: device_profile.to_string(),
        folder_path: folder_str,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_create_writes_project_files() {
        let app_data = std::env::temp_dir().join(format!("td-create-{}", std::process::id()));
        let _ = fs::remove_dir_all(&app_data);
        fs::create_dir_all(&app_data).unwrap();
        let created = create_folder_project_native(&app_data, "Native Demo", "mobile", None, None)
            .unwrap();
        let root = PathBuf::from(&created.folder_path);
        assert!(root.join("project.json").is_file());
        assert!(root.join("base.css").is_file());
        assert!(root.join("DESIGN.md").is_file());
        let doc: Value = serde_json::from_str(&fs::read_to_string(root.join("project.json")).unwrap()).unwrap();
        assert_eq!(doc["id"], created.project_id);
        assert_eq!(doc["settings"]["deviceProfile"], "mobile");
        let css = fs::read_to_string(root.join("base.css")).unwrap();
        assert!(css.len() > 1000);
        let (wl, partial) =
            crate::mcp::project_read::load_whitelist_cache(&app_data, &created.project_id);
        assert!(!partial);
        assert!(wl.iter().any(|c| c == "btn" || c == "container-max" || c.len() > 1));
        let _ = fs::remove_dir_all(&app_data);
    }
}
