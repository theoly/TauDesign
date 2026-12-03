mod app_menu;
mod clipboard_cmd;
mod export_save;
mod png_export;
mod project_fs;
mod task_fs;
mod project_snapshot;
mod ssrf_guard;
mod utf8_stream;
mod proxy_cancellation;
mod media_resource;
mod session_lifecycle;
pub mod mcp;

use serde::Serialize;
use std::collections::HashMap;
use tauri::ipc::Channel;
use tauri::Manager;

#[derive(Clone, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum StreamPayload {
    Ready(String),
    Chunk(String),
    Error(String),
    Done,
    Connected(u16),
    Attempt(u8),
    HttpError(ProxyHttpError),
}

#[derive(Clone, Serialize)]
pub struct ProxyHttpError { status:u16, message:String, retry_after_ms:Option<u64> }

#[tauri::command]
async fn proxy_stream_request(
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body: String,
    allow_private_network: Option<bool>,
    allowed_internal_hosts: Option<Vec<String>>,
    channel: Channel<StreamPayload>,
    request_id: Option<String>,
    requests: tauri::State<'_, proxy_cancellation::ProxyRequests>,
) -> Result<(), String> {
    if let Some(id) = request_id {
        let (_guard, registration) = requests.register(id.clone())?;
        // The frontend can now cancel even when it aborted before this command began.
        channel.send(StreamPayload::Ready(id)).map_err(|e| e.to_string())?;
        return futures_util::future::Abortable::new(
            forward_stream_request(url, method, headers, body, allow_private_network, allowed_internal_hosts, channel),
            registration,
        ).await.unwrap_or(Ok(()));
    }
    forward_stream_request(url, method, headers, body, allow_private_network, allowed_internal_hosts, channel).await
}

#[tauri::command]
fn cancel_proxy_request(request_id: String, requests: tauri::State<'_, proxy_cancellation::ProxyRequests>) -> Result<(), String> {
    requests.cancel(&request_id)
}

async fn forward_stream_request(
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body: String,
    allow_private_network: Option<bool>,
    allowed_internal_hosts: Option<Vec<String>>,
    channel: Channel<StreamPayload>,
) -> Result<(), String> {
    let opts = ssrf_guard::SSRFGuardOptions {
        allow_private_network: allow_private_network.unwrap_or(false),
        allowed_internal_hosts: allowed_internal_hosts.unwrap_or_default(),
    };
    if let Some(err_msg) = ssrf_guard::validate_target_url(&url, &opts).to_error_string() {
        let _ = channel.send(StreamPayload::Error(err_msg));
        return Ok(());
    }

    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(std::time::Duration::from_secs(30))
        .read_timeout(std::time::Duration::from_secs(90)) // 每次读取空闲超时；正常持续输出的流不受固定总时长截断
        .tcp_keepalive(Some(std::time::Duration::from_secs(15))) // 保持底层 TCP 连接活跃，防止网关意外切断长连接
        .build()
        .map_err(|e| e.to_string())?;

    let mut current_url = url;
    let mut hop_count: u8 = 0;
    let res = loop {
        let mut req = match method.to_uppercase().as_str() {
            "POST" => client.post(&current_url),
            "GET" => client.get(&current_url),
            _ => client.post(&current_url),
        };

        for (k, v) in &headers {
            req = req.header(k, v);
        }

        if !body.is_empty() {
            req = req.body(body.clone());
        }

        let _ = channel.send(StreamPayload::Attempt(hop_count+1));
        let resp = match req.send().await {
            Ok(r) => r,
            Err(e) => {
                let _ = channel.send(StreamPayload::Error(format!("网络请求失败: {}", e)));
                return Ok(());
            }
        };

        let status = resp.status();
        if status.is_redirection() {
            hop_count += 1;
            let location = match resp.headers().get(reqwest::header::LOCATION).and_then(|l| l.to_str().ok()) {
                Some(loc) => loc,
                None => {
                    let _ = channel.send(StreamPayload::Error("重定向响应缺失 Location 头".to_string()));
                    return Ok(());
                }
            };

            let next_url = match reqwest::Url::parse(&current_url).and_then(|base| base.join(location)) {
                Ok(u) => u.to_string(),
                Err(e) => {
                    let _ = channel.send(StreamPayload::Error(format!("[SSRF_BLOCKED] H: 重定向目标 URL 非法: {}", e)));
                    return Ok(());
                }
            };

            if let Err(blocked) = ssrf_guard::validate_redirect_hop(hop_count, &next_url, &opts) {
                let _ = channel.send(StreamPayload::Error(blocked.to_error_string().unwrap_or_default()));
                return Ok(());
            }

            current_url = next_url;
            continue;
        }

        break resp;
    };

    let status = res.status();
    let _ = channel.send(StreamPayload::Connected(status.as_u16()));
    if !status.is_success() {
        let retry_after_ms = res.headers().get(reqwest::header::RETRY_AFTER).and_then(|v|v.to_str().ok()).and_then(|v|v.parse::<u64>().ok()).and_then(|v|v.checked_mul(1000));
        let text = res.text().await.unwrap_or_default();
        let mut msg = format!("HTTP 错误 {}: {}", status.as_u16(), text);
        if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
            if let Some(m) = json.get("error").and_then(|e| e.get("message")).and_then(|m| m.as_str()) {
                msg = format!("HTTP 错误 {}: {}", status.as_u16(), m);
            } else if let Some(m) = json.get("message").and_then(|m| m.as_str()) {
                msg = format!("HTTP 错误 {}: {}", status.as_u16(), m);
            }
        }
        let _ = channel.send(StreamPayload::HttpError(ProxyHttpError{status:status.as_u16(),message:msg,retry_after_ms}));
        return Ok(());
    }

    use futures_util::StreamExt;
    let mut stream = res.bytes_stream();
    let mut decoder = utf8_stream::Utf8StreamDecoder::default();

    while let Some(chunk_res) = stream.next().await {
        match chunk_res {
            Ok(bytes) => {
                // HTTP chunks may split a Chinese/emoji code point. Keep its incomplete
                // bytes until the next chunk rather than replacing them independently.
                let text = decoder.push(&bytes);
                if !text.is_empty() {
                    channel.send(StreamPayload::Chunk(text)).map_err(|e| e.to_string())?;
                }
            }
            Err(e) => {
                let _ = channel.send(StreamPayload::Error(format!("读取流数据异常: {}", e)));
                return Ok(());
            }
        }
    }

    let tail = decoder.finish();
    if !tail.is_empty() {
        let _ = channel.send(StreamPayload::Chunk(tail));
    }
    let _ = channel.send(StreamPayload::Done);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(proxy_cancellation::ProxyRequests::default())
        // 高保真导出：离屏窗口通过该协议加载自包含 HTML (doc/feature/high-fidelity-png-export)
        .register_uri_scheme_protocol(png_export::EXPORT_SCHEME, |_ctx, request| {
            let token = request.uri().path().trim_start_matches('/').to_string();
            match png_export::get_html(&token) {
                Some(html) => tauri::http::Response::builder()
                    .status(200)
                    .header("Content-Type", "text/html; charset=utf-8")
                    .header("Cache-Control", "no-store")
                    .body(html.into_bytes())
                    .unwrap_or_else(|_| {
                        tauri::http::Response::builder()
                            .status(500)
                            .body(Vec::new())
                            .expect("empty response")
                    }),
                None => tauri::http::Response::builder()
                    .status(404)
                    .body(Vec::new())
                    .expect("empty response"),
            }
        })
        .register_uri_scheme_protocol("aidesign-media", |_ctx, request| {
            let token=request.uri().path().trim_start_matches('/');
            media_resource::response(token,request.headers().get("Range").and_then(|h|h.to_str().ok()),request.method().as_str())
        })
        .setup(|app| {
            app.manage(mcp::McpManager::new(app.handle().clone()));
            mcp::spawn_default(app.handle())?;
            app_menu::install(app)?;
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .on_menu_event(app_menu::handle_event)
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            media_resource::register_media_resource,
            media_resource::release_media_resources,
            proxy_stream_request,
            cancel_proxy_request,
            app_menu::set_html_import_menu_enabled,
            app_menu::set_design_tasks_menu_enabled,
            project_fs::project_ensure_dir,
            project_fs::project_prepare_root,
            project_fs::project_exists,
            project_fs::project_open_directory,
            project_fs::project_create_text_exclusive,
            task_fs::project_task_manifest_identity,
            task_fs::project_publish_task_manifest,
            task_fs::project_delete_design_task,
            task_fs::project_import_task_archive,
            project_snapshot::project_managed_snapshot,
            project_snapshot::project_publish_snapshot,
            project_snapshot::project_publish_snapshot_checked,
            project_fs::project_read_text,
            project_fs::project_read_text_limited,
            project_fs::read_text_context_file,
            project_fs::project_write_text_atomic,
            project_fs::project_append_line,
            project_fs::project_read_tail_lines,
            project_fs::project_read_all_lines,
            project_fs::project_write_binary,
            project_fs::project_read_binary,
            project_fs::project_read_binary_limited,
            project_fs::project_list_dir,
            project_fs::project_delete,
            png_export::export_screen_png,
            export_save::export_save_file,
            mcp::mcp_status,
            mcp::mcp_set_enabled,
            mcp::mcp_set_write_enabled,
            mcp::mcp_rotate_token,
            mcp::mcp_get_client_config,
            mcp::mcp_publish_registry,
            mcp::mcp_publish_whitelist,
            mcp::mcp_set_ui_context,
            mcp::mcp_publish_live_snapshot,
            mcp::mcp_clear_live_snapshot,
            mcp::mcp_complete_live_write,
            clipboard_cmd::clipboard_write_text,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, event| {
            if session_lifecycle::is_normal_end(&event) { session_lifecycle::normal_exit(); }
        });
}
