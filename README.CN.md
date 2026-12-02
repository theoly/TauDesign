# TauDesign

[English](./README.md) | [简体中文](./README.CN.md)

<p align="center">
  <img src="assets/brand/taudesign-mark.svg" alt="TauDesign" width="104" height="104" />
</p>

<p align="center"><strong>结合 AI、本地工程与无限画布的高保真界面设计工作台。</strong></p>

<p align="center">
  <img src="assets/screenshots/editor-workspace.png" alt="TauDesign 编辑器：AI 对话、无限画布和属性面板" width="880" />
  <br><sub>工作台概览，实际界面以当前版本为准。</sub>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Developer%20Preview-amber" alt="开发者预览版" />
  <img src="https://img.shields.io/badge/Stack-Tauri%202%20%2B%20React-blue" alt="Tauri 2 与 React" />
  <img src="https://img.shields.io/badge/License-LGPL%203.0-green" alt="LGPL 3.0 许可证" />
</p>

TauDesign 将产品需求、参考图片和已有 HTML 转换为可编辑的高保真界面。你可以在同一画布排列多个页面，点选元素调整细节，对比 AI 候选方案，并导出 HTML 或 PNG。桌面工程存储在本地 `.aidesign` 文件夹中。

**开发者预览版：** 当前范围为静态界面设计与设计交付。可点击业务原型、真实表单提交和角色状态机尚未纳入当前验收范围。请审阅生成内容，并备份重要工程。

## 核心功能

| 领域 | 能力 |
| --- | --- |
| 无限画布 | 多页面管理、平移缩放、小地图、自动排布与首屏参考线。 |
| 设备规范 | 工程级移动端/PC 固定档位、参考设备预设及分设备布局约束。 |
| AI 工作流 | 新建页面、参考图设计、明确元素修改、页面优化建议、多页计划及多方案比较。 |
| 项目上下文 | 查看和编辑上传文档及 AI 归纳，结合相关页面、整体需求和设计规则生成。 |
| HTML 导入 | 保留外观、统一项目 Token，或选择性映射颜色、字体、间距、圆角和阴影。 |
| 设计系统 | 预制主题、自定义主色与风格候选、明暗 Token、渐变背景及已有页面风格提取。 |
| 设计库 | 导入项目副本、绑定固定版本只读参考，或显式打开源库编辑。 |
| 可视化编辑 | 元素点选、间距与对齐、文本安全修改、容器级联删除及持久化撤销重做。 |
| 候选比选 | 新旧页面并排展示，通过交付检查后可替换原版、两版保留或放弃候选。 |
| 交付检查 | HTML/PNG 导出、资源核对、渲染诊断、候选预览及交付档案。 |
| Agent MCP | 桌面本机 MCP：Cursor / Claude Code / Codex 按 `projectId` 读工程，可选 nid 级写入并可 Undo。见 [Agent MCP](#agent-mcp桌面端)。 |

### 先明确功能与信息

新页面及已支持的功能调整会先梳理用户目标、所需信息、可执行操作和相关界面状态，再进入视觉设计。项目文档、明确引用的页面和实际提供的图片作为上下文，关键待确认问题未解决时停止生成。这是静态设计简表，不代表后台业务已经实现；明确的纯视觉小改仍按局部范围执行。

### 可控的页面修改流程

1. 在对话中明确引用需要修改的页面或元素。
2. 已指定目标和细节的要求，例如修改按钮文案，直接进入复制后局部修改；“优化页面”等宽泛要求先给出建议，允许选择和补充。
3. 工作流记录目标、基线、允许改动、设备、设计系统及相关项目上下文。
4. 源码、结构、文案、资源及实际 iframe 渲染检查决定候选是否可采纳；失败或不完整的结果不应用。
5. 比较新旧方案后再采纳，采纳经 History 提交，可撤销和重做。

渲染诊断覆盖长正文挤压、裁切、遮挡和部分对比度问题。当横向操作组把长正文挤成窄列，且结构支持安全修改时，渲染报告会提供布局修复预览和局部候选入口。这些检查覆盖特定规则，业务准确性和视觉美感仍需审阅。

AI 模型与 Provider 设置提供 **自动参考设计规则（试用）**，默认关闭。此应用级选项为新任务选择适用指导；进行中的任务沿用冻结规则。关闭后回退通用指导，保留已有页面及来源记录。

### 设计证据与恢复

任务保留冻结规则、目标基线和逐请求回执，候选及交付面板展示检查结果。重开会话显示 **历史设计依据**，不会因此重新请求 AI 或恢复执行权限。详情区分已组装输入与应用调用记录，并保留失败、取消状态。修复等待资格保存时，可以已有组装规则但尚无调用回执。证据保存、重开与采纳时会核对父子请求身份；这些记录不证明 Provider 已收到、模型已遵从或页面检查通过。已验收范围见[请求来源审计](./doc/ui-design-workflow/request-provenance-audit.md)。[兼容的旧主题快照](./doc/ui-design-workflow/runtime-compatibility-audit.md)保留原绑定，损坏的元数据不会移除会话正文。

对支持的操作控件文字不可见或零尺寸问题，可尝试一次受限样式修复，再执行完整复验。自动修复共享原生成任务剩余额度；用户主动修复候选使用独立的单次请求。确认后的草稿文案定点修复只改授权文字，并记录本次未调用模型。失败、取消或内部矛盾的证据不能解锁采纳。

新候选会冻结任务输入与允许修改的范围，即使关闭自动参考设计规则也适用。原页、项目文档（含 AI 归纳）、导航元数据、主题或手动覆盖变化后，需要重新发起任务，不能靠再次渲染通过延续原授权。缺少完整输入或授权快照的旧候选仍可查看，采纳或修复前需重新发起任务。检查器版本、基座 CSS 和浏览器渲染环境另行记录，检查依赖变化时须重新取得渲染证据；移动画框位置不会使任务失效。应用可信策略撤回规则后，会阻断后续执行与采纳，原规则和调用历史仍可查看；当前内置撤回表为空。实际本地资源字节以 SHA256 摘要绑定渲染证据，同路径替换文件后需“刷新预览并复验”，不会重新调用模型或更新任务授权。[失效检查清单](./doc/ui-design-workflow/invalidation.md)及[消费者审计](./doc/ui-design-workflow/invalidation-audit.md)列出已验收的失效矩阵。

会话按月追加保存为 JSONL。读取时隔离坏行，从合法月份文件恢复缺失或损坏的索引，并协调同一工程的并发写入。桌面读取也会隔离非法 UTF-8 行；这些措施不能替代工程备份。

对话展示实际进入的阶段与应用调用活动，包括已观察的正文、推理字符和 JSON 结果大小。修改分析、结构化修改、多页规划和生成也已接入摘要；确定性局部修改不调用模型，多页生成与规划分别统计。不会按耗时假定阶段完成；停止后过滤迟到更新，旧记录缺少阶段证据时只显示整体状态。摘要按本次执行统计，包含实际受控修复；续写保留父任务的累计额度。这些是应用层观察，不代表 HTTP 次数或 Provider 已确认收到。属性面板提供请求摘要与显式停止；候选修复可从任一控制入口取消。重塑停止后立即释放界面锁，重新试跑时拒绝旧任务回调。任务时限也覆盖资源核验、渲染与持久化等待；取消或到期后，迟到工作不能再授权修改页面。重塑结果会区分尚未应用与已提交 History、但档案收尾超时的情况。[生命周期审计](./doc/ui-design-workflow/progress-audit.md)记录已验证路径及剩余验收边界。

### 大页面与输出上限

新建长页面可使用分区生成：先规划 **2～6 个区块**，逐块生成并验收后合并为一页。明确的多页面要求可进入可审阅的页面计划。支持的截断响应通过有界续写处理，不完整 HTML 不会直接应用。分区和续写检查点目前仅在当前会话保留。

手动续写沿用原任务的累计预算、总时限、冻结规则与功能规划。[子请求执行审计](./doc/ui-design-workflow/child-execution-audit.md)覆盖分区、续写、格式纠正及受控修复。额度不足时需拆分设计或明确重新生成，不会通过点击继续重置额度。

### HTML 导入与移动端导航

通过 **File → 导入 HTML**，或页面面板的导入入口，查看分析与预览后选择保留外观或 Token 映射方式。新项目可以从导入页面建立设计系统；已有项目可以预览并确认提取的主题。**设计系统面板**与**完整主题编辑器**均提供“从已有页面提取风格”入口。

移动端默认使用统一的微信风格状态栏和导航栏。在此策略下，导入 HTML 或参考图中的顶部栏不纳入页面内容；统一顶部栏在画布和 PNG 导出中展示，不包含在导出 HTML 中。开启 **“使用自定义导航栏”** 后，才将自定义导航作为页面设计内容处理。

## 快速上手

1. 启动 TauDesign，在本地文件夹中新建工程，选择移动端或 PC、参考设备，以及预制或自定义设计风格。设备档位创建后固定。
2. 在 AI 对话面板打开 **Provider 配置**，填写端点、密钥和模型，并绑定所需模型角色。参考图工作流需要具备视觉能力的模型。
3. 从提示词、图片、HTML 导入或项目文档开始。修改已有内容时，请启用对应页面或元素引用。
4. 审阅诊断和候选方案，采纳后导出设计。

支持 OpenAI 兼容 API、Anthropic、Gemini 及 Ollama 原生协议，包含 OpenAI、DeepSeek、阿里百炼等服务预设。连接本地端点时，选择对应协议和模型，按需开启该 Provider 的私有网络访问选项。密钥要求及模型可用性取决于具体端点。

### 提示词示例

| 目标 | 示例 |
| --- | --- |
| 新建页面 | “设计一个简洁的会员订阅页，包含套餐比较、权益说明和主操作按钮。” |
| 明确小改 | “将引用按钮的文字改为‘保存修改’，保留图标和尺寸。” |
| 宽泛优化 | “分析这个移动端页面的信息拥挤和层级问题，列出建议让我选择。” |
| 长页面 | “按产品概览、核心优势、价格和常见问题分区生成产品介绍页。” |

### 快捷键与画布操作

| 操作 | 功能 |
| --- | --- |
| 空格 + 拖动 | 平移画布。 |
| 触控板滑动 | 平移画布。 |
| Cmd/Ctrl + 滚轮 | 以指针为中心缩放，范围 10%～400%。 |
| Cmd/Ctrl + Z | 撤销。 |
| Cmd/Ctrl + Shift + Z | 重做。 |
| 单击元素 | 选中并打开元素属性。 |
| 双击可编辑文本 | 进入行内编辑。 |
| 编辑时 Enter / Esc | 确认 / 取消文本修改。 |
| 选中节点后 Delete / Backspace | 删除节点及其子孙节点。 |
| 双击画框标题 | 重命名画框。 |

## 工程、隐私与导出

桌面工程包含 `project.json`、`screens/` 下的页面、`assets/` 下的资源，以及持久化会话和历史记录。备份完整工程文件夹可保留相关文件。项目设置提供工程路径展示及 **“打开目录”** 功能。

AI 请求会将提示词及工作流采用的页面、图片或文档上下文发送到你配置的 Provider。API 密钥保存在本机应用设置中，用于向配置的端点认证。远程字体和图片可能产生额外网络请求。本地模型可以使 AI 推理留在本机；能否完全离线还取决于页面引用的资源。

- **HTML：** 内联项目样式和可解析资源，可选导出 Manifest 侧车文件。导入样式可能需要保留内部标识；交付时请检查外部资源依赖。
- **PNG：** 支持 1x、2x、3x，以及整页长图或仅首屏。桌面端优先原生渲染并实测内容高度，浏览器环境可使用兼容回退；部分 WebKit 阴影等后端限制会明确提示。
- **可移植性：** 导出结果可在未安装 TauDesign 的环境中查看，具体取决于资源依赖。静态或像素检查不能证明业务逻辑已实现，也不保证所有系统逐像素一致。

## Agent MCP（桌面端）

桌面应用内置本机 **MCP 网关**，供 Cursor、Claude Code、Codex 等 Code Agent **单向**读写本地工程。仅监听 `127.0.0.1`，Bearer 鉴权；默认随应用启动，退出即停止。纯浏览器 `pnpm dev` **无** MCP。

完整使用说明、错误码与 Resources：[doc/agent-mcp/README.md](./doc/agent-mcp/README.md)。功能规范：[doc/agent-mcp/spec.md](./doc/agent-mcp/spec.md)。

### 在应用内启用

1. 启动桌面应用（安装包或 `pnpm tauri dev`）。
2. **设置 → MCP**：保持 **启用 MCP**；需要改稿时再打开 **允许写入**。
3. 推荐点 **一键复制安装包（Cursor + 指令）**（真实端口/Token + 可粘贴 Agent 约定）；打开工程后在设置里复制时会带上当前 `projectId`。
4. 工程列表可用 **设置** / 菜单栏 **TauDesign → 设置…** 做通用配置（不含工程页签）；卡片 **⋯ → 复制给 Agent** 会写入 `projectId` **与当前 MCP 端口**（读不到端口会提示）。

端口范围 `41737–41747`。轮换 Token 或端口变化后需重新复制。调试发现文件：`{appData}/taudesign/mcp-gateway.json`。

### 如何确定端口与 Token（不要手填 README 占位符）

端口在 `41737–41747` **按占用情况自动选取**，进程重启后可能变化；Token 为会话随机值。请用下面任一方式拿到**当前**值，不要猜端口：

1. **推荐**：设置 → MCP → **一键复制安装包** 或 **复制 Cursor / Claude Code / Codex 配置**（片段里已是真实 `url` + 完整 Bearer Token）。
2. 同一页状态区查看 **Port** / **Base URL**（Token 仅显示前缀预览，不能当完整密钥用）。
3. 调试：读 `{appData}/taudesign/mcp-gateway.json` 的 `port`、`baseUrl`、`token`。

工程锚定：管理页 **⋯ → 复制给 Agent** / **复制项目 ID**；MCP 设置里「复制 Agent 指令」会优先填入当前 UI 打开工程的 ID。

### 手动安装

仅在无法使用应用内一键复制时：将下方 `<port>`、`<token>` 换成状态区 / `mcp-gateway.json` 中的值；路径固定为 `/mcp`。

**Cursor**（常见：`~/.cursor/mcp.json`，或 Settings → MCP）：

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

**Claude Code**（与应用内复制片段同结构）：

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

**Codex / 其他 HTTP MCP 客户端**（按客户端 schema 映射）：

```text
url: http://127.0.0.1:<port>/mcp
Authorization: Bearer <token>
```

自检：Host 能列出 tools → 调 `ping` → 调 `list_projects`。

### Agent 指令

优先用应用内 **复制 Agent 指令** / **一键复制安装包** / 工程 **复制给 Agent**（自动填入真实端口、Token 与 projectId）。下方为无法打开应用时的手写模板：

```markdown
## TauDesign MCP 约定
- 用明确的 projectId（用户粘贴或 list_projects 按名称匹配）；禁止猜「最近工程」或扫盘开路径。
- 若该工程已在画布打开，可省略 projectId。
- 读：list_projects → get_project_overview → get_screen；用 data-nid 定位节点。
- 可选读 Resources：taudesign://contracts、taudesign://project/{id}/tokens。
- 写（须设置里开启写入）：只用 set_text_by_nid / set_override / apply_token_patch。
- 禁止整页正则替换与画框内 Tailwind；deviceProfile（pc/mobile）不可改。
- 写操作进 History（标签含 [mcp]），可在应用内 Undo。
- 当前工程 ID：YOUR_PROJECT_ID
```

完整模板见 [doc/agent-mcp/README.md §4](./doc/agent-mcp/README.md)。

### Tools 速查

| Tool | 必填参数 | 说明 |
| --- | --- | --- |
| `ping` | — | 健康与 `writeEnabled` |
| `list_projects` | — | 工作区注册工程 |
| `get_project_overview` | `projectId?` | 画框列表、Token 摘要 |
| `get_screen` | `screenId` | 含 `data-nid` 的 HTML |
| `set_text_by_nid` | `screenId`, `nid`, `text` | 需写入开；走 History |
| `set_override` | `screenId`, `nid`, `declarations` | L4 覆盖；sanitize / lint |
| `apply_token_patch` | `patch` | Token 合并；拒绝改档位 |

写入默认关闭；关闭 MCP 总开关后 Host 无法连接。

## 从源码运行

### 环境准备

前端使用 React 18、TypeScript、Vite 6、Zustand 和 Immer，桌面壳使用 Tauri 2 与 Rust。

安装 Node.js 22、包管理器 [pnpm](https://pnpm.io/)（推荐 >= 12.0.0），以及通过 [rustup](https://rustup.rs/) 安装的 Rust stable/Cargo。桌面构建还需要对应平台的系统依赖：

| 平台 | 环境要求 |
| --- | --- |
| macOS | Xcode Command Line Tools，使用系统 WebKit。 |
| Windows | Microsoft C++ 桌面开发工具、Windows SDK、WebView2 Runtime 和 MSVC Rust 工具链。 |
| Linux | 对应发行版的 Tauri 依赖，包括 WebKitGTK 4.1 开发包、编译工具及 OpenSSL。 |

具体安装步骤参见 [Tauri 环境准备](https://v2.tauri.app/start/prerequisites/)。以下命令均在仓库根目录执行。

### 安装与调试

```bash
pnpm install --frozen-lockfile
```

仅调试前端：

```bash
pnpm dev
```

浏览器访问 `http://localhost:5173`。Vite 使用固定端口，若已占用需先停止原服务。浏览器模式通过 Vite 代理访问 AI，并使用存储回退；原生工程文件读写、系统对话框和原生 PNG 应在桌面模式验证。

启动完整桌面应用：

```bash
pnpm run tauri dev
```

Tauri 会自动启动 Vite，请勿同时另开一个开发服务占用 5173。API 密钥在应用内配置，构建过程不需要密钥。

### 验证与构建

```bash
pnpm test
pnpm run type-check
pnpm build
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

前端产物位于 `dist/`。在目标操作系统上构建桌面包：

```bash
pnpm run tauri:build
```

Tauri 产物位于 `src-tauri/target/release/bundle/`。如需使用下述按平台选择的默认打包格式，请运行仓库打包脚本。

### 收集桌面分发包

打包脚本需要 Bash 和 `jq`；Windows 请在 Git Bash 中执行。

```bash
pnpm run package:desktop
```

产物收集到 `dist-desktop/`，本地产品名称和应用版本来自 `src-tauri/tauri.conf.json`。

| 构建平台 | 默认收集产物 |
| --- | --- |
| macOS | 仅 `.app`，DMG 和 ZIP 需显式开启。 |
| Windows | MSI 和 NSIS `.exe`。 |
| Linux | DEB、AppImage；安装 `rpmbuild` 时额外生成 RPM。 |

可选的 macOS 格式：

```bash
PACKAGE_DMG=1 PACKAGE_ZIP=1 pnpm run package:desktop
```

`SKIP_BUILD=1` 仅收集已有产物。`PACKAGE_PLATFORM` 只覆盖平台检测，不配置交叉编译。分发签名与公证需要单独配置。

[桌面发布工作流](./.github/workflows/release.yml)支持版本标签和手动运行、原生构建、源码归档及校验和；所需任务全部通过后才发布。产物和配置参见[发布说明](./doc/desktop-release/README.md)；工作流配置存在不代表 Release 已经发布。

## 架构与验证范围

- 桌面 AI 请求经 Rust 代理，浏览器开发模式经 Vite 代理。
- 每个画框在独立的 `iframe srcdoc` 文档中渲染。
- 生成页面使用基于 Token 的[权威样式表](./src/styles/base.css)，与编辑器自身的 Tailwind 样式隔离。
- 稳定 DOM 标识、手动样式覆盖层和 History 保护局部编辑。
- 当前重构具备单测、浏览器和 macOS 原生验收记录；Windows/Linux 原生实机验收仍是已记录的缺口，构建目标配置不能替代实机验证。

### 验证记录

<!-- CURRENT_WORKFLOW_STATUS_BEGIN -->
本批工作区源码已实现规则检索、功能/信息/静态交互规划、四协议统一编码、请求前容量预检、四种页面写入策略（`SkeletonMainAtomic`、`SectionPlanThenWrite`、`SectionedPatch`、`DerivedCopyMutableOnly`）、共享依赖生成树、媒体外置分离、跨实例条件发布、来源与预算、候选门禁及保存重开。自动参考设计规则继续**默认关闭**：在最新 24 对 48 任务真实模型对照（`doc/model-interaction-refactor/evidence/2026-11-07-live-experiment-01`）中，全部 48 任务记录完整且自动质量/成本门禁通过（规则组首轮 19/24 高于基线 15/24、最终 19/24 高于基线 17/24、严重布局问题 0 低于基线 1、输入中位数 10,121 低于基线 10,580、耗时中位数 12.29s 低于基线 14.28s）；因新批次尚未取得外部两名独立真人盲评（不以 Agent 自评替代），且上一轮已评批次（偏好 47.92%）原结论保留，按既定策略维持 `optional / defaultEnabled: false`。

本批工作区源码的完整验收已通过（`doc/model-interaction-refactor/evidence/2026-11-07-final-acceptance-03` 与 `2026-11-07-entry-matrix-05`）：**3,684 项前端与集成测试（307 文件、0 失败）**、**66 项 Rust 库测试（0 失败）**，类型检查、生产构建、42/42 全入口 Chromium/WebKit 矩阵、全量双浏览器证据，以及两个真实工程只读副本（`smatch` 与 `pc01`）的 macOS 保存重开、三种采纳模式、HTML 和 4 张原生 PNG。501 份运行输入、865 份含测试输入前后不变，原工程文件哈希不变。具体证据和限制见[模型交互重构报告](./doc/model-interaction-refactor/test.md)与[早期证据索引](./doc/ui-design-workflow/completion-current.md)。Windows/Linux 实机缺口保留。

用户反馈后的修复包括：角标锚定图标主体右上角而非整行；表面组件不覆盖显式语义背景；聊天建议保留原文并按中性正文、分组留白及低权重操作组织。详见[角标记录](./doc/badge-anchor/test.md)、[聊天建议修复](./doc/conversation-readability/README.md)和[M5实施记录](./doc/ui-design-workflow/m5-delivery.md)。静态设计验收不包含真实后台提交、可点击业务原型或角色状态机。

检查结果区分阻断、警告、未验证和设计建议；必需失败或不可用不能采纳，建议类未知会披露局限。控制项可关闭检索并回退通用指导，不删除已采纳页面或旧来源。真实模型实验保留失败、续写、修复和完整成本；超时任务的usage估算会明确标记，不生成伪精确费用。
默认关闭的是场景规则检索，不影响已接通的新建/功能修改规划与交付检查。

<!-- CURRENT_WORKFLOW_STATUS_END -->

支持的明确按钮原文指令现已接入设计简表与共同源码／渲染检查，旁文、隐藏节点、无障碍名称及选区外文字不能替代要求展示的原文。30个校准样例通过双引擎／双设备120组验证；此项只核对已声明范围内的字面内容，业务语义仍需人工审阅。

明确指令如“字段标签文案必须为‘手机号’”也会检查标签原文、与输入控件的有效关联及实际可见性；placeholder、旁文和隐藏文字不能替代。26个字段样例通过104组双引擎／双设备校准，简表区分字段标签与按钮要求。完整范围及局限见[内容检查审计](./doc/ui-design-workflow/content-check-audit.md)。

布局检查现按实际样式识别自然多行，角标外角接触会披露无法确定遮挡；嵌套内联正文也检查严重窄列挤压，测量超预算保持未完成。本批37个样例通过双引擎／双设备148组校准，另有248个表面级联组合通过；适用性说明不能豁免必需失败。

原文仍在源码、仅控件自身零字号或零尺寸隐藏时，可复用既有一次样式修复；错文案或缺文案仍拒绝。真实工具栏、蒙版、采纳、撤销重做和浏览器保存重开通过16组场景，另有4组修复和2组交付历史回归。详见[交付链审计](./doc/ui-design-workflow/delivery-audit.md)；不以此替代原生验收或真实模型评估。

以下检查于 **2026-10-31** 对应用代码提交 [acd3ea5](https://github.com/theoly/TauDesign/commit/acd3ea53c46e8fa1053a401ce3a25014434d4d44) 执行：

| 检查 | 结果 |
| --- | --- |
| 前端测试 | 2,580 项通过，0 失败。 |
| Rust 库测试 | 26 项通过，0 失败。 |
| 类型检查与生产构建 | 通过。 |
| 受控浏览器回归 | Chromium、WebKit；移动端与 PC 档位。 |

浏览器检查使用受控模型响应。这些结果验证了已测试流程，不代表真实模型质量、全部平台验收或新版本已发布。具体范围和剩余缺口见[按日期归档的测试报告](./doc/ui-design-workflow/test.md)。

较早的实现与验收记录见[当前工作流状态](./doc/design-workflow-refactor/current.md)。正在实施的重构以 [UI 设计流程方案](./doc/ui-design-workflow/README.md)、[任务清单](./doc/ui-design-workflow/task.md)及[测试报告](./doc/ui-design-workflow/test.md)为准。独立评阅执行已完成，质量收益未达标，详见[正式评估结论](./doc/ui-design-workflow/evidence/2026-11-03-formal-review-completion/README.md)；代码、浏览器、原生、安装包与发布按各自范围记录，自动参考设计规则继续默认关闭。

[UI 设计指导](./doc/ui-design-guidance/guide.md)说明生成流程采用的层级、间距、排版、主题背景和组件布局规则，以及修改旧页面时的范围约束。

详细截图、工程快照和原始验证日志仅保留本地，不提交到 Git；仓库中的验证脚本和 Markdown 报告说明了受控检查的复现方式。

## 许可证

[GNU Lesser General Public License v3.0 only](./LICENSE)。软件按“现状”提供，具体条款与责任限制以许可证为准。
