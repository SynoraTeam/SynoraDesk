import React, { useMemo, useState } from 'react';
import {
  Puzzle,
  Search,
  Image as ImageIcon,
  Film,
  Music,
  Code2,
  FileText,
  FileSpreadsheet,
  RotateCcw,
  CheckCircle2,
  Power,
} from 'lucide-react';
import { useExtensionStore } from '../extensions/registry';
import { ExtensionCategory, SynoraExtension } from '../extensions/types';

function ExtensionIcon({ icon }: { icon: SynoraExtension['icon'] }) {
  switch (icon) {
    case 'image':
      return <ImageIcon size={20} color="#38BDF8" />;
    case 'video':
      return <Film size={20} color="#A78BFA" />;
    case 'audio':
      return <Music size={20} color="#34D399" />;
    case 'svg':
      return <Code2 size={20} color="#FBBF24" />;
    case 'markdown':
      return <FileText size={20} color="#60A5FA" />;
    case 'document':
      return <FileSpreadsheet size={20} color="#F87171" />;
    default:
      return <Puzzle size={20} color="var(--color-primary-light)" />;
  }
}

export const ExtensionsPage: React.FC = () => {
  const { extensions, enabledMap, toggleExtension, resetDefaults } = useExtensionStore();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ExtensionCategory>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return extensions.filter((ext) => {
      if (category !== 'all' && ext.category !== category) return false;
      if (!q) return true;
      const exts = (ext.contributes.fileViewers || [])
        .flatMap((v) => v.extensions)
        .join(' ');
      return (
        ext.name.toLowerCase().includes(q) ||
        ext.description.toLowerCase().includes(q) ||
        ext.id.toLowerCase().includes(q) ||
        exts.toLowerCase().includes(q)
      );
    });
  }, [extensions, query, category]);

  const enabledCount = extensions.filter((ext) => enabledMap[ext.id] ?? ext.defaultEnabled).length;

  return (
    <div style={{ padding: '20px 24px', maxWidth: '1100px', width: '100%', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '18px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(59, 130, 246, 0.14)',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Puzzle size={20} color="var(--color-primary-light)" />
          </div>
          <div>
            <h1 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
              Extensions (Tiện ích mở rộng)
            </h1>
            <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', margin: '2px 0 0 0' }}>
              Bật hoặc tắt các tiện ích xem trước tệp trong Server IDE &amp; Trình quản lý tệp ({enabledCount}/{extensions.length} đang bật)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={resetDefaults}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: '6px',
            border: '1px solid var(--color-border)',
            backgroundColor: 'var(--color-surface)',
            color: 'var(--color-text-secondary)',
            fontSize: '12px',
            cursor: 'pointer',
          }}
        >
          <RotateCcw size={13} /> Khôi phục mặc định
        </button>
      </div>

      {/* Search & Category Filter */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap',
          marginBottom: '16px',
        }}
      >
        <div
          style={{
            flex: 1,
            minWidth: '220px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '7px 12px',
            borderRadius: '8px',
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
          <Search size={14} color="var(--color-text-muted)" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên hoặc đuôi tệp (.png, .mp4, .mp3, .svg, .md, .pdf)..."
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              color: 'var(--color-text)',
              fontSize: '12.5px',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'preview', label: 'Xem trước' },
              { id: 'editor', label: 'Soạn thảo' },
              { id: 'tools', label: 'Công cụ' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: category === tab.id ? 600 : 500,
                border: '1px solid var(--color-border)',
                backgroundColor: category === tab.id ? 'var(--color-primary)' : 'var(--color-surface)',
                color: category === tab.id ? '#FFFFFF' : 'var(--color-text-secondary)',
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Extensions Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: '12px',
        }}
      >
        {filtered.map((ext) => {
          const active = enabledMap[ext.id] ?? ext.defaultEnabled;
          const viewers = ext.contributes.fileViewers || [];
          const supportedExts = viewers.flatMap((v) => v.extensions);
          const hasDualMode = viewers.some((v) => v.mode === 'dual');

          return (
            <div
              key={ext.id}
              style={{
                backgroundColor: 'var(--color-surface)',
                border: `1px solid ${active ? 'rgba(59, 130, 246, 0.35)' : 'var(--color-border)'}`,
                borderRadius: '10px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                opacity: active ? 1 : 0.72,
                transition: 'border-color 0.15s ease, opacity 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '9px',
                    backgroundColor: 'var(--color-bg)',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ExtensionIcon icon={ext.icon} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text)' }}>
                      {ext.name}
                    </span>
                    <span
                      className="font-mono"
                      style={{
                        fontSize: '10px',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        backgroundColor: 'var(--color-bg)',
                        color: 'var(--color-text-muted)',
                        border: '1px solid var(--color-border-subtle)',
                      }}
                    >
                      v{ext.version}
                    </span>
                    {ext.builtIn && (
                      <span
                        style={{
                          fontSize: '9.5px',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          backgroundColor: 'rgba(16, 185, 129, 0.12)',
                          color: '#34D399',
                          fontWeight: 600,
                        }}
                      >
                        Built-in
                      </span>
                    )}
                  </div>
                  <div className="font-mono" style={{ fontSize: '10.5px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                    {ext.id} • {ext.author}
                  </div>
                </div>

                {/* Toggle Button */}
                <button
                  type="button"
                  onClick={() => toggleExtension(ext.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 10px',
                    borderRadius: '6px',
                    border: active ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid var(--color-border)',
                    backgroundColor: active ? 'rgba(16, 185, 129, 0.14)' : 'var(--color-bg)',
                    color: active ? '#34D399' : 'var(--color-text-muted)',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {active ? <CheckCircle2 size={12} /> : <Power size={12} />}
                  {active ? 'Đang bật' : 'Đã tắt'}
                </button>
              </div>

              <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.5 }}>
                {ext.description}
              </p>

              {/* Supported file extensions */}
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px', marginTop: 'auto' }}>
                {supportedExts.map((suffix) => (
                  <span
                    key={suffix}
                    className="font-mono"
                    style={{
                      fontSize: '10px',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      backgroundColor: 'var(--color-bg)',
                      border: '1px solid var(--color-border-subtle)',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    {suffix}
                  </span>
                ))}
                {hasDualMode && (
                  <span
                    style={{
                      fontSize: '10px',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      backgroundColor: 'rgba(59, 130, 246, 0.12)',
                      color: 'var(--color-primary-light)',
                      fontWeight: 600,
                    }}
                  >
                    Code / Split / Preview
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--color-text-muted)', fontSize: '13px' }}>
          Không tìm thấy tiện ích nào khớp với "{query}".
        </div>
      )}
    </div>
  );
};
