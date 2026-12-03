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
| E stdio proxy | ✅ | `taudesign-mcp-proxy` 写出 NDJSON（读入仍兼容 Content-Length）；loopback 免 Bearer；session 失效自动重连 |
| F create/upsert | ✅ | `create_project` 原生落盘；`upsert_screen` 等写操作走 FE bridge，invoke 必须包一层 Tauri 参数名（`input` / `context`） |

\* Host A08 / desktop B02 cannot be closed without running `pnpm tauri dev` + Cursor/Claude MCP config (see `test.md`).

## Canvas activity (B08/B09)

Live writes: Header badge + canvas loading + optional screen `MCP` badge; success `panToScreen` + toast. Headless: toast/badge only (disk / not open). UI never blocks oneshot complete.

## Tools

| Tool | Impl |
| :--- | :--- |
| `ping` | flags；`registryRevision` 读磁盘镜像 |
| `list_projects` | registry（缺文件时种子空镜像） |
| `get_project_overview` / `get_screen` | disk / memory prefer；`classWhitelist` 无缓存时从工程 `base.css` 解析 |
| `create_project` | Rust 原生落盘 + registry；默认「设置 → 默认项目路径」；`openInUi` 默认 false |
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
| `cargo test mcp::` | 31 passed |

## Host-manual remaining

1. **CHK-MCP-A08** — Cursor or Claude Code HTTP MCP connect + read by projectId  
2. **CHK-MCP-B02** — desktop: enable write, open project, `set_text_by_nid`, see canvas + Undo  
