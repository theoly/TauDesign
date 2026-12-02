# TauDesign Agent MCP — 使用说明

> 桌面应用内置 **MCP Gateway**（Streamable HTTP，仅本机 `127.0.0.1`）。  
> Code Agent（Cursor / Claude Code / Codex 等）可**单向**读写本地 TauDesign 工程。  
> 完整契约见 [spec.md](./spec.md)；验收与状态见 [STATUS.md](./STATUS.md)。

---

## 1. 前置条件

1. **必须运行桌面应用**（安装包或 `pnpm tauri dev`）。网关生命周期绑定桌面进程，退出即停止。
2. 浏览器-only（`pnpm dev`）**没有** MCP。
3. 工程须已在工作区注册（新建或打开过）；Agent **不能**用任意磁盘路径打开未注册工程。
4. 默认：**MCP 总开关开、写入关**。只读不需额外操作；改文案/样式前请在设置里打开 **写入**。

---

## 2. 在应用内启用与复制配置（推荐）

1. 打开 **设置 → MCP**。
2. 确认 **启用 MCP** 为开；需要写操作时再打开 **允许写入**。
3. **一键复制安装包（Cursor + 指令）**：剪贴板含当前真实 `url`/Bearer Token，以及带 `projectId` 的 Agent 约定。在**已打开工程**的设置里复制时，会强制带上当前工程 ID；也可分别复制各 Host 配置或 **复制 Agent 指令**（指令块不含密钥，但含端口）。
4. 工程管理页：**设置**按钮或菜单栏 **TauDesign → 设置…** 打开通用设置（无「工程」页签）。卡片 **⋯ → 复制给 Agent** 会先读取网关端口，指令内同时写入 `projectId` 与端口；读不到端口则提示先启用 MCP。

端口在 `41737–41747` 内**按空闲端口自动绑定**（见 `bind_loopback_port`）；轮换 Token 或重启后端口/Token 可能变化，需**重新复制**。状态区 Port/Base URL 可核对，Token 仅前缀预览。

实现：`src/services/agentMcp/agentInstructions.ts`（`composeAgentInstructions` / `composeMcpAgentSetupPack`）。

发现文件（调试用）：

```text
{appData}/taudesign/mcp-gateway.json
```

字段含 `port`、`baseUrl`、`token`、`enabled`、`writeEnabled`。设置页状态栏可能只显示 Token **前缀预览**；手动安装请用「复制配置」或该文件中的完整 `token`。

---

## 3. 手动安装（各 Host）

端点固定为：`http://127.0.0.1:<port>/mcp`  
鉴权头：`Authorization: Bearer <token>`

将下方 `<port>`、`<token>` 换成设置页复制结果或 `mcp-gateway.json` 中的值。

### 3.1 Cursor

编辑用户或项目 MCP 配置（常见路径：`~/.cursor/mcp.json`，或 Cursor Settings → MCP）：

```json
{
  "mcpServers": {
    "taudesign": {
      "url": "http://127.0.0.1:<port>/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

保存后刷新 MCP 列表；应看到 `taudesign` 及 tools（`list_projects`、`get_screen`、`set_text_by_nid` 等）。

### 3.2 Claude Code

在 Claude Code 的 MCP HTTP 配置中加入（应用内「复制 Claude Code」为同结构 JSON）：

```json
{
  "mcpServers": {
    "taudesign": {
      "type": "http",
      "url": "http://127.0.0.1:<port>/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

具体落盘路径以 Claude Code 当前文档为准（用户级或项目级 `.mcp.json` / settings）。

### 3.3 Codex 及其他 HTTP MCP 客户端

应用内 Codex 片段为纯文本占位：

```text
# TauDesign MCP (HTTP)
url: http://127.0.0.1:<port>/mcp
Authorization: Bearer <token>
```

按客户端要求改写成等价的 HTTP MCP server 条目（url + Bearer header）。**不提供 stdio 默认传输。**

### 3.4 连通性自检

1. TauDesign 桌面已启动且 MCP 开启。  
2. Host 能列出 tools。  
3. 调用 `ping` → 返回 `enabled` / `writeEnabled` / 活动工程信息。  
4. 调用 `list_projects` → 看到本机注册工程。

非本机 Origin / 非 loopback 会被拒绝；Token 错误 → 未授权。

---

## 4. 给 Agent 的指令（可直接粘贴）

**优先**：设置 → MCP → **复制 Agent 指令** / **一键复制安装包**，或工程卡片 **⋯ → 复制给 Agent**。

无法打开应用时，把下列块贴进 Agent 对话、Cursor Rule、或项目 `AGENTS.md`（替换 `YOUR_PROJECT_ID`）：

```markdown
## TauDesign MCP

You are connected to the local TauDesign MCP server (`taudesign`).

### Targeting
- Prefer an explicit `projectId`. User may paste it, or call `list_projects` and match by name.
- Do **not** guess “most recently updated” project or open arbitrary filesystem paths.
- If the user already has that project open in the TauDesign canvas, you may omit `projectId` and use the UI-active project.

### Read workflow
1. `list_projects` (or read resource `taudesign://projects`)
2. `get_project_overview` with `projectId`
3. `get_screen` with `projectId` + `screenId` — HTML includes stable `data-nid` attributes
4. Optional: `taudesign://project/{id}/tokens`, `…/selection` (selection is null if not open in UI)
5. Read `taudesign://contracts` for hard constraints

### Write workflow (only if writeEnabled)
1. Confirm TauDesign Settings → MCP → Write is ON (`ping` shows writeEnabled)
2. Prefer nid-scoped tools: `set_text_by_nid`, `set_override`, `apply_token_patch`
3. Never replace whole-frame HTML with regex; never invent Tailwind classes in frames
4. `deviceProfile` (`pc` / `mobile`) is immutable — do not patch it
5. Changes go through History (labels prefixed `[mcp]`); user can Undo in the app

### Project
- projectId: YOUR_PROJECT_ID
```

中文版简令：

```markdown
## TauDesign MCP 约定
- 用明确的 projectId（用户粘贴或 list_projects 按名称匹配）；禁止猜「最近工程」或扫盘开路径。
- 读：overview → get_screen；HTML 上用 data-nid 定位。
- 写（须设置里开启写入）：只用 set_text_by_nid / set_override / apply_token_patch；禁止整页正则替换与画框内 Tailwind。
- 设备档位不可改；写操作进 History（[mcp]），可在应用内 Undo。
- 当前工程 ID：YOUR_PROJECT_ID
```

示例用户话术：

| 意图 | 示例 |
| --- | --- |
| 只读实现前端 | 「projectId=`…`，用 MCP 读全部画框和 Token，据此实现 React 页面，先不要改设计稿。」 |
| 改文案 | 「写入已开。在 screen `…` 把 nid `…` 的文案改成『保存修改』。」 |
| 改间距 | 「对 nid `…` 用 set_override 设置 margin/padding（带 px），不要写死 #hex 颜色。」 |

---

## 5. Tools 一览

| Tool | 参数 | 说明 |
| --- | --- | --- |
| `ping` | — | 健康检查；`enabled` / `writeEnabled` / 活动工程 |
| `list_projects` | — | 注册表摘要（id / name / device / path / updatedAt） |
| `get_project_overview` | `projectId?` | 元数据、画框列表、Token 摘要、选区（若打开） |
| `get_screen` | `projectId?`, **`screenId`** | 单页 HTML（含 `data-nid`） |
| `set_text_by_nid` | `projectId?`, **`screenId`**, **`nid`**, **`text`** | 安全改直接文本；需写入开 |
| `set_override` | `projectId?`, **`screenId`**, **`nid`**, **`declarations`**, `escaped?` | L4 样式覆盖；间距会 sanitize；字面量色值拒绝 |
| `apply_token_patch` | `projectId?`, **`patch`** | 深度合并 `designSystem.tokens`；**禁止**改 `deviceProfile` |

常见错误码：`project_id_required` · `not_found` · `write_disabled` · `migrate_required` · `not_editable` · `lint_fail` · `invalid_patch` · `mcp_disabled` · `unauthorized`

---

## 6. Resources 一览

| URI | 内容 |
| --- | --- |
| `taudesign://projects` | 同 `list_projects` |
| `taudesign://active` | UI 当前打开工程；无打开则 `{ "activeProjectId": null }` |
| `taudesign://contracts` | 契约 Markdown（nid / 白名单 / 禁止猜工程等） |
| `taudesign://project/{id}` | 工程概览 |
| `taudesign://project/{id}/screens` | 画框列表 |
| `taudesign://project/{id}/screens/{screenId}` | 单页 HTML |
| `taudesign://project/{id}/tokens` | Token + classWhitelist |
| `taudesign://project/{id}/selection` | 仅 UI 打开同工程时有选区，否则 null |

读路径：工程在 UI 打开且 id 匹配 → **Live-first**；否则读磁盘 `.aidesign`。写路径：同 id 打开 → Live + History；未打开 → Headless 载入会话后落盘。

---

## 7. 安全与边界

- 仅 loopback；Bearer 会话 Token；**不**经 MCP 外泄 AI Provider Key。  
- 写入默认关；关闭 MCP 总开关后 Host 无法连接。  
- 不做云端网关、不做 Designer→Agent（ACP）、不做默认 stdio。  
- 应用退出后网关停止；需 Agent 时请保持桌面应用运行。
