# Agent MCP Bridge 功能规范（详细方案）

> 决策日：2026-03-02（修订：取消 BR-01 / BR-02）  
> 决策编号：**D36**  
> 范围前提：**Code Agent → Designer 单向读写**（不做 Designer 驱动 Agent / ACP）

---

## 1. 背景与目标

TauDesign 已是本地工程权威源（`*.aidesign/`、`data-nid`、Token 白名单、History）。Codex / Claude Code / Cursor / AGY 等 Code Agent 需要：

1. **读**：工程结构、画框 HTML、Token、设备档位、选中上下文（若该工程正在 UI 打开）；  
2. **写（受限）**：按 nid 改文本/覆盖样式/必要时改 Token，且可 Undo。

**目标**：Designer 提供标准 **MCP Server**，Agent 以 Host 连接；用 **`projectId`（及可选 screenId/nid）显式锚定目标**，不依赖「必须先在 UI 打开工程」。

**非目标**：

- ACP / 内嵌 Agent 面板 / 拉起 `claude`/`codex` 会话  
- Designer 作为 MCP Host  
- 多人远程共享网关  
- 整页正则 HTML 替换、绕过 History 静默写盘  
- ~~强制用户每次手动「启用 MCP」才监听~~（已取消原 BR-01）  
- ~~无打开工程即全面拒绝业务 API~~（已取消原 BR-02）

---

## 2. 范围边界

### In Scope

| 项 | 说明 |
| :--- | :--- |
| 本机 MCP Gateway | 随桌面应用启动默认监听 `127.0.0.1` Streamable HTTP；设置页可关闭 |
| 工程注册表寻址 | `list_projects`；按 `projectId` 读/写已注册工程（文件夹工程走 `project_fs`） |
| Resources | 工程摘要、画框、Token+白名单、选区（仅当该工程为 UI 活动工程时有 live 选区） |
| Tools | 列表/概览/读页；文本 by nid；L4 overrides；可选 Token patch |
| 鉴权 | 本机会话 Bearer；拒绝非 loopback |
| 发现与配置 | 设置页复制各 Host MCP 配置；工程列表 **复制项目 ID**（已实现） |
| 审计 | 写操作 History label 前缀 `[mcp]` |

### Out of Scope

| 项 | 说明 |
| :--- | :--- |
| ACP Client | 反向驱动 Agent |
| 独立 stdio daemon | 不做。Host 用 sidecar `taudesign-mcp-proxy`（NDJSON）转发到应用内 HTTP 网关 |
| 云端 MCP | 不出网暴露网关 |
| 未注册路径随意打开 | 不接受任意绝对路径扫盘；必须是注册表内 `projectId`（或后续显式「打开文件夹并注册」工具，本期不做） |
| UI 完全退出后的常驻守护进程 | **本期不做**独立 daemon；网关生命周期仍绑定桌面进程（见 §14 审核） |

---

## 3. 目标锚定模型（替代原 BR-01 / BR-02）

### 3.1 谁是「当前目标」

| 优先级 | 规则 |
| :--- | :--- |
| 1 | Tool/Resource 显式传入或 URI 中的 **`projectId`** |
| 2 | 未传 `projectId` 且 UI 有打开工程 → 默认该工程（`activeProjectId`） |
| 3 | 未传且 UI 无打开工程 → `project_id_required`（附 `hint`: 先 `list_projects` 或从工程列表复制 ID） |

**禁止**：无 id 时猜测「最近更新的工程」或扫描整盘。

### 3.2 用户如何把目标告诉 Agent

1. **复制项目 ID**（工程管理页卡片 `⋯` → 已实现）→ 粘贴进 Agent 对话。  
2. Agent 调 `list_projects`，按 name 匹配后使用返回的 `id`。  
3. 若用户已在 UI 打开工程，可省略 id，Agent 用 overview 默认活动工程。

### 3.3 打开态 vs 未打开态

| 状态 | 读 | 写 | selection |
| :--- | :--- | :--- | :--- |
| UI 打开且 `projectId` 匹配 | **Live-first**（内存），超时降级磁盘 | Live + History（C-5） | 可用 |
| 仅注册表有、UI 未打开 | **Disk**（`folderPath` + `project.json` / `screens/*`） | **Headless load**：载入内存会话 → History → 写回工程目录；若仅 localStorage 未迁移工程则 `migrate_required` | 恒为 null |
| 注册表无此 id | `not_found` | `not_found` | — |
| 无 `folderPath`（未迁移） | 可读 localStorage 正文（若仍存在） | 写前要求迁移或返回 `migrate_required` | — |

### 3.4 业务规则（现行）

| ID | 规则 |
| :--- | :--- |
| BR-03 | 所有写 Tools 必须经 History commit / checkpoint（C-5）；含 headless 载入会话 |
| BR-04 | 文本写回经 `setTextByNid` / `inspectText`（D10） |
| BR-05 | 类名不得逃出白名单（`tokenLint`） |
| BR-06 | 设备档位只读（D8） |
| BR-07 | 不得经 MCP 外泄 AI Provider Key |
| BR-08 | **写入**默认开启（`writeEnabled=true`）；用户可在设置关闭；MCP 总开关默认开（BR-10） |
| BR-09 | 目标必须由 **`projectId` 显式或 UI 活动工程默认** 确定；禁止无 id 猜工程 |
| BR-10 | 网关**默认随应用启动**；用户可在设置关闭。关闭后拒绝连接。**不**要求每次手动「启用」才能用 |
| BR-11 | `list_projects` 仅返回本机工作区注册表元数据（id/name/device/path/updatedAt），不含 Provider 密钥 |

~~BR-01~~、~~BR-02~~：**已废止**（2026-03-02）。

### 3.5 用户故事

1. 工程师从工程列表复制 project id，在 Claude Code 中让 Agent 读取该工程全部画框与 Token 并实现前端。  
2. Designer 停在工程管理页（未进入画布）时，Agent 仍可用 id 读磁盘工程。  
3. 工程师开启写入后，Agent 按 nid 改文案；Undo 在之后打开该工程时可回放（headless 写入必须落入该工程 `history/`）。  
4. 用户关闭 MCP 总开关后，本机 Agent 无法再连。

---

## 4. 总体架构

```text
┌──────────────────────┐   Streamable HTTP + Bearer   ┌──────────────────────────────┐
│ Codex / Claude Code  │ ───────────────────────────► │ TauDesign MCP Gateway (Rust)  │
│ Cursor / AGY         │     projectId in args/URI     │  auth · list · dispatch        │
└──────────────────────┘                               │         │                      │
                                                       │    ┌────┴─────┐                │
                                                       │    ▼          ▼                │
                                                       │ Registry   Live Bridge         │
                                                       │ + project_fs  (若 UI 打开同 id) │
                                                       │    │          │                │
                                                       │    └────┬─────┘                │
                                                       │         ▼                      │
                                                       │  Headless ProjectSession       │
                                                       │  (读盘/写 History/落盘)         │
                                                       └──────────────────────────────┘
```

### 4.1 组件职责

| 组件 | 职责 |
| :--- | :--- |
| **MCP Gateway** | 默认启动监听；鉴权；MCP 路由 |
| **Registry Reader** | 读工作区工程列表（桌面侧需能访问与 Webview 同源的 registry；见 §4.4） |
| **Disk Snapshot** | 按 `folderPath` 读 `project.json` / `screens/{id}.html` |
| **Live Bridge** | UI 打开工程时的内存快照与选区 |
| **Headless Session** | 未打开时的受控载入/写入/保存（遵守 C-5） |
| **McpSettings** | 总开关（默认开）、写入开关（默认关）、Token、复制 Host 配置 |
| **工程列表** | 复制项目 ID（已交付） |

### 4.2 传输（冻结）

Streamable HTTP @ `127.0.0.1`。Host 推荐 stdio sidecar（NDJSON → HTTP）。能力面：Resources + Tools。

### 4.3 读一致性

| 条件 | 策略 |
| :--- | :--- |
| `projectId === UI 打开工程` | Live-first；超时 → disk + `source: disk` |
| 否则 | disk（或 localStorage 遗留正文）+ `source: disk` |
| 响应元数据 | 一律带 `projectId`、`source`、`openInUi: boolean` |

### 4.4 注册表访问（实现约束）

Webview 内 registry 在 `localStorage`（`ai_designer_workspace_v1`）。Rust Gateway **不能**直接读 WKWebView localStorage。

**冻结方案**：

1. App 启动 / 列表变更时，前端把 registry **镜像**写到  
   `{appData}/taudesign/project-registry.json`（及可选每项 folderPath）；  
2. Gateway 只读该镜像；  
3. 镜像与 UI 短暂不一致时，Tools 以镜像为准，并返回 `registryRevision`；打开工程后 Live 覆盖同 id。

---

## 5. 发现、端口与鉴权

### 5.1 监听

- `127.0.0.1`；端口窗口 `41737–41747`  
- 发现文件 `{appData}/taudesign/mcp-gateway.json`：

```json
{
  "version": 1,
  "pid": 12345,
  "port": 41737,
  "baseUrl": "http://127.0.0.1:41737",
  "token": "<random-32B-hex>",
  "enabled": true,
  "writeEnabled": true,
  "activeProjectId": null,
  "updatedAt": "ISO-8601"
}
```

`activeProjectId`：UI 当前打开工程（可 null）；**不是**唯一可访问工程。

### 5.2 鉴权

Bearer Token；非 loopback → 403；可疑 Origin → 拒绝。

### 5.3 Host 配置

设置页一键复制 Cursor / Claude Code / Codex HTTP MCP 片段（url + Authorization）。端口/Token 变更后需重新复制。

---

## 6. 数据流与契约

### 6.1 Resources

| URI | 内容 |
| :--- | :--- |
| `taudesign://projects` | 注册表列表（同 `list_projects`） |
| `taudesign://project/{projectId}` | 单工程元数据 + openInUi |
| `taudesign://project/{projectId}/screens` | 画框列表 |
| `taudesign://project/{projectId}/screens/{screenId}` | 完整 HTML（含 data-nid） |
| `taudesign://project/{projectId}/tokens` | Token + classWhitelist |
| `taudesign://project/{projectId}/selection` | 仅 `openInUi` 时有选区；否则字段 null + `detail: not_open_in_ui` |
| `taudesign://contracts` | 全局契约说明（nid、无 Tailwind、须带 projectId 等） |
| `taudesign://active` | 快捷：当前 UI 打开工程的 project resource；无打开则 JSON `{ "activeProjectId": null }`（**不是错误**） |

兼容：若 Host 调用无 projectId 的短 URI，仅当存在 active 工程时解析到该工程，否则 `project_id_required`。

### 6.2 Tools

| Tool | 参数 | 行为 | 失败 |
| :--- | :--- | :--- | :--- |
| `ping` | — | 健康；返回 enabled/writeEnabled/activeProjectId | — |
| `list_projects` | — | 注册表摘要列表 | — |
| `get_project_overview` | `projectId?` | 元数据+screens+selection+source | project_id_required / not_found |
| `get_screen` | `projectId?`,`screenId` | HTML+元数据 | 同上 |
| `set_text_by_nid` | `projectId?`,`screenId`,`nid`,`text` | textNode + History | write_disabled / not_editable / migrate_required |
| `set_override` | `projectId?`,`screenId`,`nid`,… | L4 + sanitize | write_disabled / lint_fail |
| `apply_token_patch` | `projectId?`,`patch` | Token 合并 + History | write_disabled / invalid_patch |
| `create_project` | `name`,`deviceProfile`,`folderPath?`,`openInUi?` | 文件夹工程 + registry；默认 theme；未传 `folderPath` 时落在应用「默认项目路径」下；`openInUi` 默认 false | write_disabled / invalid_patch |
| `upsert_screen` | `projectId?`,`html`,`screenId?`,`name?` | 受控整页 HTML（nid 注入 + History）；软 lint 警告；**非**正则替换 | write_disabled / invalid_html / migrate_required |

**P0**：ping、list_projects、overview、get_screen、resources 列表、工程列表复制 ID（UI 已做）。  
**P1**：set_text_by_nid + writeEnabled + headless 写回。  
**P2**：set_override、apply_token_patch。  
**P3**：create_project、upsert_screen；gateway 冷启动种子空 registry。

### 6.3 写路径伪代码

```ts
const id = projectId ?? activeProjectId ?? throw project_id_required;
assertWriteEnabled();
const session = id === uiOpenId ? liveStore : await headlessOpen(id); // History 绑该工程
const next = setTextByNid(session.screens[screenId].html, nid, text);
session.commit(`[mcp] 改文案 ${nid}`, forward, inverse);
await session.persist(); // 原子写盘 / 既有 save 管线
```

### 6.4 错误码

`unauthorized` | `forbidden_remote` | `mcp_disabled` | `project_id_required` | `not_found` | `write_disabled` | `migrate_required` | `not_editable` | `lint_fail` | `invalid_patch` | `bridge_timeout` | `internal`

~~`no_open_project`~~：**废止**（由 `project_id_required` / `not_found` / `list_projects` 替代）。

---

## 7. UI/UX

| 界面 | 要求 |
| :--- | :--- |
| 设置 → MCP | 总开关（**默认开**）、写入开关（默认关）、Token 轮换、复制 Host 配置、active 工程展示 |
| 工程列表 `⋯` | **复制项目 ID**（已实现：`workspace.copyProjectId*`） |
| 状态微标 | MCP 关 / 只读开 / 写入开 三态 |
| **画布活动反馈** | Live 写：顶栏徽章 + 画布 loading；目标画框 `MCP` 徽章；`upsert_screen` / 带 screenId 的写成功后 `panToScreen` 居中激活；toast 提示。Headless：仅顶栏/toast「已写磁盘」，不改 viewport |
| 关闭应用 | 网关退出；discovery 标记 stale 或删除 |

Web 非 Tauri：隐藏 MCP 设置。UI 反馈**不得**阻塞 tool oneshot 回执。

---

## 8. 非功能性需求

| 维度 | 要求 |
| :--- | :--- |
| 安全 | loopback + Bearer；写默认关；仅注册表工程；无 Provider Key |
| 性能 | list/overview < 150ms；大 HTML 全量返回但按 screen 拉取 |
| 可靠 | headless 写必须完整 commit+persist 或整笔失败 |
| 兼容 | Cursor + Claude Code 至少一家实测 HTTP MCP |
| 铁律 | D1/D2/D3/D8/D10/C-5/A2 |

---

## 9. 分阶段交付

### Phase A — 只读 + 显式 projectId

1. Gateway 默认启动 + Token + discovery  
2. registry 镜像  
3. `list_projects` + resources by projectId + disk/live 读  
4. `get_project_overview` / `get_screen` / `ping` / `taudesign://active`  
5. 设置页（默认开）+ Host 配置复制  
6. 工程列表复制 ID（**已完成**）

### Phase B — 写入

1. writeEnabled  
2. `set_text_by_nid`（live + headless + History）  
3. selection resource（仅 openInUi）

### Phase C — overrides / Token

### Phase D — 体验

脏标记、Codex/AGY 模板、可选「复制给 Agent」上下文块（id+screens）

---

## 10. 模块规划

| 路径 | 说明 |
| :--- | :--- |
| `src-tauri/src/mcp_gateway.rs` | HTTP 服务 |
| `src-tauri/src/mcp_protocol.rs` | MCP 子集 |
| `src/services/agentMcp/bridge.ts` | Live + 默认 active |
| `src/services/agentMcp/headless.ts` | 未打开工程的载入/保存 |
| `src/services/agentMcp/registryMirror.ts` | 镜像 registry → appData |
| `src/components/settings/McpSettings.tsx` | 设置 |
| `src/components/workspace/ProjectManager.tsx` | 复制项目 ID（已有） |
| `test/agent_mcp_*.test.ts` | 单测 |
| `doc/agent-mcp/*` | 规格与审核 |

允许自研最小 MCP 子集；禁止冒充 MCP 的私有 JSON API。

---

## 11. 风险与缓解

| 风险 | 缓解 |
| :--- | :--- |
| registry 仅在 localStorage | 强制镜像文件；启动与列表变更同步 |
| headless 写破坏 History | 复用同一 History 持久化管线；禁止直接改 HTML 文件 |
| 用户以为复制 id 即可在 App 未运行时用 | 文档+`ping` 失败说明：本期网关随 App；见审核 R-03 |
| 多工程误写 | 写 Tools 响应回显 `projectId`；write 默认关 |
| Token 进 git | 复制配置警示；token 仅用户目录 |

---

## 12. 铁律对照

| 铁律 | 落点 |
| :--- | :--- |
| D1 | MCP 不转发 Provider |
| D2/D3 | 不改沙箱；contracts + lint |
| D8 | device 只读 |
| D10 | set_text_by_nid |
| C-5 | live/headless 均 commit |
| A2 | disk 经 project_fs；保存原子写 |

---

## 13. 成功标准

1. **未进入画布**时，Agent 凭复制的 `projectId` 或 `list_projects` 能读到工程 HTML/Token。  
2. UI 打开同工程时读到 live 未保存修改（`source: memory`）。  
3. 开启写入后 nid 级修改可 Undo；关闭 MCP 总开关后无法连接。  
4. 不扫盘、不无 id 猜工程。

---

## 14. 方案审核纪要（2026-03-02）

### 14.1 变更影响

取消 BR-01/BR-02 后，产品从「打开工程会话型 API」变为「**注册表 + projectId 寻址型 API**」。与「工程列表复制 ID」能力一致，Code Agent 工作流可在管理页完成定靶。

### 14.2 结论：**有条件通过**（修订后可实施）

| 级别 | 项 | 说明 | 处置 |
| :--- | :--- | :--- | :--- |
| P0 | Registry 镜像 | Rust 读不到 Webview localStorage | §4.4 冻结镜像文件 |
| P0 | Headless 写与 C-5 | 未打开工程写入易绕过 History | 强制 Headless Session + 工程 history 落盘 |
| P0 | 废止 `no_open_project` | 错误码与 Host 提示词需替换 | 用 `project_id_required` + `list_projects` |
| P1 | 「App 未运行」期望差 | 取消 BR-01 易被理解成可脱离 UI | **本期仍绑定桌面进程**；BR-10 仅取消「手动启用」门槛。独立 daemon 列 Out of Scope |
| P1 | 未迁移 localStorage 工程 | 无 folderPath | `migrate_required`；列表复制 id 仍可用但写受限 |
| P2 | URI 变长 | 带 projectId 的 resource 路径 | 保留 `taudesign://active` 快捷方式 |
| P2 | 默认启动网关 | 攻击面略增 | 仍 loopback+Bearer；可关 |

### 14.3 与原方案一致性

| 保留 | 调整 |
| :--- | :--- |
| 单向 MCP、HTTP loopback、写默认关、nid/History 铁律 | 默认启动网关；按 projectId 磁盘可读；headless 写 |
| 不做 ACP | 目标锚定改为显式 id |

### 14.4 建议实施顺序

Phase A（只读+list+镜像+复制 ID）→ Phase B（headless 写）→ C → D。  
**复制项目 ID UI 已先行交付**，可作为 Phase A 验收的一部分。
