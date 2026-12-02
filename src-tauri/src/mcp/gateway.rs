//! Loopback HTTP server: POST /mcp (JSON-RPC), optional GET /healthz.

use crate::mcp::auth::{assert_loopback, validate_bearer, AuthError};
use crate::mcp::protocol::{GatewayContext, JsonRpcRequest, JsonRpcResponse};
use axum::{
    extract::{ConnectInfo, State},
    http::{header::AUTHORIZATION, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::sync::Arc;
use tokio::sync::RwLock;

pub const PORT_RANGE_START: u16 = 41737;
pub const PORT_RANGE_END: u16 = 41747;

#[derive(Clone)]
pub struct GatewayAppState {
    pub token: Arc<RwLock<String>>,
    pub ctx: Arc<RwLock<GatewayContext>>,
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
        .route("/mcp", post(mcp_post))
        .with_state(state)
}

async fn healthz() -> &'static str {
    "ok"
}

async fn mcp_post(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    State(state): State<GatewayAppState>,
    headers: axum::http::HeaderMap,
    body: Json<Value>,
) -> Response {
    if let Err(e) = assert_loopback(peer) {
        return auth_http_response(e);
    }

    let token = state.token.read().await.clone();
    let auth_header = headers
        .get(AUTHORIZATION)
        .and_then(|v| v.to_str().ok());
    if let Err(e) = validate_bearer(auth_header, &token) {
        return auth_http_response(e);
    }

    let req: JsonRpcRequest = match serde_json::from_value(body.0) {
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

    let ctx = state.ctx.read().await.clone();
    let response = ctx.dispatch(req);
    (StatusCode::OK, Json(response)).into_response()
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
}