import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Download, RefreshCw } from 'lucide-react';
import { FileViewerProps, SynoraExtension } from '../types';
import { formatFileSizeShort, resolveMediaPreviewUrl } from '../mediaUrl';

const PdfViewerComponent: React.FC<FileViewerProps> = ({
  serverId,
  filePath,
  fileName,
  fileSize,
  onDownload,
}) => {
  const [src, setSrc] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    resolveMediaPreviewUrl(serverId, filePath)
      .then((url) => {
        if (!active) return;
        if (!url) setError('Không lấy được đường dẫn PDF.');
        else setSrc(url);
        setLoading(false);
      })
      .catch((err) => {
        if (active) {
          setError(err?.message || 'Lỗi tải tệp PDF.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [serverId, filePath]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#0B0F19' }}>
      <div
        style={{
          height: '30px',
          padding: '0 10px',
          backgroundColor: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px' }}>
          <FileText size={13} color="#EF4444" />
          <span className="font-mono" style={{ color: 'var(--color-text)', fontWeight: 600 }}>{fileName}</span>
          {fileSize ? (
            <span className="font-mono" style={{ color: 'var(--color-text-muted)' }}>
              • {formatFileSizeShort(fileSize)}
            </span>
          ) : null}
        </div>
        {onDownload && (
          <button
            type="button"
            onClick={onDownload}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              height: '22px',
              padding: '0 8px',
              borderRadius: '4px',
              border: '1px solid var(--color-border)',
              backgroundColor: 'transparent',
              color: 'var(--color-text-secondary)',
              fontSize: '10.5px',
              cursor: 'pointer',
            }}
          >
            <Download size={11} /> Tải về
          </button>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {loading ? (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--color-text-muted)', fontSize: '12px' }}>
            <RefreshCw size={14} className="animate-spin" /> Đang tải PDF...
          </div>
        ) : error ? (
          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#F87171', fontSize: '12px' }}>
            {error}
          </div>
        ) : (
          <iframe
            src={src}
            title={fileName}
            style={{ width: '100%', height: '100%', border: 'none', backgroundColor: '#1E1E1E' }}
          />
        )}
      </div>
    </div>
  );
};

function parseDelimitedText(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const maxRows = 500;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
      if (rows.length >= maxRows) break;
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

const CsvPreviewComponent: React.FC<FileViewerProps> = ({ fileName, content = '' }) => {
  const isTsv = fileName.toLowerCase().endsWith('.tsv');
  const rows = useMemo(() => parseDelimitedText(content, isTsv ? '\t' : ','), [content, isTsv]);
  const headers = rows[0] || [];
  const body = rows.slice(1);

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
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <FileSpreadsheet size={12} color="#10B981" />
          <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
            Table Preview • {fileName}
          </span>
        </div>
        <span className="font-mono tabular-nums" style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>
          {body.length} dòng × {headers.length} cột
        </span>
      </div>

      <div className="custom-scrollbar" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {rows.length === 0 ? (
          <div style={{ padding: '20px', fontSize: '12px', color: 'var(--color-text-muted)' }}>
            Không có dữ liệu bảng.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px', fontFamily: 'var(--font-mono)' }}>
            <thead>
              <tr>
                <th
                  style={{
                    position: 'sticky',
                    top: 0,
                    backgroundColor: 'var(--color-surface)',
                    borderBottom: '1px solid var(--color-border)',
                    borderRight: '1px solid var(--color-border-subtle)',
                    padding: '6px 8px',
                    textAlign: 'right',
                    color: 'var(--color-text-muted)',
                    width: '40px',
                  }}
                >
                  #
                </th>
                {headers.map((h, i) => (
                  <th
                    key={i}
                    style={{
                      position: 'sticky',
                      top: 0,
                      backgroundColor: 'var(--color-surface)',
                      borderBottom: '1px solid var(--color-border)',
                      borderRight: '1px solid var(--color-border-subtle)',
                      padding: '6px 10px',
                      textAlign: 'left',
                      color: 'var(--color-text)',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, rIdx) => (
                <tr key={rIdx} style={{ borderBottom: '1px solid var(--color-border-subtle)' }}>
                  <td
                    style={{
                      padding: '4px 8px',
                      textAlign: 'right',
                      color: 'var(--color-text-muted)',
                      borderRight: '1px solid var(--color-border-subtle)',
                    }}
                  >
                    {rIdx + 1}
                  </td>
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      style={{
                        padding: '4px 10px',
                        color: 'var(--color-text-secondary)',
                        borderRight: '1px solid var(--color-border-subtle)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r[cIdx] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export const pdfCsvPreviewExtension: SynoraExtension = {
  id: 'synora.pdf-csv-preview',
  name: 'PDF & CSV Viewer',
  version: '1.0.0',
  author: 'SynoraDesk',
  description: 'Xem tài liệu PDF trực tiếp và hiển thị bảng dữ liệu cho tệp CSV / TSV.',
  category: 'preview',
  icon: 'document',
  builtIn: true,
  defaultEnabled: true,
  contributes: {
    fileViewers: [
      {
        id: 'synora.pdf-viewer.main',
        extensionId: 'synora.pdf-csv-preview',
        label: 'PDF Viewer',
        extensions: ['.pdf'],
        mode: 'replace',
        component: PdfViewerComponent,
      },
      {
        id: 'synora.csv-viewer.main',
        extensionId: 'synora.pdf-csv-preview',
        label: 'CSV Table Preview',
        extensions: ['.csv', '.tsv'],
        mode: 'dual',
        component: CsvPreviewComponent,
      },
    ],
  },
};
