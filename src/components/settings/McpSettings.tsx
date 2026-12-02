import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Plug, RefreshCw, RotateCw, ShieldAlert } from 'lucide-react';
import {
  composeAgentInstructions,
  composeMcpAgentSetupPack,
} from '../../services/agentMcp/agentInstructions';
import { getMcpInvoke } from '../../services/agentMcp/runtime';
import type { McpClientConfigs, McpStatus } from '../../services/agentMcp/types';
import { isDesktopRuntime } from '../../services/storage/folderPicker';
import { useLocaleStore, useT } from '../../stores/useLocaleStore';
import { useProjectStore } from '../../stores/useProjectStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

type CopyTarget = keyof McpClientConfigs;

async function invokeMcp<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const invoke = getMcpInvoke();
  if (!invoke) {
    throw new Error('MCP gateway is only available in the desktop app');
  }
  return invoke<T>(command, args);
}

function mcpEndpoint(baseUrl: string | null | undefined): string {
  const root = (baseUrl ?? 'http://127.0.0.1:41737').replace(/\/$/, '');
  return `${root}/mcp`;
}

function composeClientConfigFallback(status: McpStatus): McpClientConfigs {
  const url = mcpEndpoint(status.baseUrl);
  const tokenHint = status.tokenPreview?.trim() ? status.tokenPreview : '<token>';
  const auth = `Bearer ${tokenHint}`;

  const cursor = JSON.stringify(
    {
      mcpServers: {
        taudesign: {
          url,
          headers: { Authorization: auth },
        },
      },
    },
    null,
    2,
  );

  const claudeCode = [
    '# TauDesign MCP — Claude Code (HTTP)',
    '# Paste into your MCP HTTP client configuration.',
    `url: ${url}`,
    `Authorization: ${auth}`,
  ].join('\n');

  const codex = [
    '# TauDesign MCP — Codex (HTTP placeholder)',
    `url: ${url}`,
    `Authorization: ${auth}`,
  ].join('\n');

  return { cursor, claudeCode, codex };
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  title,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  title?: string;
  onChange?: (next: boolean) => void;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border border-host-border bg-host-sunken p-4 ${disabled ? 'opacity-60' : ''}`}
      title={title}
    >
      <div className="min-w-0">
        <span className="text-xs font-semibold text-host-primary block">{label}</span>
        {hint && <span className="text-[11px] text-host-secondary block mt-1 leading-relaxed">{hint}</span>}
      </div>
      <label
        className={`relative inline-flex items-center shrink-0 ${disabled || !onChange ? 'cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled || !onChange}
          onChange={(e) => onChange?.(e.target.checked)}
          className="sr-only peer"
        />
        <div className="w-9 h-5 bg-host-elevated peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-host-accent peer-disabled:opacity-50" />
      </label>
    </div>
  );
}

export type McpSettingsProps = {
  /** When settings open inside a project, force this id into Agent copy text. */
  projectId?: string | null;
  projectName?: string | null;
};

export function McpSettings({ projectId, projectName }: McpSettingsProps = {}) {
  const t = useT();
  const locale = useLocaleStore((s) => s.locale);
  const desktop = isDesktopRuntime();
  const view = useWorkspaceStore((s) => s.view);
  const storeProjectId = useProjectStore((s) => s.id);
  const storeProjectName = useProjectStore((s) => s.name);
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copyNote, setCopyNote] = useState('');
  const configsRef = useRef<McpClientConfigs | null>(null);
  const lock = useRef(false);

  const resolveCopyProject = () => {
    const fromProp = projectId?.trim();
    if (fromProp) {
      return {
        projectId: fromProp,
        projectName: projectName?.trim() || (fromProp === storeProjectId ? storeProjectName : null),
      };
    }
    if (view === 'workspace' && storeProjectId?.trim()) {
      return { projectId: storeProjectId, projectName: storeProjectName };
    }
    if (status?.openInUi && status.uiOpenProjectId?.trim()) {
      return { projectId: status.uiOpenProjectId, projectName: null };
    }
    return { projectId: null, projectName: null };
  };

  const instructionContext = () => {
    const target = resolveCopyProject();
    return {
      locale,
      projectId: target.projectId,
      projectName: target.projectName,
      mcpEnabled: status?.enabled,
      writeEnabled: status?.writeEnabled,
      baseUrl: status?.baseUrl,
      port: status?.port,
    };
  };

  const refreshStatus = useCallback(async () => {
    if (!desktop) {
      setLoading(false);
      setStatus(null);
      return;
    }
    setError('');
    try {
      const next = await invokeMcp<McpStatus>('mcp_status');
      setStatus(next);
    } catch (cause) {
      setStatus(null);
      setError(
        cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : t('settings.mcpLoadFailed'),
      );
    } finally {
      setLoading(false);
    }
  }, [desktop, t]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const ensureConfigs = async (): Promise<McpClientConfigs | null> => {
    if (configsRef.current) return configsRef.current;
    try {
      const fromRust = await invokeMcp<McpClientConfigs>('mcp_get_client_config');
      configsRef.current = fromRust;
      return fromRust;
    } catch {
      if (status) {
        const fallback = composeClientConfigFallback(status);
        configsRef.current = fallback;
        return fallback;
      }
      return null;
    }
  };

  const handleToggleEnabled = async (enabled: boolean) => {
    if (!desktop || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await invokeMcp('mcp_set_enabled', { enabled });
      configsRef.current = null;
      await refreshStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.mcpSetEnabledFailed'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const handleToggleWrite = async (writeEnabled: boolean) => {
    if (!desktop || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await invokeMcp('mcp_set_write_enabled', { writeEnabled });
      await refreshStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.mcpSetEnabledFailed'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const handleRotateToken = async () => {
    if (!desktop || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await invokeMcp('mcp_rotate_token');
      configsRef.current = null;
      setCopyNote(t('settings.mcpRotateHint'));
      await refreshStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.mcpRotateFailed'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const writeClipboard = async (text: string) => {
    setCopyNote('');
    try {
      await navigator.clipboard.writeText(text);
      setCopyNote(t('settings.mcpCopied'));
    } catch {
      setCopyNote(t('settings.mcpCopyFailed'));
    }
  };

  const handleCopy = async (target: CopyTarget) => {
    const configs = await ensureConfigs();
    if (!configs) {
      setCopyNote(t('settings.mcpCopyFailed'));
      return;
    }
    await writeClipboard(configs[target]);
  };

  const handleCopyAgentInstructions = async () => {
    await writeClipboard(composeAgentInstructions(instructionContext()));
  };

  const handleCopySetupPack = async () => {
    const configs = await ensureConfigs();
    if (!configs) {
      setCopyNote(t('settings.mcpCopyFailed'));
      return;
    }
    await writeClipboard(
      composeMcpAgentSetupPack({
        ...instructionContext(),
        hostConfig: configs.cursor,
        hostLabel: 'Cursor',
      }),
    );
  };

  if (!desktop) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto p-5">
        <p className="text-xs text-host-secondary">{t('settings.mcpUnavailable')}</p>
      </div>
    );
  }

  const enabled = status?.enabled ?? true;
  const writeEnabled = status?.writeEnabled ?? false;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs" data-testid="mcp-settings-panel">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-xl bg-host-accent-subtle border border-host-accent/30 text-host-brand shrink-0">
          <Plug className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-host-primary">{t('settings.mcpTitle')}</h2>
          <p className="mt-1 text-host-secondary leading-relaxed">{t('settings.mcpIntro')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void refreshStatus();
          }}
          disabled={loading || busy}
          className="ml-auto shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-host-border bg-host-elevated text-host-secondary hover:text-host-primary disabled:opacity-50"
          title={t('settings.mcpRefreshStatus')}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-host-danger/40 bg-red-500/10 px-3 py-2 text-host-danger break-all">
          {error}
        </p>
      )}

      <ToggleRow
        label={t('settings.mcpEnabled')}
        hint={t('settings.mcpEnabledHint')}
        checked={enabled}
        disabled={loading || busy || Boolean(error && !status)}
        onChange={handleToggleEnabled}
      />

      <ToggleRow
        label={t('settings.mcpWriteEnabled')}
        hint={t('settings.mcpWriteEnabledHint')}
        checked={writeEnabled}
        disabled={loading || busy || !enabled}
        onChange={handleToggleWrite}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleRotateToken()}
          disabled={loading || busy}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-host-border bg-host-elevated text-host-primary hover:bg-host-dialog disabled:opacity-50"
        >
          <RotateCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          {busy ? t('settings.mcpRotating') : t('settings.mcpRotateToken')}
        </button>
      </div>

      <section className="rounded-xl border border-host-border bg-host-sunken p-4 space-y-3" aria-label={t('settings.mcpHostConfigTitle')}>
        <div>
          <h3 className="text-xs font-semibold text-host-primary">{t('settings.mcpHostConfigTitle')}</h3>
          <p className="mt-1 text-[11px] text-host-secondary leading-relaxed">{t('settings.mcpHostConfigHint')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['cursor', t('settings.mcpCopyCursor')],
              ['claudeCode', t('settings.mcpCopyClaude')],
              ['codex', t('settings.mcpCopyCodex')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => void handleCopy(key)}
              disabled={loading || busy}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-host-border bg-host-elevated text-host-primary hover:bg-host-dialog disabled:opacity-50"
            >
              <Copy className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
        <div className="pt-1 border-t border-host-border/60 space-y-2">
          <div>
            <h4 className="text-[11px] font-semibold text-host-primary">{t('settings.mcpAgentPackTitle')}</h4>
            <p className="mt-0.5 text-[11px] text-host-secondary leading-relaxed">{t('settings.mcpAgentPackHint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAgentInstructions()}
              disabled={loading || busy}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-host-border bg-host-elevated text-host-primary hover:bg-host-dialog disabled:opacity-50"
              data-testid="mcp-copy-agent-instructions"
            >
              <Copy className="w-3.5 h-3.5" />
              {t('settings.mcpCopyAgentInstructions')}
            </button>
            <button
              type="button"
              onClick={() => void handleCopySetupPack()}
              disabled={loading || busy}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-host-accent/40 bg-host-accent-subtle text-host-primary hover:bg-host-dialog disabled:opacity-50"
              data-testid="mcp-copy-setup-pack"
            >
              <Copy className="w-3.5 h-3.5" />
              {t('settings.mcpCopySetupPack')}
            </button>
          </div>
        </div>
        {copyNote && <p className="text-[11px] text-host-success">{copyNote}</p>}
      </section>

      <section className="rounded-xl border border-host-border bg-host-sunken p-4 space-y-2" aria-label={t('settings.mcpStatusTitle')}>
        <h3 className="text-xs font-semibold text-host-primary">{t('settings.mcpStatusTitle')}</h3>
        {loading && !status ? (
          <p className="text-host-secondary">{t('settings.mcpRefreshing')}</p>
        ) : status ? (
          <dl className="grid gap-1.5 font-mono text-[11px] text-host-secondary">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-host-tertiary">{t('settings.mcpPort')}</dt>
              <dd className="text-host-primary">{status.port ?? '—'}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2 break-all">
              <dt className="text-host-tertiary shrink-0">{t('settings.mcpBaseUrl')}</dt>
              <dd className="text-host-primary min-w-0">{status.baseUrl ?? '—'}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-host-tertiary">{t('settings.mcpOpenInUi')}</dt>
              <dd className="text-host-primary">
                {status.openInUi ? t('settings.mcpOpenInUiYes') : t('settings.mcpOpenInUiNo')}
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-2 break-all">
              <dt className="text-host-tertiary shrink-0">{t('settings.mcpUiOpenProjectId')}</dt>
              <dd className="text-host-primary min-w-0">
                {status.uiOpenProjectId?.trim() ? status.uiOpenProjectId : t('settings.mcpUiOpenProjectIdNone')}
              </dd>
            </div>
            {status.tokenPreview && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-host-tertiary">{t('settings.mcpTokenPreview')}</dt>
                <dd className="text-host-primary">{status.tokenPreview}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-host-secondary">{t('settings.mcpCommandMissing')}</p>
        )}
      </section>

      <div className="p-3 bg-host-sunken border border-host-border rounded-xl flex items-start gap-2.5 text-[11px] text-host-secondary">
        <ShieldAlert className="w-4 h-4 text-host-brand flex-shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <span className="font-semibold text-host-primary block mb-0.5">{t('settings.mcpSecurityTitle')}</span>
          {t('settings.mcpSecurityBody')}
        </div>
      </div>
    </div>
  );
}