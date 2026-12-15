import React, { useEffect, useState } from 'react';
import { PteroMonacoEditor } from './PteroMonacoEditor';
import { LargeFilePreview } from './LargeFilePreview';
import { LoadingSkeleton } from './LoadingSkeleton';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useUIStore } from '../../stores/uiStore';
import { useI18n } from '../../i18n';
import { classifyFileSize } from '../../utils/fileThresholds';

interface FileEditorTabProps {
  serverIdentifier: string;
  filePath: string;
  tabId: string;
}

export const FileEditorTab: React.FC<FileEditorTabProps> = ({
  serverIdentifier,
  filePath,
  tabId,
}) => {
  const [content, setContent] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number>(0);
  const [previewMode, setPreviewMode] = useState<'preview' | 'external_only' | 'binary' | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { closeTab, updateTab } = useWorkspaceStore();
  const { addNotification } = useUIStore();
  const { t } = useI18n();

  useEffect(() => {
    let mounted = true;
    const loadFile = async () => {
      setLoading(true);
      setPreviewMode(null);
      setContent(null);
      // @ts-ignore
      const app = window.go?.main?.App;
      if (!app) {
        if (mounted) setLoading(false);
        return;
      }

      try {
        let resolvedSize = 0;
        if (app.PreflightServerFile) {
          const preflight = await app.PreflightServerFile(serverIdentifier, filePath);
          if (!mounted) return;
          if (preflight) {
            resolvedSize = preflight.size || 0;
            setFileSize(resolvedSize);
            const policy = classifyFileSize(resolvedSize);
            if (!policy.canEdit || preflight.mode === 'preview' || preflight.mode === 'external_only') {
              setPreviewMode(preflight.mode === 'external_only' ? 'external_only' : 'preview');
              updateTab(tabId, { isDirty: false });
              setLoading(false);
              return;
            }
          }
        }

        const text = await app.GetFileContents(serverIdentifier, filePath);
        if (mounted) {
          setContent(text || '');
          if (!resolvedSize && text) setFileSize(text.length);
        }
      } catch (err: any) {
        if (mounted) {
          addNotification({
            type: 'error',
            title: t('files.openFailed'),
            message: err.message || t('files.loadError'),
          });
          setContent('');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadFile();
    return () => {
      mounted = false;
    };
  }, [serverIdentifier, filePath]);

  const handleSave = async (newContent: string) => {
    if (previewMode !== null) {
      throw new Error('Cannot save while in read-only Large File Preview mode');
    }
    setSaving(true);
    // @ts-ignore
    const app = window.go?.main?.App;
    if (!app) {
      setSaving(false);
      return;
    }

    try {
      await app.WriteFile(serverIdentifier, filePath, newContent);
      setContent(newContent);
      updateTab(tabId, { isDirty: false });
      addNotification({
        type: 'success',
        title: t('files.saved'),
        message: t('files.savedMessage', { path: filePath }),
      });
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: t('files.saveFailed'),
        message: err.message || t('files.saveError'),
      });
      throw err;
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '24px', backgroundColor: '#1E1E1E', height: '100%' }}>
        <LoadingSkeleton lines={8} height={28} />
      </div>
    );
  }

  const fileName = filePath.split('/').pop() || filePath;

  if (previewMode !== null) {
    return (
      <LargeFilePreview
        serverId={serverIdentifier}
        filePath={filePath}
        fileName={fileName}
        totalSize={fileSize}
        mode={previewMode}
        onDownload={() => {
          const app = (window as any).go?.main?.App;
          app?.DownloadServerFileWithDialog?.(serverIdentifier, filePath);
        }}
      />
    );
  }

  if (content === null) {
    return (
      <div style={{ padding: '24px', backgroundColor: '#1E1E1E', height: '100%' }}>
        <LoadingSkeleton lines={8} height={28} />
      </div>
    );
  }

  return (
    <div style={{ flex: 1, height: '100%', minHeight: 0, position: 'relative' }}>
      <PteroMonacoEditor
        fileName={filePath}
        filePath={filePath}
        fileSize={fileSize}
        initialValue={content}
        isSaving={saving}
        isModal={false}
        onSave={handleSave}
        onDirtyChange={(dirty) => updateTab(tabId, { isDirty: dirty })}
        onClose={() => closeTab(tabId)}
      />
    </div>
  );
};
