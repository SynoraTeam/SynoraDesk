import React, { useEffect, useState } from 'react';
import { ZoomIn, ZoomOut, Grid, Maximize2 } from 'lucide-react';
import { FileViewerProps, SynoraExtension } from '../types';

const SvgPreviewComponent: React.FC<FileViewerProps> = ({ fileName, content = '' }) => {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [zoom, setZoom] = useState<number>(100);
  const [fitMode, setFitMode] = useState<boolean>(true);
  const [checkerboard, setCheckerboard] = useState<boolean>(true);

  // Render SVG inside <img> via Blob URL so embedded <script> tags cannot execute XSS in the WebView DOM.
  useEffect(() => {
    if (!content.trim()) {
      setBlobUrl('');
      return;
    }
    const blob = new Blob([content], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [content]);

  const checkerboardBg = checkerboard
    ? {
        backgroundImage:
          'linear-gradient(45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.06) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.06) 75%)',
        backgroundSize: '16px 16px',
        backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
      }
    : {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#0B0F19' }}>
      <div
        style={{
          height: '28px',
          padding: '0 10px',
          backgroundColor: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
          SVG Preview • {fileName}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            onClick={() => {
              setFitMode(false);
              setZoom((z) => Math.max(25, z - 25));
            }}
            title="Thu nhỏ"
            style={btnStyle}
          >
            <ZoomOut size={11} />
          </button>
          <span className="font-mono tabular-nums" style={{ fontSize: '10px', minWidth: '34px', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
            {fitMode ? 'Vừa' : `${zoom}%`}
          </span>
          <button
            type="button"
            onClick={() => {
              setFitMode(false);
              setZoom((z) => Math.min(400, z + 25));
            }}
            title="Phóng to"
            style={btnStyle}
          >
            <ZoomIn size={11} />
          </button>
          <button
            type="button"
            onClick={() => {
              setFitMode(true);
              setZoom(100);
            }}
            title="Vừa khung"
            style={{ ...btnStyle, color: fitMode ? 'var(--color-primary-light)' : 'var(--color-text-secondary)' }}
          >
            <Maximize2 size={11} />
          </button>
          <button
            type="button"
            onClick={() => setCheckerboard((c) => !c)}
            title="Nền caro"
            style={{ ...btnStyle, color: checkerboard ? 'var(--color-primary-light)' : 'var(--color-text-secondary)' }}
          >
            <Grid size={11} />
          </button>
        </div>
      </div>

      <div
        className="custom-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          ...checkerboardBg,
        }}
      >
        {blobUrl ? (
          <img
            src={blobUrl}
            alt={fileName}
            style={{
              maxWidth: fitMode ? '100%' : 'none',
              maxHeight: fitMode ? '100%' : 'none',
              width: fitMode ? 'auto' : `${zoom}%`,
              height: 'auto',
              objectFit: 'contain',
            }}
          />
        ) : (
          <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>Tệp SVG trống.</span>
        )}
      </div>
    </div>
  );
};

const btnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '22px',
  height: '20px',
  borderRadius: '3px',
  border: '1px solid var(--color-border)',
  backgroundColor: 'transparent',
  color: 'var(--color-text-secondary)',
  cursor: 'pointer',
};

export const svgPreviewExtension: SynoraExtension = {
  id: 'synora.svg-preview',
  name: 'SVG Preview',
  version: '1.0.0',
  author: 'SynoraDesk',
  description: 'Xem trước tệp vector .svg an toàn (sandbox chống XSS), hỗ trợ chế độ Code / Chia đôi / Xem trước trực tiếp.',
  category: 'preview',
  icon: 'svg',
  builtIn: true,
  defaultEnabled: true,
  contributes: {
    fileViewers: [
      {
        id: 'synora.svg-preview.main',
        extensionId: 'synora.svg-preview',
        label: 'SVG Preview',
        extensions: ['.svg'],
        mode: 'dual',
        component: SvgPreviewComponent,
      },
    ],
  },
};
