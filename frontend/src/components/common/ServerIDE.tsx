import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { loadMonacoLazy, trackEditorMount } from '../../utils/monacoSetup';
import { classifyFileSize } from '../../utils/fileThresholds';
import { LargeFilePreview } from './LargeFilePreview';

const LazyIDEEditor = lazy(() => import('@monaco-editor/react'));
import {
  FolderTree,
  Folder,
  FolderOpen,
  FileCode2,
  FileText,
  Terminal,
  RefreshCw,
  Save,
  X,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  Search,
  Send,
  FilePlus,
  FolderPlus,
  PanelLeftClose,
  PanelLeft,
  Columns2,
  Rows2,
  Lock,
  Unlock,
  ChevronUp,
  Trash2,
  Copy,
  Scissors,
  ClipboardPaste,
  Edit2,
  Download,
  DownloadCloud,
  Upload,
  Link,
  Check,
  AlertCircle,
  AlertTriangle,
  Minus,
  Plus,
  Eye,
  Code2,
} from 'lucide-react';
import { useExtensionStore } from '../../extensions/registry';
import { detectLanguage } from './PteroMonacoEditor';
import { VirtualizedConsole } from './ConsoleViewer';
import { ConsoleRingBuffer } from '../../utils/consoleBuffer';
import { ConfirmDialog } from './ConfirmDialog';
import { FileTypeIcon, IdeIconPack, IDE_ICON_PACK_LABELS } from './FileTypeIcon';
import { useUIStore } from '../../stores/uiStore';
import { Server } from '../../stores/serverStore';
import { useI18n } from '../../i18n';
import {
  useFileClipboard,
  setFileClipboard,
  clearFileClipboard,
  getFileClipboard,
} from '../../utils/fileClipboard';

export interface ServerIDEProps {
  serverIdentifier: string;
  serverName: string;
  server: Server | null;
  consoleLines?: string[];
  consoleBuffer?: ConsoleRingBuffer;
  consoleVersion?: number;
  onSendCommand: (cmd: string) => Promise<void>;
  onClearConsole?: () => void;
  currentState: string;
}

interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  children?: FileNode[];
  isExpanded?: boolean;
}

interface IDETab {
  path: string;
  name: string;
  content: string;
  initialContent: string;
  isDirty: boolean;
  isSaving: boolean;
  language: string;
  size?: number;
  previewMode?: 'preview' | 'external_only' | null;
}

interface IDEProblem {
  id: string;
  filePath: string;
  fileName: string;
  message: string;
  severity: number;
  startLineNumber: number;
  startColumn: number;
  source?: string;
}

interface SavedIDEState {
  tabs: Array<{ path: string; name: string; language: string }>;
  activeTabPath: string | null;
  expandedPaths: string[];
  selectedPath?: string | null;
  sidebarWidth: number;
  terminalSize: number;
  terminalOrientation: 'bottom' | 'right';
  terminalOpen: boolean;
  isLayoutLocked: boolean;
}

export const ServerIDE: React.FC<ServerIDEProps> = ({
  serverIdentifier,
  serverName,
  server,
  consoleLines,
  consoleBuffer,
  consoleVersion = 0,
  onSendCommand,
  onClearConsole,
  currentState,
}) => {
  const { addNotification } = useUIStore();
  const { t } = useI18n();
  const clipboard = useFileClipboard();
  const storageKey = `pterodesk_ide_v2_${serverIdentifier}`;

  // Load initial persisted configuration
  const savedState: SavedIDEState | null = (() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  // Layout & Splitter State
  const [sidebarWidth, setSidebarWidth] = useState<number>(savedState?.sidebarWidth || 195);
  const [terminalSize, setTerminalSize] = useState<number>(savedState?.terminalSize || 180);
  const [terminalOrientation, setTerminalOrientation] = useState<'bottom' | 'right'>(
    savedState?.terminalOrientation || 'bottom'
  );
  const [terminalOpen, setTerminalOpen] = useState<boolean>(
    savedState?.terminalOpen !== undefined ? savedState.terminalOpen : false
  );
  const [isLayoutLocked, setIsLayoutLocked] = useState<boolean>(savedState?.isLayoutLocked || false);
  const [bottomPanelTab, setBottomPanelTab] = useState<'terminal' | 'problems'>('terminal');
  const [problems, setProblems] = useState<IDEProblem[]>([]);
  const [editorFontSize, setEditorFontSize] = useState<number>(() => {
    try {
      const saved = parseInt(localStorage.getItem('synoradesk_monaco_font_size') || '13', 10);
      return Number.isFinite(saved) ? Math.max(10, Math.min(24, saved)) : 13;
    } catch {
      return 13;
    }
  });

  const adjustEditorFontSize = useCallback((delta: number) => {
    setEditorFontSize((prev) => {
      const next = delta === 0 ? 13 : Math.max(10, Math.min(24, prev + delta));
      try {
        localStorage.setItem('synoradesk_monaco_font_size', String(next));
      } catch {}
      return next;
    });
  }, []);

  // File tree state
  const [fileTree, setFileTree] = useState<FileNode[]>([]);
  const [expandedPaths, setExpandedPaths] = useState<string[]>(savedState?.expandedPaths || []);
  const [selectedPath, setSelectedPath] = useState<string | null>(savedState?.selectedPath || null);
  const [loadingRoot, setLoadingRoot] = useState(true);
  const [searchFilter, setSearchFilter] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [iconPack, setIconPack] = useState<IdeIconPack>(() => {
    const saved = localStorage.getItem('synoradesk_ide_icon_pack') as IdeIconPack | null;
    return saved === 'minimal' || saved === 'classic' ? saved : 'material';
  });

  const cycleIconPack = () => {
    const order: IdeIconPack[] = ['material', 'minimal', 'classic'];
    const next = order[(order.indexOf(iconPack) + 1) % order.length];
    setIconPack(next);
    localStorage.setItem('synoradesk_ide_icon_pack', next);
  };

  // Context Menu State
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    x: number;
    y: number;
    node: FileNode | null;
    parentDir: string;
  }>({
    isOpen: false,
    x: 0,
    y: 0,
    node: null,
    parentDir: '',
  });

  // Modals & Action States
  const [renameModal, setRenameModal] = useState<{
    isOpen: boolean;
    path: string;
    oldName: string;
    newName: string;
    parentDir: string;
  }>({
    isOpen: false,
    path: '',
    oldName: '',
    newName: '',
    parentDir: '',
  });

  const [pullModal, setPullModal] = useState<{
    isOpen: boolean;
    targetDir: string;
    url: string;
    filename: string;
  }>({
    isOpen: false,
    targetDir: '',
    url: '',
    filename: '',
  });

  const [deleteDialog, setDeleteDialog] = useState<{
    isOpen: boolean;
    path: string;
    name: string;
    isDir: boolean;
  }>({
    isOpen: false,
    path: '',
    name: '',
    isDir: false,
  });
  const [isDeleting, setIsDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTargetDir, setUploadTargetDir] = useState<string>('');

  // Close context menu on global click or context menu outside
  useEffect(() => {
    const handleCloseMenu = () => {
      if (contextMenu.isOpen) {
        setContextMenu((prev) => ({ ...prev, isOpen: false }));
      }
    };
    window.addEventListener('click', handleCloseMenu);
    return () => {
      window.removeEventListener('click', handleCloseMenu);
    };
  }, [contextMenu.isOpen]);

  // Editor Tabs state
  const [tabs, setTabs] = useState<IDETab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(savedState?.activeTabPath || null);

  // Terminal state
  const [terminalCommand, setTerminalCommand] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(`pterodesk_cmd_history_${serverIdentifier}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [draftCmd, setDraftCmd] = useState('');
  const [terminalAutoScroll, setTerminalAutoScroll] = useState(true);
  const fallbackBufferRef = useRef<ConsoleRingBuffer | null>(null);
  if (!consoleBuffer && !fallbackBufferRef.current) {
    fallbackBufferRef.current = new ConsoleRingBuffer(20_000);
  }
  useEffect(() => {
    if (!consoleBuffer && fallbackBufferRef.current && consoleLines) {
      fallbackBufferRef.current.clear();
      fallbackBufferRef.current.appendBatch(consoleLines);
    }
  }, [consoleBuffer, consoleLines]);

  // Inline create form
  const [creatingType, setCreatingType] = useState<'file' | 'folder' | null>(null);
  const [creatingTargetDir, setCreatingTargetDir] = useState<string>('');
  const [newEntryName, setNewEntryName] = useState('');

  // Dragging splitters state
  const isDraggingSidebar = useRef(false);
  const isDraggingTerminal = useRef(false);

  // Active tab getter
  const activeTab = tabs.find((t) => t.path === activeTabPath);
  const enabledExtensionsMap = useExtensionStore((s) => s.enabledMap);
  const getViewerForFile = useExtensionStore((s) => s.getViewerForFile);
  const activeExtViewer = React.useMemo(
    () => (activeTab ? getViewerForFile(activeTab.name) : null),
    [activeTab?.name, enabledExtensionsMap, getViewerForFile]
  );
  const [tabViewModes, setTabViewModes] = useState<Record<string, 'code' | 'split' | 'preview'>>({});
  const activeViewMode: 'code' | 'split' | 'preview' = activeTab
    ? tabViewModes[activeTab.path] || 'split'
    : 'code';
  const [monacoReady, setMonacoReady] = useState(false);
  const ideMonacoRef = useRef<any>(null);
  const ideEditorRef = useRef<any>(null);
  const ideUntrackRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    loadMonacoLazy().then((m) => {
      if (active) {
        ideMonacoRef.current = m;
        setMonacoReady(true);
      }
    });
    return () => {
      active = false;
      if (ideUntrackRef.current) {
        ideUntrackRef.current();
        ideUntrackRef.current = null;
      }
      if (ideEditorRef.current) {
        ideEditorRef.current.dispose?.();
        ideEditorRef.current = null;
      }
    };
  }, []);

  // Subscribe to Monaco diagnostics (Problems panel)
  useEffect(() => {
    if (!monacoReady || !ideMonacoRef.current) return;
    const monaco = ideMonacoRef.current;

    const collectMarkers = () => {
      try {
        const markers = monaco.editor?.getModelMarkers?.({}) || [];
        const next: IDEProblem[] = markers
          .filter((m: any) => (m.severity ?? 0) >= 4) // Warning (4) & Error (8)
          .map((m: any, idx: number) => {
            const rawPath = String(m.resource?.path || '').replace(/^\/+/, '');
            const fileName = rawPath.split('/').pop() || rawPath || 'untitled';
            return {
              id: `${rawPath}:${m.startLineNumber}:${m.startColumn}:${idx}`,
              filePath: rawPath,
              fileName,
              message: m.message || '',
              severity: m.severity ?? 8,
              startLineNumber: m.startLineNumber || 1,
              startColumn: m.startColumn || 1,
              source: m.source || undefined,
            };
          })
          .sort(
            (a: IDEProblem, b: IDEProblem) =>
              b.severity - a.severity ||
              a.filePath.localeCompare(b.filePath) ||
              a.startLineNumber - b.startLineNumber
          );
        setProblems(next);
      } catch {
        // Ignore if Monaco is disposing
      }
    };

    collectMarkers();
    const disposable = monaco.editor?.onDidChangeMarkers?.(() => {
      collectMarkers();
    });
    return () => {
      disposable?.dispose?.();
    };
  }, [monacoReady]);

  const handleJumpToProblem = useCallback(
    (problem: IDEProblem) => {
      const normalized = problem.filePath.replace(/^\/+/, '');
      const targetTab = tabs.find(
        (tab) => tab.path === problem.filePath || tab.path.replace(/^\/+/, '') === normalized
      );
      if (targetTab && targetTab.path !== activeTabPath) {
        setActiveTabPath(targetTab.path);
      }
      setTimeout(() => {
        try {
          ideEditorRef.current?.revealPositionInCenter?.({
            lineNumber: problem.startLineNumber,
            column: problem.startColumn,
          });
          ideEditorRef.current?.setPosition?.({
            lineNumber: problem.startLineNumber,
            column: problem.startColumn,
          });
          ideEditorRef.current?.focus?.();
        } catch {
          // Ignore if editor is not mounted
        }
      }, 60);
    },
    [tabs, activeTabPath]
  );

  const tabPathsKey = tabs.map((t) => t.path).join('|');

  // Persist IDE layout, tab list, expanded folders, and selected file (debounced; never runs on keystrokes)
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const stateToSave: SavedIDEState = {
          tabs: tabs.map((t) => ({ path: t.path, name: t.name, language: t.language })),
          activeTabPath,
          expandedPaths,
          selectedPath,
          sidebarWidth,
          terminalSize,
          terminalOrientation,
          terminalOpen,
          isLayoutLocked,
        };
        localStorage.setItem(storageKey, JSON.stringify(stateToSave));
      } catch {}
    }, 400);
    return () => clearTimeout(timer);
  }, [
    storageKey,
    tabPathsKey,
    activeTabPath,
    expandedPaths,
    selectedPath,
    sidebarWidth,
    terminalSize,
    terminalOrientation,
    terminalOpen,
    isLayoutLocked,
  ]);

  // Load directory helper
  const fetchDirectory = useCallback(
    async (dirPath: string): Promise<FileNode[]> => {
      try {
        // @ts-ignore
        const files: any[] = await window.go.main.App.ListFiles(serverIdentifier, dirPath);
        const nodes: FileNode[] = (files || []).map((f) => {
          const itemPath = dirPath ? `${dirPath}/${f.name}` : f.name;
          return {
            name: f.name,
            path: itemPath,
            isDir: f.is_file === false || f.isDir === true || f.mode?.startsWith('d'),
            size: f.size || 0,
            isExpanded: expandedPaths.includes(itemPath),
          };
        });
        nodes.sort((a, b) => {
          if (a.isDir === b.isDir) return a.name.localeCompare(b.name);
          return a.isDir ? -1 : 1;
        });
        return nodes;
      } catch (err: any) {
        return [];
      }
    },
    [serverIdentifier, expandedPaths]
  );

  // Load root files and auto-expand remembered folders
  const loadRootFiles = useCallback(async () => {
    setLoadingRoot(true);
    try {
      const rootNodes = await fetchDirectory('');

      // Auto-load children for expanded directories
      const expandNodes = async (nodes: FileNode[]): Promise<FileNode[]> => {
        const result: FileNode[] = [];
        for (const node of nodes) {
          if (node.isDir && expandedPaths.includes(node.path)) {
            const children = await fetchDirectory(node.path);
            const nested = await expandNodes(children);
            result.push({ ...node, isExpanded: true, children: nested });
          } else {
            result.push(node);
          }
        }
        return result;
      };

      const finalTree = await expandNodes(rootNodes);
      setFileTree(finalTree);
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverIDE.loadRootErrorTitle'),
        message: err.message || t('serverIDE.loadRootErrorMessage'),
      });
    } finally {
      setLoadingRoot(false);
    }
  }, [fetchDirectory, expandedPaths, addNotification, t]);

  useEffect(() => {
    loadRootFiles();
  }, [serverIdentifier]);

  // Restore saved open tabs content on mount
  useEffect(() => {
    if (savedState?.tabs && savedState.tabs.length > 0 && tabs.length === 0) {
      const restoreSavedTabs = async () => {
        const loaded: IDETab[] = [];
        for (const item of savedState.tabs) {
          try {
            const viewer = useExtensionStore.getState().getViewerForFile(item.name);
            if (viewer?.mode === 'replace') {
              loaded.push({
                path: item.path,
                name: item.name,
                content: '',
                initialContent: '',
                isDirty: false,
                isSaving: false,
                language: item.language || detectLanguage(item.name),
              });
              continue;
            }
            // @ts-ignore
            const content = await window.go.main.App.GetFileContents(serverIdentifier, item.path);
            loaded.push({
              path: item.path,
              name: item.name,
              content: content || '',
              initialContent: content || '',
              isDirty: false,
              isSaving: false,
              language: item.language || detectLanguage(item.name),
            });
          } catch {
            // If file was deleted or unreadable, skip
          }
        }
        if (loaded.length > 0) {
          setTabs(loaded);
          const hasSavedActive = loaded.some((t) => t.path === savedState.activeTabPath);
          setActiveTabPath(hasSavedActive ? savedState.activeTabPath : loaded[0].path);
        }
      };
      restoreSavedTabs();
    }
  }, [serverIdentifier]);

  // Toggle folder expansion
  const toggleNodeExpansion = async (node: FileNode) => {
    if (!node.isDir) return;

    const nextExpanded = !node.isExpanded;
    let nextExpandedPaths = [...expandedPaths];
    if (nextExpanded) {
      if (!nextExpandedPaths.includes(node.path)) nextExpandedPaths.push(node.path);
    } else {
      nextExpandedPaths = nextExpandedPaths.filter((p) => p !== node.path && !p.startsWith(`${node.path}/`));
    }
    setExpandedPaths(nextExpandedPaths);

    const updateRecursive = async (nodes: FileNode[]): Promise<FileNode[]> => {
      const updated: FileNode[] = [];
      for (const item of nodes) {
        if (item.path === node.path) {
          let children = item.children;
          if (nextExpanded && !children) {
            children = await fetchDirectory(item.path);
          }
          updated.push({
            ...item,
            isExpanded: nextExpanded,
            children,
          });
        } else if (item.children) {
          const updatedChildren = await updateRecursive(item.children);
          updated.push({ ...item, children: updatedChildren });
        } else {
          updated.push(item);
        }
      }
      return updated;
    };

    const newTree = await updateRecursive(fileTree);
    setFileTree(newTree);
  };

  // Open file in editor tab
  const handleOpenFile = async (filePath: string, fileName: string) => {
    const existing = tabs.find((t) => t.path === filePath);
    if (existing) {
      setActiveTabPath(filePath);
      return;
    }

    try {
      const app = (window as any).go?.main?.App;
      const extViewer = useExtensionStore.getState().getViewerForFile(fileName);
      let fileSize = 0;
      let previewMode: 'preview' | 'external_only' | null = null;
      if (app?.PreflightServerFile) {
        const preflight = await app.PreflightServerFile(serverIdentifier, filePath);
        if (preflight) {
          fileSize = preflight.size || 0;
          if (extViewer?.mode !== 'replace') {
            const policy = classifyFileSize(fileSize);
            if (!policy.canEdit || preflight.mode === 'preview' || preflight.mode === 'external_only') {
              previewMode = preflight.mode === 'external_only' ? 'external_only' : 'preview';
            }
          }
        }
      }

      const newTab: IDETab = {
        path: filePath,
        name: fileName,
        content: '',
        initialContent: '',
        isDirty: false,
        isSaving: false,
        language: detectLanguage(fileName),
        size: fileSize,
        previewMode,
      };

      setTabs((prev) => [...prev, newTab]);
      setActiveTabPath(filePath);

      // Binary/media replace extensions stream directly via Go Media Proxy without GetFileContents
      if (extViewer?.mode === 'replace' || previewMode !== null) {
        return;
      }

      const content = await app.GetFileContents(serverIdentifier, filePath);

      setTabs((prev) =>
        prev.map((t) =>
          t.path === filePath
            ? { ...t, content: content || '', initialContent: content || '', size: fileSize || (content ? content.length : 0) }
            : t
        )
      );
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverIDE.readFileErrorTitle'),
        message: err.message || t('serverIDE.readFileErrorMessage', { file: fileName }),
      });
      setTabs((prev) => prev.filter((t) => t.path !== filePath));
    }
  };

  // Close tab
  const handleCloseTab = (filePath: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const tabToClose = tabs.find((t) => t.path === filePath);
    if (tabToClose?.isDirty) {
      if (!window.confirm(t('serverIDE.closeUnsavedConfirm', { file: tabToClose.name }))) {
        return;
      }
    }

    // Dispose Monaco model for closed tab to free memory
    try {
      const m = ideMonacoRef.current;
      if (m?.editor?.getModels) {
        const models = m.editor.getModels();
        for (const model of models) {
          if (model.uri?.path === filePath || model.uri?.toString().endsWith(filePath)) {
            model.dispose();
          }
        }
      }
    } catch {}

    const nextTabs = tabs.filter((t) => t.path !== filePath);
    setTabs(nextTabs);

    if (activeTabPath === filePath) {
      if (nextTabs.length > 0) {
        setActiveTabPath(nextTabs[nextTabs.length - 1].path);
      } else {
        setActiveTabPath(null);
      }
    }
  };

  // Editor typing change
  const handleEditorChange = (newVal: string | undefined) => {
    if (!activeTabPath || newVal === undefined) return;
    setTabs((prev) =>
      prev.map((t) => {
        if (t.path === activeTabPath) {
          return {
            ...t,
            content: newVal,
            isDirty: newVal !== t.initialContent,
          };
        }
        return t;
      })
    );
  };

  // Save active tab
  const handleSaveActiveTab = async () => {
    if (!activeTab || activeTab.isSaving) return;

    setTabs((prev) =>
      prev.map((t) => (t.path === activeTab.path ? { ...t, isSaving: true } : t))
    );

    try {
      // @ts-ignore
      await window.go.main.App.WriteFile(serverIdentifier, activeTab.path, activeTab.content);
      setTabs((prev) =>
        prev.map((t) =>
          t.path === activeTab.path
            ? { ...t, initialContent: t.content, isDirty: false, isSaving: false }
            : t
        )
      );
      addNotification({
        type: 'success',
        title: t('serverIDE.fileSavedTitle'),
        message: t('serverIDE.fileSavedMessage', { file: activeTab.name }),
        duration: 2000,
      });
    } catch (err: any) {
      setTabs((prev) =>
        prev.map((t) => (t.path === activeTab.path ? { ...t, isSaving: false } : t))
      );
      addNotification({
        type: 'error',
        title: t('serverIDE.saveFileErrorTitle'),
        message: err.message || t('serverIDE.saveFileErrorMessage'),
      });
    }
  };

  // Revert active tab
  const handleRevertActiveTab = () => {
    if (!activeTab || !activeTab.isDirty) return;
    if (window.confirm(t('serverIDE.revertConfirm', { file: activeTab.name }))) {
      setTabs((prev) =>
        prev.map((t) =>
          t.path === activeTab.path ? { ...t, content: t.initialContent, isDirty: false } : t
        )
      );
    }
  };

  // Shortcut Ctrl+S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveActiveTab();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab]);

  // Send terminal command
  const handleSendTerminalCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = terminalCommand.trim();
    if (!cmd) return;

    setTerminalCommand('');
    setHistoryIdx(-1);
    setDraftCmd('');

    setCmdHistory((prev) => {
      const updated = [...prev.filter((c) => c !== cmd), cmd].slice(-50);
      try {
        localStorage.setItem(`pterodesk_cmd_history_${serverIdentifier}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    await onSendCommand(cmd);
  };

  // Terminal arrow up/down
  const handleTerminalKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      if (historyIdx === -1) {
        setDraftCmd(terminalCommand);
        const newIdx = cmdHistory.length - 1;
        setHistoryIdx(newIdx);
        setTerminalCommand(cmdHistory[newIdx]);
      } else if (historyIdx > 0) {
        const newIdx = historyIdx - 1;
        setHistoryIdx(newIdx);
        setTerminalCommand(cmdHistory[newIdx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx !== -1) {
        if (historyIdx < cmdHistory.length - 1) {
          const newIdx = historyIdx + 1;
          setHistoryIdx(newIdx);
          setTerminalCommand(cmdHistory[newIdx]);
        } else {
          setHistoryIdx(-1);
          setTerminalCommand(draftCmd);
        }
      }
    }
  };

  // Inline create file/folder
  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newEntryName.trim();
    if (!name) return;

    try {
      const targetPath = creatingTargetDir ? `${creatingTargetDir}/${name}` : name;
      if (creatingType === 'file') {
        // @ts-ignore
        await window.go.main.App.WriteFile(serverIdentifier, targetPath, '');
        addNotification({
          type: 'success',
          title: t('serverIDE.fileCreatedTitle'),
          message: t('serverIDE.fileCreatedMessage', { name }),
        });
        handleOpenFile(targetPath, name);
      } else {
        // @ts-ignore
        await window.go.main.App.CreateFile(serverIdentifier, creatingTargetDir, name);
        addNotification({
          type: 'success',
          title: t('serverIDE.directoryCreatedTitle'),
          message: t('serverIDE.directoryCreatedMessage', { name }),
        });
      }
      setCreatingType(null);
      setNewEntryName('');
      loadRootFiles();
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverIDE.createFailedTitle'),
        message: err.message || t('serverIDE.createFailedMessage'),
      });
    }
  };

  const getParentDir = (filePath: string): string => {
    const parts = filePath.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length <= 1) return '';
    parts.pop();
    return parts.join('/');
  };

  const getZoomFactor = (): number => {
    try {
      const docZoom = String((document.documentElement.style as any).zoom || '').trim();
      if (docZoom) {
        const parsed = parseFloat(docZoom);
        if (!isNaN(parsed) && parsed > 0) {
          return docZoom.endsWith('%') || parsed > 10 ? parsed / 100 : parsed;
        }
      }
      const saved = localStorage.getItem('pterodesk_zoom_level');
      if (saved) {
        const parsed = parseFloat(saved);
        if (!isNaN(parsed) && parsed > 0) {
          return parsed > 10 ? parsed / 100 : parsed;
        }
      }
    } catch {
      // Fallback to 1
    }
    return 1;
  };

  const handleNodeContextMenu = (e: React.MouseEvent, node: FileNode) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedPath(node.path);
    const parent = node.isDir ? node.path : getParentDir(node.path);
    const zoom = getZoomFactor();
    const clickX = e.clientX / zoom;
    const clickY = e.clientY / zoom;
    const viewportW = window.innerWidth / zoom;
    const viewportH = window.innerHeight / zoom;
    const menuWidth = 220;
    const menuHeight = node.isDir ? 300 : 320;
    const x = Math.max(8, Math.min(clickX, viewportW - menuWidth));
    const y = Math.max(8, Math.min(clickY, viewportH - menuHeight));
    setContextMenu({
      isOpen: true,
      x,
      y,
      node,
      parentDir: parent,
    });
  };

  const handleTreeContainerContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const zoom = getZoomFactor();
    const clickX = e.clientX / zoom;
    const clickY = e.clientY / zoom;
    const viewportW = window.innerWidth / zoom;
    const viewportH = window.innerHeight / zoom;
    const x = Math.max(8, Math.min(clickX, viewportW - 220));
    const y = Math.max(8, Math.min(clickY, viewportH - 260));
    setContextMenu({
      isOpen: true,
      x,
      y,
      node: null,
      parentDir: '',
    });
  };

  const handleDownloadFile = async (filePath: string, fileName: string) => {
    setContextMenu((prev) => ({ ...prev, isOpen: false }));
    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      if (app?.DownloadServerFileWithDialog) {
        const savedPath = await app.DownloadServerFileWithDialog(serverIdentifier, filePath, fileName);
        if (savedPath) {
          addNotification({
            type: 'success',
            title: t('serverIDE.downloadSuccess'),
            message: savedPath,
          });
        }
      } else if (app?.GetFileDownloadURL) {
        const url = await app.GetFileDownloadURL(serverIdentifier, filePath);
        try {
          const parsed = new URL(url);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            throw new Error('Invalid download URL scheme');
          }
        } catch {
          throw new Error('Invalid download URL');
        }
        window.open(url, '_blank', 'noopener,noreferrer');
        addNotification({
          type: 'success',
          title: t('serverIDE.downloadSuccess'),
          message: fileName,
        });
      }
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverIDE.downloadFailed'),
        message: err.message,
      });
    }
  };

  const handlePaste = async (targetDir: string) => {
    setContextMenu((prev) => ({ ...prev, isOpen: false }));
    const cb = getFileClipboard();
    if (!cb) return;

    // @ts-ignore
    const app = window.go?.main?.App;
    if (!app) return;

    try {
      const targetPath = targetDir ? `${targetDir}/${cb.name}` : cb.name;
      if (cb.action === 'cut') {
        if (targetPath === cb.path) return;
        await app.RenameFile(serverIdentifier, '/', cb.path, targetPath);
        clearFileClipboard();
        addNotification({
          type: 'success',
          title: t('serverIDE.paste'),
          message: t('serverIDE.pasteSuccess', { name: cb.name }),
        });
      } else {
        if (targetDir === cb.sourceDir || targetPath === cb.path) {
          await app.CopyFile(serverIdentifier, cb.path.startsWith('/') ? cb.path : `/${cb.path}`);
        } else {
          const content = await app.GetFileContents(serverIdentifier, cb.path);
          await app.WriteFile(serverIdentifier, targetPath, content || '');
        }
        addNotification({
          type: 'success',
          title: t('serverIDE.copy'),
          message: t('serverIDE.pasteSuccess', { name: cb.name }),
        });
      }
      loadRootFiles();
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverIDE.pasteFailed'),
        message: err.message,
      });
    }
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    // @ts-ignore
    const app = window.go?.main?.App;
    if (!app) return;
    const { parentDir, oldName, newName } = renameModal;
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return;

    try {
      const oldRel = parentDir ? `${parentDir}/${oldName}` : oldName;
      const newRel = parentDir ? `${parentDir}/${trimmed}` : trimmed;
      await app.RenameFile(serverIdentifier, '/', oldRel, newRel);
      addNotification({
        type: 'success',
        title: t('serverIDE.renameSuccess'),
        message: t('serverDetail.renamedMessage', { name: trimmed }),
      });
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.path === oldRel) {
            return { ...tab, path: newRel, name: trimmed, language: detectLanguage(trimmed) };
          }
          return tab;
        })
      );
      if (activeTabPath === oldRel) {
        setActiveTabPath(newRel);
      }
      setRenameModal((prev) => ({ ...prev, isOpen: false }));
      loadRootFiles();
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverIDE.renameFailed'),
        message: err.message,
      });
    }
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      const parent = getParentDir(deleteDialog.path);
      await app.DeleteFiles(serverIdentifier, parent ? `/${parent}` : '/', [deleteDialog.name]);
      addNotification({
        type: 'success',
        title: t('serverDetail.deleted'),
        message: t('serverDetail.deletedMessage', { name: deleteDialog.name }),
      });
      setTabs((prev) => prev.filter((t) => t.path !== deleteDialog.path));
      if (activeTabPath === deleteDialog.path) {
        setActiveTabPath(null);
      }
      setDeleteDialog((prev) => ({ ...prev, isOpen: false }));
      loadRootFiles();
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverDetail.deleteFailed'),
        message: err.message,
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmPull = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pullModal.url.trim()) return;
    try {
      // @ts-ignore
      const app = window.go?.main?.App;
      await app.PullRemoteFile(
        serverIdentifier,
        pullModal.targetDir ? `/${pullModal.targetDir}` : '/',
        pullModal.url.trim(),
        pullModal.filename.trim()
      );
      addNotification({
        type: 'success',
        title: t('serverDetail.pullStarted'),
        message: t('serverDetail.pullMessage', { url: pullModal.url }),
      });
      setPullModal((prev) => ({ ...prev, isOpen: false, url: '', filename: '' }));
      loadRootFiles();
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('serverDetail.pullFailed'),
        message: err.message,
      });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    // @ts-ignore
    const app = window.go?.main?.App;
    if (!app) return;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const reader = new FileReader();
      reader.onload = async () => {
        const res = reader.result as string;
        const base64 = res.split(',')[1] || res;
        try {
          await app.UploadServerFileDirect(serverIdentifier, uploadTargetDir ? `/${uploadTargetDir}` : '/', file.name, base64);
          addNotification({
            type: 'success',
            title: t('serverDetail.uploadFinished'),
            message: t('serverDetail.uploadMessage', { name: file.name }),
          });
          loadRootFiles();
        } catch (err: any) {
          addNotification({
            type: 'error',
            title: t('serverDetail.uploadFailed'),
            message: err.message,
          });
        }
      };
      reader.readAsDataURL(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Dragging Resizer Logic (Native Pointer Capture for WebView2 / Monaco compatibility)
  const ideRightPaneRef = useRef<HTMLDivElement>(null);

  const handleSidebarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLayoutLocked) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    isDraggingSidebar.current = true;
    const zoom = getZoomFactor();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const onPointerMove = (moveEvt: PointerEvent) => {
      if (!isDraggingSidebar.current) return;
      const delta = (moveEvt.clientX - startX) / zoom;
      const newWidth = Math.max(140, Math.min(480, Math.round(startWidth + delta)));
      setSidebarWidth(newWidth);
    };

    const onPointerUp = (upEvt: PointerEvent) => {
      isDraggingSidebar.current = false;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      try {
        target.releasePointerCapture(upEvt.pointerId);
      } catch {
        // Ignore if already released
      }
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('pointercancel', onPointerUp);
    };

    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', onPointerUp);
    target.addEventListener('pointercancel', onPointerUp);
  };

  const handleTerminalPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLayoutLocked) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    isDraggingTerminal.current = true;
    const zoom = getZoomFactor();
    const startY = e.clientY;
    const startX = e.clientX;
    const startSize = terminalSize;
    const orientation = terminalOrientation;
    const cursorType = orientation === 'bottom' ? 'row-resize' : 'col-resize';

    const paneEl = ideRightPaneRef.current;
    const maxBottomHeight = paneEl ? Math.max(180, paneEl.clientHeight - 80) : 700;
    const maxRightWidth = paneEl ? Math.max(240, paneEl.clientWidth - 180) : 800;

    document.body.style.userSelect = 'none';
    document.body.style.cursor = cursorType;

    let rafId = 0;
    const onPointerMove = (moveEvt: PointerEvent) => {
      if (!isDraggingTerminal.current) return;
      if (orientation === 'bottom') {
        const delta = (startY - moveEvt.clientY) / zoom;
        const newSize = Math.max(80, Math.min(maxBottomHeight, Math.round(startSize + delta)));
        setTerminalSize(newSize);
      } else {
        const delta = (startX - moveEvt.clientX) / zoom;
        const newSize = Math.max(180, Math.min(maxRightWidth, Math.round(startSize + delta)));
        setTerminalSize(newSize);
      }
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          try {
            ideEditorRef.current?.layout();
          } catch {
            // Ignore if editor not mounted
          }
        });
      }
    };

    const onPointerUp = (upEvt: PointerEvent) => {
      isDraggingTerminal.current = false;
      if (rafId) cancelAnimationFrame(rafId);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      try {
        target.releasePointerCapture(upEvt.pointerId);
      } catch {
        // Ignore if already released
      }
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('pointercancel', onPointerUp);
      requestAnimationFrame(() => {
        try {
          ideEditorRef.current?.layout();
        } catch {
          // Ignore
        }
      });
    };

    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', onPointerUp);
    target.addEventListener('pointercancel', onPointerUp);
  };

  // Render tree item
  const renderTreeItem = (node: FileNode, depth = 0) => {
    if (searchFilter && !node.name.toLowerCase().includes(searchFilter.toLowerCase())) {
      return null;
    }
    const isSelected = selectedPath === node.path || activeTabPath === node.path;

    return (
      <div key={node.path}>
        <div
          onClick={() => {
            setSelectedPath(node.path);
            if (node.isDir) {
              toggleNodeExpansion(node);
            } else {
              handleOpenFile(node.path, node.name);
            }
          }}
          onContextMenu={(e) => handleNodeContextMenu(e, node)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            padding: '2.5px 6px',
            paddingLeft: `${depth * 11 + 6}px`,
            borderRadius: '4px',
            cursor: 'pointer',
            backgroundColor: isSelected ? 'var(--color-primary-muted)' : 'transparent',
            color: isSelected ? 'var(--color-primary-light)' : 'var(--color-text)',
            fontSize: '11.5px',
            userSelect: 'none',
          }}
          onMouseEnter={(e) => {
            if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)';
          }}
          onMouseLeave={(e) => {
            if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
          }}
        >
          {node.isDir ? (
            <>
              {node.isExpanded ? <ChevronDown size={11} color="var(--color-text-muted)" /> : <ChevronRight size={11} color="var(--color-text-muted)" />}
              <FileTypeIcon name={node.name} isDir isExpanded={node.isExpanded} size={13} pack={iconPack} />
            </>
          ) : (
            <>
              <span style={{ width: '11px', flexShrink: 0 }} />
              <FileTypeIcon name={node.name} size={13} pack={iconPack} />
            </>
          )}

          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              flex: 1,
              fontFamily: node.isDir ? 'inherit' : 'var(--font-mono)',
            }}
            title={node.path}
          >
            {node.name}
          </span>
        </div>

        {node.isDir && node.isExpanded && node.children && (
          <div>{node.children.map((child) => renderTreeItem(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  // Helper to render terminal & problems panel
  const renderTerminalContent = () => {
    const isHorizontal = terminalOrientation === 'bottom';
    const errorCount = problems.filter((p) => p.severity >= 8).length;
    const warningCount = problems.filter((p) => p.severity >= 4 && p.severity < 8).length;

    return (
      <>
        {/* Bottom Panel Header (VS Code style: Problems | Terminal) */}
        <div
          onPointerDown={(e) => {
            if (!terminalOpen || isLayoutLocked) return;
            handleTerminalPointerDown(e);
          }}
          style={{
            height: '28px',
            padding: '0 8px',
            backgroundColor: 'var(--color-surface)',
            borderBottom: terminalOpen ? '1px solid var(--color-border)' : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            userSelect: 'none',
            touchAction: 'none',
            cursor: terminalOpen && !isLayoutLocked ? (isHorizontal ? 'row-resize' : 'col-resize') : 'default',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '2px', height: '100%' }}>
            {/* Problems Tab */}
            <button
              type="button"
              onClick={() => {
                setBottomPanelTab('problems');
                if (!terminalOpen) setTerminalOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                height: '100%',
                padding: '0 8px',
                background: 'none',
                border: 'none',
                borderBottom:
                  bottomPanelTab === 'problems' && terminalOpen
                    ? '2px solid var(--color-primary)'
                    : '2px solid transparent',
                color:
                  bottomPanelTab === 'problems' && terminalOpen
                    ? 'var(--color-text)'
                    : 'var(--color-text-secondary)',
                fontSize: '11px',
                fontWeight: bottomPanelTab === 'problems' && terminalOpen ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              <span>Problems</span>
              {problems.length > 0 && (
                <span
                  className="font-mono tabular-nums"
                  style={{
                    fontSize: '9.5px',
                    minWidth: '15px',
                    height: '15px',
                    padding: '0 4px',
                    borderRadius: '8px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    backgroundColor:
                      errorCount > 0
                        ? 'rgba(239, 68, 68, 0.2)'
                        : warningCount > 0
                        ? 'rgba(245, 158, 11, 0.2)'
                        : 'rgba(59, 130, 246, 0.25)',
                    color:
                      errorCount > 0
                        ? '#F87171'
                        : warningCount > 0
                        ? '#FBBF24'
                        : '#60A5FA',
                  }}
                >
                  {problems.length}
                </span>
              )}
            </button>

            {/* Terminal Tab */}
            <button
              type="button"
              onClick={() => {
                setBottomPanelTab('terminal');
                if (!terminalOpen) setTerminalOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                height: '100%',
                padding: '0 8px',
                background: 'none',
                border: 'none',
                borderBottom:
                  bottomPanelTab === 'terminal' && terminalOpen
                    ? '2px solid var(--color-primary)'
                    : '2px solid transparent',
                color:
                  bottomPanelTab === 'terminal' && terminalOpen
                    ? 'var(--color-text)'
                    : 'var(--color-text-secondary)',
                fontSize: '11px',
                fontWeight: bottomPanelTab === 'terminal' && terminalOpen ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              <Terminal size={11} color="var(--color-primary-light)" />
              <span>Terminal</span>
              <span
                style={{
                  fontSize: '8.5px',
                  padding: '1px 4px',
                  borderRadius: '3px',
                  fontWeight: 700,
                  backgroundColor:
                    currentState === 'running'
                      ? 'rgba(34, 197, 94, 0.15)'
                      : currentState === 'stopping'
                      ? 'rgba(239, 68, 68, 0.15)'
                      : 'rgba(148, 163, 184, 0.15)',
                  color:
                    currentState === 'running'
                      ? 'var(--color-success)'
                      : currentState === 'stopping'
                      ? '#EF4444'
                      : 'var(--color-text-muted)',
                }}
              >
                {currentState.toUpperCase()}
              </span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            {/* Split layout toggle button (Bottom <-> Right) */}
            <button
              onClick={() => setTerminalOrientation(isHorizontal ? 'right' : 'bottom')}
              title={t(isHorizontal ? 'serverIDE.splitTerminalVertical' : 'serverIDE.splitTerminalBottom')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '22px',
                height: '20px',
                borderRadius: '3px',
                backgroundColor: 'transparent',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
              }}
            >
              {isHorizontal ? <Columns2 size={11} /> : <Rows2 size={11} />}
            </button>

            {bottomPanelTab === 'terminal' ? (
              <>
                <span className="font-mono tabular-nums" style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>
                  {t('serverIDE.linesCount', { count: consoleBuffer ? consoleBuffer.length : (consoleLines?.length ?? 0) })}
                </span>

                {/* Clear Log button */}
                {onClearConsole && (
                  <button
                    onClick={onClearConsole}
                    title={t('serverIDE.clearLog')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px',
                      padding: '2px 5px',
                      borderRadius: '3px',
                      backgroundColor: 'transparent',
                      border: '1px solid var(--color-border)',
                      color: 'var(--color-text-secondary)',
                      fontSize: '10px',
                      cursor: 'pointer',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = '#EF4444')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-text-secondary)')}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </>
            ) : (
              <span className="font-mono tabular-nums" style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>
                {errorCount} lỗi • {warningCount} cảnh báo
              </span>
            )}

            <button
              onClick={() => setTerminalOpen(!terminalOpen)}
              title={t(terminalOpen ? 'serverIDE.collapse' : 'serverIDE.expand')}
              style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
            >
              {terminalOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
          </div>
        </div>

        {/* Bottom Panel Body */}
        {terminalOpen && (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#070A11',
              minHeight: 0,
              overflow: 'hidden',
            }}
          >
            {bottomPanelTab === 'problems' ? (
              <div
                className="custom-scrollbar"
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  padding: '4px 0',
                  fontSize: '11.5px',
                }}
              >
                {problems.length === 0 ? (
                  <div
                    style={{
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--color-text-muted)',
                      fontSize: '11.5px',
                      padding: '16px',
                    }}
                  >
                    Không có vấn đề nào được phát hiện trong các tệp đang mở.
                  </div>
                ) : (
                  problems.map((problem) => {
                    const isError = problem.severity >= 8;
                    return (
                      <div
                        key={problem.id}
                        onClick={() => handleJumpToProblem(problem)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '4px 12px',
                          cursor: 'pointer',
                          borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                      >
                        {isError ? (
                          <AlertCircle size={13} color="#EF4444" style={{ flexShrink: 0 }} />
                        ) : (
                          <AlertTriangle size={13} color="#F59E0B" style={{ flexShrink: 0 }} />
                        )}
                        <span
                          style={{
                            color: 'var(--color-text)',
                            flex: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={problem.message}
                        >
                          {problem.message}
                        </span>
                        {problem.source && (
                          <span
                            style={{
                              fontSize: '10px',
                              color: 'var(--color-text-muted)',
                              flexShrink: 0,
                            }}
                          >
                            {problem.source}
                          </span>
                        )}
                        <span
                          className="font-mono"
                          style={{
                            fontSize: '10.5px',
                            color: 'var(--color-text-secondary)',
                            flexShrink: 0,
                          }}
                          title={problem.filePath}
                        >
                          {problem.fileName}
                        </span>
                        <span
                          className="font-mono tabular-nums"
                          style={{
                            fontSize: '10px',
                            color: 'var(--color-text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          [{problem.startLineNumber}, {problem.startColumn}]
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <>
                {/* Virtualized Colorized ANSI Logs */}
                <VirtualizedConsole
                  buffer={consoleBuffer || fallbackBufferRef.current!}
                  version={consoleBuffer ? consoleVersion : (consoleLines?.length || 0)}
                  autoScroll={terminalAutoScroll}
                  onAutoScrollChange={setTerminalAutoScroll}
                  droppedCount={(consoleBuffer || fallbackBufferRef.current!)?.droppedCount || 0}
                  padding="8px 12px"
                  fontSize="12px"
                />

                {/* Input Form */}
                <form
                  onSubmit={handleSendTerminalCommand}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '6px 10px',
                    borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                    backgroundColor: '#0B0F1A',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ color: 'var(--color-primary-light)', fontWeight: 700, fontSize: '13px' }}>
                    &gt;
                  </span>
                  <input
                    type="text"
                    value={terminalCommand}
                    onChange={(e) => setTerminalCommand(e.target.value)}
                    onKeyDown={handleTerminalKeyDown}
                    placeholder={t('serverIDE.consolePlaceholder')}
                    style={{
                      flex: 1,
                      backgroundColor: 'transparent',
                      border: 'none',
                      color: '#FFFFFF',
                      fontSize: '12px',
                      fontFamily: 'var(--font-mono)',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!terminalCommand.trim()}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 8px',
                      backgroundColor: terminalCommand.trim() ? 'var(--color-primary)' : 'transparent',
                      border: '1px solid var(--color-border)',
                      color: terminalCommand.trim() ? '#fff' : 'var(--color-text-muted)',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      cursor: terminalCommand.trim() ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <Send size={10} /> {t('serverIDE.send')}
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </>
    );
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        backgroundColor: 'var(--color-bg)',
        overflow: 'hidden',
      }}
    >
      {/* Top Workspace Main Row */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Left Panel: File Explorer */}
        {sidebarOpen ? (
          <div
            style={{
              width: `${sidebarWidth}px`,
              backgroundColor: 'var(--color-surface)',
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0,
              borderRight: '1px solid var(--color-border)',
            }}
          >
            {/* Toolbar */}
            <div
              style={{
                padding: '5px 8px',
                borderBottom: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '4px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                <FolderTree size={13} color="var(--color-primary-light)" style={{ flexShrink: 0 }} />
                <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--color-text)', letterSpacing: '0.04em' }}>
                  EXPLORER
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
                <button
                  onClick={cycleIconPack}
                  title={`Icon Pack: ${IDE_ICON_PACK_LABELS[iconPack]} (Click để đổi)`}
                  style={{
                    padding: '1px 4px',
                    borderRadius: '3px',
                    background: 'var(--color-surface-hover)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-secondary)',
                    fontSize: '9px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    marginRight: '1px',
                  }}
                >
                  {iconPack === 'material' ? 'MAT' : iconPack === 'minimal' ? 'MIN' : 'CLS'}
                </button>
                <button
                  onClick={() => {
                    setCreatingType('file');
                    setCreatingTargetDir('');
                    setNewEntryName('');
                  }}
                  title={t('serverIDE.newFile')}
                  style={{ padding: '2px', borderRadius: '3px', background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
                >
                  <FilePlus size={12} />
                </button>
                <button
                  onClick={() => {
                    setCreatingType('folder');
                    setCreatingTargetDir('');
                    setNewEntryName('');
                  }}
                  title={t('serverIDE.newFolder')}
                  style={{ padding: '2px', borderRadius: '3px', background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
                >
                  <FolderPlus size={12} />
                </button>
                <button
                  onClick={loadRootFiles}
                  disabled={loadingRoot}
                  title={t('serverIDE.refreshTree')}
                  style={{ padding: '2px', borderRadius: '3px', background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
                >
                  <RefreshCw size={11} className={loadingRoot ? 'animate-spin' : ''} />
                </button>
                <button
                  onClick={() => setSidebarOpen(false)}
                  title={t('serverIDE.collapseTree')}
                  style={{ padding: '2px', borderRadius: '3px', background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
                >
                  <PanelLeftClose size={12} />
                </button>
              </div>
            </div>

            {/* Search */}
            <div style={{ padding: '4px 6px', borderBottom: '1px solid var(--color-border-subtle)' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  backgroundColor: 'var(--color-bg)',
                  borderRadius: '4px',
                  border: '1px solid var(--color-border)',
                  padding: '2px 6px',
                }}
              >
                <Search size={10} color="var(--color-text-muted)" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder={t('serverIDE.filterFiles')}
                  style={{ border: 'none', background: 'transparent', color: 'var(--color-text)', fontSize: '10.5px', width: '100%', outline: 'none' }}
                />
              </div>
            </div>

            {/* Inline creation */}
            {creatingType && (
              <form
                onSubmit={handleCreateEntry}
                style={{
                  padding: '8px 10px',
                  backgroundColor: 'var(--color-surface-hover)',
                  borderBottom: '1px solid var(--color-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-primary-light)' }}>
                  {creatingType === 'file' ? t('serverIDE.newFilePrompt') : t('serverIDE.newFolderPrompt')}
                </div>
                <input
                  type="text"
                  autoFocus
                  value={newEntryName}
                  onChange={(e) => setNewEntryName(e.target.value)}
                  placeholder={creatingType === 'file' ? 'server.properties' : 'plugins'}
                  style={{
                    padding: '4px 8px',
                    backgroundColor: 'var(--color-bg)',
                    border: '1px solid var(--color-border)',
                    borderRadius: '4px',
                    color: 'var(--color-text)',
                    fontSize: '11px',
                    outline: 'none',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setCreatingType(null)}
                    style={{ padding: '2px 6px', fontSize: '10px', backgroundColor: 'transparent', border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)', borderRadius: '3px', cursor: 'pointer' }}
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '2px 8px', fontSize: '10px', backgroundColor: 'var(--color-primary)', border: 'none', color: '#fff', borderRadius: '3px', cursor: 'pointer', fontWeight: 600 }}
                  >
                    {t('common.create')}
                  </button>
                </div>
              </form>
            )}

            {/* Tree nodes */}
            <div
              className="custom-scrollbar"
              onContextMenu={handleTreeContainerContextMenu}
              style={{ flex: 1, overflowY: 'auto', padding: '4px 3px' }}
            >
              {loadingRoot ? (
                <div style={{ padding: '20px', textAlign: 'center', fontSize: '11px', color: 'var(--color-text-muted)' }}>
                  <RefreshCw size={16} className="animate-spin" style={{ margin: '0 auto 6px' }} />
                  {t('serverIDE.loadingFiles')}
                </div>
              ) : fileTree.length === 0 ? (
                <div
                  onContextMenu={handleTreeContainerContextMenu}
                  style={{ padding: '24px 12px', textAlign: 'center', fontSize: '11px', color: 'var(--color-text-muted)', cursor: 'default' }}
                >
                  <FolderTree size={28} color="var(--color-text-muted)" style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <div>{t('serverIDE.emptyDirectory')}</div>
                  <div style={{ fontSize: '10px', marginTop: '4px', opacity: 0.7 }}>
                    {t('serverIDE.emptyAreaTip')}
                  </div>
                </div>
              ) : (
                fileTree.map((node) => renderTreeItem(node, 0))
              )}
            </div>
          </div>
        ) : (
          <button
            onClick={() => setSidebarOpen(true)}
            title={t('serverIDE.openFileTree')}
            style={{
              width: '32px',
              backgroundColor: 'var(--color-surface)',
              borderRight: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              borderTop: 'none',
              borderBottom: 'none',
              borderLeft: 'none',
            }}
          >
            <PanelLeft size={15} />
          </button>
        )}

        {/* Resizer Divider between Explorer & Editor */}
        {sidebarOpen && (
          <div
            onPointerDown={handleSidebarPointerDown}
            style={{
              width: '5px',
              cursor: isLayoutLocked ? 'default' : 'col-resize',
              backgroundColor: 'transparent',
              transition: 'background-color 0.15s ease',
              flexShrink: 0,
              touchAction: 'none',
              userSelect: 'none',
            }}
            onMouseEnter={(e) => {
              if (!isLayoutLocked) e.currentTarget.style.backgroundColor = 'var(--color-primary)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
            title={t(isLayoutLocked ? 'serverIDE.layoutLocked' : 'serverIDE.resizeExplorer')}
          />
        )}

        {/* Center / Middle Area: Editor + (Optional Vertical Terminal Split) */}
        <div
          ref={ideRightPaneRef}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            height: '100%',
            display: 'flex',
            flexDirection: terminalOrientation === 'right' && terminalOpen ? 'row' : 'column',
            overflow: 'hidden',
          }}
        >
          {/* Code Editor Column */}
          <div style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--color-bg)' }}>
            {/* Editor Tabs Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                backgroundColor: 'var(--color-surface)',
                borderBottom: '1px solid var(--color-border)',
                overflowX: 'auto',
                flexShrink: 0,
              }}
            >
              {tabs.map((tab) => {
                const isActive = tab.path === activeTabPath;
                return (
                  <div
                    key={tab.path}
                    onClick={() => setActiveTabPath(tab.path)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '7px 12px',
                      fontSize: '12px',
                      fontWeight: isActive ? 600 : 500,
                      cursor: 'pointer',
                      backgroundColor: isActive ? 'var(--color-bg)' : 'transparent',
                      borderRight: '1px solid var(--color-border-subtle)',
                      borderTop: `2px solid ${isActive ? 'var(--color-primary)' : 'transparent'}`,
                      color: isActive ? 'var(--color-text)' : 'var(--color-text-secondary)',
                      userSelect: 'none',
                    }}
                  >
                    <FileTypeIcon name={tab.name} size={14} pack={iconPack} />
                    <span>{tab.name}</span>
                    {tab.isDirty && (
                      <span
                        style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#EAB308' }}
                        title={t('serverIDE.unsavedChanges')}
                      />
                    )}
                    <button
                      onClick={(e) => handleCloseTab(tab.path, e)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '2px',
                        borderRadius: '3px',
                        background: 'none',
                        border: 'none',
                        color: 'var(--color-text-muted)',
                        cursor: 'pointer',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = '#EF4444')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-text-muted)')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}

              {tabs.length === 0 && (
                <div style={{ padding: '7px 16px', fontSize: '11px', color: 'var(--color-text-muted)' }}>
                  {t('serverIDE.noFileSelected')}
                </div>
              )}

              {/* Editor Right Toolbar: View Mode (Dual Extension), Font Size, Revert, Save, Lock Layout */}
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '4px', paddingRight: '8px', flexShrink: 0 }}>
                {activeTab && activeExtViewer?.mode === 'dual' && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      border: '1px solid var(--color-border)',
                      borderRadius: '4px',
                      overflow: 'hidden',
                      height: '20px',
                      backgroundColor: 'var(--color-bg)',
                    }}
                    title="Chế độ hiển thị (Extension)"
                  >
                    {(
                      [
                        { id: 'code', icon: Code2, title: 'Chỉ xem Code' },
                        { id: 'split', icon: Columns2, title: 'Chia đôi Code & Xem trước' },
                        { id: 'preview', icon: Eye, title: 'Chỉ xem trước' },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const selected = activeViewMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setTabViewModes((prev) => ({ ...prev, [activeTab.path]: m.id }))
                          }
                          title={m.title}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '22px',
                            height: '100%',
                            background: selected ? 'var(--color-primary)' : 'none',
                            border: 'none',
                            color: selected ? '#FFFFFF' : 'var(--color-text-secondary)',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          <Icon size={11} />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Font Size Control */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    border: '1px solid var(--color-border)',
                    borderRadius: '4px',
                    overflow: 'hidden',
                    height: '20px',
                    backgroundColor: 'var(--color-bg)',
                  }}
                  title="Cỡ chữ trình soạn thảo (Click số để đặt lại 13px)"
                >
                  <button
                    type="button"
                    onClick={() => adjustEditorFontSize(-1)}
                    disabled={editorFontSize <= 10}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '18px',
                      height: '100%',
                      background: 'none',
                      border: 'none',
                      color: editorFontSize <= 10 ? 'var(--color-text-muted)' : 'var(--color-text-secondary)',
                      cursor: editorFontSize <= 10 ? 'default' : 'pointer',
                      padding: 0,
                    }}
                  >
                    <Minus size={10} />
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustEditorFontSize(0)}
                    className="font-mono tabular-nums"
                    style={{
                      fontSize: '10px',
                      padding: '0 4px',
                      height: '100%',
                      background: 'none',
                      border: 'none',
                      borderLeft: '1px solid var(--color-border-subtle)',
                      borderRight: '1px solid var(--color-border-subtle)',
                      color: 'var(--color-text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    {editorFontSize}
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustEditorFontSize(1)}
                    disabled={editorFontSize >= 24}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '18px',
                      height: '100%',
                      background: 'none',
                      border: 'none',
                      color: editorFontSize >= 24 ? 'var(--color-text-muted)' : 'var(--color-text-secondary)',
                      cursor: editorFontSize >= 24 ? 'default' : 'pointer',
                      padding: 0,
                    }}
                  >
                    <Plus size={10} />
                  </button>
                </div>

                {activeTab?.isDirty && (
                  <button
                    onClick={handleRevertActiveTab}
                    title={t('serverIDE.discardChanges')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: '20px',
                      padding: '0 5px',
                      backgroundColor: 'transparent',
                      border: '1px solid var(--color-border)',
                      borderRadius: '4px',
                      color: 'var(--color-text-secondary)',
                      fontSize: '10.5px',
                      cursor: 'pointer',
                    }}
                  >
                    <RotateCcw size={11} />
                  </button>
                )}

                {activeTab && (
                  <button
                    onClick={handleSaveActiveTab}
                    disabled={activeTab.isSaving || !activeTab.isDirty}
                    title={t('serverIDE.saveShortcut')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px',
                      height: '20px',
                      padding: '0 7px',
                      backgroundColor: activeTab.isDirty ? 'var(--color-primary)' : 'var(--color-surface-hover)',
                      border: 'none',
                      borderRadius: '4px',
                      color: activeTab.isDirty ? '#FFFFFF' : 'var(--color-text-muted)',
                      fontSize: '10.5px',
                      fontWeight: 600,
                      cursor: activeTab.isDirty ? 'pointer' : 'default',
                    }}
                  >
                    <Save size={11} />
                    <span>{activeTab.isSaving ? '...' : 'Lưu'}</span>
                  </button>
                )}

                {/* Lock Layout Button */}
                <button
                  onClick={() => setIsLayoutLocked(!isLayoutLocked)}
                  title={t(isLayoutLocked ? 'serverIDE.unlockLayout' : 'serverIDE.lockLayout')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px',
                    height: '20px',
                    padding: '0 6px',
                    backgroundColor: isLayoutLocked ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                    border: '1px solid var(--color-border)',
                    borderRadius: '4px',
                    color: isLayoutLocked ? 'var(--color-primary-light)' : 'var(--color-text-muted)',
                    fontSize: '10.5px',
                    cursor: 'pointer',
                  }}
                >
                  {isLayoutLocked ? <Lock size={11} /> : <Unlock size={11} />}
                  <span>{isLayoutLocked ? 'Khóa' : 'Mở'}</span>
                </button>
              </div>
            </div>

            {/* Monaco Editor / Extension Preview / Large File Preview Container */}
            <div style={{ flex: 1, minHeight: 0, minWidth: 0, position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
              {activeTab ? (
                activeExtViewer?.mode === 'replace' ? (
                  <activeExtViewer.component
                    serverId={serverIdentifier}
                    filePath={activeTab.path}
                    fileName={activeTab.name}
                    fileSize={activeTab.size}
                    onDownload={() => {
                      (window as any).go?.main?.App?.DownloadServerFileWithDialog?.(serverIdentifier, activeTab.path);
                    }}
                  />
                ) : activeTab.previewMode ? (
                  <LargeFilePreview
                    serverId={serverIdentifier}
                    filePath={activeTab.path}
                    fileName={activeTab.name}
                    totalSize={activeTab.size || 0}
                    mode={activeTab.previewMode}
                    onDownload={() => {
                      (window as any).go?.main?.App?.DownloadServerFileWithDialog?.(serverIdentifier, activeTab.path);
                    }}
                  />
                ) : activeExtViewer?.mode === 'dual' && activeViewMode === 'preview' ? (
                  <activeExtViewer.component
                    serverId={serverIdentifier}
                    filePath={activeTab.path}
                    fileName={activeTab.name}
                    fileSize={activeTab.size}
                    content={activeTab.content}
                    onDownload={() => {
                      (window as any).go?.main?.App?.DownloadServerFileWithDialog?.(serverIdentifier, activeTab.path);
                    }}
                  />
                ) : monacoReady ? (
                  <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
                    <div style={{ flex: 1, minWidth: 0, height: '100%', position: 'relative', overflow: 'hidden' }}>
                      <Suspense fallback={<div style={{ padding: '24px', color: 'var(--color-text-muted)' }}>Đang tải trình soạn thảo...</div>}>
                        {(() => {
                          const policy = classifyFileSize(activeTab.size || activeTab.content.length);
                          return (
                            <LazyIDEEditor
                              height="100%"
                              path={activeTab.path}
                              language={activeTab.language}
                              value={activeTab.content}
                              theme="vs-dark"
                              onChange={handleEditorChange}
                              onMount={(editor: any, monacoInstance: any) => {
                                ideEditorRef.current = editor;
                                if (monacoInstance && !ideMonacoRef.current) {
                                  ideMonacoRef.current = monacoInstance;
                                }
                                if (!ideUntrackRef.current) {
                                  ideUntrackRef.current = trackEditorMount();
                                }
                              }}
                              options={{
                                fontSize: editorFontSize,
                                fontFamily: 'var(--font-mono, "JetBrains Mono", Consolas, monospace)',
                                minimap: { enabled: !policy.disableMinimap },
                                scrollBeyondLastLine: false,
                                wordWrap: policy.disableWordWrap ? 'off' : 'on',
                                automaticLayout: true,
                                tabSize: 2,
                                renderWhitespace: 'selection',
                                folding: !policy.disableWordWrap,
                                bracketPairColorization: { enabled: !policy.disableColorization },
                                largeFileOptimizations: true,
                              }}
                            />
                          );
                        })()}
                      </Suspense>
                    </div>
                    {activeExtViewer?.mode === 'dual' && activeViewMode === 'split' && (
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                          height: '100%',
                          borderLeft: '1px solid var(--color-border)',
                          overflow: 'hidden',
                        }}
                      >
                        <activeExtViewer.component
                          serverId={serverIdentifier}
                          filePath={activeTab.path}
                          fileName={activeTab.name}
                          fileSize={activeTab.size}
                          content={activeTab.content}
                          onDownload={() => {
                            (window as any).go?.main?.App?.DownloadServerFileWithDialog?.(serverIdentifier, activeTab.path);
                          }}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ padding: '24px', color: 'var(--color-text-muted)' }}>Đang khởi tạo trình soạn thảo...</div>
                )
              ) : (
                <div
                  style={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '12px',
                    color: 'var(--color-text-muted)',
                  }}
                >
                  <FolderTree size={44} strokeWidth={1.2} color="var(--color-border)" />
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-text)' }}>
                    Server IDE
                  </div>
                  <div style={{ fontSize: '12px', maxWidth: '340px', textAlign: 'center' }}>
                    {t('serverIDE.containerHeader', { serverName })}
                  </div>
                </div>
              )}
              </div>
            </div>
          </div>

          {/* Vertical Terminal Divider if orientation === 'right' */}
          {terminalOrientation === 'right' && terminalOpen && (
            <div
              onPointerDown={handleTerminalPointerDown}
              style={{
                width: '6px',
                cursor: isLayoutLocked ? 'default' : 'col-resize',
                backgroundColor: 'transparent',
                flexShrink: 0,
                position: 'relative',
                zIndex: 20,
                touchAction: 'none',
                userSelect: 'none',
              }}
              onMouseEnter={(e) => {
                if (!isLayoutLocked) e.currentTarget.style.backgroundColor = 'var(--color-primary)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
              title={t(isLayoutLocked ? 'serverIDE.layoutLocked' : 'serverIDE.resizeTerminalWidth')}
            />
          )}

          {/* Vertical Terminal Panel if orientation === 'right' */}
          {terminalOrientation === 'right' && terminalOpen && (
            <div
              style={{
                width: `${terminalSize}px`,
                borderLeft: '1px solid var(--color-border)',
                backgroundColor: '#090D16',
                display: 'flex',
                flexDirection: 'column',
                flexShrink: 0,
              }}
            >
              {renderTerminalContent()}
            </div>
          )}

          {/* Horizontal Terminal Divider & Panel inside Editor Column (keeps File Explorer full height!) */}
          {terminalOrientation === 'bottom' && terminalOpen && (
            <div
              onPointerDown={handleTerminalPointerDown}
              style={{
                height: '6px',
                cursor: isLayoutLocked ? 'default' : 'row-resize',
                backgroundColor: 'var(--color-surface)',
                borderTop: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                position: 'relative',
                zIndex: 30,
                touchAction: 'none',
                userSelect: 'none',
              }}
              onMouseEnter={(e) => {
                if (!isLayoutLocked) e.currentTarget.style.backgroundColor = 'var(--color-primary)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--color-surface)';
              }}
              title={t(isLayoutLocked ? 'serverIDE.layoutLocked' : 'serverIDE.resizeTerminalHeight')}
            >
              <div style={{ width: '32px', height: '2px', borderRadius: '9999px', backgroundColor: 'var(--color-border)' }} />
            </div>
          )}

          {terminalOrientation === 'bottom' && (
            <div
              style={{
                height: terminalOpen ? `${terminalSize + 28}px` : '28px',
                borderTop: terminalOpen ? 'none' : '1px solid var(--color-border)',
                backgroundColor: '#090D16',
                display: 'flex',
                flexDirection: 'column',
                flexShrink: 0,
                overflow: 'hidden',
              }}
            >
              {renderTerminalContent()}
            </div>
          )}
        </div>
      </div>

      {/* Hidden file upload input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        multiple
        style={{ display: 'none' }}
      />

      {/* Rename Modal */}
      {renameModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
          }}
          onClick={() => setRenameModal((prev) => ({ ...prev, isOpen: false }))}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '8px',
              padding: '20px',
              width: '380px',
              maxWidth: '90vw',
              boxShadow: 'var(--shadow-lg)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-text)', marginBottom: '12px' }}>
              {t('serverIDE.renameTitle')}
            </h3>
            <form onSubmit={handleConfirmRename}>
              <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginBottom: '10px' }}>
                {t('serverIDE.renamePrompt', { name: renameModal.oldName })}
              </p>
              <input
                type="text"
                autoFocus
                value={renameModal.newName}
                onChange={(e) => setRenameModal((prev) => ({ ...prev, newName: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  backgroundColor: 'var(--color-bg)',
                  border: '1px solid var(--color-border)',
                  borderRadius: '6px',
                  color: 'var(--color-text)',
                  fontSize: '13px',
                  outline: 'none',
                  marginBottom: '16px',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setRenameModal((prev) => ({ ...prev, isOpen: false }))}
                  style={{
                    padding: '6px 14px',
                    backgroundColor: 'transparent',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-secondary)',
                    borderRadius: '5px',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  {t('common.discard')}
                </button>
                <button
                  type="submit"
                  disabled={!renameModal.newName.trim() || renameModal.newName === renameModal.oldName}
                  style={{
                    padding: '6px 14px',
                    backgroundColor: 'var(--color-primary)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: '5px',
                    cursor:
                      !renameModal.newName.trim() || renameModal.newName === renameModal.oldName
                        ? 'not-allowed'
                        : 'pointer',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  {t('serverIDE.rename')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pull Remote Modal */}
      {pullModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
          }}
          onClick={() => setPullModal((prev) => ({ ...prev, isOpen: false }))}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '8px',
              padding: '20px',
              width: '420px',
              maxWidth: '90vw',
              boxShadow: 'var(--shadow-lg)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-text)', marginBottom: '8px' }}>
              {t('serverIDE.pullRemoteTitle')}
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginBottom: '14px' }}>
              {t('serverIDE.pullRemoteDesc', { dir: pullModal.targetDir || '/' })}
            </p>
            <form onSubmit={handleConfirmPull}>
              <div style={{ marginBottom: '12px' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: 'var(--color-text-secondary)',
                    marginBottom: '4px',
                  }}
                >
                  {t('serverIDE.pullRemoteUrl')}
                </label>
                <input
                  type="url"
                  autoFocus
                  required
                  placeholder={t('serverIDE.remoteFilePlaceholder')}
                  value={pullModal.url}
                  onChange={(e) => setPullModal((prev) => ({ ...prev, url: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    backgroundColor: 'var(--color-bg)',
                    border: '1px solid var(--color-border)',
                    borderRadius: '6px',
                    color: 'var(--color-text)',
                    fontSize: '12px',
                    outline: 'none',
                  }}
                />
              </div>
              <div style={{ marginBottom: '16px' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: 'var(--color-text-secondary)',
                    marginBottom: '4px',
                  }}
                >
                  {t('serverIDE.pullRemoteFilename')}
                </label>
                <input
                  type="text"
                  placeholder={t('serverIDE.pluginPlaceholder')}
                  value={pullModal.filename}
                  onChange={(e) => setPullModal((prev) => ({ ...prev, filename: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    backgroundColor: 'var(--color-bg)',
                    border: '1px solid var(--color-border)',
                    borderRadius: '6px',
                    color: 'var(--color-text)',
                    fontSize: '12px',
                    outline: 'none',
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setPullModal((prev) => ({ ...prev, isOpen: false }))}
                  style={{
                    padding: '6px 14px',
                    backgroundColor: 'transparent',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-secondary)',
                    borderRadius: '5px',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  {t('common.discard')}
                </button>
                <button
                  type="submit"
                  disabled={!pullModal.url.trim()}
                  style={{
                    padding: '6px 14px',
                    backgroundColor: 'var(--color-primary)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: '5px',
                    cursor: !pullModal.url.trim() ? 'not-allowed' : 'pointer',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  {t('serverDetail.startPull')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        title={t('serverIDE.deleteConfirmTitle')}
        message={t('serverIDE.deleteConfirmMessage', { name: deleteDialog.name })}
        confirmLabel={t('serverIDE.delete')}
        isDestructive={true}
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteDialog((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Context Menu */}
      {contextMenu.isOpen &&
        createPortal(
          <div
            className="context-menu-dropdown"
            style={{
              position: 'fixed',
              top: `${contextMenu.y}px`,
              left: `${contextMenu.x}px`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                padding: '4px 8px 6px',
                borderBottom: '1px solid var(--color-border-subtle)',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-text-muted)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {contextMenu.node ? contextMenu.node.name : contextMenu.parentDir || '/'}
            </div>

            {/* If clicked on a file */}
            {contextMenu.node && !contextMenu.node.isDir && (
              <>
                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    handleOpenFile(node.path, node.name);
                  }}
                >
                  <FileText size={13} color="#60A5FA" />
                  <span>{t('serverIDE.open')}</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setFileClipboard({
                      action: 'copy',
                      serverIdentifier,
                      sourceDir: getParentDir(node.path),
                      path: node.path,
                      name: node.name,
                      isDir: false,
                    });
                    addNotification({
                      type: 'info',
                      title: t('serverIDE.copy'),
                      message: t('serverIDE.copiedClipboard'),
                    });
                  }}
                >
                  <Copy size={13} />
                  <span>{t('serverIDE.copy')}</span>
                  <span className="context-menu-shortcut">Ctrl+C</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setFileClipboard({
                      action: 'cut',
                      serverIdentifier,
                      sourceDir: getParentDir(node.path),
                      path: node.path,
                      name: node.name,
                      isDir: false,
                    });
                    addNotification({
                      type: 'info',
                      title: t('serverIDE.cut'),
                      message: t('serverIDE.cutClipboard'),
                    });
                  }}
                >
                  <Scissors size={13} />
                  <span>{t('serverIDE.cut')}</span>
                  <span className="context-menu-shortcut">Ctrl+X</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    navigator.clipboard.writeText(node.path);
                    addNotification({
                      type: 'success',
                      title: t('serverIDE.copyPath'),
                      message: t('serverIDE.pathCopied'),
                    });
                  }}
                >
                  <Link size={13} />
                  <span>{t('serverIDE.copyPath')}</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setRenameModal({
                      isOpen: true,
                      path: node.path,
                      oldName: node.name,
                      newName: node.name,
                      parentDir: getParentDir(node.path),
                    });
                  }}
                >
                  <Edit2 size={13} />
                  <span>{t('serverIDE.rename')}</span>
                  <span className="context-menu-shortcut">F2</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    handleDownloadFile(node.path, node.name);
                  }}
                >
                  <Download size={13} color="var(--color-success)" />
                  <span>{t('serverIDE.downloadDesktop')}</span>
                </button>

                <div className="context-menu-divider" />

                <button
                  className="context-menu-item danger"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setDeleteDialog({
                      isOpen: true,
                      path: node.path,
                      name: node.name,
                      isDir: false,
                    });
                  }}
                >
                  <Trash2 size={13} color="var(--color-error)" />
                  <span>{t('serverIDE.delete')}</span>
                </button>
              </>
            )}

            {/* If clicked on a directory */}
            {contextMenu.node && contextMenu.node.isDir && (
              <>
                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setCreatingType('file');
                    setCreatingTargetDir(node.path);
                    setNewEntryName('');
                  }}
                >
                  <FilePlus size={13} color="var(--color-primary-light)" />
                  <span>{t('serverIDE.newFileInFolder')}</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setCreatingType('folder');
                    setCreatingTargetDir(node.path);
                    setNewEntryName('');
                  }}
                >
                  <FolderPlus size={13} color="#F59E0B" />
                  <span>{t('serverIDE.newFolderInFolder')}</span>
                </button>

                <button
                  className="context-menu-item"
                  disabled={!clipboard || clipboard.serverIdentifier !== serverIdentifier}
                  onClick={() => {
                    const node = contextMenu.node!;
                    handlePaste(node.path);
                  }}
                >
                  <ClipboardPaste size={13} />
                  <span>{t('serverIDE.paste')}</span>
                  <span className="context-menu-shortcut">Ctrl+V</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setPullModal({
                      isOpen: true,
                      targetDir: node.path,
                      url: '',
                      filename: '',
                    });
                  }}
                >
                  <DownloadCloud size={13} color="#38BDF8" />
                  <span>{t('serverIDE.pullRemote')}</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setUploadTargetDir(node.path);
                    fileInputRef.current?.click();
                  }}
                >
                  <Upload size={13} />
                  <span>{t('serverIDE.uploadFile')}</span>
                </button>

                <div className="context-menu-divider" />

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    navigator.clipboard.writeText(node.path);
                    addNotification({
                      type: 'success',
                      title: t('serverIDE.copyPath'),
                      message: t('serverIDE.pathCopied'),
                    });
                  }}
                >
                  <Link size={13} />
                  <span>{t('serverIDE.copyPath')}</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setRenameModal({
                      isOpen: true,
                      path: node.path,
                      oldName: node.name,
                      newName: node.name,
                      parentDir: getParentDir(node.path),
                    });
                  }}
                >
                  <Edit2 size={13} />
                  <span>{t('serverIDE.rename')}</span>
                </button>

                <div className="context-menu-divider" />

                <button
                  className="context-menu-item danger"
                  onClick={() => {
                    const node = contextMenu.node!;
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setDeleteDialog({
                      isOpen: true,
                      path: node.path,
                      name: node.name,
                      isDir: true,
                    });
                  }}
                >
                  <Trash2 size={13} color="var(--color-error)" />
                  <span>{t('serverIDE.delete')}</span>
                </button>
              </>
            )}

            {/* If right-clicked on empty area */}
            {!contextMenu.node && (
              <>
                <button
                  className="context-menu-item"
                  onClick={() => {
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setCreatingType('file');
                    setCreatingTargetDir('');
                    setNewEntryName('');
                  }}
                >
                  <FilePlus size={13} color="var(--color-primary-light)" />
                  <span>{t('serverIDE.newFile')}</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setCreatingType('folder');
                    setCreatingTargetDir('');
                    setNewEntryName('');
                  }}
                >
                  <FolderPlus size={13} color="#F59E0B" />
                  <span>{t('serverIDE.newFolder')}</span>
                </button>

                <button
                  className="context-menu-item"
                  disabled={!clipboard || clipboard.serverIdentifier !== serverIdentifier}
                  onClick={() => handlePaste('')}
                >
                  <ClipboardPaste size={13} />
                  <span>{t('serverIDE.paste')}</span>
                  <span className="context-menu-shortcut">Ctrl+V</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setPullModal({
                      isOpen: true,
                      targetDir: '',
                      url: '',
                      filename: '',
                    });
                  }}
                >
                  <DownloadCloud size={13} color="#38BDF8" />
                  <span>{t('serverIDE.pullRemote')}</span>
                </button>

                <button
                  className="context-menu-item"
                  onClick={() => {
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    setUploadTargetDir('');
                    fileInputRef.current?.click();
                  }}
                >
                  <Upload size={13} />
                  <span>{t('serverIDE.uploadFile')}</span>
                </button>

                <div className="context-menu-divider" />

                <button
                  className="context-menu-item"
                  onClick={() => {
                    setContextMenu((prev) => ({ ...prev, isOpen: false }));
                    loadRootFiles();
                  }}
                >
                  <RefreshCw size={13} />
                  <span>{t('serverIDE.refreshTree')}</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
