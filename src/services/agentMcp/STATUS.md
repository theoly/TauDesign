# Agent MCP Frontend Bridge — STATUS

## Owned files (FE agent)

- `src/services/agentMcp/*`
- Hooks into `useWorkspaceStore` for registry mirror + `mcp_set_ui_context`
- Do **not** edit `src-tauri/**` (Rust agent owns)

## Sprint A1 (delivered)

| Module | Role |
| :--- | :--- |
| `runtime.ts` | `isDesktopRuntime` guard, `invokeMcp` try/catch |
| `registryMirror.ts` | `publishRegistryMirror`, `projectMetaToMcpRegistry` |
| `bridge.ts` | `setMcpUiContext`, `clearLiveSnapshot`, `publishLiveSnapshot` (revision notify), `agentMcpSync` |
| `useWorkspaceStore` | `syncAgentMcpFromWorkspace` after `refresh`, workspace navigation, `backToManager` + `clearLiveSnapshot` |
| `App.tsx` | Desktop first frame `publishRegistryMirror` (P0-3) |

## IPC commands (§1.1)

- `mcp_publish_registry` `{ revision, projects }`
- `mcp_set_ui_context` `{ openInUi, uiOpenProjectId }`
- `mcp_publish_live_snapshot` metadata + `revision` (full body in A3)
- `mcp_clear_live_snapshot`

## Registry mirror call sites

**Central path:** `useWorkspaceStore.refresh()` → `agentMcpSync` (covers `removeFromList`, `deleteProject`, `renameProject`, `migrateProject`, manager list loads, and most post-`upsertMeta` flows that call `refresh()`).

**Workspace navigation:** `openProject`, `createProject`, `openLocalFolder`, `enterLibrarySource` call `syncAgentMcpFromWorkspace` after `view === 'workspace'`.

**Cold start:** `App.tsx` mount + initial `refresh()` both publish registry on desktop (intentional P0-3 redundancy).

### Leftover direct `upsertMeta` (no guaranteed mirror until next `refresh`)

Audit `doc/agent-mcp/dispatch.md` §9 — these paths still write meta without always calling `useWorkspaceStore.refresh()`:

| Location | Notes |
| :--- | :--- |
| `src/utils/projectRegistry.ts` → `migrateLegacyProject` | Runs inside `refresh()` before mirror sync — **covered** |
| `src/utils/projectRegistry.ts` → `deleteProjectData` | Usually via `deleteProject` → `refresh()` — **covered** |
| `src/stores/useProjectStore.ts` | Save / meta update after project writes — **mirror lags** until user triggers `refresh()` or re-opens manager (risk: MCP list stale vs UI card meta) |
| Tests / fixtures | N/A |

**Mitigation (A1.1):** wrap `upsertMeta` / `removeMeta` in `projectRegistry.ts` with debounced `publishRegistryMirror` or call from `useProjectStore` save path.

## UI context (P0-1)

`openInUi := view === 'workspace'`; `uiOpenProjectId` set only when `openInUi`. `backToManager` clears live snapshot and forces `openInUi: false`.

## Contracts

See `doc/agent-mcp/dispatch.md` §1.1 / §3 / §5.