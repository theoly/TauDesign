//! Loopback Streamable HTTP MCP endpoint: POST/GET /mcp + /healthz.

use crate::mcp::auth::{assert_loopback, validate_bearer_optional, AuthError};
use crate::mcp::protocol::{GatewayContext, JsonRpcRequest, JsonRpcResponse};
use crate::mcp::write_bridge::WriteBridge;
use tauri::AppHandle;
use axum::{
    body::Body,
    extract::{ConnectInfo, State},
    http::{
        header::{AUTHORIZATION, CONTENT_TYPE},
        HeaderMap, HeaderName, HeaderValue, StatusCode,
    },
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use rand::RngCore;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::net::SocketAddr;
use std::sync::Arc;
use tokio::sync::RwLock;

pub const PORT_RANGE_START: u16 = 41737;
pub const PORT_RANGE_END: u16 = 41747;

static MCP_SESSION_ID: HeaderName = HeaderName::from_static("mcp-session-id");

#[derive(Clone)]
pub struct GatewayAppState {
    pub token: Arc<RwLock<String>>,
    pub ctx: Arc<RwLock<GatewayContext>>,
    pub sessions: Arc<RwLock<HashSet<String>>>,
    /// Present in production; tests may leave `None` (read-only tools still work).
    pub app: Option<AppHandle>,
    pub write_bridge: WriteBridge,
}

pub async fn bind_loopback_port() -> Result<(u16, tokio::net::TcpListener), String> {
    for port in PORT_RANGE_START..=PORT_RANGE_END {
        let addr = SocketAddr::from(([127, 0, 0, 1], port));
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => return Ok((port, listener)),
            Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => continue,
            Err(e) => return Err(format!("bind {addr}: {e}")),
        }
    }
    Err(format!(
        "no free port in {PORT_RANGE_START}..={PORT_RANGE_END}"
    ))
}

pub fn build_router(state: GatewayAppState) -> Router {
    Router::new()
        .route("/healthz", get(healthz))
        .route("/mcp", get(mcp_get).post(mcp_post).delete(mcp_delete))
        .with_state(state)
}

async fn healthz() -> &'static str {
    "ok"
}

fn generate_session_id() -> String {
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn origin_ok(headers: &HeaderMap) -> bool {
    // DNS-rebinding guard: missing Origin is OK for native hosts; browser Origins must be local.
    match headers.get("origin").and_then(|v| v.to_str().ok()) {
        None => true,
        Some(origin) => {
            origin.starts_with("http://127.0.0.1")
                || origin.starts_with("http://localhost")
                || origin.starts_with("https://127.0.0.1")
                || origin.starts_with("https://localhost")
                || origin == "null"
        }
    }
}

async fn authorize(
    peer: SocketAddr,
    state: &GatewayAppState,
    headers: &HeaderMap,
) -> Result<(), AuthError> {
    assert_loopback(peer)?;
    if !origin_ok(headers) {
        return Err(AuthError::ForbiddenOrigin);
    }
    // Local-first: loopback peers may omit Bearer (stdio discovery proxy).
    let token = state.token.read().await.clone();
    let auth_header = headers.get(AUTHORIZATION).and_then(|v| v.to_str().ok());
    validate_bearer_optional(auth_header, &token)
}

/// Standalone SSE listener (Streamable HTTP GET).
async fn mcp_get(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<GatewayAppState>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = authorize(peer, &state, &headers).await {
        return auth_http_response(e);
    }

    let accept = headers
        .get(axum::http::header::ACCEPT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !accept.contains("text/event-stream") {
        return (
            StatusCode::METHOD_NOT_ALLOWED,
            Json(json!({ "error": "sse_required", "message": "Accept: text/event-stream required" })),
        )
            .into_response();
    }

    // Session optional for GET keep-alive; if provided must be known.
    if let Some(sid) = headers.get(&MCP_SESSION_ID).and_then(|v| v.to_str().ok()) {
        let sessions = state.sessions.read().await;
        if !sessions.contains(sid) {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({ "error": "session_not_found" })),
            )
                .into_response();
        }
    }

    let body = "event: message\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/message\",\"params\":{\"level\":\"info\",\"data\":\"taudesign-mcp ready\"}}\n\n";
    Response::builder()
        .status(StatusCode::OK)
        .header(CONTENT_TYPE, "text/event-stream")
        .header("Cache-Control", "no-cache")
        .header("Connection", "keep-alive")
        .body(Body::from(body))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

async fn mcp_delete(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<GatewayAppState>,
    headers: HeaderMap,
) -> Response {
    if let Err(e) = authorize(peer, &state, &headers).await {
        return auth_http_response(e);
    }
    if let Some(sid) = headers.get(&MCP_SESSION_ID).and_then(|v| v.to_str().ok()) {
        state.sessions.write().await.remove(sid);
    }
    StatusCode::OK.into_response()
}

async fn mcp_post(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<GatewayAppState>,
    headers: HeaderMap,
    body: Json<Value>,
) -> Response {
    if let Err(e) = authorize(peer, &state, &headers).await {
        return auth_http_response(e);
    }

    // Batch: take first request object for Phase A (Hosts usually send singles).
    let payload = body.0;
    let single = if payload.is_array() {
        payload
            .as_array()
            .and_then(|a| a.first())
            .cloned()
            .unwrap_or(Value::Null)
    } else {
        payload
    };

    let req: JsonRpcRequest = match serde_json::from_value(single) {
        Ok(r) => r,
        Err(e) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(JsonRpcResponse {
                    jsonrpc: "2.0",
                    id: None,
                    result: None,
                    error: Some(crate::mcp::protocol::JsonRpcErrorObj {
                        code: -32700,
                        message: format!("Parse error: {e}"),
                        data: None,
                    }),
                }),
            )
                .into_response();
        }
    };

    // Notifications (no id) → 202 Accepted
    if req.id.is_none() {
        return StatusCode::ACCEPTED.into_response();
    }

    let is_initialize = req.method == "initialize";
    if !is_initialize {
        if let Some(sid) = headers.get(&MCP_SESSION_ID).and_then(|v| v.to_str().ok()) {
            let sessions = state.sessions.read().await;
            if !sessions.contains(sid) {
                return (
                    StatusCode::NOT_FOUND,
                    Json(json!({ "error": "session_not_found" })),
                )
                    .into_response();
            }
        }
        // Session not required if Host never got one yet (POST-only clients); optional.
    }

    let ctx = state.ctx.read().await.clone();
    let write = state
        .app
        .as_ref()
        .map(|app| (app, &state.write_bridge));
    let response = ctx.dispatch(req, write).await;

    let wants_sse = headers
        .get(axum::http::header::ACCEPT)
        .and_then(|v| v.to_str().ok())
        .map(|a| a.contains("text/event-stream") && !a.contains("application/json"))
        .unwrap_or(false);

    let mut builder = Response::builder().status(StatusCode::OK);

    if is_initialize {
        let sid = generate_session_id();
        state.sessions.write().await.insert(sid.clone());
        if let Ok(val) = HeaderValue::from_str(&sid) {
            builder = builder.header(&MCP_SESSION_ID, val);
        }
    } else if let Some(sid) = headers.get(&MCP_SESSION_ID).cloned() {
        builder = builder.header(&MCP_SESSION_ID, sid);
    }

    if wants_sse {
        let data = serde_json::to_string(&response).unwrap_or_else(|_| "{}".into());
        let sse = format!("event: message\ndata: {data}\n\n");
        return builder
            .header(CONTENT_TYPE, "text/event-stream")
            .header("Cache-Control", "no-cache")
            .body(Body::from(sse))
            .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response());
    }

    let body = serde_json::to_vec(&response).unwrap_or_else(|_| b"{}".to_vec());
    builder
        .header(CONTENT_TYPE, "application/json")
        .body(Body::from(body))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

fn auth_http_response(err: AuthError) -> Response {
    let status = StatusCode::from_u16(err.status_code()).unwrap_or(StatusCode::UNAUTHORIZED);
    let body = Json(json!({
        "error": err.code_str(),
        "message": err.code_str()
    }));
    (status, body).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn port_range_constants() {
        assert_eq!(PORT_RANGE_START, 41737);
        assert_eq!(PORT_RANGE_END, 41747);
        assert!(PORT_RANGE_END >= PORT_RANGE_START);
    }

    #[tokio::test]
    async fn bind_finds_a_port_in_range() {
        let (port, _listener) = bind_loopback_port().await.expect("bind");
        assert!((PORT_RANGE_START..=PORT_RANGE_END).contains(&port));
    }

    #[test]
    fn origin_local_ok() {
        let mut h = HeaderMap::new();
        assert!(origin_ok(&h));
        h.insert("origin", HeaderValue::from_static("http://127.0.0.1:5173"));
        assert!(origin_ok(&h));
        h.insert("origin", HeaderValue::from_static("https://evil.example"));
        assert!(!origin_ok(&h));
    }

    #[tokio::test]
    async fn http_initialize_and_tools_list_smoke() {
        use crate::mcp::protocol::GatewayContext;
        use std::path::PathBuf;

        let (port, listener) = bind_loopback_port().await.expect("bind");
        let token = "smoke-token-deadbeef".to_string();
        let state = GatewayAppState {
            token: Arc::new(RwLock::new(token.clone())),
            ctx: Arc::new(RwLock::new(GatewayContext {
                enabled: true,
                write_enabled: false,
                open_in_ui: false,
                ui_open_project_id: None,
                registry_revision: None,
                app_data_dir: PathBuf::from("/tmp/td-mcp-smoke"),
            })),
            sessions: Arc::new(RwLock::new(HashSet::new())),
            app: None,
            write_bridge: WriteBridge::new(),
        };
        let router = build_router(state);
        tokio::spawn(async move {
            let service = router.into_make_service_with_connect_info::<SocketAddr>();
            let _ = axum::serve(listener, service).await;
        });

        // Brief settle for accept loop
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;

        let client = reqwest::Client::new();
        let base = format!("http://127.0.0.1:{port}/mcp");

        let init = client
            .post(&base)
            .header(AUTHORIZATION, format!("Bearer {token}"))
            .header(axum::http::header::ACCEPT, "application/json, text/event-stream")
            .json(&json!({
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-03-26",
                    "capabilities": {},
                    "clientInfo": { "name": "smoke", "version": "0" }
                }
            }))
            .send()
            .await
            .expect("initialize http");
        assert_eq!(init.status(), StatusCode::OK);
        assert!(init.headers().get("mcp-session-id").is_some());
        let init_body: Value = init.json().await.expect("init json");
        assert_eq!(init_body["result"]["protocolVersion"], "2025-03-26");

        let tools = client
            .post(&base)
            .header(AUTHORIZATION, format!("Bearer {token}"))
            .header(axum::http::header::ACCEPT, "application/json, text/event-stream")
            .json(&json!({
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/list",
                "params": {}
            }))
            .send()
            .await
            .expect("tools/list http");
        assert_eq!(tools.status(), StatusCode::OK);
        let tools_body: Value = tools.json().await.expect("tools json");
        let names: Vec<&str> = tools_body["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|t| t.get("name").and_then(|n| n.as_str()))
            .collect();
        assert!(names.contains(&"list_projects"));
        assert!(names.contains(&"set_text_by_nid"));

        let health = client
            .get(format!("http://127.0.0.1:{port}/healthz"))
            .send()
            .await
            .expect("healthz");
        assert_eq!(health.status(), StatusCode::OK);

        // Loopback may omit Bearer (stdio proxy local-first).
        let no_auth = client
            .post(&base)
            .header(axum::http::header::ACCEPT, "application/json, text/event-stream")
            .json(&json!({
                "jsonrpc": "2.0",
                "id": 3,
                "method": "ping",
                "params": {}
            }))
            .send()
            .await
            .expect("ping without bearer");
        assert_eq!(no_auth.status(), StatusCode::OK);
    }
}
