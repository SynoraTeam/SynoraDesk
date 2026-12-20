import React, { useEffect, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  Grid,
  Download,
  RefreshCw,
  Image as ImageIcon,
} from 'lucide-react';
import { FileViewerProps, SynoraExtension } from '../types';
import { formatFileSizeShort, resolveMediaPreviewUrl } from '../mediaUrl';

const ImageViewerComponent: React.FC<FileViewerProps> = ({
  serverId,
  filePath,
  fileName,
  fileSize,
  onDownload,
}) => {
  const [src, setSrc] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(100);
  const [fitMode, setFitMode] = useState<boolean>(true);
  const [rotation, setRotation] = useState<number>(0);
  const [checkerboard, setCheckerboard] = useState<boolean>(true);
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setDimensions(null);
    setZoom(100);
    setFitMode(true);
    setRotation(0);

    resolveMediaPreviewUrl(serverId, filePath)
      .then((url) => {
        if (!active) return;
        if (!url) {
          setError('Không lấy được đường dẫn xem trước ảnh.');
          setLoading(false);
        } else {
          setSrc(url);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err?.message || 'Lỗi tải ảnh.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [serverId, filePath]);

  const handleWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setFitMode(false);
    setZoom((prev) => Math.max(25, Math.min(400, prev + (e.deltaY < 0 ? 15 : -15))));
  };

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
      {/* Toolbar */}
      <div
        style={{
          height: '32px',
          padding: '0 10px',
          backgroundColor: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: 'var(--color-text-secondary)' }}>
          <ImageIcon size={13} color="var(--color-primary-light)" />
          <span className="font-mono" style={{ color: 'var(--color-text)', fontWeight: 600 }}>{fileName}</span>
          {dimensions && (
            <span className="font-mono tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
              {dimensions.w} × {dimensions.h}
            </span>
          )}
          {fileSize ? (
            <span className="font-mono tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
              • {formatFileSizeShort(fileSize)}
            </span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            onClick={() => {
              setFitMode(false);
              setZoom((z) => Math.max(25, z - 25));
            }}
            title="Thu nhỏ"
            style={toolbarBtnStyle}
          >
            <ZoomOut size={12} />
          </button>
          <span className="font-mono tabular-nums" style={{ fontSize: '10.5px', minWidth: '38px', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
            {fitMode ? 'Vừa' : `${zoom}%`}
          </span>
          <button
            type="button"
            onClick={() => {
              setFitMode(false);
              setZoom((z) => Math.min(400, z + 25));
            }}
            title="Phóng to"
            style={toolbarBtnStyle}
          >
            <ZoomIn size={12} />
          </button>
          <button
            type="button"
            onClick={() => {
              setFitMode(true);
              setZoom(100);
            }}
            title="Vừa khung hình"
            style={{ ...toolbarBtnStyle, color: fitMode ? 'var(--color-primary-light)' : 'var(--color-text-secondary)' }}
          >
            <Maximize2 size={12} />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Xoay 90°"
            style={toolbarBtnStyle}
          >
            <RotateCw size={12} />
          </button>
          <button
            type="button"
            onClick={() => setCheckerboard((c) => !c)}
            title="Bật/tắt nền caro trong suốt"
            style={{ ...toolbarBtnStyle, color: checkerboard ? 'var(--color-primary-light)' : 'var(--color-text-secondary)' }}
          >
            <Grid size={12} />
          </button>
          {onDownload && (
            <button type="button" onClick={onDownload} title="Tải về máy" style={toolbarBtnStyle}>
              <Download size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Canvas */}
      <div
        onWheel={handleWheel}
        className="custom-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          position: 'relative',
          ...checkerboardBg,
        }}
      >
        {loading && !error && (
          <div style={{ position: 'absolute', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-muted)', fontSize: '12px' }}>
            <RefreshCw size={14} className="animate-spin" /> Đang tải ảnh...
          </div>
        )}
        {error ? (
          <div style={{ color: '#F87171', fontSize: '12px', textAlign: 'center' }}>{error}</div>
        ) : src ? (
          <img
            src={src}
            alt={fileName}
            onLoad={(e) => {
              const img = e.currentTarget;
              setDimensions({ w: img.naturalWidth, h: img.naturalHeight });
              setLoading(false);
            }}
            onError={() => {
              setError('Không thể hiển thị tệp ảnh này.');
              setLoading(false);
            }}
            style={{
              maxWidth: fitMode ? '100%' : 'none',
              maxHeight: fitMode ? '100%' : 'none',
              width: fitMode ? 'auto' : dimensions ? `${Math.round((dimensions.w * zoom) / 100)}px` : `${zoom}%`,
              height: 'auto',
              objectFit: 'contain',
              transform: `rotate(${rotation}deg)`,
              transition: 'transform 0.15s ease',
              display: loading ? 'none' : 'block',
              borderRadius: '4px',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
            }}
          />
        ) : null}
      </div>
    </div>
  );
};

const toolbarBtnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '24px',
  height: '22px',
  borderRadius: '4px',
  border: '1px solid var(--color-border)',
  backgroundColor: 'transparent',
  color: 'var(--color-text-secondary)',
  cursor: 'pointer',
};

export const imageViewerExtension: SynoraExtension = {
  id: 'synora.image-viewer',
  name: 'Image Viewer',
  version: '1.0.0',
  author: 'SynoraDesk',
  description: 'Xem trước ảnh trực tiếp với phóng to/thu nhỏ, xoay 90°, nền caro trong suốt và thông số độ phân giải.',
  category: 'preview',
  icon: 'image',
  builtIn: true,
  defaultEnabled: true,
  contributes: {
    fileViewers: [
      {
        id: 'synora.image-viewer.main',
        extensionId: 'synora.image-viewer',
        label: 'Image Viewer',
        extensions: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.avif'],
        mode: 'replace',
        component: ImageViewerComponent,
      },
    ],
  },
};
