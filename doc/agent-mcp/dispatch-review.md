# Agent MCP Bridge — Dispatch 方案评审

> **评审对象**：[dispatch.md](./dispatch.md)  
> **对照**：[spec.md](./spec.md)、[check.md](./check.md)、[task.md](./task.md)、代码库现状（`Cargo.toml`、`useWorkspaceStore`、`project_fs` 等）  
> **评审日**：2026-03-02  
> **评审性质**：方案审阅（不含代码实现）

---

## 裁决

**有条件通过**

Dispatch 与 D36 修订后的 spec（registry + `projectId`、默认启网关、废止 BR-01/02）主线一致，Sprint 切片与「Rust 网关无业务真相」「Live 快照落文件」等决策合理。但在 **目标锚定语义**、**Headless 与全局 Store 隔离**、**冷启动 registry**、**Host 传输兼容性** 四处存在会在 Phase A 验收直接打脸的缺口，需先修订 dispatch 再开工。

---

## P0 阻塞项（编码前必须修订）

### P0-1：`activeProjectId` 与「UI 已打开工程」语义不一致

**现象（代码现状）**

- `useWorkspaceStore.backToManager()` 仅 `set({ view: 'manager' })`，**不**清空 `activeProjectId`；`useProjectStore` 内仍保留上一工程内存态（`saveProject` 后未 unload）。
- Dispatch §A2 写：`projectId` 解析为 `args > URI > activeProjectId`。
- Spec §3.1 / CHK-MCP-A03：停在工程管理页、**未传 id** 的 overview 应返回 `project_id_required`（不是默认上一工程）。

**后果**

- 管理页场景下 Agent 省略 `projectId` 会误绑「上次打开的工程」，破坏 BR-09 与 A03 验收。
- `openInUi` / Live-first / selection 会误判为仍打开，与 spec §3.3、§6.1 矛盾。

**要求**

- 冻结 **`openInUi := (view === 'workspace' && activeProjectId === projectId)`**（或等价：`backToManager` 时把 discovery 的 `activeProjectId` 置 `null` 且 Rust 默认解析只看「UI 打开」标志，而非裸 `activeProjectId`）。
- `mcp-gateway.json` 的 `activeProjectId` 必须与 `openInUi` 同步更新（`openProject` / `backToManager` / `sourceEditing` 切换均需列入 §5 挂载表）。

---

### P0-2：Headless 写路径未定义与 `useProjectStore` 全局单例的隔离

**现象**

- B2 建议「不切换 UI 路由」+「载入临时 ProjectState」，但现有载入/保存/History 全挂在 **`useProjectStore` + `useHistoryStore` 单例**（`loadProjectDocument`、`commit`、`saveProject`、`loadHistoryForProject`）。
- 用户在管理页时 Store 仍可能是上一工程；对 **另一** `projectId` 做 headless 写会污染内存或串 History。

**后果**

- CHK-MCP-B03（未打开工程写 + 再打开 Undo）与 C-5 无法保证；存在静默覆盖当前内存工程风险。

**要求**

- Dispatch 必须二选一并写清 API：
  1. **`HeadlessProjectSession` 独立对象**（推荐）：复用 `ProjectRepository` + `historyPersistence` 管道，**不**调用 `useProjectStore.loadProjectDocument`；或
  2. **借用-恢复模式**：写前 snapshot 全局 store，写完 restore（需列锁与 `navigationRevision` 护栏）。
- 补充：**工程 lock**（`ProjectRepository.acquireLock`）在 headless 与 UI 打开同盘工程时的互斥策略（与 B2「UI 已打开同 id 走 Live」一致）。

---

### P0-3：冷启动 registry 镜像空窗

**现象**

- §1 拓扑写「App 启动无需 FE：Rust 默认起网关」；§5 挂载表亦同。
- A1 镜像由 FE `refresh` / `upsertMeta` 触发；**首次安装或镜像文件缺失** 时，网关可先 accept 连接但 `list_projects` 为空。

**后果**

- 违背 spec §4.4「启动同步」精神；Agent 在 App 刚起几秒内 `list_projects` 失败/空列表。

**要求**

- 在 `App.tsx`（或 Tauri `setup` 后首帧）**强制** `mcp_publish_registry`；Rust 在 `list_projects` 返回中附带 `registryRevision`，镜像缺失时返回明确 `registry_stale` 或阻塞 listen 直至首包（择一写进 dispatch）。
- 开工检查表增加：**删除 `project-registry.json` 后重启** 的手工用例。

---

### P0-4：Phase A 未迁移工程（无 `folderPath`）只读路径缺失

**现象**

- Spec §3.3：注册表有无 `folderPath` 时，读可走 **localStorage 遗留正文**；写才 `migrate_required`。
- Dispatch A2 仅 `project_read.rs` + `folderPath` + `project_fs`，**无** localStorage 回退与 FE 协作说明。

**后果**

- 旧工程在管理页复制 id 后 MCP 只读失败，与 spec 成功标准 §13.1 及「列表 id 仍可用」不一致。

**要求**

- 增补 Sprint：**legacy read bridge**（Rust 识别无 `folderPath` → `emit` FE 读 `projectKey(id)` / cache，或 Phase A 明确 **Out of Scope** 并在 spec/check 同步降级——二者只能选其一，不能沉默省略。

---

### P0-5：Host 传输验证门禁过晚

**现象**

- §4 写「A0–A2 不阻塞 SSE；A4 验收再补」；§9 开工表写「Host 实测补传输」在 A2 之后。

**风险**

- Cursor / Claude Code 当前 HTTP MCP 可能要求 **Streamable HTTP + SSE**（或特定 `MCP-Session-Id` / 单端点行为），仅 POST JSON-RPC Echo 在 A5 才发现会导致 **整 Phase A 返工**。

**要求**

- 将 **「单 Host 最小连通」** 前移到 **A0 完成定义** 或 **A0 与 A1 之间硬性门禁**（含 `initialize`、`tools/list`、Bearer）。
- Dispatch §4 增加：**失败时的降级策略**（文档化 Cursor `mcp.json` 字段样例；禁止假设与 OpenAI MCP 参考实现 100% 一致）。

---

## P1 缺口 / 与 spec 不一致

| ID | 项 | 说明 |
| :--- | :--- | :--- |
| P1-1 | `ping` Tool 排期 | Spec §6.2 P0 含 `ping`；Sprint 未单列，易漏 CHK-MCP-A08 健康检查叙事。建议并入 A0/A2 与 discovery 字段联动。 |
| P1-2 | 响应元数据 | Spec §4.3 要求 **`projectId`、`source`、`openInUi`**；Dispatch 工具返回 schema 未冻结，建议在 §4 或 §3 增加统一 `McpProjectPayload` 包装。 |
| P1-3 | `registryRevision` | Spec §4.4 要求 Tools 带回；A1 有 `revision` 字段但未规定回传路径。 |
| P1-4 | Headless 触发条件 | B2 写「Rust tool → 事件 → FE」；未说明 **Webview 未加载 / 设置页纯后台** 时写失败错误码（建议 `bridge_unavailable`）。 |
| P1-5 | `writeEnabled` 一致性 | 仅 Rust 旗标不足：discovery、`mcp_set_write_enabled`、设置 UI、tool 校验需**单源**（建议 discovery 权威 + FE 只读展示）。 |
| P1-6 | Discovery 进程退出 | Spec §7：关闭 App 标记 stale；Dispatch 未写 crash 后 stale `pid` 检测（Agent 连僵尸端口）。建议在 `discovery.rs` 加 `pid` 存活检查或启动时清端口。 |
| P1-7 | Token 白名单 A2.1 | 依赖 `whitelist-cache/{projectId}.json` 合理，但需写清：**首次从未打开过的文件夹工程** MCP 读 tokens 是否允许 `partial` 直至用户打开一次——与 CHK-MCP-A07 冲突时需验收例外文案。 |
| P1-8 | `project_fs` 路径信任 | Registry 镜像中的 `folderPath` 必须由 Rust **二次校验**（存在、为目录、含 `project.json`），防篡改镜像指向越界路径；Dispatch A2 应引用 `controlled_directory` + 注册表白名单，禁止任意绝对路径工具化。 |
| P1-9 | Live 查询与 headless 读并发 | §1.1 `mcp_request_live` + 2s 超时合理；未写 **同工程 headless 写进行中** 时读是否强制 disk（避免半写入快照）。 |
| P1-10 | task.md 路径命名 | task 列 `mcp_gateway.rs` 根级；dispatch 列 `mcp/mod.rs`——开工前统一，避免双文件漂移。 |
| P1-11 | Web 非 Tauri | Spec §7 隐藏 MCP；Dispatch 未写 FE `isTauri()` 守卫（`registryMirror`、`bridge`  no-op）。 |
| P1-12 | Phase A 写入开关 UI | A4 写写入开关可灰显「Phase B」；Spec §7 要求三态微标含「只读开」——Phase A 仍应展示写入开关（禁用 + tooltip），而非隐藏，以免与 BR-08 产品语义不一致。 |

---

## P2 细节 / 可改进项

- **§1.2 `live-snapshot.json`「或仅存内存」**：与 §3「冻结决策：优先写 appData 文件」并存，建议删除「或仅存内存」避免实现分叉。
- **§6 测试**：`headless.ts` 单测可行，但 History 集成更适合 **薄 E2E**（invoke 模拟 tool call）; 可注明不替代 CHK-MCP-B03 手工证据。
- **`GET /healthz` 无鉴权**：loopback 可接受；若实现，文档注明不得泄露 token/port（仅 `ok`）。
- **节流 300ms live 写入**：大工程频繁选区变更可能仍压盘；可加「dirty + revision bump debounce」说明。
- **`mcp_get_client_config`**：Codex/AGY 模板未在 Sprint D 前占位，A4 可先只做 Cursor + Claude Code 两段，避免过度承诺。
- **Cargo 依赖**：`reqwest 0.13` 已拉 tokio 树；Dispatch 已提对齐，建议开工表增加 **`cargo tree -i tokio` 一次截图** 进 `test.md`。

---

## 专项风险标注

### R-Tauri：异步 Runtime + 内嵌 HTTP Server

- 现状：`src-tauri` **无** `tokio` / `axum`；仅有 `tauri::async_runtime::spawn_blocking` 等局部用法。
- Dispatch 方向正确：`tauri::async_runtime::spawn` + 单 runtime；**禁止** `#[tokio::main]` 第二 runtime。
- 额外风险：WKWebView 主线程与 axum accept loop 争用；大响应序列化建议 `spawn_blocking`。**网关 `stop`/`drop`** 须与 `mcp_set_enabled(false)` 可重复调用（无 listener 泄漏）。
- 建议补丁：A0 增加 **「仅 bind loopback + 启停 10 次」** 稳定性小测。

### R-Live：快照体积与刷新频率

- 单屏 HTML 可达数 MB；§3 冻结走 `appData` 文件 + revision 通知是正确的。
- 风险：**每次 keystroke 若触发全量 `htmlContent` 重写** 会卡 UI 与 SSD；须写清与 `saveProject` / dirty 旗标协同，选区变更不应全量重写所有 screens。
- MCP 读大 HTML：`get_screen` 应对 `project_read_text_limited` 或分块策略有上限说明（防 Agent 一次拉爆内存）；spec §8 性能仅定性。

### R-Headless：History 与落盘

- 最高风险 Sprint（Dispatch 已标）——除 P0-2 外：
  - 须走 **`ProjectRepository.save` + `history/` 原子管线**，禁止 Rust 直接改 `screens/*.html`（Dispatch §7 已禁止，需在 B2 步骤列表再强调一次）。
  - CHK-MCP-B03 要求 **关闭 App 再开仍可 Undo**：依赖 `flushHistorySave` / `loadHistoryForProject` 与 headless 同一 `projectId` 路径。
  - **并发写同一 `projectId`**：FE mutex 必要；多 Agent 实例同时连网关时需 Rust 层 queue 或 `409 conflict`。

### R-Registry：镜像与 localStorage 双写

- `upsertMeta` 在 `projectRegistry.ts` 直写 localStorage；镜像挂钩点写 `useWorkspaceStore.refresh` **不够**——凡调用 `upsertMeta` / `removeMeta` 的路径（含 `useProjectStore` 保存后更新 meta）都需触发 `mcp_publish_registry`，否则 UI 列表与 MCP 列表分叉。
- 建议在 dispatch §5 增一行：**「所有 `upsertMeta`/`removeMeta` 调用点审计清单」**（或 centralized wrapper）。

### R-MCP：Streamable HTTP vs Cursor 实需

- Spec 冻结 Streamable HTTP；Dispatch 自研最小子集 + 延后 SSE **有风险**。
- Cursor 侧常见配置为 **HTTP URL + Headers**；具体是否必须 SSE、是否支持 batch JSON-RPC、是否需 `protocolVersion` 精确匹配，**必须以本机 Cursor 版本实测为准**（P0-5）。
- 「对外仍称 MCP」合规：Host 若校验 JSON Schema 严格，`tools/list` 的 `inputSchema` 不能 stub 空对象。
- Claude Code 与 Cursor 可能行为不同：A8 验收「至少一家」应记名版本号进 `test.md`。

---

## 对 dispatch.md 的具体补丁建议（文件/章节级）

| 章节 | 建议修改 |
| :--- | :--- |
| **§1.1 IPC** | 新增 `mcp_set_active_context { activeProjectId, openInUi }` 或由现有命令扩展；`backToManager` 必须调用并清空 live + discovery active。 |
| **§1.1** | 补充 `mcp_headless_apply`（Rust→FE 写操作一次性 RPC，带 timeout / error code）。 |
| **§5 挂载表** | 增加：`App mount` → 首帧 `mcp_publish_registry`；`backToManager` → `mcp_clear_live_snapshot` + **active 清空**；`upsertMeta` 包装点 → registry 镜像。 |
| **§2 Sprint A0** | 完成定义加入：**Cursor 或 Claude Code `initialize` 实测通过**；`ping` stub。 |
| **§2 Sprint A2** | 增加「`openInUi` 判定」子任务；`projectId` 默认规则改为「仅当 `openInUi` 时允许省略 id」。 |
| **§2 Sprint A2** | 新子节 **A2-legacy**：无 `folderPath` 的只读桥接，或显式声明 Phase A 不支持并链到 spec 修订。 |
| **§2 Sprint B2** | 重写为「HeadlessProjectSession」序列图：lock → load doc + history → mutate → commit `[mcp]` → save → unlock；禁止 touch `useProjectStore` unless UI open。 |
| **§3 Live Snapshot** | 删除「或仅存内存」；规定 **按 screen 增量** 或全量阈值（如 >512KB 才写文件）。 |
| **§4 MCP 协议** | 冻结 `protocolVersion` 常量；错误体 `{ code, message, hint?, projectId? }`；`tools/call` 成功 JSON 必须含 `source`/`openInUi`。 |
| **§4** | SSE 从「A4 补丁」改为「A0 探测 + A1 必达其一：POST-only 或 POST+SSE」。 |
| **§6 测试** | 增：**CHK-MCP-A03 自动化夹具**（mock discovery `openInUi:false`）；registry 冷启动用例。 |
| **§9 开工检查表** | 增：`cargo tree -i tokio`；审计 `upsertMeta` 调用点；确认 `backToManager` 后 MCP overview 无 id 行为。 |
| **§7 明确不做** | 可增：「Phase A Rust 直写 HTML / 绕过 History」——与 spec 呼应，防实现捷径。 |

---

## 与 check.md / task.md 对齐度

| 文档 | 对齐情况 |
| :--- | :--- |
| **check.md Phase A** | A03/A05/A06/A07 依赖 P0-1、P0-3、P0-4、A2.1 策略，当前 dispatch **未充分覆盖**。 |
| **check.md Phase B** | B03/B06 依赖 P0-2 headless 隔离与 lock 策略。 |
| **task.md** | 任务拆分与 Sprint 基本一致；T-MCP-09 应在 task 描述中引用 **HeadlessSession 隔离设计**（待 dispatch 补图后更新）。 |

---

## 评审结论摘要

Dispatch 可作为 **Phase A→B 实施的骨架稿**，但须在编码前闭合 **五条 P0**（尤其 **openInUi 语义** 与 **Headless 与全局 Store 隔离**）。修订后建议重新走一遍 CHK-MCP-A03/A06 的思维实验与 **Host 传输 A0 门禁**，再冻结 Sprint A0 开工。

**建议下一动作**：按上表补丁更新 `dispatch.md` → 在 `task.md` 增补 T-MCP-02a（openInUi/discovery 同步）、T-MCP-09a（HeadlessSession 设计）→ 再启动 `feat/agent-mcp` 分支实现。

---

*评审人：Agent（方案审阅子任务）· 未修改业务代码*