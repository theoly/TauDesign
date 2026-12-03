//! Live + Headless write RPC: Rust emits → FE applies → completes oneshot.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::{oneshot, Mutex};

pub const LIVE_WRITE_EVENT: &str = "mcp-live-write";
pub const HEADLESS_WRITE_EVENT: &str = "mcp-headless-write";
pub const CREATE_PROJECT_EVENT: &str = "mcp-create-project";
pub const LIVE_WRITE_TIMEOUT: Duration = Duration::from_secs(8);
pub const HEADLESS_WRITE_TIMEOUT: Duration = Duration::from_secs(30);
pub const CREATE_PROJECT_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone, Default)]
pub struct WriteBridge {
    pending: Arc<Mutex<HashMap<String, oneshot::Sender<Value>>>>,
    project_gates: Arc<Mutex<HashMap<String, Arc<Mutex<()>>>>>,
}

impl WriteBridge {
    pub fn new() -> Self {
        Self::default()
    }

    async fn project_gate(&self, project_id: &str) -> Arc<Mutex<()>> {
        let mut gates = self.project_gates.lock().await;
        gates
            .entry(project_id.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(())))
            .clone()
    }

    pub async fn request_live_write(
        &self,
        app: &AppHandle,
        mut payload: Value,
    ) -> Result<Value, Value> {
        let request_id = format!("wr_{}", generate_id());
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("requestId".into(), json!(request_id));
        }
        self.emit_and_wait(
            app,
            LIVE_WRITE_EVENT,
            LIVE_WRITE_TIMEOUT,
            &request_id,
            payload,
            "Keep TauDesign focused with the project open",
        )
        .await
    }

    pub async fn request_headless_write(
        &self,
        app: &AppHandle,
        project_id: &str,
        mut payload: Value,
    ) -> Result<Value, Value> {
        let gate = self.project_gate(project_id).await;
        let _permit = gate.lock().await;
        let request_id = format!("wh_{}", generate_id());
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("requestId".into(), json!(request_id));
        }
        self.emit_and_wait(
            app,
            HEADLESS_WRITE_EVENT,
            HEADLESS_WRITE_TIMEOUT,
            &request_id,
            payload,
            "TauDesign must be running to apply headless writes",
        )
        .await
    }

    /// create_project is not registry-bound; still requires FE running.
    pub async fn request_create_project(
        &self,
        app: &AppHandle,
        mut payload: Value,
    ) -> Result<Value, Value> {
        let request_id = format!("wc_{}", generate_id());
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("requestId".into(), json!(request_id));
        }
        self.emit_and_wait(
            app,
            CREATE_PROJECT_EVENT,
            CREATE_PROJECT_TIMEOUT,
            &request_id,
            payload,
            "TauDesign must be running to create projects via MCP",
        )
        .await
    }

    async fn emit_and_wait(
        &self,
        app: &AppHandle,
        event: &str,
        timeout: Duration,
        request_id: &str,
        payload: Value,
        timeout_hint: &str,
    ) -> Result<Value, Value> {
        let (tx, rx) = oneshot::channel();
        self.pending
            .lock()
            .await
            .insert(request_id.to_string(), tx);

        if let Err(e) = app.emit(event, &payload) {
            self.pending.lock().await.remove(request_id);
            return Err(json!({
                "error": "internal",
                "detail": format!("emit failed: {e}")
            }));
        }

        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(value)) => Ok(value),
            Ok(Err(_)) => Err(json!({
                "error": "internal",
                "detail": "write channel closed"
            })),
            Err(_) => {
                self.pending.lock().await.remove(request_id);
                Err(json!({
                    "error": "bridge_timeout",
                    "detail": "FE did not complete write in time",
                    "hint": timeout_hint
                }))
            }
        }
    }

    pub async fn complete(&self, request_id: &str, result: Value) -> Result<(), String> {
        let tx = self
            .pending
            .lock()
            .await
            .remove(request_id)
            .ok_or_else(|| format!("unknown requestId: {request_id}"))?;
        let _ = tx.send(result);
        Ok(())
    }
}

fn generate_id() -> String {
    let mut bytes = [0u8; 8];
    rand::RngCore::fill_bytes(&mut rand::thread_rng(), &mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
