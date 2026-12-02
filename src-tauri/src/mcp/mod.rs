//! Agent MCP Bridge (D36) — localhost MCP gateway for Code Agents.

mod auth;
mod discovery;
mod gateway;
mod live_snapshot;
mod project_read;
mod protocol;
mod write_bridge;

use discovery::{now_iso8601, DiscoveryFile, DISCOVERY_VERSION};
use gateway::{bind_loopback_port, build_router, GatewayAppState};
use protocol::GatewayContext;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tokio::sync::{oneshot, RwLock};
use write_bridge::WriteBridge;

/// Shared MCP gateway state (Tauri-managed).
pub struct McpManager {
    app: AppHandle,
    token: Arc<RwLock<String>>,
    ctx: Arc<RwLock<GatewayContext>>,
    write_bridge: WriteBridge,
    port: Arc<RwLock<Option<u16>>>,
    shutdown_tx: Arc<RwLock<Option<oneshot::Sender<()>>>>,
    handle_line: Arc<RwLock<Option<tauri::async_runtime::JoinHandle<()>>>>,
}

impl McpManager {
    pub fn new(app: AppHandle) -> Self {
        let app_data_dir = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| PathBuf::from("."));
        Self {
            app,
            token: Arc::new(RwLock::new(generate_token_hex())),
            ctx: Arc::new(RwLock::new(GatewayContext {
                enabled: true,
                write_enabled: false,
                open_in_ui: false,
                ui_open_project_id: None,
                registry_revision: None,
                app_data_dir,
            })),
            write_bridge: WriteBridge::new(),
            port: Arc::new(RwLock::new(None)),
            shutdown_tx: Arc::new(RwLock::new(None)),
            handle_line: Arc::new(RwLock::new(None)),
        }
    }

    fn app_data_dir(&self) -> Result<PathBuf, String> {
        self.app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())
    }

    pub async fn start_gateway(&self) -> Result<(), String> {
        self.stop_gateway().await;

        let enabled = self.ctx.read().await.enabled;
        if !enabled {
            self.write_discovery(None).await?;
            return Ok(());
        }

        let (port, listener) = bind_loopback_port().await?;
        let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();

        let app_state = GatewayAppState {
            token: Arc::clone(&self.token),
            ctx: Arc::clone(&self.ctx),
            sessions: Arc::new(RwLock::new(std::collections::HashSet::new())),
            app: Some(self.app.clone()),
            write_bridge: self.write_bridge.clone(),
        };
        let router = build_router(app_state);

        let handle = tauri::async_runtime::spawn(async move {
            let service = router.into_make_service_with_connect_info::<std::net::SocketAddr>();
            let server = axum::serve(listener, service).with_graceful_shutdown(async {
                let _ = shutdown_rx.await;
            });
            if let Err(e) = server.await {
                log::error!("MCP gateway server error: {e}");
            }
        });

        *self.port.write().await = Some(port);
        *self.shutdown_tx.write().await = Some(shutdown_tx);
        *self.handle_line.write().await = Some(handle);
        self.write_discovery(Some(port)).await?;
        log::info!("MCP gateway listening on 127.0.0.1:{port}");
        Ok(())
    }

    pub async fn stop_gateway(&self) {
        if let Some(tx) = self.shutdown_tx.write().await.take() {
            let _ = tx.send(());
        }
        if let Some(handle) = self.handle_line.write().await.take() {
            let _ = handle.await;
        }
        *self.port.write().await = None;
    }

    async fn write_discovery(&self, port: Option<u16>) -> Result<(), String> {
        let app_data = self.app_data_dir()?;
        let ctx = self.ctx.read().await;
        let token = self.token.read().await.clone();
        let enabled = ctx.enabled;
        let active = if ctx.open_in_ui {
            ctx.ui_open_project_id.clone()
        } else {
            None
        };

        let file = DiscoveryFile {
            version: DISCOVERY_VERSION,
            pid: std::process::id(),
            port: port.unwrap_or(0),
            base_url: port
                .map(|p| format!("http://127.0.0.1:{p}"))
                .unwrap_or_default(),
            token: token.clone(),
            enabled,
            write_enabled: ctx.write_enabled,
            open_in_ui: ctx.open_in_ui,
            ui_open_project_id: ctx.ui_open_project_id.clone(),
            active_project_id: active,
            updated_at: now_iso8601(),
        };
        file.write_atomic(&app_data)
    }

    pub async fn rotate_token(&self) -> Result<(), String> {
        let new_tok = generate_token_hex();
        *self.token.write().await = new_tok;
        let port = *self.port.read().await;
        self.write_discovery(port).await
    }

    pub async fn status_snapshot(&self) -> McpStatusDto {
        let ctx = self.ctx.read().await;
        let port = *self.port.read().await;
        let token = self.token.read().await.clone();
        McpStatusDto {
            enabled: ctx.enabled,
            write_enabled: ctx.write_enabled,
            port,
            base_url: port.map(|p| format!("http://127.0.0.1:{p}")),
            token_preview: token_preview(&token),
            open_in_ui: ctx.open_in_ui,
            ui_open_project_id: ctx.ui_open_project_id.clone(),
            registry_revision: ctx.registry_revision,
        }
    }

    pub async fn client_configs(&self) -> McpClientConfigsDto {
        let status = self.status_snapshot().await;
        let full = self.token.read().await.clone();
        let url = status
            .base_url
            .clone()
            .unwrap_or_else(|| "http://127.0.0.1:41737".into());
        let token = full;
        McpClientConfigsDto {
            cursor: cursor_config_snippet(&url, &token),
            claude_code: claude_config_snippet(&url, &token),
            codex: codex_config_snippet(&url, &token),
        }
    }
}

fn generate_token_hex() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn token_preview(token: &str) -> Option<String> {
    if token.len() <= 8 {
        return Some(token.to_string());
    }
    Some(format!("{}…", &token[..8]))
}

fn cursor_config_snippet(url: &str, token: &str) -> String {
    format!(
        r#"{{
  "mcpServers": {{
    "taudesign": {{
      "url": "{url}/mcp",
      "headers": {{
        "Authorization": "Bearer {token}"
      }}
    }}
  }}
}}"#
    )
}

fn claude_config_snippet(url: &str, token: &str) -> String {
    format!(
        r#"{{
  "mcpServers": {{
    "taudesign": {{
      "type": "http",
      "url": "{url}/mcp",
      "headers": {{
        "Authorization": "Bearer {token}"
      }}
    }}
  }}
}}"#
    )
}

fn codex_config_snippet(url: &str, token: &str) -> String {
    format!(
        "# TauDesign MCP (HTTP)\nurl: {url}/mcp\nAuthorization: Bearer {token}\n"
    )
}

// --- DTOs (align with src/services/agentMcp/types.ts) ---

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStatusDto {
    pub enabled: bool,
    pub write_enabled: bool,
    pub port: Option<u16>,
    pub base_url: Option<String>,
    pub token_preview: Option<String>,
    pub open_in_ui: bool,
    pub ui_open_project_id: Option<String>,
    pub registry_revision: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpClientConfigsDto {
    pub cursor: String,
    pub claude_code: String,
    pub codex: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpUiContextInput {
    pub open_in_ui: bool,
    pub ui_open_project_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpPublishRegistryInput {
    pub revision: u64,
    #[serde(default)]
    pub projects: Vec<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpLiveSnapshotInput {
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
    pub settings: serde_json::Value,
    #[serde(default)]
    pub design_system: serde_json::Value,
    #[serde(default)]
    pub screen_order: serde_json::Value,
    #[serde(default)]
    pub screens: serde_json::Value,
    #[serde(default)]
    pub overrides: serde_json::Value,
    #[serde(default)]
    pub selection: serde_json::Value,
    #[serde(default)]
    pub class_whitelist: Vec<String>,
    #[serde(default)]
    pub whitelist_partial: bool,
}

/// Wire gateway from `setup`; default enabled (BR-10).
pub fn spawn_default(app: &AppHandle) -> Result<(), String> {
    let mgr = app.state::<McpManager>().inner().clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = mgr.start_gateway().await {
            log::error!("MCP gateway failed to start: {e}");
        }
    });
    Ok(())
}

// --- Tauri commands ---

#[tauri::command]
pub async fn mcp_status(mcp: State<'_, McpManager>) -> Result<McpStatusDto, String> {
    Ok(mcp.status_snapshot().await)
}

#[tauri::command]
pub async fn mcp_set_enabled(
    enabled: bool,
    mcp: State<'_, McpManager>,
) -> Result<McpStatusDto, String> {
    mcp.ctx.write().await.enabled = enabled;
    if enabled {
        mcp.start_gateway().await?;
    } else {
        mcp.stop_gateway().await;
        mcp.write_discovery(None).await?;
    }
    Ok(mcp.status_snapshot().await)
}

#[tauri::command]
pub async fn mcp_set_write_enabled(
    write_enabled: bool,
    mcp: State<'_, McpManager>,
) -> Result<McpStatusDto, String> {
    mcp.ctx.write().await.write_enabled = write_enabled;
    let port = *mcp.port.read().await;
    mcp.write_discovery(port).await?;
    Ok(mcp.status_snapshot().await)
}

#[tauri::command]
pub async fn mcp_rotate_token(mcp: State<'_, McpManager>) -> Result<McpStatusDto, String> {
    mcp.rotate_token().await?;
    Ok(mcp.status_snapshot().await)
}

#[tauri::command]
pub async fn mcp_get_client_config(
    mcp: State<'_, McpManager>,
) -> Result<McpClientConfigsDto, String> {
    Ok(mcp.client_configs().await)
}

#[tauri::command]
pub async fn mcp_publish_registry(
    input: McpPublishRegistryInput,
    mcp: State<'_, McpManager>,
) -> Result<(), String> {
    mcp.ctx.write().await.registry_revision = Some(input.revision);
    // A1: persist projects to project-registry.json
    let app_data = mcp.app_data_dir()?;
    let dir = discovery::DiscoveryFile::taudesign_dir(&app_data);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("project-registry.json");
    let mirror = serde_json::json!({
        "revision": input.revision,
        "projects": input.projects
    });
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(&mirror).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpPublishWhitelistInput {
    pub project_id: String,
    pub device_profile: String,
    pub class_whitelist: Vec<String>,
}

#[tauri::command]
pub async fn mcp_publish_whitelist(
    input: McpPublishWhitelistInput,
    mcp: State<'_, McpManager>,
) -> Result<(), String> {
    let app_data = mcp.app_data_dir()?;
    project_read::write_whitelist_cache(
        &app_data,
        &input.project_id,
        &input.device_profile,
        &input.class_whitelist,
    )
    .map_err(|e| e.message())
}

#[tauri::command]
pub async fn mcp_set_ui_context(
    context: McpUiContextInput,
    mcp: State<'_, McpManager>,
) -> Result<McpStatusDto, String> {
    {
        let mut ctx = mcp.ctx.write().await;
        ctx.open_in_ui = context.open_in_ui;
        ctx.ui_open_project_id = if context.open_in_ui {
            context.ui_open_project_id
        } else {
            None
        };
    }
    let port = *mcp.port.read().await;
    mcp.write_discovery(port).await?;
    Ok(mcp.status_snapshot().await)
}

#[tauri::command]
pub async fn mcp_publish_live_snapshot(
    input: McpLiveSnapshotInput,
    mcp: State<'_, McpManager>,
) -> Result<(), String> {
    let app_data = mcp.app_data_dir()?;
    let snap = live_snapshot::LiveSnapshot {
        revision: input.revision,
        project_id: input.project_id,
        folder_path: input.folder_path,
        dirty: input.dirty,
        updated_at: input.updated_at,
        name: input.name,
        settings: input.settings,
        design_system: input.design_system,
        screen_order: input.screen_order,
        screens: input.screens,
        overrides: input.overrides,
        selection: input.selection,
        class_whitelist: input.class_whitelist,
        whitelist_partial: input.whitelist_partial,
    };
    live_snapshot::write_live_snapshot(&app_data, &snap).map_err(|e| e.message())
}

#[tauri::command]
pub async fn mcp_clear_live_snapshot(mcp: State<'_, McpManager>) -> Result<(), String> {
    let app_data = mcp.app_data_dir()?;
    live_snapshot::clear_live_snapshot(&app_data).map_err(|e| e.message())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpCompleteLiveWriteInput {
    pub request_id: String,
    pub result: serde_json::Value,
}

#[tauri::command]
pub async fn mcp_complete_live_write(
    input: McpCompleteLiveWriteInput,
    mcp: State<'_, McpManager>,
) -> Result<(), String> {
    mcp.write_bridge
        .complete(&input.request_id, input.result)
        .await
}

// McpManager needs Clone for spawn - implement by cloning Arc internals
impl Clone for McpManager {
    fn clone(&self) -> Self {
        Self {
            app: self.app.clone(),
            token: Arc::clone(&self.token),
            ctx: Arc::clone(&self.ctx),
            write_bridge: self.write_bridge.clone(),
            port: Arc::clone(&self.port),
            shutdown_tx: Arc::clone(&self.shutdown_tx),
            handle_line: Arc::clone(&self.handle_line),
        }
    }
}