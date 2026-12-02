//! Minimal MCP JSON-RPC subset (initialize, tools/*, resources/list).

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const PROTOCOL_VERSION: &str = "2025-03-26";
pub const SERVER_NAME: &str = "taudesign-mcp";

#[derive(Debug, Deserialize)]
pub struct JsonRpcRequest {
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
}

impl GatewayContext {
    pub fn dispatch(&self, req: JsonRpcRequest) -> JsonRpcResponse {
        if !self.enabled {
            return error_response(
                req.id,
                -32000,
                "mcp_disabled",
                Some(json!({ "code": "mcp_disabled" })),
            );
        }

        let result = match req.method.as_str() {
            "initialize" => self.handle_initialize(&req.params),
            "tools/list" => self.handle_tools_list(),
            "tools/call" => self.handle_tools_call(&req.params),
            "resources/list" => self.handle_resources_list(),
            "resources/read" => Ok(json!({
                "contents": [],
                "_note": "resources/read stub — Sprint A2+"
            })),
            "ping" => Ok(json!({ "ok": true })),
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

    fn handle_initialize(&self, _params: &Value) -> Result<Value, JsonRpcErrorObj> {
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
                    "description": "List registered workspace projects (registry mirror; Sprint A1).",
                    "inputSchema": {
                        "type": "object",
                        "properties": {},
                        "additionalProperties": false
                    }
                }
            ]
        }))
    }

    fn handle_tools_call(&self, params: &Value) -> Result<Value, JsonRpcErrorObj> {
        let name = params
            .get("name")
            .and_then(|v| v.as_str())
            .ok_or_else(|| error_value(-32602, "Missing tool name"))?;

        match name {
            "ping" => {
                let payload = json!({
                    "enabled": self.enabled,
                    "writeEnabled": self.write_enabled,
                    "openInUi": self.open_in_ui,
                    "uiOpenProjectId": self.ui_open_project_id,
                    "registryRevision": self.registry_revision
                });
                Ok(tool_text_result(payload))
            }
            "list_projects" => {
                let payload = json!({
                    "projects": [],
                    "revision": self.registry_revision,
                    "_stub": "Sprint A1 will read project-registry.json"
                });
                Ok(tool_text_result(payload))
            }
            _ => Err(error_value(-32602, &format!("Unknown tool: {name}"))),
        }
    }

    fn handle_resources_list(&self) -> Result<Value, JsonRpcErrorObj> {
        Ok(json!({
            "resources": [
                {
                    "uri": "taudesign://projects",
                    "name": "Workspace projects",
                    "description": "Registry project list (stub until A1)",
                    "mimeType": "application/json"
                },
                {
                    "uri": "taudesign://contracts",
                    "name": "TauDesign MCP contracts",
                    "description": "Global rules (nid, projectId, no Tailwind in frames)",
                    "mimeType": "application/json"
                }
            ]
        }))
    }
}

fn tool_text_result(value: Value) -> Value {
    json!({
        "content": [
            {
                "type": "text",
                "text": serde_json::to_string(&value).unwrap_or_else(|_| "{}".into())
            }
        ],
        "isError": false
    })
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