import React, { useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import {
  suggestDefaultProjectPath,
} from '../../services/storage/defaultProjectPath';
import { isDesktopRuntime, pickProjectFolder } from '../../services/storage/folderPicker';
import { useAppPreferencesStore } from '../../stores/useAppPreferencesStore';
import { useT } from '../../stores/useLocaleStore';

/** App-level default parent directory for newly created folder projects. */
export function DefaultProjectPathSettings() {
  const t = useT();
  const defaultProjectPath = useAppPreferencesStore((s) => s.defaultProjectPath);
  const setDefaultProjectPath = useAppPreferencesStore((s) => s.setDefaultProjectPath);
  const ensureDefaultProjectPath = useAppPreferencesStore((s) => s.ensureDefaultProjectPath);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const desktop = isDesktopRuntime();

  const pick = async () => {
    if (!desktop || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const picked = await pickProjectFolder(t('settings.defaultProjectPathPickTitle'));
      if (picked) setDefaultProjectPath(picked);
    } catch (cause) {
      setError(
        t('settings.defaultProjectPathFailed', {
          error: cause instanceof Error ? cause.message : String(cause),
        }),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const useSuggested = async () => {
    if (!desktop || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const suggested = (await suggestDefaultProjectPath()) ?? (await ensureDefaultProjectPath());
      if (suggested) setDefaultProjectPath(suggested);
      else setError(t('settings.defaultProjectPathSuggestFailed'));
    } catch (cause) {
      setError(
        t('settings.defaultProjectPathFailed', {
          error: cause instanceof Error ? cause.message : String(cause),
        }),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  if (!desktop) {
    return (
      <section
        aria-label={t('settings.defaultProjectPath')}
        className="rounded-xl border border-host-border bg-host-sunken p-4 space-y-2"
      >
        <h3 className="text-xs font-semibold text-host-primary">{t('settings.defaultProjectPath')}</h3>
        <p className="text-xs leading-relaxed text-host-secondary">{t('settings.defaultProjectPathBrowser')}</p>
      </section>
    );
  }

  return (
    <section
      aria-label={t('settings.defaultProjectPath')}
      className="rounded-xl border border-host-border bg-host-sunken p-4 space-y-3"
    >
      <div>
        <h3 className="text-xs font-semibold text-host-primary">{t('settings.defaultProjectPath')}</h3>
        <p className="mt-1 text-[11px] leading-relaxed text-host-secondary">
          {t('settings.defaultProjectPathHint')}
        </p>
      </div>
      <div className="flex flex-col sm:flex-row items-start gap-3">
        <p
          title={defaultProjectPath ?? undefined}
          className="min-w-0 flex-1 w-full select-text break-all whitespace-pre-wrap font-mono text-xs leading-relaxed text-host-secondary"
        >
          {defaultProjectPath?.trim()
            ? defaultProjectPath
            : t('settings.defaultProjectPathUnset')}
        </p>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            data-testid="pick-default-project-path"
            onClick={() => void pick()}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-host-border bg-host-elevated text-xs text-host-primary hover:bg-host-dialog disabled:opacity-50"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {defaultProjectPath ? t('settings.defaultProjectPathChange') : t('settings.defaultProjectPathChoose')}
          </button>
          <button
            type="button"
            data-testid="suggest-default-project-path"
            onClick={() => void useSuggested()}
            disabled={busy}
            className="px-3 py-2 rounded-lg border border-host-border bg-host-elevated text-xs text-host-secondary hover:text-host-primary hover:bg-host-dialog disabled:opacity-50"
          >
            {t('settings.defaultProjectPathUseDocuments')}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="break-all text-xs leading-relaxed text-host-danger">
          {error}
        </p>
      )}
    </section>
  );
}
