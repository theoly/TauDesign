import React, { useEffect } from 'react';
import { Loader2, Bot } from 'lucide-react';
import { useMcpActivityStore } from '../../stores/useMcpActivityStore';
import { useT } from '../../stores/useLocaleStore';

/** Header badge: shows MCP write activity (running / last result). */
export const McpActivityBadge: React.FC = () => {
  const t = useT();
  const phase = useMcpActivityStore((s) => s.phase);
  const message = useMcpActivityStore((s) => s.message);
  const mode = useMcpActivityStore((s) => s.mode);

  if (phase === 'idle' || !message) return null;

  const running = phase === 'running';
  const failed = phase === 'error';
  const tone = failed
    ? 'border-host-warning/40 bg-host-sunken text-host-warning'
    : running
      ? 'border-host-accent/40 bg-host-accent-subtle text-host-brand'
      : 'border-host-success/40 bg-host-sunken text-host-success';

  return (
    <div
      data-testid="mcp-activity-badge"
      role="status"
      className={`flex max-w-[220px] items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${tone}`}
      title={message}
    >
      {running ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
      ) : (
        <Bot className="h-3.5 w-3.5 shrink-0" />
      )}
      <span className="truncate">
        {running
          ? message
          : failed
            ? t('header.mcpActivityFailed')
            : mode === 'headless'
              ? t('header.mcpActivityDisk')
              : t('header.mcpActivityDone')}
      </span>
    </div>
  );
};

/** Ephemeral toast for MCP write success/error (throttled in the store). */
export const McpActivityToast: React.FC = () => {
  const toast = useMcpActivityStore((s) => s.toast);
  const clearToast = useMcpActivityStore((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => clearToast(), 2800);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  if (!toast) return null;

  const tone =
    toast.kind === 'error'
      ? 'border-host-warning/50 bg-host-elevated text-host-warning'
      : toast.kind === 'success'
        ? 'border-host-success/40 bg-host-elevated text-host-primary'
        : 'border-host-border-strong bg-host-elevated text-host-primary';

  return (
    <div
      data-testid="mcp-activity-toast"
      role="status"
      className={`pointer-events-none fixed bottom-6 left-1/2 z-[80] max-w-md -translate-x-1/2 rounded-xl border px-4 py-2.5 text-xs shadow-2xl backdrop-blur-md ${tone}`}
    >
      {toast.text}
    </div>
  );
};

/** Canvas-level loading strip while a Live MCP write is in flight. */
export const McpCanvasActivityOverlay: React.FC = () => {
  const t = useT();
  const phase = useMcpActivityStore((s) => s.phase);
  const mode = useMcpActivityStore((s) => s.mode);
  const message = useMcpActivityStore((s) => s.message);

  if (phase !== 'running' || mode !== 'live' || !message) return null;

  return (
    <div
      data-testid="mcp-canvas-loading"
      className="pointer-events-none absolute left-1/2 top-3 z-[55] flex -translate-x-1/2 items-center gap-2 rounded-full border border-host-accent/40 bg-host-chrome/95 px-3 py-1.5 text-[11px] text-host-brand shadow-lg backdrop-blur-md"
      role="status"
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      <span>{message || t('header.mcpActivityWriting')}</span>
    </div>
  );
};
