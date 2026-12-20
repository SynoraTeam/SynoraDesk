import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import {
  FileCode2,
  Save,
  X,
  Code2,
  Minimize2,
  Maximize2,
  WrapText,
  Check,
  ExternalLink,
  AlertTriangle,
  Minus,
  Plus,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { loadMonacoLazy, trackEditorMount } from '../../utils/monacoSetup';
import { classifyFileSize } from '../../utils/fileThresholds';

const LazyEditor = lazy(() => import('@monaco-editor/react'));

interface PteroMonacoEditorProps {
  fileName: string;
  filePath?: string;
  fileSize?: number;
  initialValue: string;
  isSaving: boolean;
  onSave: (content: string) => Promise<void> | void;
  onDirtyChange?: (dirty: boolean) => void;
  onClose: () => void;
  onOpenNewTab?: () => void;
  isModal?: boolean;
}

/**
 * Detect language ID for Monaco based on file extension
 */
export function detectLanguage(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';

  const map: { [key: string]: string } = {
    // Config & Data
    json: 'json',
    yml: 'yaml',
    yaml: 'yaml',
    toml: 'ini',
    ini: 'ini',
    cfg: 'ini',
    conf: 'ini',
    properties: 'ini',
    env: 'ini',
    xml: 'xml',
    svg: 'xml',

    // Web & Scripts
    js: 'javascript',
    jsx: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'scss',
    less: 'less',

    // Backend & Systems
    py: 'python',
    sh: 'shell',
    bash: 'shell',
    zsh: 'shell',
    sql: 'sql',
    go: 'go',
    rs: 'rust',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    h: 'c',
    hpp: 'cpp',
    cs: 'csharp',
    php: 'php',
    lua: 'lua',
    rb: 'ruby',
    dockerfile: 'dockerfile',

    // Text & Docs
    md: 'markdown',
    markdown: 'markdown',
    txt: 'plaintext',
    log: 'plaintext',
  };

  if (fileName.toLowerCase() === 'dockerfile') return 'dockerfile';
  return map[ext] || 'plaintext';
}

const SUPPORTED_LANGUAGES = [
  'json',
  'yaml',
  'javascript',
  'typescript',
  'python',
  'shell',
  'sql',
  'html',
  'css',
  'ini',
  'xml',
  'markdown',
  'plaintext',
  'java',
  'go',
  'rust',
  'cpp',
  'csharp',
  'php',
  'lua',
];

export const PteroMonacoEditor: React.FC<PteroMonacoEditorProps> = ({
  fileName,
  filePath,
  fileSize = 0,
  initialValue,
  isSaving,
  onSave,
  onDirtyChange,
  onClose,
  onOpenNewTab,
  isModal = true,
}) => {
  const { t } = useI18n();
  const effectiveSize = fileSize || initialValue.length;
  const sizePolicy = classifyFileSize(effectiveSize);
  const contentRef = useRef(initialValue);
  const [monacoReady, setMonacoReady] = useState(false);
  const [language, setLanguage] = useState(() => detectLanguage(fileName));
  const [wordWrap, setWordWrap] = useState<'on' | 'off'>(() => (sizePolicy.disableWordWrap ? 'off' : 'on'));
  const [minimap, setMinimap] = useState(() => !sizePolicy.disableMinimap);
  const [editorFontSize, setEditorFontSize] = useState<number>(() => {
    try {
      const saved = parseInt(localStorage.getItem('synoradesk_monaco_font_size') || '13', 10);
      return Number.isFinite(saved) ? Math.max(10, Math.min(24, saved)) : 13;
    } catch {
      return 13;
    }
  });

  const adjustEditorFontSize = (delta: number) => {
    setEditorFontSize((prev) => {
      const next = delta === 0 ? 13 : Math.max(10, Math.min(24, prev + delta));
      try {
        localStorage.setItem('synoradesk_monaco_font_size', String(next));
      } catch {}
      return next;
    });
  };
  const [isSaved, setIsSaved] = useState(true);
  const [lineCount, setLineCount] = useState(1);
  const [charCount, setCharCount] = useState(initialValue.length);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);
  const editorRef = useRef<any>(null);
  const untrackMountRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    loadMonacoLazy().then(() => {
      if (active) setMonacoReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    contentRef.current = initialValue;
    setCharCount(initialValue.length);
    setIsSaved(true);
    onDirtyChange?.(false);
    if (editorRef.current) {
      const model = editorRef.current.getModel();
      if (model && model.getValue() !== initialValue) {
        model.setValue(initialValue);
      }
      if (model) setLineCount(model.getLineCount());
    }
  }, [initialValue, fileName]);

  // Update language when file name changes
  useEffect(() => {
    setLanguage(detectLanguage(fileName));
  }, [fileName]);

  const handleSave = async () => {
    const latest = editorRef.current ? editorRef.current.getValue() : contentRef.current;
    await onSave(latest);
    contentRef.current = latest;
    setIsSaved(true);
    onDirtyChange?.(false);
  };

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  useEffect(() => {
    return () => {
      if (untrackMountRef.current) {
        untrackMountRef.current();
        untrackMountRef.current = null;
      }
      if (editorRef.current) {
        const model = editorRef.current.getModel?.();
        editorRef.current.dispose?.();
        if (model && !model.isDisposed?.()) {
          model.dispose?.();
        }
        editorRef.current = null;
      }
    };
  }, []);

  const handleEditorDidMount = (editor: any, monacoInstance: any) => {
    editorRef.current = editor;
    untrackMountRef.current = trackEditorMount();
    const model = editor.getModel?.();
    if (model) {
      setLineCount(model.getLineCount());
    }

    // Add Ctrl+S / Cmd+S save command using ref to avoid stale closure
    editor.addCommand(monacoInstance.KeyMod.CtrlCmd | monacoInstance.KeyCode.KeyS, () => {
      void handleSaveRef.current().catch(() => {});
    });

    editor.focus();
  };

  const handleChange = (value: string | undefined) => {
    const next = value ?? '';
    contentRef.current = next;
    setCharCount(next.length);
    const model = editorRef.current?.getModel?.();
    if (model) {
      setLineCount(model.getLineCount());
    }
    if (isSaved) {
      setIsSaved(false);
      onDirtyChange?.(true);
    }
  };

  const handleRequestClose = () => {
    if (!isSaved) {
      setShowUnsavedPrompt(true);
    } else {
      onClose();
    }
  };

  const handleSaveAndClose = async () => {
    try {
      await handleSave();
      setShowUnsavedPrompt(false);
      onClose();
    } catch {
      // Keep prompt/editor open so user never loses unsaved edits on save failure
    }
  };

  const handleDiscardAndClose = () => {
    setShowUnsavedPrompt(false);
    onDirtyChange?.(false);
    onClose();
  };

  const editorContainer = (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        width: isModal ? '94%' : '100%',
        maxWidth: isModal ? '1280px' : '100%',
        height: isModal ? '88%' : '100%',
        backgroundColor: '#1E1E1E',
        border: isModal ? '1px solid var(--color-border)' : 'none',
        borderRadius: isModal ? '10px' : '0px',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: isModal ? '0 20px 40px rgba(0, 0, 0, 0.6)' : 'none',
        position: 'relative',
      }}
    >
      {/* Unsaved Changes Prompt Dialog */}
      {showUnsavedPrompt && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: '8px',
              padding: '20px',
              maxWidth: '440px',
              width: '90%',
              boxShadow: '0 12px 30px rgba(0,0,0,0.5)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <AlertTriangle size={20} color="var(--color-warning)" />
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>
                {t('files.unsavedTitle')}
              </h3>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: '0 0 20px 0' }}>
              {t('files.unsavedPrompt', { file: fileName })}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
              <button
                onClick={() => setShowUnsavedPrompt(false)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  backgroundColor: 'transparent',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleDiscardAndClose}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: 'var(--color-error)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t('files.discardAndClose')}
              </button>
              <button
                onClick={handleSaveAndClose}
                style={{
                  padding: '6px 14px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--color-primary)',
                  border: 'none',
                  color: '#FFFFFF',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t('files.saveAndClose')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Monaco Header Bar */}
        <div
          style={{
            height: '48px',
            backgroundColor: '#252526',
            borderBottom: '1px solid #333333',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 16px',
            userSelect: 'none',
          }}
        >
          {/* File Name & Badges */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <FileCode2 size={16} color="var(--color-primary-light)" />
            <span
              style={{
                fontSize: '13px',
                fontWeight: 600,
                color: '#CCCCCC',
                fontFamily: 'var(--font-mono)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {fileName}
            </span>

            {!isSaved && (
              <span
                style={{
                  fontSize: '10px',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(245, 158, 11, 0.2)',
                  color: 'var(--color-warning)',
                  fontWeight: 600,
                }}
              >
                UNSAVED
              </span>
            )}

          </div>

          {/* Controls: Language dropdown, Minimap, Wrap, Save, Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {/* Language Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Code2 size={13} color="#888888" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                style={{
                  height: '26px',
                  padding: '0 6px',
                  borderRadius: '4px',
                  backgroundColor: '#333333',
                  border: '1px solid #444444',
                  color: '#CCCCCC',
                  fontSize: '11px',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {/* Word Wrap Toggle */}
            <button
              onClick={() => setWordWrap((prev) => (prev === 'on' ? 'off' : 'on'))}
              title={`${t('files.wordWrap')} (${wordWrap.toUpperCase()})`}
              style={{
                padding: '4px 8px',
                borderRadius: '4px',
                backgroundColor: wordWrap === 'on' ? '#374151' : '#2D2D2D',
                border: '1px solid #444444',
                color: wordWrap === 'on' ? '#60A5FA' : '#888888',
                fontSize: '11px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <WrapText size={12} />
              {t('files.wrap')}
            </button>

            {/* Minimap Toggle */}
            <button
              onClick={() => setMinimap((prev) => !prev)}
              title={t('files.minimap')}
              style={{
                padding: '4px 8px',
                borderRadius: '4px',
                backgroundColor: minimap ? '#374151' : '#2D2D2D',
                border: '1px solid #444444',
                color: minimap ? '#60A5FA' : '#888888',
                fontSize: '11px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              {minimap ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              Map
            </button>

            {/* Font Size Control */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                border: '1px solid #444444',
                borderRadius: '4px',
                overflow: 'hidden',
                height: '26px',
                backgroundColor: '#2D2D2D',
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
                  width: '22px',
                  height: '100%',
                  background: 'none',
                  border: 'none',
                  color: editorFontSize <= 10 ? '#555555' : '#CCCCCC',
                  cursor: editorFontSize <= 10 ? 'default' : 'pointer',
                  padding: 0,
                }}
              >
                <Minus size={11} />
              </button>
              <button
                type="button"
                onClick={() => adjustEditorFontSize(0)}
                className="font-mono tabular-nums"
                style={{
                  fontSize: '11px',
                  padding: '0 6px',
                  height: '100%',
                  background: 'none',
                  border: 'none',
                  borderLeft: '1px solid #444444',
                  borderRight: '1px solid #444444',
                  color: '#CCCCCC',
                  cursor: 'pointer',
                }}
              >
                {editorFontSize}px
              </button>
              <button
                type="button"
                onClick={() => adjustEditorFontSize(1)}
                disabled={editorFontSize >= 24}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '22px',
                  height: '100%',
                  background: 'none',
                  border: 'none',
                  color: editorFontSize >= 24 ? '#555555' : '#CCCCCC',
                  cursor: editorFontSize >= 24 ? 'default' : 'pointer',
                  padding: 0,
                }}
              >
                <Plus size={11} />
              </button>
            </div>

            {/* Open in New Tab Button */}
            {onOpenNewTab && isModal && (
              <button
                onClick={onOpenNewTab}
                title={t('files.openNewTab')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '5px 9px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  color: '#CCCCCC',
                  fontSize: '11px',
                  cursor: 'pointer',
                  transition: 'background-color 0.12s',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.15)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)')}
              >
                <ExternalLink size={12} />
                <span>{t('files.openNewTab')}</span>
              </button>
            )}

            {/* Save Button */}
            <button
              onClick={handleSave}
              disabled={isSaving}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '5px',
                backgroundColor: 'var(--color-primary)',
                color: '#FFFFFF',
                border: 'none',
                fontSize: '12px',
                fontWeight: 600,
                cursor: isSaving ? 'not-allowed' : 'pointer',
                boxShadow: '0 2px 8px var(--color-primary-glow)',
              }}
            >
              <Save size={13} />
              {isSaving ? t('common.loading') : `${t('common.save')} (Ctrl+S)`}
            </button>

            {/* Close Button */}
            <button
              onClick={handleRequestClose}
              title={t('common.close')}
              style={{
                padding: '6px',
                background: 'none',
                border: 'none',
                color: '#888888',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#FFFFFF')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#888888')}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Monaco Editor Container */}
        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {monacoReady ? (
            <Suspense fallback={<div style={{ padding: '24px', color: 'var(--color-text-muted)' }}>Đang tải trình soạn thảo...</div>}>
              <LazyEditor
                height="100%"
                path={filePath || fileName}
                language={language}
                theme="vs-dark"
                defaultValue={initialValue}
                onChange={handleChange}
                onMount={handleEditorDidMount}
                options={{
                  fontSize: editorFontSize,
                  fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
                  fontLigatures: !sizePolicy.disableMinimap,
                  tabSize: 2,
                  minimap: { enabled: minimap },
                  wordWrap: wordWrap,
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  renderWhitespace: 'selection',
                  smoothScrolling: !sizePolicy.disableWordWrap,
                  cursorBlinking: sizePolicy.disableWordWrap ? 'solid' : 'smooth',
                  cursorSmoothCaretAnimation: sizePolicy.disableMinimap ? 'off' : 'on',
                  lineNumbers: 'on',
                  folding: !sizePolicy.disableWordWrap,
                  bracketPairColorization: { enabled: !sizePolicy.disableColorization },
                  largeFileOptimizations: true,
                }}
              />
            </Suspense>
          ) : (
            <div style={{ padding: '24px', color: 'var(--color-text-muted)' }}>Đang khởi tạo trình soạn thảo...</div>
          )}
        </div>

        {/* Monaco Status Bar */}
        <div
          style={{
            height: '24px',
            backgroundColor: '#007ACC',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 12px',
            fontSize: '11px',
            fontFamily: 'var(--font-mono)',
            userSelect: 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <span>{t('files.lines', { count: lineCount })}</span>
            <span>{t('files.length', { count: charCount })}</span>
            <span>UTF-8</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <span>{language.toUpperCase()}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Check size={11} /> {isSaved ? t('files.savedStatus') : t('files.modifiedStatus')}
            </span>
          </div>
        </div>
      </div>
    );

  if (!isModal) {
    return editorContainer;
  }

  return (
    <div
      onClick={handleRequestClose}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '24px',
      }}
    >
      {editorContainer}
    </div>
  );
};
