import React from 'react';
import { FileText } from 'lucide-react';
import { MarkdownView } from '../../components/common/MarkdownView';
import { FileViewerProps, SynoraExtension } from '../types';

const MarkdownPreviewComponent: React.FC<FileViewerProps> = ({ fileName, content = '' }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: 'var(--color-bg)' }}>
      <div
        style={{
          height: '28px',
          padding: '0 12px',
          backgroundColor: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          flexShrink: 0,
        }}
      >
        <FileText size={12} color="var(--color-primary-light)" />
        <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
          Markdown Preview • {fileName}
        </span>
      </div>

      <div
        className="custom-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '20px 28px',
        }}
      >
        <div style={{ maxWidth: '860px', margin: '0 auto' }}>
          {content.trim() ? (
            <MarkdownView content={content} />
          ) : (
            <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
              Tệp Markdown trống.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const markdownPreviewExtension: SynoraExtension = {
  id: 'synora.markdown-preview',
  name: 'Markdown Preview',
  version: '1.0.0',
  author: 'SynoraDesk',
  description: 'Xem trước tài liệu Markdown (.md, .mdx) thời gian thực song song với trình soạn thảo Monaco.',
  category: 'preview',
  icon: 'markdown',
  builtIn: true,
  defaultEnabled: true,
  contributes: {
    fileViewers: [
      {
        id: 'synora.markdown-preview.main',
        extensionId: 'synora.markdown-preview',
        label: 'Markdown Preview',
        extensions: ['.md', '.mdx', '.markdown'],
        mode: 'dual',
        component: MarkdownPreviewComponent,
      },
    ],
  },
};
