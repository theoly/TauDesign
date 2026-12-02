# TauDesign Agent MCP — 使用说明

> 桌面应用内置本机 MCP Gateway；**推荐 Host 用 stdio 代理 `taudesign-mcp-proxy`**，配置一次即可。  
> 契约见 [spec.md](./spec.md)；stdio 方案见 [stdio-proxy.md](./stdio-proxy.md)；状态见 [STATUS.md](./STATUS.md)。

---

## 1. 前置条件

1. **必须运行桌面应用**（安装包或 `pnpm tauri dev`）。网关生命周期绑定桌面进程。
2. 浏览器-only（`pnpm dev`）**没有** MCP。
3. 工程须已在工作区注册；Agent **不能**用任意磁盘路径打开未注册工程。
4. 默认：**MCP 开、写入关**。改稿前在设置打开 **允许写入**。

---

## 2. 应用内启用与复制（推荐）

1. **设置 → MCP**，确认启用；需要改稿时打开写入。
2. **复制 Cursor / Claude Code / Codex 配置** → 得到 **stdio** `command: taudesign-mcp-proxy`（绝对路径优先）。
3. 或 **一键复制安装包（Cursor + 指令）** = Host command 配置 + Agent 约定（含 `projectId`）。
4. 工程卡片 **⋯ → 复制给 Agent**：约定块含 `projectId`；端口仅作调试信息，**Host 不必手填 port**。
5. 工程列表 **设置** / 菜单 **TauDesign → 设置…**：通用设置（无工程页签）。

本机 loopback **不要求 Bearer**。Gateway 端口可能在 `41737–41747` 漂移；**stdio 代理读 discovery 自动跟随**。

调试发现文件：`{appData}/taudesign/mcp-gateway.json`（`port` / `baseUrl` / `enabled` …）。

---

## 3. Host 安装（stdio，一次）

### 3.1 Cursor / Claude Code

设置页复制结果形状（路径以本机为准）：

```json
{
  "mcpServers": {
    "taudesign": {
      "command": "/Applications/TauDesign.app/Contents/MacOS/taudesign-mcp-proxy",
      "args": []
    }
  }
}
```

开发态：

```bash
cargo build --manifest-path src-tauri/Cargo.toml --bin taudesign-mcp-proxy
```

`command` 指向 `src-tauri/target/debug/taudesign-mcp-proxy`。

可选：`--discovery <path>` 或环境变量 `TAUDESIGN_MCP_DISCOVERY` / `TAUDESIGN_APP_DATA`。

### 3.2 Codex

应用内 Codex 片段为 stdio 文本（`command` + `args`），按客户端 schema 映射即可。

### 3.3 连通性自检

1. TauDesign 已启动且 MCP 开启。  
2. Host 列出 `taudesign` tools。  
3. `ping` → `list_projects`。

非 loopback 仍拒绝。应用未开时代理返回 `mcp_unavailable`。

---

## 4. 给 Agent 的指令

**优先用应用内复制**（会填入当前 `projectId`，并写明 stdio 连接方式）。

手写模板（无应用时）：

```markdown
## TauDesign MCP 约定
- Host 用 stdio：`taudesign-mcp-proxy`（设置页复制）；不必手填 port / Bearer。
- 用明确的 projectId（粘贴或 list_projects）；禁止猜「最近工程」或扫盘开路径。
- 读：list_projects → get_project_overview → get_screen；用 data-nid 定位。
- 写（须开启写入）：只用 set_text_by_nid / set_override / apply_token_patch。
- 禁止整页正则与画框内 Tailwind；deviceProfile 不可改；History 标签含 [mcp]。
- 当前工程 ID：YOUR_PROJECT_ID
```

实现源：`src/services/agentMcp/agentInstructions.ts`。

---

## 5. Tools / Resources

| Tool | 必填 | 说明 |
| --- | --- | --- |
| `ping` | — | 健康 / writeEnabled |
| `list_projects` | — | 注册表 |
| `get_project_overview` | `projectId?` | 画框与 Token 摘要 |
| `get_screen` | `screenId` | HTML + `data-nid` |
| `set_text_by_nid` | `screenId`,`nid`,`text` | 需写入 |
| `set_override` | `screenId`,`nid`,`declarations` | L4 |
| `apply_token_patch` | `patch` | 禁止改 deviceProfile |

Resources：`taudesign://projects`、`taudesign://active`、`taudesign://contracts`、`taudesign://project/{id}/…`。

错误码：`project_id_required` · `not_found` · `write_disabled` · `migrate_required` · `not_editable` · `lint_fail` · `invalid_patch` · `mcp_disabled` · `mcp_unavailable` · `unauthorized`（仅错误 Bearer 仍会返回）

---

## 6. 安全与边界

- 仅 loopback；本机可省略 Bearer；**不**经 MCP 外泄 AI Provider Key。  
- 写入默认关。  
- Host **默认推荐 stdio sidecar**；应用内 HTTP `/mcp` 仍供代理转发。  
- 应用退出 → 网关停；需 Agent 时保持桌面应用运行。
