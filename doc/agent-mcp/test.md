# Agent MCP Bridge — 测试记录

> 更新: 2026-03-02 · Phase A–C 开发闭环（Host 手工两项另列）

## 自动化

| 命令 | 结果 |
| :--- | :--- |
| `pnpm test` | **4124 pass / 0 fail** |
| `pnpm run type-check` | pass |
| `pnpm build` | pass |
| `cd src-tauri && cargo test mcp::` | **23 passed**（含 stdio_proxy / optional bearer） |
| `pnpm test test/agent_mcp_*.test.ts` | text + headless + style |

覆盖：auth、discovery、port、projectId、disk/live 读、whitelist、HTTP initialize+Session+tools/list、Live/Headless `set_text_by_nid`、`set_override` sanitize/`lint_fail`、`apply_token_patch` + D8、selection null、write_disabled、migrate_required、`composeAgentInstructions` / setup pack。

## Host / 桌面手工（未在 CI 关闭）

### CHK-MCP-A08 — Host 连接

1. `pnpm tauri dev`（并确保已构建 `taudesign-mcp-proxy`）  
2. 设置 → MCP：复制 Cursor / Claude Code **stdio** 配置（`command: taudesign-mcp-proxy`）  
3. Host 连上后应看到 tools（含 `set_override` / `apply_token_patch`）  
4. 管理页复制 projectId 或「复制给 Agent」→ `get_project_overview` / `get_screen`（`source: disk`）

### CHK-MCP-B02 — 打开态写文案

1. 设置开启 **写入**  
2. 打开工程，选中可编辑 nid  
3. Host 调 `set_text_by_nid` → 画布文案更新；Ctrl+Z Undo（History label 含 `[mcp]`）

## Sprint D UX

- 设置 → MCP：**复制 Agent 指令**、**一键复制安装包（Cursor + 指令）**
- 工程卡片 **⋯ → 复制给 Agent**
- 单测：`test/agent_mcp_agent_instructions.test.ts`

## Sprint E — stdio discovery proxy

- `taudesign-mcp-proxy` bin；loopback 免 Bearer
- Host 复制改为 `command` 型；`package-desktop.sh` 嵌入 macOS `.app`
- 文档：`stdio-proxy.md`；`cargo test mcp::` 23 pass

## 明确不做（本阶段）

指标日志仍为可选，未做。
