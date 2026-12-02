# MCP Gateway (D36) — STATUS

## Scope (Sprint A0+)

- Loopback Streamable HTTP MCP subset for Code Agents.
- See `doc/agent-mcp/dispatch.md` and `spec.md`.

## Protocol

- `protocolVersion`: `2025-03-26` (pin; update if Host requires newer)
- Methods: `initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/read`
- Port window: `41737..=41747` on `127.0.0.1`

## Owned by Rust agent

`src-tauri/src/mcp/*`, Cargo deps, `lib.rs` wiring for mcp commands.
