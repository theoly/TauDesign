import { create } from 'zustand';
import { suggestDefaultProjectPath } from '../services/storage/defaultProjectPath';
import { isDesktopRuntime } from '../services/storage/folderPicker';

export const APP_PREFERENCES_KEY = 'taudesign.appPreferences.v1';

type AppPreferencesPersisted = {
  defaultProjectPath?: string | null;
};

interface AppPreferencesState {
  /** Absolute parent directory for new folder projects; null = unset. */
  defaultProjectPath: string | null;
  setDefaultProjectPath: (path: string | null) => void;
  /** Desktop: if unset, seed Documents/TauDesign once. */
  ensureDefaultProjectPath: () => Promise<string | null>;
}

function readPersisted(): AppPreferencesPersisted {
  try {
    const raw = localStorage.getItem(APP_PREFERENCES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as AppPreferencesPersisted;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersisted(next: AppPreferencesPersisted): void {
  try {
    localStorage.setItem(APP_PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota / private mode */
  }
}

function normalizePath(path: string | null | undefined): string | null {
  const trimmed = path?.trim();
  return trimmed ? trimmed : null;
}

const initialPath = normalizePath(readPersisted().defaultProjectPath);

export const useAppPreferencesStore = create<AppPreferencesState>((set, get) => ({
  defaultProjectPath: initialPath,
  setDefaultProjectPath: (path) => {
    const next = normalizePath(path);
    writePersisted({ ...readPersisted(), defaultProjectPath: next });
    set({ defaultProjectPath: next });
  },
  ensureDefaultProjectPath: async () => {
    const current = normalizePath(get().defaultProjectPath);
    if (current) return current;
    if (!isDesktopRuntime()) return null;
    const suggested = await suggestDefaultProjectPath();
    if (!suggested) return null;
    // Only seed if still empty (race-safe).
    if (!normalizePath(get().defaultProjectPath)) {
      get().setDefaultProjectPath(suggested);
    }
    return normalizePath(get().defaultProjectPath);
  },
}));
