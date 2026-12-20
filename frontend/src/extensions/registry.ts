import { create } from 'zustand';
import { FileViewerContribution, SynoraExtension } from './types';

const STORAGE_KEY = 'synoradesk_extensions_v1';

function loadEnabledMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveEnabledMap(map: Record<string, boolean>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function getExtensionSuffix(fileName: string): string {
  const clean = fileName.split('/').pop() || fileName;
  const idx = clean.lastIndexOf('.');
  if (idx <= 0) return '';
  return clean.slice(idx).toLowerCase();
}

interface ExtensionStoreState {
  extensions: SynoraExtension[];
  enabledMap: Record<string, boolean>;
  registerExtension: (ext: SynoraExtension) => void;
  registerExtensions: (exts: SynoraExtension[]) => void;
  toggleExtension: (id: string) => void;
  setExtensionEnabled: (id: string, enabled: boolean) => void;
  resetDefaults: () => void;
  isEnabled: (id: string) => boolean;
  getViewerForFile: (fileName: string) => FileViewerContribution | null;
}

export const useExtensionStore = create<ExtensionStoreState>((set, get) => ({
  extensions: [],
  enabledMap: loadEnabledMap(),

  registerExtension: (ext) => {
    set((state) => {
      if (state.extensions.some((e) => e.id === ext.id)) return state;
      const enabledMap = { ...state.enabledMap };
      if (enabledMap[ext.id] === undefined) {
        enabledMap[ext.id] = ext.defaultEnabled;
      }
      return {
        extensions: [...state.extensions, ext],
        enabledMap,
      };
    });
  },

  registerExtensions: (exts) => {
    set((state) => {
      const existingIds = new Set(state.extensions.map((e) => e.id));
      const additions = exts.filter((e) => !existingIds.has(e.id));
      if (additions.length === 0) return state;
      const enabledMap = { ...state.enabledMap };
      for (const ext of additions) {
        if (enabledMap[ext.id] === undefined) {
          enabledMap[ext.id] = ext.defaultEnabled;
        }
      }
      return {
        extensions: [...state.extensions, ...additions],
        enabledMap,
      };
    });
  },

  toggleExtension: (id) => {
    set((state) => {
      const ext = state.extensions.find((e) => e.id === id);
      const current = state.enabledMap[id] ?? ext?.defaultEnabled ?? true;
      const nextMap = { ...state.enabledMap, [id]: !current };
      saveEnabledMap(nextMap);
      return { enabledMap: nextMap };
    });
  },

  setExtensionEnabled: (id, enabled) => {
    set((state) => {
      const nextMap = { ...state.enabledMap, [id]: enabled };
      saveEnabledMap(nextMap);
      return { enabledMap: nextMap };
    });
  },

  resetDefaults: () => {
    set((state) => {
      const nextMap: Record<string, boolean> = {};
      for (const ext of state.extensions) {
        nextMap[ext.id] = ext.defaultEnabled;
      }
      saveEnabledMap(nextMap);
      return { enabledMap: nextMap };
    });
  },

  isEnabled: (id) => {
    const state = get();
    const ext = state.extensions.find((e) => e.id === id);
    return state.enabledMap[id] ?? ext?.defaultEnabled ?? false;
  },

  getViewerForFile: (fileName) => {
    const suffix = getExtensionSuffix(fileName);
    if (!suffix) return null;
    const { extensions, enabledMap } = get();
    for (const ext of extensions) {
      const active = enabledMap[ext.id] ?? ext.defaultEnabled;
      if (!active || !ext.contributes.fileViewers) continue;
      for (const viewer of ext.contributes.fileViewers) {
        if (viewer.extensions.includes(suffix)) {
          return viewer;
        }
      }
    }
    return null;
  },
}));
