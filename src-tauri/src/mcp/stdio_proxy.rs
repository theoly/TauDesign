//! stdio ↔ Streamable HTTP discovery proxy for Host MCP clients.

use crate::mcp::discovery::{default_discovery_path, load_discovery_file, DiscoveryFile};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Clone)]
pub struct Upstream {
    pub mcp_url: String,
    pub enabled: bool,
    pub mtime: Option<SystemTime>,
}

pub fn resolve_discovery_path(cli_path: Option<&Path>) -> PathBuf {
    if let Some(p) = cli_path {
        return p.to_path_buf();
    }
    if let Ok(p) = std::env::var("TAUDESIGN_MCP_DISCOVERY") {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    default_discovery_path()
}

pub fn load_upstream(discovery_path: &Path) -> Result<Upstream, String> {
    let meta_mtime = std::fs::metadata(discovery_path)
        .ok()
        .and_then(|m| m.modified().ok());
    let file = load_discovery_file(discovery_path)?;
    Ok(upstream_from_discovery(&file, meta_mtime))
}

pub fn upstream_from_discovery(file: &DiscoveryFile, mtime: Option<SystemTime>) -> Upstream {
    let base = file.base_url.trim_end_matches('/').to_string();
    let mcp_url = if base.ends_with("/mcp") {
        base
    } else {
        format!("{base}/mcp")
    };
    Upstream {
        mcp_url,
        enabled: file.enabled,
        mtime,
    }
}

/// Absolute path suggestion for Host `command` (sibling of current exe when present).
pub fn suggested_proxy_command() -> String {
    #[cfg(windows)]
    const NAME: &str = "taudesign-mcp-proxy.exe";
    #[cfg(not(windows))]
    const NAME: &str = "taudesign-mcp-proxy";

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidate = dir.join(NAME);
            if candidate.is_file() {
                return candidate.display().to_string();
            }
            // Packaged macOS: Contents/MacOS/app → sibling proxy
            let alt = dir.join(NAME);
            return alt.display().to_string();
        }
    }
    NAME.to_string()
}

pub fn cursor_stdio_config(command: &str) -> String {
    format!(
        r#"{{
  "mcpServers": {{
    "taudesign": {{
      "command": {command},
      "args": []
    }}
  }}
}}"#,
        command = serde_json::to_string(command).unwrap_or_else(|_| format!("\"{command}\"")),
    )
}

pub fn claude_stdio_config(command: &str) -> String {
    format!(
        r#"{{
  "mcpServers": {{
    "taudesign": {{
      "command": {command},
      "args": []
    }}
  }}
}}"#,
        command = serde_json::to_string(command).unwrap_or_else(|_| format!("\"{command}\"")),
    )
}

pub fn codex_stdio_config(command: &str) -> String {
    format!("# TauDesign MCP (stdio discovery proxy)\ncommand: {command}\nargs: []\n")
}

fn extract_json_from_http_body(body: &str) -> Result<Value, String> {
    let trimmed = body.trim();
    if trimmed.is_empty() {
        return Ok(json!({"jsonrpc":"2.0","error":{"code":-32000,"message":"empty upstream body"}}));
    }
    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        return serde_json::from_str(trimmed).map_err(|e| format!("upstream json: {e}"));
    }
    // text/event-stream: take last data: line
    let mut last = None;
    for line in trimmed.lines() {
        if let Some(data) = line.strip_prefix("data:") {
            last = Some(data.trim());
        }
    }
    if let Some(data) = last {
        return serde_json::from_str(data).map_err(|e| format!("sse data json: {e}"));
    }
    Err("unrecognized upstream body".into())
}

async fn post_rpc(
    client: &reqwest::Client,
    upstream: &Upstream,
    session_id: &mut Option<String>,
    message: &Value,
) -> Result<(reqwest::StatusCode, String, Option<String>), String> {
    let mut req = client
        .post(&upstream.mcp_url)
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(
            reqwest::header::ACCEPT,
            "application/json, text/event-stream",
        )
        .json(message);
    if let Some(sid) = session_id.as_ref() {
        req = req.header("mcp-session-id", sid);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("mcp_unavailable: {e}"))?;
    let new_sid = resp
        .headers()
        .get("mcp-session-id")
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("read upstream: {e}"))?;
    Ok((status, body, new_sid))
}

fn looks_like_session_not_found(status: reqwest::StatusCode, body: &str) -> bool {
    status.as_u16() == 404 && body.contains("session_not_found")
}

/// After TauDesign restarts, discovery port/token may refresh while the proxy still
/// holds a stale mcp-session-id. Clear it, re-initialize, then retry the original call.
async fn recover_session(
    client: &reqwest::Client,
    upstream: &Upstream,
    session_id: &mut Option<String>,
) -> Result<(), String> {
    *session_id = None;
    let init = json!({
        "jsonrpc": "2.0",
        "id": "taudesign-proxy-reinit",
        "method": "initialize",
        "params": {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": { "name": "taudesign-mcp-proxy", "version": "0.0.34" }
        }
    });
    let (status, body, new_sid) = post_rpc(client, upstream, session_id, &init).await?;
    if let Some(sid) = new_sid {
        *session_id = Some(sid);
    }
    if !status.is_success() {
        return Err(format!("session re-init failed: upstream http {}: {body}", status.as_u16()));
    }
    let _ = extract_json_from_http_body(&body)?;
    // initialized notification (no id) — best effort
    let _ = post_rpc(
        client,
        upstream,
        session_id,
        &json!({
            "jsonrpc": "2.0",
            "method": "notifications/initialized"
        }),
    )
    .await;
    Ok(())
}

pub async fn forward_rpc(
    client: &reqwest::Client,
    upstream: &Upstream,
    session_id: &mut Option<String>,
    message: &Value,
) -> Result<Option<Value>, String> {
    if !upstream.enabled {
        return Err("mcp_disabled".into());
    }
    let (status, body, new_sid) = post_rpc(client, upstream, session_id, message).await?;
    if let Some(sid) = new_sid {
        *session_id = Some(sid);
    }
    if looks_like_session_not_found(status, &body) {
        recover_session(client, upstream, session_id).await?;
        let method = message.get("method").and_then(|v| v.as_str()).unwrap_or("");
        // Don't double-initialize if the failed call was initialize itself.
        if method == "initialize" {
            return Ok(None);
        }
        let (status2, body2, new_sid2) = post_rpc(client, upstream, session_id, message).await?;
        if let Some(sid) = new_sid2 {
            *session_id = Some(sid);
        }
        if status2.as_u16() == 202 {
            return Ok(None);
        }
        if !status2.is_success() {
            return Err(format!("upstream http {}: {body2}", status2.as_u16()));
        }
        return Ok(Some(extract_json_from_http_body(&body2)?));
    }
    if status.as_u16() == 202 {
        // notifications
        return Ok(None);
    }
    if !status.is_success() {
        return Err(format!("upstream http {}: {body}", status.as_u16()));
    }
    let value = extract_json_from_http_body(&body)?;
    Ok(Some(value))
}

/// Read one MCP stdio message (Content-Length framing or newline-delimited JSON).
pub fn read_stdio_message(stdin: &mut impl BufRead) -> io::Result<Option<Value>> {
    let mut header = String::new();
    let mut content_length: Option<usize> = None;
    loop {
        header.clear();
        let n = stdin.read_line(&mut header)?;
        if n == 0 {
            return Ok(None);
        }
        let line = header.trim_end_matches(['\r', '\n']);
        if line.is_empty() {
            break;
        }
        // Newline-delimited JSON (no headers)
        if line.starts_with('{') {
            let value: Value = serde_json::from_str(line)
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
            return Ok(Some(value));
        }
        let lower = line.to_ascii_lowercase();
        if let Some(rest) = lower.strip_prefix("content-length:") {
            content_length = rest.trim().parse().ok();
        }
    }
    let len = content_length.ok_or_else(|| {
        io::Error::new(io::ErrorKind::InvalidData, "missing Content-Length")
    })?;
    let mut buf = vec![0u8; len];
    stdin.read_exact(&mut buf)?;
    let value: Value = serde_json::from_slice(&buf)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    Ok(Some(value))
}

/// Write one MCP stdio message as NDJSON (`{json}\n`). Hosts (Cursor / Claude /
/// Antigravity) expect newline-delimited JSON — not LSP Content-Length framing.
pub fn write_stdio_message(stdout: &mut impl Write, message: &Value) -> io::Result<()> {
    let body = serde_json::to_vec(message)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    stdout.write_all(&body)?;
    stdout.write_all(b"\n")?;
    stdout.flush()?;
    Ok(())
}

fn rpc_error(id: Option<Value>, message: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": { "code": -32000, "message": message }
    })
}

/// Blocking stdio loop (Host-spawned process).
pub fn run_blocking(discovery_override: Option<PathBuf>) -> i32 {
    let discovery_path = resolve_discovery_path(discovery_override.as_deref());
    let rt = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("taudesign-mcp-proxy: runtime: {e}");
            return 1;
        }
    };
    let client = reqwest::Client::new();
    let mut session_id: Option<String> = None;
    let mut cached: Option<Upstream> = None;
    let mut stdin = io::BufReader::new(io::stdin());
    let mut stdout = io::stdout();

    loop {
        let msg = match read_stdio_message(&mut stdin) {
            Ok(Some(m)) => m,
            Ok(None) => return 0,
            Err(e) => {
                eprintln!("taudesign-mcp-proxy: read stdin: {e}");
                return 1;
            }
        };

        let id = msg.get("id").cloned();
        let refresh = cached.as_ref().map_or(true, |u| {
            let mtime = std::fs::metadata(&discovery_path)
                .ok()
                .and_then(|m| m.modified().ok());
            mtime != u.mtime
        });
        if refresh {
            match load_upstream(&discovery_path) {
                Ok(u) => {
                    // App restart / token rotate refreshes discovery — drop stale session.
                    if cached
                        .as_ref()
                        .is_some_and(|prev| prev.mcp_url != u.mcp_url || prev.mtime != u.mtime)
                    {
                        session_id = None;
                    }
                    cached = Some(u);
                }
                Err(e) => {
                    session_id = None;
                    let _ = write_stdio_message(
                        &mut stdout,
                        &rpc_error(id, &format!("mcp_unavailable: {e}")),
                    );
                    continue;
                }
            }
        }
        let Some(upstream) = cached.clone() else {
            let _ = write_stdio_message(&mut stdout, &rpc_error(id, "mcp_unavailable"));
            continue;
        };

        match rt.block_on(forward_rpc(&client, &upstream, &mut session_id, &msg)) {
            Ok(None) => {}
            Ok(Some(response)) => {
                if let Err(e) = write_stdio_message(&mut stdout, &response) {
                    eprintln!("taudesign-mcp-proxy: write stdout: {e}");
                    return 1;
                }
            }
            Err(e) => {
                let _ = write_stdio_message(&mut stdout, &rpc_error(id, &e));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mcp::discovery::{now_iso8601, DISCOVERY_VERSION};
    use std::io::Cursor;

    #[test]
    fn upstream_appends_mcp_path() {
        let file = DiscoveryFile {
            version: DISCOVERY_VERSION,
            pid: 1,
            port: 41737,
            base_url: "http://127.0.0.1:41737".into(),
            token: "t".into(),
            enabled: true,
            write_enabled: false,
            open_in_ui: false,
            ui_open_project_id: None,
            active_project_id: None,
            updated_at: now_iso8601(),
        };
        let u = upstream_from_discovery(&file, None);
        assert_eq!(u.mcp_url, "http://127.0.0.1:41737/mcp");
    }

    #[test]
    fn stdio_roundtrip_ndjson() {
        let msg = json!({"jsonrpc":"2.0","id":1,"method":"ping"});
        let mut out = Vec::new();
        write_stdio_message(&mut out, &msg).unwrap();
        assert!(
            !out.starts_with(b"Content-Length"),
            "stdout must be NDJSON, not Content-Length framing"
        );
        assert!(out.ends_with(b"\n"));
        let mut cur = Cursor::new(out);
        let read = read_stdio_message(&mut cur).unwrap().unwrap();
        assert_eq!(read["method"], "ping");
    }

    #[test]
    fn stdio_read_still_accepts_content_length() {
        let body = br#"{"jsonrpc":"2.0","id":3,"method":"ping"}"#;
        let framed = format!("Content-Length: {}\r\n\r\n{}", body.len(), std::str::from_utf8(body).unwrap());
        let mut cur = Cursor::new(framed.into_bytes());
        let read = read_stdio_message(&mut cur).unwrap().unwrap();
        assert_eq!(read["id"], 3);
    }

    #[test]
    fn stdio_newline_json() {
        let line = b"{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}\n";
        let mut cur = Cursor::new(&line[..]);
        let read = read_stdio_message(&mut cur).unwrap().unwrap();
        assert_eq!(read["id"], 2);
    }

    #[test]
    fn cursor_config_is_command_shaped() {
        let cfg = cursor_stdio_config("/tmp/taudesign-mcp-proxy");
        assert!(cfg.contains("\"command\""));
        assert!(cfg.contains("taudesign-mcp-proxy"));
        assert!(!cfg.contains("Authorization"));
        assert!(!cfg.contains("41737"));
    }

    #[test]
    fn session_not_found_body_detection() {
        assert!(looks_like_session_not_found(
            reqwest::StatusCode::NOT_FOUND,
            r#"{"error":"session_not_found"}"#
        ));
        assert!(!looks_like_session_not_found(
            reqwest::StatusCode::NOT_FOUND,
            r#"{"error":"other"}"#
        ));
    }
}
