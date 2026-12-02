//! Minimal MCP JSON-RPC subset (initialize, tools/*, resources/*).

use crate::mcp::project_read::{
    contracts_markdown, list_projects_payload, project_overview_payload, resolve_project_id,
    screen_payload, ProjectReadError,
};
use crate::mcp::write_bridge::WriteBridge;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::AppHandle;

pub const PROTOCOL_VERSION: &str = "2025-03-26";
pub const SERVER_NAME: &str = "taudesign-mcp";

#[derive(Debug, Deserialize)]
pub struct JsonRpcRequest {
    #[allow(dead_code)]
    pub jsonrpc: Option<String>,
    pub method: String,
    #[serde(default)]
    pub params: Value,
    pub id: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<JsonRpcErrorObj>,
}

#[derive(Debug, Serialize)]
pub struct JsonRpcErrorObj {
    pub code: i32,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
}

#[derive(Clone)]
pub struct GatewayContext {
    pub enabled: bool,
    pub write_enabled: bool,
    pub open_in_ui: bool,
    pub ui_open_project_id: Option<String>,
    pub registry_revision: Option<u64>,
    pub app_data_dir: PathBuf,
}

impl GatewayContext {
    pub async fn dispatch(
        &self,
        req: JsonRpcRequest,
        write: Option<(&AppHandle, &WriteBridge)>,
    ) -> JsonRpcResponse {
        if !self.enabled {
            return error_response(
                req.id,
                -32000,
                "mcp_disabled",
                Some(json!({ "code": "mcp_disabled" })),
            );
        }

        let result = match req.method.as_str() {
            "initialize" => self.handle_initialize(),
            "notifications/initialized" | "initialized" => Ok(json!({ "ok": true })),
            "tools/list" => self.handle_tools_list(),
            "tools/call" => self.handle_tools_call(&req.params, write).await,
            "resources/list" => self.handle_resources_list(),
            "resources/read" => self.handle_resources_read(&req.params),
            "ping" => Ok(json!({ "ok": true })),
            other if other.starts_with("notifications/") => Ok(json!({ "ok": true })),
            other => Err(error_value(-32601, &format!("Method not found: {other}"))),
        };

        match result {
            Ok(value) => JsonRpcResponse {
                jsonrpc: "2.0",
                id: req.id,
                result: Some(value),
                error: None,
            },
            Err(err) => JsonRpcResponse {
                jsonrpc: "2.0",
                id: req.id,
                result: None,
                error: Some(err),
            },
        }
    }

    fn handle_initialize(&self) -> Result<Value, JsonRpcErrorObj> {
        Ok(json!({
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {
                "tools": {},
                "resources": {}
            },
            "serverInfo": {
                "name": SERVER_NAME,
                "version": env!("CARGO_PKG_VERSION")
            }
        }))
    }

    fn handle_tools_list(&self) -> Result<Value, JsonRpcErrorObj> {
        Ok(json!({
            "tools": [
                {
                    "name": "ping",
                    "description": "Health check; returns MCP gateway flags.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {},
                        "additionalProperties": false
                    }
                },
                {
                    "name": "list_projects",
                    "description": "List registered workspace projects from the registry mirror.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {},
                        "additionalProperties": false
                    }
                },
                {
                    "name": "get_project_overview",
                    "description": "Project metadata, screen list, tokens stub. Pass projectId or open a project in the UI.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "projectId": { "type": "string" }
                        },
                        "additionalProperties": false
                    }
                },
                {
                    "name": "get_screen",
                    "description": "Return one screen HTML (includes data-nid). Requires screenId; projectId optional when UI has that project open.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "projectId": { "type": "string" },
                            "screenId": { "type": "string" }
                        },
                        "required": ["screenId"],
                        "additionalProperties": false
                    }
                },
                {
                    "name": "set_text_by_nid",
                    "description": "Write direct text on a data-nid node (History + [mcp] label). Requires writeEnabled; Live when project is open in UI.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "projectId": { "type": "string" },
                            "screenId": { "type": "string" },
                            "nid": { "type": "string" },
                            "text": { "type": "string" }
                        },
                        "required": ["screenId", "nid", "text"],
                        "additionalProperties": false
                    }
                },
                {
                    "name": "set_override",
                    "description": "L4 style override for a data-nid (sanitize spacing; reject literal colors). History label [mcp].",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "projectId": { "type": "string" },
                            "screenId": { "type": "string" },
                            "nid": { "type": "string" },
                            "declarations": { "type": "object", "additionalProperties": { "type": "string" } },
                            "escaped": { "type": "boolean" }
                        },
                        "required": ["screenId", "nid", "declarations"],
                        "additionalProperties": false
                    }
                },
                {
                    "name": "apply_token_patch",
                    "description": "Deep-merge designSystem.tokens patch. deviceProfile is immutable (D8). History label [mcp].",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "projectId": { "type": "string" },
                            "patch": { "type": "object" }
                        },
                        "required": ["patch"],
                        "additionalProperties": false
                    }
                },
                {
                    "name": "create_project",
                    "description": "Create a new folder project (defaultTheme, empty screens). Requires writeEnabled. folderPath optional — defaults under the app Settings default project path. openInUi default false.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "name": { "type": "string" },
                            "deviceProfile": { "type": "string", "enum": ["pc", "mobile"] },
                            "folderPath": { "type": "string" },
                            "openInUi": { "type": "boolean" }
                        },
                        "required": ["name", "deviceProfile"],
                        "additionalProperties": false
                    }
                },
                {
                    "name": "upsert_screen",
                    "description": "Create or replace a screen with full HTML (nid inject + History [mcp]; soft tokenLint warnings). Not regex replace. Requires writeEnabled.",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "projectId": { "type": "string" },
                            "html": { "type": "string" },
                            "screenId": { "type": "string" },
                            "name": { "type": "string" }
                        },
                        "required": ["html"],
                        "additionalProperties": false
                    }
                }
            ]
        }))
    }

    async fn handle_tools_call(
        &self,
        params: &Value,
        write: Option<(&AppHandle, &WriteBridge)>,
    ) -> Result<Value, JsonRpcErrorObj> {
        let name = params
            .get("name")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "Missing tool name"))?;
        let args = params.get("arguments").cloned().unwrap_or(json!({}));

        match name {
            "ping" => {
                let payload = json!({
                    "enabled": self.enabled,
                    "writeEnabled": self.write_enabled,
                    "openInUi": self.open_in_ui,
                    "uiOpenProjectId": self.ui_open_project_id,
                    "registryRevision": self.registry_revision
                });
                Ok(tool_text_result(payload, false))
            }
            "list_projects" => match list_projects_payload(&self.app_data_dir) {
                Ok(payload) => Ok(tool_text_result(payload, false)),
                Err(e) => Ok(tool_text_result(read_err_json(&e), true)),
            },
            "get_project_overview" => {
                let explicit = args.get("projectId").and_then(|v| v.as_str());
                match resolve_project_id(
                    explicit,
                    self.open_in_ui,
                    self.ui_open_project_id.as_deref(),
                ) {
                    Ok(id) => match project_overview_payload(
                        &self.app_data_dir,
                        &id,
                        self.open_in_ui,
                        self.ui_open_project_id.as_deref(),
                    ) {
                        Ok(payload) => Ok(tool_text_result(payload, false)),
                        Err(e) => Ok(tool_text_result(read_err_json(&e), true)),
                    },
                    Err(e) => Ok(tool_text_result(read_err_json(&e), true)),
                }
            }
            "get_screen" => {
                let screen_id = args
                    .get("screenId")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| error_value(-32602, "screenId required"))?;
                let explicit = args.get("projectId").and_then(|v| v.as_str());
                match resolve_project_id(
                    explicit,
                    self.open_in_ui,
                    self.ui_open_project_id.as_deref(),
                ) {
                    Ok(id) => match screen_payload(
                        &self.app_data_dir,
                        &id,
                        screen_id,
                        self.open_in_ui,
                        self.ui_open_project_id.as_deref(),
                    ) {
                        Ok(payload) => Ok(tool_text_result(payload, false)),
                        Err(e) => Ok(tool_text_result(read_err_json(&e), true)),
                    },
                    Err(e) => Ok(tool_text_result(read_err_json(&e), true)),
                }
            }
            "set_text_by_nid" => self.handle_set_text_by_nid(&args, write).await,
            "set_override" => self.handle_set_override(&args, write).await,
            "apply_token_patch" => self.handle_apply_token_patch(&args, write).await,
            "create_project" => self.handle_create_project(&args, write).await,
            "upsert_screen" => self.handle_upsert_screen(&args, write).await,
            _ => Err(error_value(-32602, &format!("Unknown tool: {name}"))),
        }
    }

    fn write_disabled_result(&self) -> Result<Value, JsonRpcErrorObj> {
        Ok(tool_text_result(
            json!({
                "error": "write_disabled",
                "detail": "Enable MCP write in TauDesign settings",
                "hint": "Settings → MCP → allow writes"
            }),
            true,
        ))
    }

    async fn route_write(
        &self,
        project_id: &str,
        write: Option<(&AppHandle, &WriteBridge)>,
        live_payload: Value,
        headless_payload: impl FnOnce(&str) -> Value,
    ) -> Result<Value, JsonRpcErrorObj> {
        let live_open = self.open_in_ui
            && self.ui_open_project_id.as_deref() == Some(project_id);

        if live_open {
            let Some((app, bridge)) = write else {
                return Ok(tool_text_result(
                    json!({ "error": "internal", "detail": "write bridge unavailable" }),
                    true,
                ));
            };
            return match bridge.request_live_write(app, live_payload).await {
                Ok(payload) => {
                    let is_error = payload.get("error").and_then(|v| v.as_str()).is_some();
                    Ok(tool_text_result(payload, is_error))
                }
                Err(err) => Ok(tool_text_result(err, true)),
            };
        }

        let mirror = match crate::mcp::project_read::load_registry(&self.app_data_dir) {
            Ok(m) => m,
            Err(e) => return Ok(tool_text_result(read_err_json(&e), true)),
        };
        let meta = match crate::mcp::project_read::find_registry_project(&mirror, project_id) {
            Ok(m) => m,
            Err(e) => return Ok(tool_text_result(read_err_json(&e), true)),
        };
        let folder = match meta
            .folder_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(path) => path.to_string(),
            None => {
                return Ok(tool_text_result(
                    json!({
                        "error": "migrate_required",
                        "detail": "project has no folderPath; migrate before disk write",
                        "projectId": project_id,
                        "hint": "Open the project once and migrate to a folder"
                    }),
                    true,
                ));
            }
        };

        let Some((app, bridge)) = write else {
            return Ok(tool_text_result(
                json!({ "error": "internal", "detail": "write bridge unavailable" }),
                true,
            ));
        };

        match bridge
            .request_headless_write(app, project_id, headless_payload(&folder))
            .await
        {
            Ok(payload) => {
                let is_error = payload.get("error").and_then(|v| v.as_str()).is_some();
                Ok(tool_text_result(payload, is_error))
            }
            Err(err) => Ok(tool_text_result(err, true)),
        }
    }

    async fn handle_set_text_by_nid(
        &self,
        args: &Value,
        write: Option<(&AppHandle, &WriteBridge)>,
    ) -> Result<Value, JsonRpcErrorObj> {
        if !self.write_enabled {
            return self.write_disabled_result();
        }

        let screen_id = args
            .get("screenId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "screenId required"))?;
        let nid = args
            .get("nid")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "nid required"))?;
        let text = args
            .get("text")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "text required"))?;
        let explicit = args.get("projectId").and_then(|v| v.as_str());

        let project_id = match resolve_project_id(
            explicit,
            self.open_in_ui,
            self.ui_open_project_id.as_deref(),
        ) {
            Ok(id) => id,
            Err(e) => return Ok(tool_text_result(read_err_json(&e), true)),
        };

        self.route_write(
            &project_id,
            write,
            json!({
                "op": "set_text_by_nid",
                "projectId": project_id,
                "screenId": screen_id,
                "nid": nid,
                "text": text
            }),
            |folder| {
                json!({
                    "op": "set_text_by_nid",
                    "projectId": project_id,
                    "folderPath": folder,
                    "screenId": screen_id,
                    "nid": nid,
                    "text": text
                })
            },
        )
        .await
    }

    async fn handle_set_override(
        &self,
        args: &Value,
        write: Option<(&AppHandle, &WriteBridge)>,
    ) -> Result<Value, JsonRpcErrorObj> {
        if !self.write_enabled {
            return self.write_disabled_result();
        }
        let screen_id = args
            .get("screenId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "screenId required"))?;
        let nid = args
            .get("nid")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "nid required"))?;
        let declarations = args
            .get("declarations")
            .cloned()
            .ok_or_else(|| error_value(-32602, "declarations required"))?;
        if !declarations.is_object() {
            return Err(error_value(-32602, "declarations must be an object"));
        }
        let escaped = args.get("escaped").and_then(|v| v.as_bool());
        let explicit = args.get("projectId").and_then(|v| v.as_str());
        let project_id = match resolve_project_id(
            explicit,
            self.open_in_ui,
            self.ui_open_project_id.as_deref(),
        ) {
            Ok(id) => id,
            Err(e) => return Ok(tool_text_result(read_err_json(&e), true)),
        };

        let mut live = json!({
            "op": "set_override",
            "projectId": project_id,
            "screenId": screen_id,
            "nid": nid,
            "declarations": declarations
        });
        if let Some(e) = escaped {
            live.as_object_mut()
                .unwrap()
                .insert("escaped".into(), json!(e));
        }
        let live_for_headless = live.clone();

        self.route_write(&project_id, write, live, move |folder| {
            let mut p = live_for_headless;
            p.as_object_mut()
                .unwrap()
                .insert("folderPath".into(), json!(folder));
            p
        })
        .await
    }

    async fn handle_apply_token_patch(
        &self,
        args: &Value,
        write: Option<(&AppHandle, &WriteBridge)>,
    ) -> Result<Value, JsonRpcErrorObj> {
        if !self.write_enabled {
            return self.write_disabled_result();
        }
        let patch = args
            .get("patch")
            .cloned()
            .ok_or_else(|| error_value(-32602, "patch required"))?;
        if !patch.is_object() {
            return Err(error_value(-32602, "patch must be an object"));
        }
        let explicit = args.get("projectId").and_then(|v| v.as_str());
        let project_id = match resolve_project_id(
            explicit,
            self.open_in_ui,
            self.ui_open_project_id.as_deref(),
        ) {
            Ok(id) => id,
            Err(e) => return Ok(tool_text_result(read_err_json(&e), true)),
        };

        let live = json!({
            "op": "apply_token_patch",
            "projectId": project_id,
            "patch": patch
        });
        let headless_base = live.clone();

        self.route_write(&project_id, write, live, move |folder| {
            let mut p = headless_base;
            p.as_object_mut()
                .unwrap()
                .insert("folderPath".into(), json!(folder));
            p
        })
        .await
    }

    async fn handle_create_project(
        &self,
        args: &Value,
        write: Option<(&AppHandle, &WriteBridge)>,
    ) -> Result<Value, JsonRpcErrorObj> {
        if !self.write_enabled {
            return self.write_disabled_result();
        }
        let name = args
            .get("name")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| error_value(-32602, "name required"))?;
        let device_profile = args
            .get("deviceProfile")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "deviceProfile required"))?;
        if device_profile != "pc" && device_profile != "mobile" {
            return Err(error_value(-32602, "deviceProfile must be pc or mobile"));
        }
        let open_in_ui = args
            .get("openInUi")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);

        let Some((app, bridge)) = write else {
            return Ok(tool_text_result(
                json!({ "error": "internal", "detail": "write bridge unavailable" }),
                true,
            ));
        };

        // Pre-assign identity + folder so a FE bridge_timeout can still recover
        // when the WebView finished writing project.json but never completed the oneshot.
        let project_id = crate::mcp::project_read::new_project_id();
        let folder_path = args
            .get("folderPath")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                crate::mcp::project_read::default_create_project_folder(
                    &self.app_data_dir,
                    name,
                    &project_id,
                )
                .to_string_lossy()
                .into_owned()
            });

        if let Err(e) = crate::project_fs::project_prepare_root(folder_path.clone()) {
            return Ok(tool_text_result(
                json!({ "error": "internal", "detail": e }),
                true,
            ));
        }

        let payload = json!({
            "op": "create_project",
            "name": name,
            "deviceProfile": device_profile,
            "folderPath": folder_path,
            "projectId": project_id,
            "appDataDir": self.app_data_dir.to_string_lossy(),
            "openInUi": open_in_ui
        });

        let frame_width = if device_profile == "mobile" { 390 } else { 1440 };
        let register = |id: &str, nm: &str, folder: &str, profile: &str| {
            let _ = crate::mcp::project_read::upsert_registry_project(
                &self.app_data_dir,
                crate::mcp::project_read::RegistryProject {
                    id: id.to_string(),
                    name: nm.to_string(),
                    device_profile: Some(profile.to_string()),
                    frame_width: Some(frame_width),
                    folder_path: Some(folder.to_string()),
                    updated_at: Some(
                        std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| d.as_millis() as u64)
                            .unwrap_or(0),
                    ),
                    screen_count: Some(0),
                },
            );
        };

        match bridge.request_create_project(app, payload).await {
            Ok(result) => {
                let is_error = result.get("ok").and_then(|v| v.as_bool()) == Some(false)
                    || (result.get("error").and_then(|v| v.as_str()).is_some()
                        && result.get("ok").and_then(|v| v.as_bool()) != Some(true));
                if !is_error {
                    let id = result
                        .get("projectId")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&project_id);
                    let nm = result
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or(name);
                    let folder = result
                        .get("folderPath")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&folder_path);
                    let profile = result
                        .get("deviceProfile")
                        .and_then(|v| v.as_str())
                        .unwrap_or(device_profile);
                    register(id, nm, folder, profile);
                }
                Ok(tool_text_result(result, is_error))
            }
            Err(err) => {
                let timed_out = err.get("error").and_then(|v| v.as_str()) == Some("bridge_timeout");
                let folder = std::path::Path::new(&folder_path);
                if timed_out
                    && crate::mcp::project_read::folder_has_project_json(
                        folder,
                        Some(&project_id),
                    )
                {
                    register(&project_id, name, &folder_path, device_profile);
                    return Ok(tool_text_result(
                        json!({
                            "ok": true,
                            "projectId": project_id,
                            "name": name,
                            "deviceProfile": device_profile,
                            "folderPath": folder_path,
                            "openInUi": false,
                            "recoveredAfterTimeout": true,
                            "label": format!("[mcp] 新建工程: {name}"),
                        }),
                        false,
                    ));
                }
                Ok(tool_text_result(err, true))
            }
        }
    }

    async fn handle_upsert_screen(
        &self,
        args: &Value,
        write: Option<(&AppHandle, &WriteBridge)>,
    ) -> Result<Value, JsonRpcErrorObj> {
        if !self.write_enabled {
            return self.write_disabled_result();
        }
        let html = args
            .get("html")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "html required"))?;
        let screen_id = args.get("screenId").and_then(|v| v.as_str());
        let name = args.get("name").and_then(|v| v.as_str());
        let explicit = args.get("projectId").and_then(|v| v.as_str());
        let project_id = match resolve_project_id(
            explicit,
            self.open_in_ui,
            self.ui_open_project_id.as_deref(),
        ) {
            Ok(id) => id,
            Err(e) => return Ok(tool_text_result(read_err_json(&e), true)),
        };

        self.route_write(
            &project_id,
            write,
            json!({
                "op": "upsert_screen",
                "projectId": project_id,
                "html": html,
                "screenId": screen_id,
                "name": name
            }),
            |folder| {
                json!({
                    "op": "upsert_screen",
                    "projectId": project_id,
                    "folderPath": folder,
                    "html": html,
                    "screenId": screen_id,
                    "name": name
                })
            },
        )
        .await
    }

    fn handle_resources_list(&self) -> Result<Value, JsonRpcErrorObj> {
        Ok(json!({
            "resources": [
                {
                    "uri": "taudesign://projects",
                    "name": "Workspace projects",
                    "mimeType": "application/json"
                },
                {
                    "uri": "taudesign://active",
                    "name": "UI-open project shortcut",
                    "mimeType": "application/json"
                },
                {
                    "uri": "taudesign://contracts",
                    "name": "TauDesign MCP contracts",
                    "mimeType": "text/markdown"
                }
            ]
        }))
    }

    fn handle_resources_read(&self, params: &Value) -> Result<Value, JsonRpcErrorObj> {
        let uri = params
            .get("uri")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "uri required"))?;

        if uri == "taudesign://contracts" {
            return Ok(json!({
                "contents": [{
                    "uri": uri,
                    "mimeType": "text/markdown",
                    "text": contracts_markdown()
                }]
            }));
        }

        if uri == "taudesign://projects" {
            return match list_projects_payload(&self.app_data_dir) {
                Ok(payload) => Ok(json!({
                    "contents": [{
                        "uri": uri,
                        "mimeType": "application/json",
                        "text": serde_json::to_string(&payload).unwrap_or_else(|_| "{}".into())
                    }]
                })),
                Err(e) => Err(map_read_err(&e)),
            };
        }

        if uri == "taudesign://active" {
            let body = if self.open_in_ui {
                if let Some(id) = &self.ui_open_project_id {
                    match project_overview_payload(
                        &self.app_data_dir,
                        id,
                        true,
                        Some(id.as_str()),
                    ) {
                        Ok(p) => p,
                        Err(e) => read_err_json(&e),
                    }
                } else {
                    json!({ "activeProjectId": null })
                }
            } else {
                json!({ "activeProjectId": null })
            };
            return Ok(json!({
                "contents": [{
                    "uri": uri,
                    "mimeType": "application/json",
                    "text": serde_json::to_string(&body).unwrap_or_else(|_| "{}".into())
                }]
            }));
        }

        // taudeign://project/{id}[/screens[/{screenId}]|/tokens]
        if let Some(rest) = uri.strip_prefix("taudesign://project/") {
            let parts: Vec<&str> = rest.split('/').filter(|s| !s.is_empty()).collect();
            if parts.is_empty() {
                return Err(error_value(-32602, "invalid project uri"));
            }
            let project_id = parts[0];
            if parts.len() == 1 {
                return self.resource_json(uri, || {
                    project_overview_payload(
                        &self.app_data_dir,
                        project_id,
                        self.open_in_ui,
                        self.ui_open_project_id.as_deref(),
                    )
                });
            }
            if parts.len() == 2 && parts[1] == "screens" {
                return self.resource_json(uri, || {
                    project_overview_payload(
                        &self.app_data_dir,
                        project_id,
                        self.open_in_ui,
                        self.ui_open_project_id.as_deref(),
                    )
                    .map(|overview| {
                        json!({
                            "projectId": project_id,
                            "screens": overview.get("screens").cloned().unwrap_or(json!([])),
                            "screenOrder": overview.get("screenOrder").cloned().unwrap_or(json!([])),
                            "source": overview.get("source"),
                            "registryRevision": overview.get("registryRevision")
                        })
                    })
                });
            }
            if parts.len() == 2 && parts[1] == "tokens" {
                return self.resource_json(uri, || {
                    project_overview_payload(
                        &self.app_data_dir,
                        project_id,
                        self.open_in_ui,
                        self.ui_open_project_id.as_deref(),
                    )
                    .map(|overview| {
                        json!({
                            "projectId": project_id,
                            "designSystem": overview.get("designSystem").cloned().unwrap_or(json!({})),
                            "classWhitelist": overview.get("classWhitelist").cloned().unwrap_or(json!([])),
                            "whitelistPartial": overview.get("whitelistPartial").cloned().unwrap_or(json!(true)),
                            "deviceProfile": overview.get("deviceProfile"),
                            "source": overview.get("source"),
                            "registryRevision": overview.get("registryRevision")
                        })
                    })
                });
            }
            if parts.len() == 2 && parts[1] == "selection" {
                let open = self.open_in_ui
                    && self.ui_open_project_id.as_deref() == Some(project_id);
                let selection = if open {
                    project_overview_payload(
                        &self.app_data_dir,
                        project_id,
                        true,
                        Some(project_id),
                    )
                    .ok()
                    .and_then(|o| o.get("selection").cloned())
                    .unwrap_or(json!({ "activeScreenId": null, "selectedNid": null }))
                } else {
                    Value::Null
                };
                return Ok(json!({
                    "contents": [{
                        "uri": uri,
                        "mimeType": "application/json",
                        "text": serde_json::to_string(&json!({
                            "projectId": project_id,
                            "openInUi": open,
                            "selection": selection
                        })).unwrap_or_else(|_| "{}".into())
                    }]
                }));
            }
            if parts.len() >= 3 && parts[1] == "screens" {
                let screen_id = parts[2];
                return self.resource_json(uri, || {
                    screen_payload(
                        &self.app_data_dir,
                        project_id,
                        screen_id,
                        self.open_in_ui,
                        self.ui_open_project_id.as_deref(),
                    )
                });
            }
        }

        Err(error_value(-32602, &format!("Unknown resource uri: {uri}")))
    }

    fn resource_json<F>(&self, uri: &str, load: F) -> Result<Value, JsonRpcErrorObj>
    where
        F: FnOnce() -> Result<Value, ProjectReadError>,
    {
        match load() {
            Ok(p) => Ok(json!({
                "contents": [{
                    "uri": uri,
                    "mimeType": "application/json",
                    "text": serde_json::to_string(&p).unwrap_or_else(|_| "{}".into())
                }]
            })),
            Err(e) => Err(map_read_err(&e)),
        }
    }
}

fn tool_text_result(value: Value, is_error: bool) -> Value {
    json!({
        "content": [
            {
                "type": "text",
                "text": serde_json::to_string(&value).unwrap_or_else(|_| "{}".into())
            }
        ],
        "isError": is_error
    })
}

fn read_err_json(err: &ProjectReadError) -> Value {
    json!({
        "error": err.code(),
        "detail": err.message(),
        "hint": match err {
            ProjectReadError::ProjectIdRequired => Some("Call list_projects, create_project, or copy project ID from the project list"),
            ProjectReadError::RegistryStale(_) => Some("Keep TauDesign running; empty registry is seeded on gateway start — retry list_projects or call create_project"),
            _ => None
        }
    })
}

fn map_read_err(err: &ProjectReadError) -> JsonRpcErrorObj {
    JsonRpcErrorObj {
        code: -32000,
        message: err.code().to_string(),
        data: Some(read_err_json(err)),
    }
}

fn error_value(code: i32, message: &str) -> JsonRpcErrorObj {
    JsonRpcErrorObj {
        code,
        message: message.to_string(),
        data: None,
    }
}

fn error_response(
    id: Option<Value>,
    code: i32,
    message: &str,
    data: Option<Value>,
) -> JsonRpcResponse {
    JsonRpcResponse {
        jsonrpc: "2.0",
        id,
        result: None,
        error: Some(JsonRpcErrorObj {
            code,
            message: message.to_string(),
            data,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn ctx(app_data: PathBuf) -> GatewayContext {
        GatewayContext {
            enabled: true,
            write_enabled: false,
            open_in_ui: false,
            ui_open_project_id: None,
            registry_revision: Some(1),
            app_data_dir: app_data,
        }
    }

    #[test]
    fn tools_list_includes_p0_reads() {
        let g = ctx(PathBuf::from("/tmp"));
        let result = g.handle_tools_list().unwrap();
        let names: Vec<&str> = result["tools"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|t| t.get("name").and_then(|n| n.as_str()))
            .collect();
        assert!(names.contains(&"ping"));
        assert!(names.contains(&"list_projects"));
        assert!(names.contains(&"get_project_overview"));
        assert!(names.contains(&"get_screen"));
        assert!(names.contains(&"create_project"));
        assert!(names.contains(&"upsert_screen"));
    }

    #[tokio::test]
    async fn create_project_write_disabled() {
        let g = ctx(PathBuf::from("/tmp"));
        let params = json!({
            "name": "create_project",
            "arguments": { "name": "Demo", "deviceProfile": "pc" }
        });
        let result = g.handle_tools_call(&params, None).await.unwrap();
        assert_eq!(result["isError"], true);
        let text = result["content"][0]["text"].as_str().unwrap();
        assert!(text.contains("write_disabled"));
    }

    #[tokio::test]
    async fn upsert_screen_write_disabled() {
        let g = ctx(PathBuf::from("/tmp"));
        let params = json!({
            "name": "upsert_screen",
            "arguments": { "projectId": "p1", "html": "<div class=\"p-4\">Hi</div>" }
        });
        let result = g.handle_tools_call(&params, None).await.unwrap();
        assert_eq!(result["isError"], true);
        let text = result["content"][0]["text"].as_str().unwrap();
        assert!(text.contains("write_disabled"));
    }

    #[tokio::test]
    async fn overview_without_id_is_tool_error() {
        let g = ctx(PathBuf::from("/tmp/nonexistent-mcp-data"));
        let params = json!({
            "name": "get_project_overview",
            "arguments": {}
        });
        let result = g.handle_tools_call(&params, None).await.unwrap();
        assert_eq!(result["isError"], true);
        let text = result["content"][0]["text"].as_str().unwrap();
        assert!(text.contains("project_id_required"));
    }

    #[tokio::test]
    async fn set_text_write_disabled() {
        let g = ctx(PathBuf::from("/tmp"));
        let params = json!({
            "name": "set_text_by_nid",
            "arguments": { "screenId": "s1", "nid": "abcd1234", "text": "Hi", "projectId": "p1" }
        });
        let result = g.handle_tools_call(&params, None).await.unwrap();
        assert_eq!(result["isError"], true);
        let text = result["content"][0]["text"].as_str().unwrap();
        assert!(text.contains("write_disabled"));
    }

    #[tokio::test]
    async fn set_text_migrate_required_without_folder() {
        use std::io::Write;
        let app_data = std::env::temp_dir().join(format!("td-mcp-mig-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&app_data);
        std::fs::create_dir_all(app_data.join("taudesign")).unwrap();
        let mirror = json!({
            "revision": 1,
            "projects": [{
                "id": "legacy_p",
                "name": "Legacy",
                "deviceProfile": "pc",
                "frameWidth": 1440
            }]
        });
        let mut f = std::fs::File::create(
            app_data
                .join("taudesign")
                .join(crate::mcp::project_read::REGISTRY_FILE),
        )
        .unwrap();
        f.write_all(serde_json::to_string(&mirror).unwrap().as_bytes())
            .unwrap();

        let mut g = ctx(app_data.clone());
        g.write_enabled = true;
        let params = json!({
            "name": "set_text_by_nid",
            "arguments": {
                "projectId": "legacy_p",
                "screenId": "s1",
                "nid": "abcd1234",
                "text": "Hi"
            }
        });
        let result = g.handle_tools_call(&params, None).await.unwrap();
        assert_eq!(result["isError"], true);
        let text = result["content"][0]["text"].as_str().unwrap();
        assert!(text.contains("migrate_required"));
        let _ = std::fs::remove_dir_all(&app_data);
    }

    #[tokio::test]
    async fn disabled_gateway_returns_mcp_disabled() {
        let mut g = ctx(PathBuf::from("/tmp"));
        g.enabled = false;
        let resp = g
            .dispatch(
                JsonRpcRequest {
                    jsonrpc: Some("2.0".into()),
                    method: "tools/list".into(),
                    params: json!({}),
                    id: Some(json!(1)),
                },
                None,
            )
            .await;
        assert!(resp.error.is_some());
        assert_eq!(resp.error.unwrap().message, "mcp_disabled");
    }

    #[test]
    fn tools_list_includes_write_tools() {
        let g = ctx(PathBuf::from("/tmp"));
        let result = g.handle_tools_list().unwrap();
        let names: Vec<&str> = result["tools"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|t| t.get("name").and_then(|n| n.as_str()))
            .collect();
        assert!(names.contains(&"set_text_by_nid"));
        assert!(names.contains(&"set_override"));
        assert!(names.contains(&"apply_token_patch"));
    }
}
