# TauDesign MCP — stdio discovery proxy

> 决策：本机 Host 使用 **stdio sidecar**，避免 HTTP port / Bearer 每次重启失效。  
> Gateway 仍绑定桌面进程；proxy 读 `mcp-gateway.json` 转发。

## 架构

```text
Host (Cursor / Claude Code / Codex)
  │ stdio JSON-RPC
  ▼
taudesign-mcp-proxy
  │ 读 discovery → HTTP POST http://127.0.0.1:{port}/mcp
  ▼
TauDesign App Gateway (axum, loopback only)
```

## Discovery

路径：`{appData}/taudesign/mcp-gateway.json`（identifier `com.taudesign.studio`）

| OS | appData |
| --- | --- |
| macOS | `~/Library/Application Support/com.taudesign.studio` |
| Windows | `%APPDATA%\com.taudesign.studio` |
| Linux | `$XDG_DATA_HOME/com.taudesign.studio` 或 `~/.local/share/com.taudesign.studio` |

可用环境变量 `TAUDESIGN_APP_DATA` 或 `--discovery <path>` 覆盖。

Proxy **每次请求前**（或 mtime 变化时）重读 discovery，跟踪端口漂移。discovery 的端口或 mtime 变化时丢弃旧 `mcp-session-id`；若上游返回 `session_not_found`，代理会重新 `initialize` 并重试本次调用。

## 帧格式

Host stdio 为 **NDJSON**：每条消息一行 `{json}\n`。代理 **写出**不得带 LSP `Content-Length` 头（否则按行解析的 Host 会报 `invalid character 'C'`）。**读入**仍兼容 Content-Length 与单行 JSON。

## 鉴权

本机 loopback：**不要求 Bearer**（仍拒绝非 127.0.0.1）。若请求仍带合法 Bearer 则兼容通过。

## Host 配置（一次）

```json
{
  "mcpServers": {
    "taudesign": {
      "command": "<absolute-path-to>/taudesign-mcp-proxy",
      "args": []
    }
  }
}
```

设置页一键复制该 command 片段（优先当前可执行文件同目录下的 sidecar）。

## 失败

| 情况 | 行为 |
| --- | --- |
| 无 discovery / enabled=false | stderr + JSON-RPC error `mcp_unavailable` / `mcp_disabled` |
| 连接失败 | 提示先启动 TauDesign 桌面应用 |
| App 退出 | 后续 tool call 失败；不另起 daemon |

## 二进制

Cargo `[[bin]]`：`taudesign-mcp-proxy`（Windows 控制台子系统，便于 stdio）。
