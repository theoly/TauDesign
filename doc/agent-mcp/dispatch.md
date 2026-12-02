# Agent MCP Bridge — 具体开发方案（Dispatch）

> 依据：[spec.md](./spec.md)（D36，BR-01/02 已废止）· [task.md](./task.md) · [check.md](./check.md)  
> 版本：2026-03-02b（已吸收 [dispatch-review.md](./dispatch-review.md) **P0**）  
> 已交付：工程列表「复制项目 ID」（T-MCP-01c）  
> 评审裁决：**有条件通过** → 下列冻结项闭合后方可编码

---

## 0. 开发原则

1. **先只读通 Host，再放开写**（Phase A 必须单独可验收）。  
2. **Rust 网关无业务真相**：业务读写经「registry 镜像 + project_fs +（可选）Webview Bridge」；禁止在 Gateway 内手写第二套 HTML 解析写回。  
3. **最小 MCP 子集优先**：若 `rmcp` 与 Tauri runtime 集成成本高，自研 JSON-RPC：`initialize` / `tools/list` / `tools/call` / `resources/list` / `resources/read` + Streamable HTTP 必要帧；对外仍称 MCP。  
4. **每个 Sprint 结束对照 check.md 勾选**，未勾不得进入下一 Phase。

### 0.1 评审 P0 冻结（编码前必遵）

| ID | 冻结决策 |
| :--- | :--- |
| **P0-1 openInUi** | `openInUi := (workspace.view === 'workspace' && activeProjectId === projectId)`。默认 `projectId` **仅**在 `openInUi` 时生效；停在管理页未传 id → `project_id_required`。discovery/`mcp_status` 的 `activeProjectId` 在 `backToManager` 时对网关侧置 `null`（或另报 `uiOpenProjectId`，二者勿混用）。 |
| **P0-2 Headless** | Phase B 采用 **`HeadlessProjectSession` 独立对象**（复用 Repository + historyPersistence），**禁止**调用 `useProjectStore.loadProjectDocument`。与 UI 同 `folderPath` 时走 Live + 工程 lock 互斥。 |
| **P0-3 冷启动** | App 首帧强制 `mcp_publish_registry`；镜像缺失时 `list_projects` 返回 `registry_stale`（可重试），不得假装空工作区。 |
| **P0-4 Legacy 读** | Phase A：**无 `folderPath` 工程只读** 经 FE bridge 读 localStorage/`projectKey`（Rust emit → FE）；写仍 `migrate_required`。 |
| **P0-5 Host 门禁** | **A0 结束前**必须用 Cursor 或 Claude Code 完成 `initialize` + `tools/list`（Bearer）；传输不够再补 SSE，**不得拖到 A4**。 |
---

## 1. 运行时拓扑（落地形态）

```text
App setup()
  └─ mcp::spawn_default()          # BR-10 默认开
        └─ hyper/axum @ 127.0.0.1:41737+
              ├─ POST /mcp         # Streamable HTTP（或 /mcp 单端点按 SDK）
              └─ GET  /healthz     # 无鉴权，仅 loopback（可选）

请求路径：
  Auth(Bearer) → dispatch(method)
    tools/call list_projects     → read registry mirror JSON
    tools/call get_screen        → resolve projectId → live IPC | project_fs
    tools/call set_text_by_nid   → writeEnabled? → Bridge/Headless → History
```

### 1.1 IPC 命令（Tauri）

| Command | 方向 | 用途 |
| :--- | :--- | :--- |
| `mcp_status` | FE→Rust | `{enabled,writeEnabled,port,baseUrl,tokenPreview,activeProjectId}` |
| `mcp_set_enabled` | FE→Rust | 开/关网关（关则停 listen） |
| `mcp_set_write_enabled` | FE→Rust | 仅旗标，默认 false |
| `mcp_rotate_token` | FE→Rust | 新 token + 重写 discovery |
| `mcp_get_client_config` | FE→Rust | 返回 Cursor/Claude/Codex 配置文本 |
| `mcp_publish_registry` | FE→Rust | 写入 `project-registry.json` 镜像 |
| `mcp_set_ui_context` | FE→Rust | `{ openInUi, uiOpenProjectId }`；`backToManager` 必须传 `openInUi:false` 并清空 live |
| `mcp_publish_live_snapshot` | FE→Rust | 仅 `openInUi` 时发布（见 §3）；IPC 只传 revision，正文写 appData 文件 |
| `mcp_clear_live_snapshot` | FE→Rust | 回管理页 / 关工程时清空 live |
| `mcp_legacy_project_read` | Rust→FE 事件 | 无 `folderPath` 时请求 FE 读 localStorage 正文并回传 |
| `mcp_headless_apply` | Rust→FE | Phase B：一次性写操作 RPC（timeout + error code） |
| `mcp_request_live` | Rust→FE | （事件）需要 live；超时 2s → disk |

> **推荐事件 + 超时 2s 降级 disk**（spec §4.3）。默认 `projectId` 解析：**args/URI >（仅当 openInUi）uiOpenProjectId**；禁止用「上次打开但仍停在管理页」的 id。

### 1.2 本机文件

| 路径 | 内容 |
| :--- | :--- |
| `{appData}/taudesign/mcp-gateway.json` | discovery（port/token/flags/activeProjectId） |
| `{appData}/taudesign/project-registry.json` | `{revision, projects: ProjectMeta[]}` |
| `{appData}/taudesign/live-snapshot.json`（可选） | 当前打开工程快照；或仅存内存 |

`appData`：`app.path().app_data_dir()`。

---

## 2. Sprint 切片

### Sprint A0 — 网关骨架（0.5–1d）

**代码**

- 新建 `src-tauri/src/mcp/mod.rs`、`gateway.rs`、`auth.rs`、`discovery.rs`
- `Cargo.toml`：现有依赖无独立 tokio/axum——新增 `tokio`（macros/rt-multi-thread）、`axum`（或 `hyper`）、`rand`；注意与 Tauri 2 / reqwest 0.13 的 tokio 版本对齐，避免双 runtime  
- `lib.rs` `setup`：`mcp::init(app.handle())`；`invoke_handler` 注册 §1.1 命令；**在 Tauri 的 async runtime 上 `spawn` 网关**，禁止再起冲突的多线程 runtime（若冲突则改 `tauri::async_runtime::spawn` + hyper）
- 监听：`127.0.0.1`，端口 `41737..=41747` 依次 `bind`
- `POST /mcp` 先实现 echo：`initialize` 返回 protocol version + capabilities（tools+resources）
- 非 loopback / 错 token → 401/403
- 单测：`auth.rs`、端口选择（可用 `#[cfg(test)]`）

**完成定义**：

1. 本机 `curl` + Bearer 走通 `initialize` / `tools/list`（含 `ping` stub）  
2. discovery 文件存在；启停网关 10 次无 listener 泄漏  
3. **Host 门禁（P0-5）**：Cursor **或** Claude Code 配上 HTTP MCP，完成 `initialize` + `tools/list`；若需 SSE/Session 头，本 Sprint 内补齐，**不得留到 A4**

### Sprint A1 — Registry 镜像 + list_projects（0.5d）

**代码**

- `src/services/agentMcp/registryMirror.ts`：`listProjects()` → `invoke('mcp_publish_registry', { revision, projects })`
- 挂载点：`useWorkspaceStore.refresh` / `upsertMeta` / `removeMeta` / 打开管理页 `useEffect` 成功后调用
- Rust：落盘镜像；tool `list_projects`；resource `taudesign://projects`
- Meta 字段白名单：`id,name,deviceProfile,frameWidth,folderPath,updatedAt,screenCount`（禁止 coverImage/previewHtml 进 list 以控体积——preview 过大）

**完成定义**：管理页有工程时，MCP `list_projects` 与 UI 列表 id 一致；无打开工程亦可 list。

### Sprint A2 — Disk 读 + projectId 解析（1d）

**代码**

- `src-tauri/src/mcp/project_read.rs`：按 registry 项 `folderPath` + 复用 `project_fs::project_read_text` 读 `project.json`、`screens/{id}.html`
- 解析 `project.json` 得到 screenOrder / settings.device / designSystem（只取 MCP 需要字段）
- Tools：`get_project_overview`、`get_screen`
- Resources：`taudesign://project/{id}`、`.../screens`、`.../screens/{screenId}`、`.../tokens`（tokens：从 project.json 的 designSystem + 设备切片；**白名单** Phase A 可先返回 `classWhitelist: []` 并注明 `partial`，A2.1 补全——见风险）
- 解析 `projectId`：args > URI >（仅 `openInUi`）`uiOpenProjectId`；否则 `project_id_required`（P0-1）  
- `folderPath` 二次校验：须落在 registry 项且目录含 `project.json`（防镜像篡改）  
- **A2-legacy（P0-4）**：无 `folderPath` → `mcp_legacy_project_read` 经 FE 读 localStorage；失败 `not_found`  
- `taudesign://active`、`taudesign://contracts`  
- 统一响应包装含 `projectId`、`source`、`openInUi`、`registryRevision`

**完成定义**：停在管理页（`openInUi=false`）未传 id → `project_id_required`；传复制的 id 可读 HTML；legacy 工程可读。

### Sprint A2.1 — Token 白名单（0.5d，可紧随 A2）

**代码**

- FE：`extractClassWhitelist` + `compileTokensToCss` 结果写入镜像旁路，或 live/disk 时由 Bridge 计算后塞进 snapshot
- 推荐：disk 读时 Rust **不**复刻 CSS 编译；overview/tokens 对 disk 工程返回 designSystem JSON 原文 + FE 预计算的 whitelist 缓存文件  
  `{appData}/taudesign/whitelist-cache/{projectId}.json`（打开或保存工程时由 FE 更新）

**完成定义**：CHK-MCP-A07 tokens 白名单非空（文件夹工程）。

### Sprint A3 — Live Bridge（0.5–1d）

**代码**

- `src/services/agentMcp/bridge.ts`：从 `useProjectStore` 序列化 `{projectId,screens.html,overrides,designSystem,selection,dirty}`
- 打开工程成功 / `saveProject` / 选区变更（节流 300ms）→ `mcp_publish_live_snapshot`
- 回工程列表 → `mcp_clear_live_snapshot`
- Rust：同 id 请求优先 live；超时或缺失 → disk + `source`

**完成定义**：未保存改文案后 MCP 读到新文案（`source: memory`）。

### Sprint A4 — 设置页 + Host 配置（0.5d）

**代码**

- `AIProviderModal`（或并列 Settings）增加 tab `mcp`
- `McpSettings.tsx`：总开关（默认开）、写入开关（默认关，Phase A 可灰显「Phase B」）、Token 轮换、三块复制按钮、状态（port/activeProjectId）
- i18n zh/en
- 总开关关：`mcp_set_enabled(false)` 停服 → `mcp_disabled`

**完成定义**：CHK-MCP-A01/A02/A08 手工路径可走。

### Sprint A5 — Phase A 验收（0.5d）

对照 `check.md` Phase A + U01；写 `doc/agent-mcp/test.md` 证据（命令、截图路径、Host 名称）。

---

### Sprint B1 — writeEnabled + set_text_by_nid（Live）（1d）

**代码**

- Tool 校验 `writeEnabled`
- Live：事件到 FE → `inspectText`/`setTextByNid` → `useHistoryStore.commit('[mcp] …')` → 更新 store → 既有 save
- 单测：`test/agent_mcp_text.test.ts` 覆盖 editable / not_editable

**完成定义**：CHK-MCP-B01/B02/B04/B05。

### Sprint B2 — Headless 写（1–2d）**【风险最高 · P0-2】**

**代码**

- `src/services/agentMcp/headlessSession.ts`：**独立** `HeadlessProjectSession`  
  - 复用 `ProjectRepository` + `historyPersistence` / `flushHistorySave`  
  - **禁止** `useProjectStore.loadProjectDocument` / 污染全局 History 单例  
- 序列：`acquireLock(folderPath)` → load doc+history → mutate（textNode）→ `commit('[mcp]…')` → atomic save → unlock  
- Rust `tools/call` → `mcp_headless_apply` 事件到 FE → 回传结果；超时 `bridge_unavailable`  
- 若 `openInUi && same projectId`：**改走 Live**，禁止并行 headless  
- 无 `folderPath` → `migrate_required`  
- 同 projectId 全局串行（Rust gate + FE mutex）

**完成定义**：CHK-MCP-B03/B06；管理页写另一工程不改动 UI 内存中的「上次打开」工程。

### Sprint B3 — selection resource（0.25d）

仅 `openInUi` 填 `activeScreenId`/`selectedNid`；否则 null。

### Sprint C — overrides / token patch（1–1.5d）

复用检查器 sanitize、`setOverride`、designSystem patch + tokenLint；全部 History。

### Sprint D — 打磨（可选）

「复制给 Agent」上下文块；Codex 模板校对；指标日志。

---

## 3. Live Snapshot 契约（JSON）

```json
{
  "revision": 12,
  "projectId": "…",
  "folderPath": "/…/x.aidesign",
  "dirty": true,
  "settings": { "deviceProfile": "pc", "colorMode": "light", "frameWidth": 1440 },
  "screenOrder": ["screen-1"],
  "screens": { "screen-1": { "id": "screen-1", "name": "Home", "htmlContent": "<!…>" } },
  "overrides": {},
  "designSystem": {},
  "classWhitelist": ["btn", "card"],
  "selection": { "activeScreenId": "screen-1", "selectedNid": "a1b2c3d4" },
  "updatedAt": "ISO-8601"
}
```

**冻结决策**：Live 快照 **只写** `{appData}/taudesign/live-snapshot.json`（禁止「仅内存」分叉）；IPC 只通知 `revision`。选区变更不得无脑全量重写所有 screens（按 dirty screen 增量或 debounce）。

---

## 4. MCP 协议最小集

| Method | 实现要点 |
| :--- | :--- |
| `initialize` | `protocolVersion` 钉死文档化版本；`capabilities.tools/resources` |
| `tools/list` | 名称/描述/inputSchema（JSON Schema） |
| `tools/call` | 返回 `content: [{type:"text", text: JSON.stringify(result)}]`；错误用 isError + 统一 error code |
| `resources/list` | 模板 URI |
| `resources/read` | uri → text |

Streamable HTTP：A0 先实现 **单 POST JSON-RPC**；**A0 Host 门禁**若失败，同 Sprint 补 SSE / Session 头（P0-5）。`protocolVersion` 钉死常量并写入 STATUS；`tools/list` 的 `inputSchema` 不得空 stub。

---

## 5. 前端挂载清单

| 时机 | 动作 |
| :--- | :--- |
| Rust `setup` | 默认起网关（BR-10） |
| App 首帧（桌面） | **强制** `mcp_publish_registry`（P0-3）；`isTauri()` 守卫 |
| 所有 `upsertMeta` / `removeMeta` | 经 wrapper 触发镜像（审计调用点清单） |
| openProject → workspace | `mcp_set_ui_context({openInUi:true, uiOpenProjectId})` + live 快照 |
| `backToManager` | `mcp_set_ui_context({openInUi:false})` + `mcp_clear_live_snapshot` |
| html/selection/tokens 变更 | 仅 openInUi：节流写 live 文件 + revision |
| 设置 Tab `mcp` | McpSettings；写入开关 Phase A **展示但禁用** + tooltip |

---

## 6. 测试计划

| 层 | 内容 |
| :--- | :--- |
| Rust unit | auth、port bind、projectId resolve、registry 解析 |
| FE unit | setTextByNid bridge、project_id 默认、headless migrate_required |
| 手工 | Cursor 或 Claude Code 配 HTTP MCP；复制 id；管理页只读；打开工程 live；关 MCP |
| 守门 | `pnpm test` / `type-check` / `build`；`cargo test`（mcp 模块） |

---

## 7. 明确不做（本 Dispatch）

- 独立 `taudesign-mcp` daemon  
- ACP  
- 无 projectId 猜最近工程  
- Gateway 内直接 `write` HTML 文件  
- Phase A 开放 writeEnabled  

---

## 8. 人力与顺序（建议）

```text
A0 → A1 → A2 → A2.1 → A3 → A4 → A5
                ↓
         （Host 实测补传输）
B1 → B2 → B3 → C → D
```

关键路径工期约 **4–6 个工作日**（含 Phase A 验收）；B2 headless 另加 **1–2 日**缓冲。

---

## 9. 开工检查表（第 0 天）

- [ ] 确认桌面 `app_data_dir` 路径（macOS/Windows）  
- [ ] `cargo tree -i tokio`；选定 axum vs hyper，**只用** `tauri::async_runtime`  
- [ ] **A0 Host 门禁**：Cursor 或 Claude Code `initialize` + `tools/list` 实测（记版本号）  
- [ ] 确认 `backToManager` 后 MCP 默认解析不落到旧工程（P0-1 思维实验）  
- [ ] 审计 `upsertMeta`/`removeMeta` 全调用点  
- [ ] 分支：`feat/agent-mcp`  
