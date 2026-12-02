# MCP Gateway (D36) — STATUS

_Last updated: Sprint A0 (localhost gateway skeleton)_

## Working (A0)

- Loopback HTTP on `127.0.0.1`, ports **41737–41747** (first free bind).
- **Discovery**: `{appData}/taudesign/mcp-gateway.json` on start / flag changes / token rotate.
- **Endpoints**: `GET /healthz` (no auth), `POST /mcp` (JSON-RPC, Bearer required).
- **Auth**: Bearer token (32-byte hex); non-loopback peers → 403; bad/missing token → 401.
- **JSON-RPC methods**:
  - `initialize` — `protocolVersion` `2025-03-26`, tools + resources capabilities.
  - `tools/list` — `ping`, `list_projects` (stub body).
  - `tools/call` — `ping` returns gateway flags; `list_projects` empty stub.
  - `resources/list` — `taudesign://projects`, `taudesign://contracts` (stubs).
  - `resources/read` — stub (A2+).
- **Tauri commands** (§1.1): `mcp_status`, `mcp_set_enabled`, `mcp_set_write_enabled`, `mcp_rotate_token`, `mcp_get_client_config`, `mcp_publish_registry`, `mcp_set_ui_context`, `mcp_publish_live_snapshot` / `mcp_clear_live_snapshot` (stubs).
- **Defaults**: `enabled=true`, `writeEnabled=false`; gateway starts from `setup` via `tauri::async_runtime::spawn` (no second Tokio runtime).
- **Unit tests**: `mcp::auth::*`, `mcp::gateway::bind_finds_a_port_in_range`.

## Not yet (A1+)

- Registry-backed `list_projects` / `project-registry.json` read in gateway.
- Disk/live project read, headless write, SSE/Streamable HTTP session headers (Host gate P0-5 may require SSE if POST-only JSON-RPC fails in Cursor/Claude).
- Live snapshot file I/O.

## Protocol pin

| Field | Value |
| :--- | :--- |
| `protocolVersion` | `2025-03-26` |
| Port window | `41737..=41747` |
| Transport (A0) | Single **POST** JSON-RPC per request to `/mcp` |

## Manual curl (app running)

```bash
# Read token/port from discovery, e.g. ~/Library/Application Support/com.tauri.dev/taudesign/mcp-gateway.json
TOKEN="<token from file>"
PORT="<port from file>"
curl -sS -X POST "http://127.0.0.1:${PORT}/mcp" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
```