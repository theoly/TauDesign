import {LibraryEditingBanner} from './components/workspace/LibraryEditingBanner';
import {ProjectPublicationOverlay} from './components/workspace/ProjectPublicationOverlay';
import { bindHtmlImportMenu } from './services/desktop/htmlImportMenu';
import {bindDesignTaskMenu,openDesignTaskRecords} from './services/desktop/designTaskMenu';
import {
  bindSettingsMenu,
  OPEN_SETTINGS_EVENT,
  openAppSettings,
  type OpenSettingsDetail,
  type SettingsScope,
  type SettingsTab,
} from './services/desktop/settingsMenu';
import { HtmlImportDialog } from './components/canvas/HtmlImportDialog';
import React, { useCallback, useEffect, useState } from 'react';
import { Header } from './components/layout/Header';
import { SideBar } from './components/layout/SideBar';
import { InfiniteCanvas } from './components/canvas/InfiniteCanvas';
import { ChatDrawer } from './components/chat/ChatDrawer';
import { ThemeEditor } from './components/theme/ThemeEditor';
import { ExportModal } from './components/export/ExportModal';
import { AIProviderModal } from './components/settings/AIProviderModal';
import { AssetModal } from './components/assets/AssetModal';
import { ProjectManager } from './components/workspace/ProjectManager';
import { RestylePanel } from './components/theme/RestylePanel';
import { useWorkspaceStore } from './stores/useWorkspaceStore';
import { useProjectStore } from './stores/useProjectStore';
import { flushHistorySave } from './services/storage/historyPersistence';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { McpActivityToast } from './components/common/McpActivityChrome';
import { useLocaleStore, useT } from './stores/useLocaleStore';
import { isDesktopRuntime } from './services/storage/folderPicker';
import {
  publishRegistryMirror,
  startCreateProjectBridge,
  startProjectCreatedSync,
  startHeadlessWriteBridge,
  startLiveSnapshotBridge,
  startLiveWriteBridge,
} from './services/agentMcp';

interface RecoveryBannerProps {
  uncleanShutdownAt: number;
  onDismiss: () => void;
}

export const RecoveryBanner: React.FC<RecoveryBannerProps> = ({ uncleanShutdownAt, onDismiss }) => {
  const t = useT();
  const locale = useLocaleStore((s) => s.locale);
  const [countdown, setCountdown] = useState(10);

  useEffect(() => {
    setCountdown(10);
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onDismiss();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [uncleanShutdownAt, onDismiss]);

  return (
    <div
      data-testid="recovery-banner"
      className="px-4 py-2 bg-host-elevated border-b border-host-warning/40 text-[11px] text-host-warning flex items-center justify-between gap-3"
    >
      <span>
        {t('app.recoveryDetected', { time: new Date(uncleanShutdownAt).toLocaleString(locale) })}
      </span>
      <button
        onClick={onDismiss}
        className="text-host-primary hover:text-host-brand shrink-0 font-medium px-2.5 py-1 rounded-lg border border-host-border bg-host-sunken hover:border-host-border-strong transition cursor-pointer"
        title={t('app.recoveryDismissTitle')}
      >
        {t('app.recoveryDismiss', { seconds: countdown })}
      </button>
    </div>
  );
};

const Workspace: React.FC = () => {
  // T-AE-44 / PRD §3.8.5：上次异常退出时提示恢复
  const { uncleanShutdownAt, dismissRecovery } = useWorkspaceStore();
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);
  // T-AE-26/27: Polish 与 Restyle 共用同一面板——Polish 即队列只含一项的重塑
  const [restyleScope, setRestyleScope] = useState<'all' | string | null>(null);

  // 关闭应用/刷新前把撤销栈同步落盘，下次打开工程可继续 undo/redo (BR-HIS-06)
  useEffect(() => {
    const onBeforeUnload = () => {
      const { id, folderPath } = useProjectStore.getState();
      flushHistorySave(id, folderPath);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const handleOpenSettings = (tab?: SettingsTab) => {
    openAppSettings({ tab: tab || 'provider', scope: 'project' });
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-host-canvas overflow-hidden font-sans text-host-primary">
      <Header
        onOpenExport={() => setShowExportModal(true)}
        onOpenSettings={() => handleOpenSettings('provider')}
      />

      <LibraryEditingBanner/>
      {uncleanShutdownAt !== null && (
        <RecoveryBanner
          uncleanShutdownAt={uncleanShutdownAt}
          onDismiss={dismissRecovery}
        />
      )}

      <div className="flex-1 flex overflow-hidden relative">
        <ChatDrawer onOpenSettings={handleOpenSettings} />

        <div className="flex-1 min-w-0 h-full relative overflow-hidden">
          <InfiniteCanvas onPolish={(sid) => setRestyleScope(sid)} />
        </div>

        <SideBar
          onOpenRestyle={() => setRestyleScope('all')}
          onOpenAssetCenter={() => setShowAssetModal(true)}
          onOpenThemeEditor={() => setShowThemeModal(true)}
        />
      </div>

      {showThemeModal && <ThemeEditor onClose={() => setShowThemeModal(false)} />}
      {showExportModal && <ExportModal onClose={() => setShowExportModal(false)} />}
      {showAssetModal && <AssetModal onClose={() => setShowAssetModal(false)} />}
      {restyleScope !== null && (
        <RestylePanel scope={restyleScope} onClose={() => setRestyleScope(null)} />
      )}
    </div>
  );
};

/**
 * 应用入口 (PRD §3.0 / D21)
 *
 * 启动后先进工程管理页。没有工程上下文时，画板、检查器、资源库、主题面板
 * 全部无意义，直接进工作空间只会得到一屏空壳。
 */
export const App: React.FC = () => {
  const t = useT();
  const { view, refresh, activeProjectId } = useWorkspaceStore();
  const projectName = useProjectStore((s) => s.name);
  const projectId = useProjectStore((s) => s.id);
  const [showHtmlImport, setShowHtmlImport] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('provider');
  const [settingsScope, setSettingsScope] = useState<SettingsScope>('general');

  const openSettings = useCallback((detail: OpenSettingsDetail = {}) => {
    const scope =
      detail.scope ??
      (useWorkspaceStore.getState().view === 'workspace' &&
      useWorkspaceStore.getState().activeProjectId
        ? 'project'
        : 'general');
    let tab = detail.tab ?? (scope === 'general' ? 'general' : 'provider');
    if (scope === 'general' && tab === 'project') tab = 'general';
    setSettingsScope(scope);
    setSettingsTab(tab);
    setShowSettingsModal(true);
  }, []);

  useEffect(() => bindHtmlImportMenu(() => setShowHtmlImport(true)), []);
  useEffect(() => bindDesignTaskMenu(openDesignTaskRecords), []);
  useEffect(() => bindSettingsMenu((detail) => openSettings(detail)), [openSettings]);
  useEffect(() => {
    const onOpen = (event: Event) => {
      openSettings((event as CustomEvent<OpenSettingsDetail>).detail ?? {});
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen);
  }, [openSettings]);
  useEffect(() => setShowHtmlImport(false), [view, activeProjectId]);

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    if (!isDesktopRuntime()) return;
    void publishRegistryMirror();
    const stopSnap = startLiveSnapshotBridge();
    const stopLiveWrite = startLiveWriteBridge();
    const stopHeadlessWrite = startHeadlessWriteBridge();
    const stopCreateProject = startCreateProjectBridge();
    const stopProjectCreated = startProjectCreatedSync();
    return () => {
      stopSnap();
      stopLiveWrite();
      stopHeadlessWrite();
      stopCreateProject();
      stopProjectCreated();
    };
  }, []);

  const mcpProjectId =
    settingsScope === 'project' ? activeProjectId || projectId || null : null;
  const mcpProjectName =
    settingsScope === 'project' && mcpProjectId && mcpProjectId === projectId
      ? projectName
      : null;

  return (
    <ErrorBoundary
      fallbackTitle={t('app.errorBoundaryTitle')}
      fallbackMessage={t('app.errorBoundaryMessage')}
      onReset={() => {
        useProjectStore.getState().selectNode(null);
        refresh();
      }}
    >
      {view === 'workspace' ? (
        <Workspace key={activeProjectId} />
      ) : (
        <ProjectManager onOpenSettings={() => openSettings({ scope: 'general', tab: 'general' })} />
      )}
      {view === 'workspace' && showHtmlImport && (
        <HtmlImportDialog key={activeProjectId} onClose={() => setShowHtmlImport(false)} />
      )}
      {showSettingsModal && (
        <AIProviderModal
          initialTab={settingsTab}
          showProjectTab={settingsScope === 'project'}
          mcpProjectId={mcpProjectId}
          mcpProjectName={mcpProjectName}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
      <ProjectPublicationOverlay/>
      <McpActivityToast />
    </ErrorBoundary>
  );
};

export default App;
