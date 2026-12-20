import React, { useEffect, useRef, useState } from 'react';
import { Music, Download, RefreshCw, Repeat } from 'lucide-react';
import { FileViewerProps, SynoraExtension } from '../types';
import { formatFileSizeShort, resolveMediaPreviewUrl } from '../mediaUrl';

const AudioPlayerComponent: React.FC<FileViewerProps> = ({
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
  const [loop, setLoop] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSrc('');

    resolveMediaPreviewUrl(serverId, filePath)
      .then((url) => {
        if (!active) return;
        if (!url) {
          setError('Không lấy được luồng phát âm thanh.');
        } else {
          setSrc(url);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (active) {
          setError(err?.message || 'Lỗi tải tệp âm thanh.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [serverId, filePath]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        padding: '24px',
        backgroundColor: 'var(--color-bg)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '12px',
          padding: '24px',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(59,130,246,0.22), rgba(139,92,246,0.22))',
              border: '1px solid rgba(96, 165, 250, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Music size={22} color="var(--color-primary-light)" />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              className="font-mono"
              style={{
                fontSize: '13.5px',
                fontWeight: 600,
                color: 'var(--color-text)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={filePath}
            >
              {fileName}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
              {filePath} {fileSize ? `• ${formatFileSizeShort(fileSize)}` : ''}
            </div>
          </div>
        </div>

        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '14px', color: 'var(--color-text-muted)', fontSize: '12px' }}>
            <RefreshCw size={14} className="animate-spin" /> Đang tải tệp âm thanh...
          </div>
        ) : error ? (
          <div style={{ color: '#F87171', fontSize: '12px', textAlign: 'center', padding: '8px' }}>{error}</div>
        ) : (
          <audio
            ref={audioRef}
            src={src}
            controls
            loop={loop}
            preload="metadata"
            onError={() => setError('Không thể phát định dạng âm thanh này.')}
            style={{ width: '100%' }}
          />
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '4px', borderTop: '1px solid var(--color-border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>Tốc độ:</span>
            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
              style={{
                height: '24px',
                padding: '0 6px',
                fontSize: '11px',
                backgroundColor: 'var(--color-bg)',
                border: '1px solid var(--color-border)',
                borderRadius: '4px',
                color: 'var(--color-text)',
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
            <button
              type="button"
              onClick={() => setLoop((l) => !l)}
              title="Lặp lại"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                height: '24px',
                padding: '0 8px',
                borderRadius: '4px',
                border: '1px solid var(--color-border)',
                backgroundColor: loop ? 'rgba(59, 130, 246, 0.16)' : 'transparent',
                color: loop ? 'var(--color-primary-light)' : 'var(--color-text-secondary)',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              <Repeat size={11} /> Lặp lại
            </button>
          </div>

          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                height: '24px',
                padding: '0 10px',
                borderRadius: '4px',
                border: '1px solid var(--color-border)',
                backgroundColor: 'transparent',
                color: 'var(--color-text-secondary)',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              <Download size={11} /> Tải về
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const audioPlayerExtension: SynoraExtension = {
  id: 'synora.audio-player',
  name: 'Audio Player',
  version: '1.0.0',
  author: 'SynoraDesk',
  description: 'Trình phát âm thanh tích hợp cho MP3, WAV, OGG, FLAC, M4A, AAC hỗ trợ tua mượt và lặp lại.',
  category: 'preview',
  icon: 'audio',
  builtIn: true,
  defaultEnabled: true,
  contributes: {
    fileViewers: [
      {
        id: 'synora.audio-player.main',
        extensionId: 'synora.audio-player',
        label: 'Audio Player',
        extensions: ['.mp3', '.wav', '.ogg', '.flac', '.m4a', '.aac'],
        mode: 'replace',
        component: AudioPlayerComponent,
      },
    ],
  },
};
