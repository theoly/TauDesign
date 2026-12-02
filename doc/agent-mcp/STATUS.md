# Agent MCP Bridge — STATUS

**Branch:** `feat/agent-mcp`  
**protocolVersion:** `2025-03-26`  
**Transport:** Streamable HTTP on `/mcp` — POST JSON-RPC (+ optional SSE), GET SSE listen, `MCP-Session-Id` on `initialize`, Origin guard

## Sprint progress

| Sprint | Status | Notes |
| :--- | :--- | :--- |
| A0–A4 | ✅ | Gateway, registry, disk/live read, whitelist, settings |
| A5 Phase A acceptance | ✅* | Automated evidence complete; **CHK-MCP-A08 Host 手工** still required |
| B1–B3 | ✅ | Live/Headless text write + selection resource |
| C overrides/tokens | ✅ | `set_override` + `apply_token_patch` |
| D polish | ✅* | 「复制给 Agent」/ 一键安装包已交付；指标日志仍可选未做 |
| E stdio proxy | ✅ | `taudesign-mcp-proxy` + loopback 免 Bearer；Host 复制改为 command 型 |
| F create/upsert | ✅ | 空 registry 冷启动；`create_project` / `upsert_screen`（受控整页 HTML） |

\* Host A08 / desktop B02 cannot be closed without running `pnpm tauri dev` + Cursor/Claude MCP config (see `test.md`).

## Tools

| Tool | Impl |
| :--- | :--- |
| `ping` | flags |
| `list_projects` | registry（缺文件时种子空镜像） |
| `get_project_overview` / `get_screen` | disk / memory prefer |
| `create_project` | FE bridge；默认 appData/projects；`openInUi` 默认 false |
| `upsert_screen` | Live + Headless；nid 注入；软 lint |
| `set_text_by_nid` | Live + Headless |
| `set_override` | Live + Headless; sanitize / lint_fail |
| `apply_token_patch` | Live + Headless; D8 device immutable |

## Gates (T-MCP-17)

| Command | Result |
| :--- | :--- |
| `pnpm test` | 4138 pass |
| `pnpm run type-check` | pass |
| `pnpm build` | pass |
| `cargo test mcp::` | 25 passed |

## Host-manual remaining

1. **CHK-MCP-A08** — Cursor or Claude Code HTTP MCP connect + read by projectId  
2. **CHK-MCP-B02** — desktop: enable write, open project, `set_text_by_nid`, see canvas + Undo  
