//! Disk-backed project reads from registry mirror + project folder (Sprint A2).

use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const REGISTRY_FILE: &str = "project-registry.json";
pub const WHITELIST_CACHE_DIR: &str = "whitelist-cache";
const MAX_SCREEN_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryProject {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub device_profile: Option<String>,
    #[serde(default)]
    pub frame_width: Option<u32>,
    #[serde(default)]
    pub folder_path: Option<String>,
    #[serde(default)]
    pub updated_at: Option<u64>,
    #[serde(default)]
    pub screen_count: Option<u32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryMirror {
    pub revision: u64,
    #[serde(default)]
    pub projects: Vec<RegistryProject>,
}

#[derive(Debug)]
pub enum ProjectReadError {
    RegistryStale(String),
    ProjectIdRequired,
    NotFound(String),
    MigrateRequired(String),
    Io(String),
}

impl ProjectReadError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::RegistryStale(_) => "registry_stale",
            Self::ProjectIdRequired => "project_id_required",
            Self::NotFound(_) => "not_found",
            Self::MigrateRequired(_) => "migrate_required",
            Self::Io(_) => "internal",
        }
    }

    pub fn message(&self) -> String {
        match self {
            Self::RegistryStale(m)
            | Self::NotFound(m)
            | Self::MigrateRequired(m)
            | Self::Io(m) => m.clone(),
            Self::ProjectIdRequired => {
                "projectId required (pass id, or open a project in the UI)".into()
            }
        }
    }
}

pub fn registry_path(app_data: &Path) -> PathBuf {
    app_data.join("taudesign").join(REGISTRY_FILE)
}

/// Seed an empty registry mirror when missing so `list_projects` returns [] instead of
/// `registry_stale` before the WebView has published (gateway may start before FE mount).
pub fn ensure_registry_mirror(app_data: &Path) -> Result<(), ProjectReadError> {
    let path = registry_path(app_data);
    if path.is_file() {
        return Ok(());
    }
    let parent = path.parent().ok_or_else(|| {
        ProjectReadError::Io("invalid registry path".into())
    })?;
    fs::create_dir_all(parent).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    let mirror = serde_json::json!({ "revision": 0, "projects": [] });
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(&mirror).map_err(|e| {
        ProjectReadError::Io(format!("serialize empty registry: {e}"))
    })?;
    fs::write(&tmp, json).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    fs::rename(&tmp, &path).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    Ok(())
}

pub fn load_registry(app_data: &Path) -> Result<RegistryMirror, ProjectReadError> {
    let path = registry_path(app_data);
    if !path.is_file() {
        // Best-effort seed; still stale if seed fails
        let _ = ensure_registry_mirror(app_data);
    }
    if !path.is_file() {
        return Err(ProjectReadError::RegistryStale(
            "project-registry.json missing; keep TauDesign running so the UI can publish the registry, or call create_project".into(),
        ));
    }
    let raw = fs::read_to_string(&path).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    serde_json::from_str(&raw).map_err(|e| ProjectReadError::Io(format!("parse registry: {e}")))
}

fn write_registry_mirror(app_data: &Path, mirror: &RegistryMirror) -> Result<(), ProjectReadError> {
    let path = registry_path(app_data);
    let parent = path.parent().ok_or_else(|| ProjectReadError::Io("invalid registry path".into()))?;
    fs::create_dir_all(parent).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(mirror)
        .map_err(|e| ProjectReadError::Io(format!("serialize registry: {e}")))?;
    fs::write(&tmp, json).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    fs::rename(&tmp, &path).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    Ok(())
}

/// Insert or replace one project row in the on-disk MCP registry (merge, never wipe others).
pub fn upsert_registry_project(
    app_data: &Path,
    project: RegistryProject,
) -> Result<RegistryMirror, ProjectReadError> {
    let _ = ensure_registry_mirror(app_data);
    let mut mirror = load_registry(app_data)?;
    if let Some(existing) = mirror.projects.iter_mut().find(|p| p.id == project.id) {
        *existing = project;
    } else {
        mirror.projects.push(project);
    }
    mirror.revision = mirror.revision.saturating_add(1);
    write_registry_mirror(app_data, &mirror)?;
    Ok(mirror)
}

fn safe_project_segment(name: &str) -> String {
    let mut out = String::new();
    for ch in name.trim().chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ('\u{4e00}'..='\u{9fff}').contains(&ch) {
            out.push(ch);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-');
    let sliced: String = trimmed.chars().take(48).collect();
    if sliced.is_empty() {
        "project".into()
    } else {
        sliced
    }
}

/// Default MCP create folder: `{appData}/taudesign/projects/{safe}-{short}.aidesign`.
pub fn default_create_project_folder(app_data: &Path, name: &str, project_id: &str) -> PathBuf {
    let short = project_id
        .strip_prefix("proj_")
        .unwrap_or(project_id)
        .chars()
        .take(12)
        .collect::<String>();
    let folder_name = format!("{}-{}.aidesign", safe_project_segment(name), short);
    app_data
        .join("taudesign")
        .join("projects")
        .join(folder_name)
}

pub fn new_project_id() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let mut bytes = [0u8; 4];
    RngCore::fill_bytes(&mut rand::thread_rng(), &mut bytes);
    let suffix = bytes.iter().map(|b| format!("{b:02x}")).collect::<String>();
    format!(
        "proj_{}_{}",
        radix_fmt_base36(millis as u64),
        &suffix[..8.min(suffix.len())]
    )
}

fn radix_fmt_base36(mut n: u64) -> String {
    if n == 0 {
        return "0".into();
    }
    const DIGITS: &[u8] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    let mut out = Vec::new();
    while n > 0 {
        out.push(DIGITS[(n % 36) as usize]);
        n /= 36;
    }
    out.reverse();
    String::from_utf8(out).unwrap_or_else(|_| "0".into())
}

pub fn resolve_project_id(
    explicit: Option<&str>,
    open_in_ui: bool,
    ui_open_project_id: Option<&str>,
) -> Result<String, ProjectReadError> {
    if let Some(id) = explicit.map(str::trim).filter(|s| !s.is_empty()) {
        return Ok(id.to_string());
    }
    if open_in_ui {
        if let Some(id) = ui_open_project_id.map(str::trim).filter(|s| !s.is_empty()) {
            return Ok(id.to_string());
        }
    }
    Err(ProjectReadError::ProjectIdRequired)
}

pub fn find_registry_project<'a>(
    mirror: &'a RegistryMirror,
    project_id: &str,
) -> Result<&'a RegistryProject, ProjectReadError> {
    mirror
        .projects
        .iter()
        .find(|p| p.id == project_id)
        .ok_or_else(|| ProjectReadError::NotFound(format!("unknown projectId: {project_id}")))
}

fn validate_project_root(folder_path: &str) -> Result<PathBuf, ProjectReadError> {
    let root = PathBuf::from(folder_path);
    if !root.is_absolute() {
        return Err(ProjectReadError::Io(
            "folderPath must be an absolute directory".into(),
        ));
    }
    let meta = fs::metadata(&root).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    if !meta.is_dir() {
        return Err(ProjectReadError::Io("folderPath is not a directory".into()));
    }
    let project_json = root.join("project.json");
    if !project_json.is_file() {
        return Err(ProjectReadError::NotFound(
            "project.json missing in folderPath".into(),
        ));
    }
    Ok(root)
}

fn read_text_file(path: &Path, max_bytes: usize) -> Result<String, ProjectReadError> {
    let meta = fs::metadata(path).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    if !meta.is_file() {
        return Err(ProjectReadError::Io("not a file".into()));
    }
    if meta.len() as usize > max_bytes {
        return Err(ProjectReadError::Io(format!(
            "file exceeds {max_bytes} bytes"
        )));
    }
    fs::read_to_string(path).map_err(|e| ProjectReadError::Io(e.to_string()))
}

pub fn read_project_document(root: &Path) -> Result<Value, ProjectReadError> {
    let raw = read_text_file(&root.join("project.json"), MAX_SCREEN_BYTES)?;
    serde_json::from_str(&raw).map_err(|e| ProjectReadError::Io(format!("project.json: {e}")))
}

pub fn read_screen_html(root: &Path, screen_id: &str) -> Result<String, ProjectReadError> {
    if screen_id.is_empty()
        || screen_id.contains('/')
        || screen_id.contains('\\')
        || screen_id.contains("..")
    {
        return Err(ProjectReadError::NotFound("invalid screenId".into()));
    }
    let path = root.join("screens").join(format!("{screen_id}.html"));
    if !path.is_file() {
        return Err(ProjectReadError::NotFound(format!(
            "screen not found: {screen_id}"
        )));
    }
    read_text_file(&path, MAX_SCREEN_BYTES)
}

pub fn list_projects_payload(app_data: &Path) -> Result<Value, ProjectReadError> {
    let mirror = load_registry(app_data)?;
    Ok(json!({
        "revision": mirror.revision,
        "projects": mirror.projects,
        "source": "registry"
    }))
}

fn sanitize_cache_id(project_id: &str) -> Result<&str, ProjectReadError> {
    if project_id.is_empty()
        || project_id.contains('/')
        || project_id.contains('\\')
        || project_id.contains("..")
    {
        return Err(ProjectReadError::NotFound("invalid projectId for cache".into()));
    }
    Ok(project_id)
}

pub fn whitelist_cache_path(app_data: &Path, project_id: &str) -> Result<PathBuf, ProjectReadError> {
    let id = sanitize_cache_id(project_id)?;
    Ok(app_data
        .join("taudesign")
        .join(WHITELIST_CACHE_DIR)
        .join(format!("{id}.json")))
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WhitelistCacheFile {
    project_id: String,
    device_profile: String,
    class_whitelist: Vec<String>,
}

pub fn write_whitelist_cache(
    app_data: &Path,
    project_id: &str,
    device_profile: &str,
    class_whitelist: &[String],
) -> Result<(), ProjectReadError> {
    let path = whitelist_cache_path(app_data, project_id)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    }
    let body = WhitelistCacheFile {
        project_id: project_id.to_string(),
        device_profile: device_profile.to_string(),
        class_whitelist: class_whitelist.to_vec(),
    };
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(&body).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    fs::write(&tmp, json).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    fs::rename(&tmp, &path).map_err(|e| ProjectReadError::Io(e.to_string()))?;
    Ok(())
}

/// Extract Token class names from base.css (mirrors `extractClassWhitelist` in cssCompiler.ts).
pub fn extract_class_whitelist(base_css: &str) -> Vec<String> {
    let mut stripped = String::with_capacity(base_css.len());
    let mut chars = base_css.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '/' && chars.peek() == Some(&'*') {
            chars.next();
            while let Some(c) = chars.next() {
                if c == '*' && chars.peek() == Some(&'/') {
                    chars.next();
                    break;
                }
            }
            continue;
        }
        stripped.push(ch);
    }
    let mut classes = std::collections::BTreeSet::new();
    for part in stripped.split('{') {
        let selector = {
            let s = part.rsplit('}').next().unwrap_or(part);
            // Drop quoted attribute values so they cannot contribute class names.
            let mut out = String::new();
            let mut chars = s.chars().peekable();
            while let Some(c) = chars.next() {
                if c == '"' || c == '\'' {
                    let quote = c;
                    while let Some(q) = chars.next() {
                        if q == '\\' {
                            let _ = chars.next();
                            continue;
                        }
                        if q == quote {
                            break;
                        }
                    }
                    continue;
                }
                out.push(c);
            }
            out
        };
        if selector.trim_start().starts_with('@') {
            continue;
        }
        let bytes = selector.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'.'
                && i + 1 < bytes.len()
                && (bytes[i + 1] as char).is_ascii_alphabetic()
            {
                i += 1;
                let start = i;
                while i < bytes.len() {
                    let c = bytes[i] as char;
                    if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                        i += 1;
                    } else {
                        break;
                    }
                }
                if let Ok(name) = std::str::from_utf8(&bytes[start..i]) {
                    classes.insert(name.to_string());
                }
            } else {
                i += 1;
            }
        }
    }
    classes.into_iter().collect()
}

/// Returns (classes, partial). Missing cache → try project `base.css`, else empty + partial.
pub fn load_whitelist_cache(app_data: &Path, project_id: &str) -> (Vec<String>, bool) {
    if let Ok(path) = whitelist_cache_path(app_data, project_id) {
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(file) = serde_json::from_str::<WhitelistCacheFile>(&raw) {
                if !file.class_whitelist.is_empty() {
                    return (file.class_whitelist, false);
                }
            }
        }
    }
    (Vec::new(), true)
}

/// Prefer published cache; fall back to `{folder}/base.css` so Agents always see Token classes.
pub fn resolve_class_whitelist(
    app_data: &Path,
    project_id: &str,
    folder: Option<&Path>,
) -> (Vec<String>, bool) {
    let (cached, partial) = load_whitelist_cache(app_data, project_id);
    if !cached.is_empty() {
        return (cached, partial);
    }
    if let Some(folder) = folder {
        let css_path = folder.join("base.css");
        if let Ok(css) = fs::read_to_string(&css_path) {
            let classes = extract_class_whitelist(&css);
            if !classes.is_empty() {
                let device = folder
                    .join("project.json")
                    .exists()
                    .then(|| {
                        fs::read_to_string(folder.join("project.json"))
                            .ok()
                            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                            .and_then(|doc| {
                                doc.get("settings")
                                    .and_then(|s| s.get("deviceProfile"))
                                    .and_then(|v| v.as_str())
                                    .map(str::to_string)
                            })
                    })
                    .flatten()
                    .unwrap_or_else(|| "pc".into());
                let _ = write_whitelist_cache(app_data, project_id, &device, &classes);
                return (classes, false);
            }
        }
    }
    (cached, true)
}

pub fn project_overview_payload(
    app_data: &Path,
    project_id: &str,
    open_in_ui: bool,
    ui_open_id: Option<&str>,
) -> Result<Value, ProjectReadError> {
    if let Some(live) = crate::mcp::live_snapshot::live_for_project(app_data, project_id) {
        let rev = load_registry(app_data).ok().map(|m| m.revision);
        return Ok(crate::mcp::live_snapshot::overview_from_live(
            &live,
            open_in_ui,
            ui_open_id,
            rev,
        ));
    }
    let mirror = load_registry(app_data)?;
    let meta = find_registry_project(&mirror, project_id)?;
    let open = open_in_ui && ui_open_id == Some(project_id);

    let folder = match meta.folder_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(path) => path,
        None => {
            let (class_whitelist, whitelist_partial) =
                resolve_class_whitelist(app_data, project_id, None);
            return Ok(json!({
                "projectId": project_id,
                "name": meta.name,
                "deviceProfile": meta.device_profile,
                "frameWidth": meta.frame_width,
                "folderPath": null,
                "screenCount": meta.screen_count,
                "updatedAt": meta.updated_at,
                "openInUi": open,
                "source": "registry",
                "registryRevision": mirror.revision,
                "screens": [],
                "classWhitelist": class_whitelist,
                "whitelistPartial": whitelist_partial,
                "hint": "no folderPath — legacy localStorage project; use migrate or legacy bridge"
            }));
        }
    };

    let root = validate_project_root(folder)?;
    let doc = read_project_document(&root)?;
    let settings = doc.get("settings").cloned().unwrap_or(json!({}));
    let screen_order = doc
        .get("screenOrder")
        .cloned()
        .unwrap_or_else(|| json!([]));
    let screens_meta = doc.get("screens").cloned().unwrap_or(json!({}));

    let mut screens = Vec::new();
    if let Some(order) = screen_order.as_array() {
        for id_val in order {
            if let Some(id) = id_val.as_str() {
                let name = screens_meta
                    .get(id)
                    .and_then(|s| s.get("name"))
                    .and_then(|n| n.as_str())
                    .unwrap_or(id);
                screens.push(json!({ "id": id, "name": name }));
            }
        }
    } else if let Some(map) = screens_meta.as_object() {
        for (id, s) in map {
            let name = s
                .get("name")
                .and_then(|n| n.as_str())
                .unwrap_or(id.as_str());
            screens.push(json!({ "id": id, "name": name }));
        }
    }

    let design_system = doc.get("designSystem").cloned().unwrap_or(json!({}));
    let (class_whitelist, whitelist_partial) =
        resolve_class_whitelist(app_data, project_id, Some(&root));

    let device_profile = settings
        .get("deviceProfile")
        .cloned()
        .or_else(|| meta.device_profile.as_ref().map(|s| json!(s)));
    let frame_width = settings
        .get("frameWidth")
        .cloned()
        .or_else(|| meta.frame_width.map(|n| json!(n)));

    Ok(json!({
        "projectId": project_id,
        "name": doc.get("name").and_then(|v| v.as_str()).unwrap_or(&meta.name),
        "folderPath": folder,
        "deviceProfile": device_profile,
        "frameWidth": frame_width,
        "colorMode": settings.get("colorMode"),
        "screenOrder": screen_order,
        "screens": screens,
        "designSystem": design_system,
        "classWhitelist": class_whitelist,
        "whitelistPartial": whitelist_partial,
        "openInUi": open,
        "source": "disk",
        "registryRevision": mirror.revision,
        "selection": if open { json!({ "activeScreenId": null, "selectedNid": null }) } else { Value::Null }
    }))
}

pub fn screen_payload(
    app_data: &Path,
    project_id: &str,
    screen_id: &str,
    open_in_ui: bool,
    ui_open_id: Option<&str>,
) -> Result<Value, ProjectReadError> {
    if let Some(live) = crate::mcp::live_snapshot::live_for_project(app_data, project_id) {
        return crate::mcp::live_snapshot::screen_from_live(&live, screen_id);
    }
    let mirror = load_registry(app_data)?;
    let meta = find_registry_project(&mirror, project_id)?;
    let folder = meta
        .folder_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            ProjectReadError::MigrateRequired(
                "project has no folderPath; migrate before disk screen read".into(),
            )
        })?;
    let root = validate_project_root(folder)?;
    let html = read_screen_html(&root, screen_id)?;
    let open = open_in_ui && ui_open_id == Some(project_id);
    let doc = read_project_document(&root).ok();
    let name = doc
        .as_ref()
        .and_then(|d| d.get("screens"))
        .and_then(|s| s.get(screen_id))
        .and_then(|s| s.get("name"))
        .and_then(|n| n.as_str())
        .unwrap_or(screen_id);

    Ok(json!({
        "projectId": project_id,
        "screenId": screen_id,
        "name": name,
        "htmlContent": html,
        "openInUi": open,
        "source": "disk",
        "registryRevision": mirror.revision
    }))
}

pub fn contracts_markdown() -> &'static str {
    r#"# TauDesign MCP contracts

- Target projects with explicit `projectId` (copy from project list, `list_projects`, or `create_project`) or open a project in the UI.
- Never guess the "most recently updated" project; do not open arbitrary unregistered disk paths.
- Frame HTML uses `data-nid` and Token class whitelist — do not introduce Tailwind utilities in frames.
- Device profile (`pc` / `mobile`) is immutable after create.
- Writes (when enabled): `create_project`, `upsert_screen` (controlled full HTML + nid inject + History), `set_text_by_nid`, `set_override`, `apply_token_patch`.
- `upsert_screen` is **not** whole-HTML regex replace: parse / nid inject / History commit only.
- Empty registry is valid (no projects yet); use `create_project` or open the UI once to register folder projects.
"#
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn resolve_requires_id_when_not_open_in_ui() {
        let err = resolve_project_id(None, false, Some("p1")).unwrap_err();
        assert_eq!(err.code(), "project_id_required");
        assert_eq!(
            resolve_project_id(None, true, Some("p1")).unwrap(),
            "p1"
        );
        assert_eq!(
            resolve_project_id(Some("explicit"), true, Some("p1")).unwrap(),
            "explicit"
        );
    }

    #[test]
    fn upsert_registry_merges_and_default_folder_nests() {
        let app_data = std::env::temp_dir().join(format!("td-reg-{}", std::process::id()));
        let _ = fs::remove_dir_all(&app_data);
        fs::create_dir_all(&app_data).unwrap();
        let folder = default_create_project_folder(&app_data, "Starfate", "proj_abc123xyz999");
        assert!(folder
            .to_string_lossy()
            .contains("taudesign/projects/Starfate-abc123xyz999.aidesign"));
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("project.json"), r#"{"id":"proj_abc123xyz999","name":"Starfate"}"#)
            .unwrap();
        let written: Value =
            serde_json::from_str(&fs::read_to_string(folder.join("project.json")).unwrap()).unwrap();
        assert_eq!(written["id"], "proj_abc123xyz999");
        upsert_registry_project(
            &app_data,
            RegistryProject {
                id: "proj_abc123xyz999".into(),
                name: "Starfate".into(),
                device_profile: Some("mobile".into()),
                frame_width: Some(390),
                folder_path: Some(folder.to_string_lossy().into_owned()),
                updated_at: Some(1),
                screen_count: Some(0),
            },
        )
        .unwrap();
        let mirror = load_registry(&app_data).unwrap();
        assert_eq!(mirror.projects.len(), 1);
        assert_eq!(mirror.projects[0].id, "proj_abc123xyz999");
        let _ = fs::remove_dir_all(&app_data);
    }

    #[test]
    fn overview_reads_disk_project() {
        let root = std::env::temp_dir().join(format!(
            "td-mcp-proj-{}",
            std::process::id()
        ));
        let app_data = std::env::temp_dir().join(format!(
            "td-mcp-app-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&app_data);
        fs::create_dir_all(root.join("screens")).unwrap();
        fs::create_dir_all(app_data.join("taudesign")).unwrap();

        let project_json = json!({
            "id": "proj_a",
            "name": "Demo",
            "settings": { "deviceProfile": "pc", "frameWidth": 1440, "colorMode": "light" },
            "designSystem": { "colors": { "primary": "#00f" } },
            "screenOrder": ["screen-1"],
            "screens": { "screen-1": { "id": "screen-1", "name": "Home" } }
        });
        fs::write(
            root.join("project.json"),
            serde_json::to_string(&project_json).unwrap(),
        )
        .unwrap();
        fs::write(
            root.join("screens/screen-1.html"),
            "<div data-nid=\"abcd1234\">Hi</div>",
        )
        .unwrap();

        let mirror = json!({
            "revision": 3,
            "projects": [{
                "id": "proj_a",
                "name": "Demo",
                "deviceProfile": "pc",
                "frameWidth": 1440,
                "folderPath": root.to_str().unwrap(),
                "updatedAt": 1,
                "screenCount": 1
            }]
        });
        let mut f = fs::File::create(app_data.join("taudesign").join(REGISTRY_FILE)).unwrap();
        f.write_all(serde_json::to_string(&mirror).unwrap().as_bytes())
            .unwrap();

        let overview =
            project_overview_payload(&app_data, "proj_a", false, None).unwrap();
        assert_eq!(overview["projectId"], "proj_a");
        assert_eq!(overview["source"], "disk");
        assert_eq!(overview["screens"][0]["id"], "screen-1");

        let screen = screen_payload(&app_data, "proj_a", "screen-1", false, None).unwrap();
        assert!(screen["htmlContent"]
            .as_str()
            .unwrap()
            .contains("data-nid"));

        let list = list_projects_payload(&app_data).unwrap();
        assert_eq!(list["revision"], 3);

        // Cold-start empty registry
        let empty_app = std::env::temp_dir().join(format!(
            "td-mcp-empty-reg-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&empty_app);
        ensure_registry_mirror(&empty_app).unwrap();
        let empty_list = list_projects_payload(&empty_app).unwrap();
        assert_eq!(empty_list["revision"], 0);
        assert_eq!(empty_list["projects"].as_array().unwrap().len(), 0);
        let _ = fs::remove_dir_all(&empty_app);

        write_whitelist_cache(
            &app_data,
            "proj_a",
            "pc",
            &["btn".into(), "card".into()],
        )
        .unwrap();
        let overview2 =
            project_overview_payload(&app_data, "proj_a", false, None).unwrap();
        assert_eq!(overview2["whitelistPartial"], false);
        assert_eq!(overview2["classWhitelist"][0], "btn");

        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&app_data);
    }

    #[test]
    fn extract_class_whitelist_from_css() {
        let css = "/* .ignored */\n.btn { color: red; }\n.card, .stack { display: flex; }\n@media (min-width: 1px) { .hidden { display: none; } }\n";
        let classes = extract_class_whitelist(css);
        assert!(classes.contains(&"btn".into()));
        assert!(classes.contains(&"card".into()));
        assert!(classes.contains(&"stack".into()));
        assert!(classes.contains(&"hidden".into()));
        assert!(!classes.iter().any(|c| c == "ignored"));
    }

    #[test]
    fn overview_whitelist_falls_back_to_base_css() {
        let root = std::env::temp_dir().join(format!("td-wl-fb-{}", std::process::id()));
        let app_data = std::env::temp_dir().join(format!("td-wl-app-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&app_data);
        fs::create_dir_all(app_data.join("taudesign")).unwrap();
        fs::create_dir_all(&root).unwrap();
        fs::write(
            root.join("project.json"),
            r#"{"id":"proj_wl","name":"WL","settings":{"deviceProfile":"pc"},"screens":{},"screenOrder":[]}"#,
        )
        .unwrap();
        fs::write(root.join("base.css"), ".btn-primary { color: blue; }\n.container-max { max-width: 100%; }\n")
            .unwrap();
        let mirror = json!({
            "revision": 1,
            "projects": [{
                "id": "proj_wl",
                "name": "WL",
                "deviceProfile": "pc",
                "folderPath": root.to_str().unwrap(),
                "screenCount": 0
            }]
        });
        fs::write(
            app_data.join("taudesign").join(REGISTRY_FILE),
            serde_json::to_string(&mirror).unwrap(),
        )
        .unwrap();
        let overview = project_overview_payload(&app_data, "proj_wl", false, None).unwrap();
        assert_eq!(overview["whitelistPartial"], false);
        let wl = overview["classWhitelist"].as_array().unwrap();
        assert!(wl.iter().any(|v| v.as_str() == Some("btn-primary")));
        assert!(wl.iter().any(|v| v.as_str() == Some("container-max")));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&app_data);
    }
}
