import React, { useEffect, useRef, useState } from 'react';
import { Film, Download, RefreshCw } from 'lucide-react';
import { FileViewerProps, SynoraExtension } from '../types';
import { formatFileSizeShort, resolveMediaPreviewUrl } from '../mediaUrl';

const VideoPlayerComponent: React.FC<FileViewerProps> = ({
  serverId,
  filePath,
  fileName,
  fileSize,
  onDownload,
}) => {
  const [src, setSrc] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSrc('');

    resolveMediaPreviewUrl(serverId, filePath)
      .then((url) => {
        if (!active) return;
        if (!url) {
          setError('Không lấy được luồng phát video.');
        } else {
          setSrc(url);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (active) {
          setError(err?.message || 'Lỗi tải video.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [serverId, filePath]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#070A11' }}>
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
          <Film size={13} color="var(--color-primary-light)" />
          <span className="font-mono" style={{ color: 'var(--color-text)', fontWeight: 600 }}>{fileName}</span>
          {fileSize ? (
            <span className="font-mono tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
              • {formatFileSizeShort(fileSize)}
            </span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <select
            value={playbackRate}
            onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
            title="Tốc độ phát"
            style={{
              height: '22px',
              padding: '0 5px',
              fontSize: '10.5px',
              backgroundColor: 'var(--color-bg)',
              border: '1px solid var(--color-border)',
              borderRadius: '4px',
              color: 'var(--color-text-secondary)',
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
              <option key={rate} value={rate}>
                {rate}x
              </option>
            ))}
          </select>

          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              title="Tải về máy"
              style={{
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
              }}
            >
              <Download size={12} />
            </button>
          )}
        </div>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-muted)', fontSize: '12px' }}>
            <RefreshCw size={14} className="animate-spin" /> Đang chuẩn bị luồng video...
          </div>
        ) : error ? (
          <div style={{ color: '#F87171', fontSize: '12px', textAlign: 'center' }}>{error}</div>
        ) : (
          <video
            ref={videoRef}
            src={src}
            controls
            preload="metadata"
            onError={() => setError('Trình phát không hỗ trợ codec của tệp video này hoặc không thể tải luồng.')}
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              borderRadius: '6px',
              backgroundColor: '#000',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)',
            }}
          />
        )}
      </div>
    </div>
  );
};

export const videoPlayerExtension: SynoraExtension = {
  id: 'synora.video-player',
  name: 'Video Player',
  version: '1.0.0',
  author: 'SynoraDesk',
  description: 'Phát trực tuyến video (MP4, WebM, MOV, MKV) hỗ trợ tua Range Request và chỉnh tốc độ phát.',
  category: 'preview',
  icon: 'video',
  builtIn: true,
  defaultEnabled: true,
  contributes: {
    fileViewers: [
      {
        id: 'synora.video-player.main',
        extensionId: 'synora.video-player',
        label: 'Video Player',
        extensions: ['.mp4', '.m4v', '.webm', '.mov', '.mkv'],
        mode: 'replace',
        component: VideoPlayerComponent,
      },
    ],
  },
};
