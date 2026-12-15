import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileWarning, Eye, Search, RefreshCw } from 'lucide-react';
import { FILE_SIZE_THRESHOLDS, formatByteSize } from '../../utils/fileThresholds';

export interface LargeFilePreviewProps {
  serverId: string;
  filePath: string;
  fileName: string;
  totalSize: number;
  mode: 'preview' | 'external_only' | 'binary';
  onDownload?: () => void;
}

interface ChunkData {
  content: string;
  offset: number;
  bytesRead: number;
  totalSize: number;
  hasMore: boolean;
  isBinary: boolean;
}

export const LargeFilePreview: React.FC<LargeFilePreviewProps> = ({
  serverId,
  filePath,
  fileName,
  totalSize,
  mode,
  onDownload,
}) => {
  const [offset, setOffset] = useState(0);
  const [chunk, setChunk] = useState<ChunkData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [jumpPercent, setJumpPercent] = useState('');
  const activeTransferRef = useRef<string | null>(null);

  const chunkSize = FILE_SIZE_THRESHOLDS.DEFAULT_CHUNK_BYTES;

  const loadChunk = async (targetOffset: number) => {
    const app = (window as any).go?.main?.App;
    if (!app?.ReadServerFileChunk) {
      setError('Backend ReadServerFileChunk binding is unavailable');
      return;
    }

    if (activeTransferRef.current && app.CancelFileTransfer) {
      app.CancelFileTransfer(activeTransferRef.current);
    }
    const transferId = `preview_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    activeTransferRef.current = transferId;
    setLoading(true);
    setError(null);

    try {
      const res: ChunkData = await app.ReadServerFileChunk(transferId, serverId, filePath, targetOffset, chunkSize);
      if (activeTransferRef.current !== transferId) return;
      setChunk(res);
      setOffset(res.offset);
    } catch (err: any) {
      if (activeTransferRef.current === transferId) {
        setError(err?.message || String(err) || 'Không thể tải đoạn tệp');
      }
    } finally {
      if (activeTransferRef.current === transferId) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setOffset(0);
    setChunk(null);
    if (mode !== 'binary') {
      void loadChunk(0);
    }
    return () => {
      const app = (window as any).go?.main?.App;
      if (activeTransferRef.current && app?.CancelFileTransfer) {
        app.CancelFileTransfer(activeTransferRef.current);
      }
      activeTransferRef.current = null;
    };
  }, [serverId, filePath, mode]);

  const lines = useMemo(() => {
    if (!chunk?.content) return [];
    const split = chunk.content.split('\n');
    if (!searchTerm.trim()) return split;
    const q = searchTerm.trim().toLowerCase();
    return split.filter((l) => l.toLowerCase().includes(q));
  }, [chunk?.content, searchTerm]);

  const effectiveTotal = chunk?.totalSize && chunk.totalSize > 0 ? chunk.totalSize : totalSize;
  const endByte = offset + (chunk?.bytesRead || 0);

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const pct = parseFloat(jumpPercent);
    if (!Number.isFinite(pct) || effectiveTotal <= 0) return;
    const clamped = Math.max(0, Math.min(100, pct));
    const target = Math.floor(((effectiveTotal - chunkSize) * clamped) / 100);
    void loadChunk(Math.max(0, target));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: 'var(--color-console-bg)', color: 'var(--color-text)' }}>
      {/* Read-only Preview Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '10px 16px',
          backgroundColor: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-border)',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <Eye size={15} color="var(--color-warning)" />
          <span style={{ fontSize: '13px', fontWeight: 600 }}>{fileName}</span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 500,
              padding: '2px 8px',
              borderRadius: '4px',
              backgroundColor: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: 'var(--color-warning)',
            }}
          >
            Chế độ Xem trước (Chỉ đọc)
          </span>
          <span className="font-mono tabular-nums" style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
            {formatByteSize(effectiveTotal)}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: 'var(--color-surface-hover)',
              border: '1px solid var(--color-border)',
              borderRadius: '6px',
              padding: '4px 8px',
            }}
          >
            <Search size={12} color="var(--color-text-muted)" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Lọc trong đoạn này"
              style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--color-text)', fontSize: '11px', width: '140px' }}
            />
          </div>

          <form onSubmit={handleJump} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={jumpPercent}
              onChange={(e) => setJumpPercent(e.target.value)}
              placeholder="% vị trí"
              style={{
                width: '72px',
                padding: '4px 8px',
                borderRadius: '6px',
                backgroundColor: 'var(--color-surface-hover)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontSize: '11px',
              }}
            />
            <button
              type="submit"
              className="btn-interactive"
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                backgroundColor: 'var(--color-surface-hover)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              Nhảy
            </button>
          </form>

          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="btn-interactive"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 10px',
                borderRadius: '6px',
                backgroundColor: 'var(--color-primary)',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '11px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <Download size={12} />
              Tải xuống
            </button>
          )}
        </div>
      </div>

      {/* Notice banner explaining read-only safety */}
      <div
        style={{
          padding: '6px 16px',
          fontSize: '11.5px',
          color: 'var(--color-text-secondary)',
          backgroundColor: 'var(--color-surface-elevated)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span>
          Tệp vượt ngưỡng chỉnh sửa an toàn (20 MB). Chế độ Xem trước theo đoạn ({formatByteSize(chunkSize)}/đoạn) không cho phép ghi đè để bảo vệ toàn vẹn dữ liệu.
        </span>
        <span className="font-mono tabular-nums" style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
          Bytes {offset.toLocaleString()} – {endByte.toLocaleString()}
        </span>
      </div>

      {/* Body */}
      <div className="custom-scrollbar" style={{ flex: 1, overflow: 'auto', padding: '12px 16px', fontFamily: 'var(--font-mono)', fontSize: '12px', lineHeight: 1.5 }}>
        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-muted)' }}>
            <RefreshCw size={14} />
            <span>Đang tải đoạn tệp...</span>
          </div>
        ) : error ? (
          <div style={{ color: 'var(--color-error)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileWarning size={15} />
            <span>{error}</span>
          </div>
        ) : mode === 'binary' || chunk?.isBinary ? (
          <div style={{ color: 'var(--color-text-secondary)', padding: '24px 0', textAlign: 'center' }}>
            <FileWarning size={28} style={{ marginBottom: '8px', color: 'var(--color-warning)' }} />
            <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text)' }}>Phát hiện tệp nhị phân (Binary)</p>
            <p style={{ fontSize: '12px', marginTop: '4px' }}>Không thể mở trong trình soạn thảo văn bản. Vui lòng tải xuống để xử lý cục bộ.</p>
          </div>
        ) : (
          lines.map((line, i) => (
            <div key={i} style={{ display: 'flex', gap: '12px', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
              <span className="tabular-nums" style={{ minWidth: '44px', textAlign: 'right', color: 'var(--color-text-muted)', userSelect: 'none' }}>
                {i + 1}
              </span>
              <span>{line || '\u00A0'}</span>
            </div>
          ))
        )}
      </div>

      {/* Chunk Pagination Footer */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 16px',
          backgroundColor: 'var(--color-surface)',
          borderTop: '1px solid var(--color-border)',
          fontSize: '12px',
        }}
      >
        <button
          type="button"
          disabled={loading || offset <= 0}
          onClick={() => void loadChunk(Math.max(0, offset - chunkSize))}
          className="btn-interactive"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 10px',
            borderRadius: '6px',
            backgroundColor: 'var(--color-surface-hover)',
            border: '1px solid var(--color-border)',
            color: offset <= 0 ? 'var(--color-text-muted)' : 'var(--color-text)',
            cursor: offset <= 0 ? 'not-allowed' : 'pointer',
          }}
        >
          <ChevronLeft size={13} />
          Đoạn trước
        </button>

        <span className="font-mono tabular-nums" style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
          {effectiveTotal > 0 ? `${Math.min(100, Math.round((endByte / effectiveTotal) * 100))}%` : '—'}
        </span>

        <button
          type="button"
          disabled={loading || !chunk?.hasMore}
          onClick={() => void loadChunk(offset + chunkSize)}
          className="btn-interactive"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 10px',
            borderRadius: '6px',
            backgroundColor: 'var(--color-surface-hover)',
            border: '1px solid var(--color-border)',
            color: !chunk?.hasMore ? 'var(--color-text-muted)' : 'var(--color-text)',
            cursor: !chunk?.hasMore ? 'not-allowed' : 'pointer',
          }}
        >
          Đoạn tiếp
          <ChevronRight size={13} />
        </button>
      </div>
    </div>
  );
};
