import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Trash2, ArrowDown, Search, ExternalLink, Pause, Play, Download, AlertTriangle } from 'lucide-react';
import { useI18n } from '../../i18n';
import { ConsoleLineEntry, ConsoleRingBuffer } from '../../utils/consoleBuffer';

// Standard 16 ANSI colors (Normal + Bright)
const ANSI_COLORS: { [key: number]: string } = {
  30: '#94A3B8', // Black re-tuned to visible slate (anti-black on dark background)
  31: '#EF4444', // Red
  32: '#22C55E', // Green
  33: '#F59E0B', // Yellow
  34: '#3B82F6', // Blue
  35: '#A855F7', // Magenta
  36: '#06B6D4', // Cyan
  37: '#F1F5F9', // White
  90: '#94A3B8', // Bright Black / Gray
  91: '#F87171', // Bright Red
  92: '#4ADE80', // Bright Green
  93: '#FDE047', // Bright Yellow
  94: '#60A5FA', // Bright Blue
  95: '#C084FC', // Bright Magenta
  96: '#22D3EE', // Bright Cyan
  97: '#FFFFFF', // Bright White
};

export interface TextSegment {
  text: string;
  color?: string;
  bgColor?: string;
  bold?: boolean;
  underline?: boolean;
}

const URL_REGEX = /(https?:\/\/[^\s<>"']+)/g;
const TIMESTAMP_REGEX = /^(\[\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?\]|\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)/i;
const CSI_FILTER_REGEX = /\x1b\[[0-9;?]*[ -/]*([@-~])/g;
const OSC_STRIP_REGEX = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const SGR_REGEX = /(?:\u001b|\x1b)\[([0-9;]*)m/g;

// Bounded segment cache so virtualized re-renders don't re-parse identical lines
const MAX_ANSI_CACHE_SIZE = 4096;
const ansiSegmentCache = new Map<string, TextSegment[]>();

function cacheAnsiSegments(key: string, segments: TextSegment[]): void {
  if (ansiSegmentCache.size >= MAX_ANSI_CACHE_SIZE) {
    const oldest = ansiSegmentCache.keys().next().value;
    if (oldest !== undefined) {
      ansiSegmentCache.delete(oldest);
    }
  }
  ansiSegmentCache.set(key, segments);
}

function tuneColorContrast(colorStr: string): string {
  if (!colorStr) return 'var(--color-text)';
  if (colorStr === '#000000' || colorStr === '#1E293B' || colorStr === '#0F172A') {
    return '#94A3B8';
  }
  return colorStr;
}

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 255;
  return Math.max(0, Math.min(255, Math.round(n)));
}

/**
 * Parses ANSI escape sequences into styled text segments with bounded caching.
 */
export function parseAnsi(rawText: string): TextSegment[] {
  if (!rawText) return [];
  const cached = ansiSegmentCache.get(rawText);
  if (cached) return cached;

  // Fast path: no escape byte at all
  if (rawText.indexOf('\x1b') === -1) {
    const plain = [{ text: rawText }];
    cacheAnsiSegments(rawText, plain);
    return plain;
  }

  // Strip OSC sequences and non-SGR CSI sequences while keeping SGR (`m`)
  const text = rawText
    .replace(OSC_STRIP_REGEX, '')
    .replace(CSI_FILTER_REGEX, (sequence, final: string) => (final === 'm' ? sequence : ''));

  SGR_REGEX.lastIndex = 0;
  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let currentColor: string | undefined = undefined;
  let currentBgColor: string | undefined = undefined;
  let isBold = false;
  let isUnderline = false;

  let match: RegExpExecArray | null;
  while ((match = SGR_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, match.index),
        color: currentColor,
        bgColor: currentBgColor,
        bold: isBold,
        underline: isUnderline,
      });
    }

    const codeStr = match[1];
    if (!codeStr || codeStr === '0') {
      currentColor = undefined;
      currentBgColor = undefined;
      isBold = false;
      isUnderline = false;
    } else {
      const codes = codeStr.split(';').map(Number);
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        if (!Number.isFinite(code)) continue;
        if (code === 0) {
          currentColor = undefined;
          currentBgColor = undefined;
          isBold = false;
          isUnderline = false;
        } else if (code === 1) {
          isBold = true;
        } else if (code === 4) {
          isUnderline = true;
        } else if (code === 22) {
          isBold = false;
        } else if (code === 24) {
          isUnderline = false;
        } else if (code === 39) {
          currentColor = undefined;
        } else if (code === 49) {
          currentBgColor = undefined;
        } else if (code === 2) {
          isBold = false;
        } else if (ANSI_COLORS[code]) {
          currentColor = tuneColorContrast(ANSI_COLORS[code]);
        } else if (code >= 40 && code <= 47) {
          currentBgColor = ANSI_COLORS[code - 10];
        } else if (code >= 100 && code <= 107) {
          currentBgColor = ANSI_COLORS[code - 10];
        } else if ((code === 38 || code === 48) && codes[i + 1] === 5 && Number.isFinite(codes[i + 2])) {
          const color = xtermColor(clampByte(codes[i + 2]));
          if (code === 38) currentColor = tuneColorContrast(color);
          else currentBgColor = color;
          i += 2;
        } else if (
          (code === 38 || code === 48) &&
          codes[i + 1] === 2 &&
          i + 4 < codes.length &&
          Number.isFinite(codes[i + 2]) &&
          Number.isFinite(codes[i + 3]) &&
          Number.isFinite(codes[i + 4])
        ) {
          const color = `rgb(${clampByte(codes[i + 2])}, ${clampByte(codes[i + 3])}, ${clampByte(codes[i + 4])})`;
          if (code === 38) currentColor = color;
          else currentBgColor = color;
          i += 4;
        }
      }
    }

    lastIndex = SGR_REGEX.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      text: text.slice(lastIndex),
      color: currentColor,
      bgColor: currentBgColor,
      bold: isBold,
      underline: isUnderline,
    });
  }

  cacheAnsiSegments(rawText, segments);
  return segments;
}

function xtermColor(index: number): string {
  const palette = ['#000000', '#800000', '#008000', '#808000', '#000080', '#800080', '#008080', '#c0c0c0', '#808080', '#ff0000', '#00ff00', '#ffff00', '#0000ff', '#ff00ff', '#00ffff', '#ffffff'];
  if (index < 16) return palette[index] || '#ffffff';
  if (index < 232) {
    const n = index - 16;
    const level = [0, 95, 135, 175, 215, 255];
    return `rgb(${level[Math.floor(n / 36)]}, ${level[Math.floor((n % 36) / 6)]}, ${level[n % 6]})`;
  }
  const gray = 8 + (index - 232) * 10;
  return `rgb(${gray}, ${gray}, ${gray})`;
}

const RenderWithLinks: React.FC<{ text: string }> = React.memo(({ text }) => {
  if (!text || text.indexOf('http') === -1) {
    return <>{text}</>;
  }

  const parts = text.split(URL_REGEX);
  if (parts.length === 1) return <>{text}</>;

  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('http://') || part.startsWith('https://')) {
          return (
            <a
              key={i}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                // @ts-ignore
                if (window.runtime?.BrowserOpenURL) {
                  // @ts-ignore
                  window.runtime.BrowserOpenURL(part);
                } else {
                  window.open(part, '_blank');
                }
              }}
              style={{
                color: 'var(--color-primary-light)',
                textDecoration: 'underline',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
              }}
            >
              {part}
              <ExternalLink size={10} style={{ display: 'inline', opacity: 0.7 }} />
            </a>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
});

export const ColorizedLine: React.FC<{ line: string }> = React.memo(({ line }) => {
  if (!line) return <div style={{ minHeight: '18px' }}>&nbsp;</div>;

  if (line.indexOf('\x1b') !== -1) {
    const segments = parseAnsi(line);
    return (
      <div
        style={{
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
          lineHeight: 1.45,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
          overflowWrap: 'anywhere',
          minHeight: '18px',
          letterSpacing: '0px',
          display: 'block',
          width: '100%',
          boxSizing: 'border-box',
          flexShrink: 0,
        }}
      >
        {segments.map((seg, idx) => (
          <span
            key={idx}
            style={{
              color: seg.color || 'var(--color-text)',
              backgroundColor: seg.bgColor,
              fontWeight: seg.bold ? 600 : 400,
              textDecoration: seg.underline ? 'underline' : undefined,
              padding: seg.bgColor ? '0 2px' : undefined,
              borderRadius: seg.bgColor ? '2px' : undefined,
            }}
          >
            <RenderWithLinks text={seg.text} />
          </span>
        ))}
      </div>
    );
  }

  const lower = line.toLowerCase();
  let defaultColor = 'var(--color-text)';
  let bgColor: string | undefined = undefined;
  let isImportant = false;

  if (line.startsWith('> ')) {
    defaultColor = '#60A5FA';
    isImportant = true;
  } else if (
    lower.includes('error') ||
    lower.includes('fatal') ||
    lower.includes('exception') ||
    lower.includes('severe') ||
    lower.includes('crash') ||
    lower.includes('failed')
  ) {
    defaultColor = '#F87171';
    bgColor = 'rgba(239, 68, 68, 0.08)';
  } else if (lower.includes('warn') || lower.includes('warning')) {
    defaultColor = '#FBBF24';
    bgColor = 'rgba(245, 158, 11, 0.06)';
  } else if (lower.includes('info') || lower.includes('[info]')) {
    defaultColor = '#38BDF8';
  } else if (
    lower.includes('success') ||
    lower.includes('done') ||
    lower.includes('listening on') ||
    lower.includes('started') ||
    lower.includes('ready')
  ) {
    defaultColor = '#4ADE80';
  } else if (lower.includes('debug') || lower.includes('trace')) {
    defaultColor = '#94A3B8';
  }

  const tsMatch = line.match(TIMESTAMP_REGEX);
  if (tsMatch) {
    const timestamp = tsMatch[0];
    const rest = line.slice(timestamp.length);
    return (
      <div
        style={{
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
          lineHeight: 1.45,
          backgroundColor: bgColor,
          padding: bgColor ? '1px 4px' : undefined,
          borderRadius: bgColor ? '3px' : undefined,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
          overflowWrap: 'anywhere',
          minHeight: '18px',
          letterSpacing: '0px',
          display: 'block',
          width: '100%',
          boxSizing: 'border-box',
          flexShrink: 0,
        }}
      >
        <span style={{ color: '#818CF8', fontWeight: 600 }}>{timestamp}</span>
        <span style={{ color: defaultColor, fontWeight: isImportant ? 600 : 400 }}>
          <RenderWithLinks text={rest} />
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
        lineHeight: 1.45,
        color: defaultColor,
        backgroundColor: bgColor,
        padding: bgColor ? '1px 4px' : undefined,
        borderRadius: bgColor ? '3px' : undefined,
        fontWeight: isImportant ? 600 : 400,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all',
        overflowWrap: 'anywhere',
        minHeight: '18px',
        letterSpacing: '0px',
        display: 'block',
        width: '100%',
        boxSizing: 'border-box',
        flexShrink: 0,
      }}
    >
      <RenderWithLinks text={line} />
    </div>
  );
});

export function getLogLineEntries(lines: string[]): Array<{ key: string; line: string }> {
  return lines.map((line, idx) => ({ key: `${idx}`, line }));
}

interface ConsoleToolbarProps {
  autoScroll: boolean;
  onToggleAutoScroll: () => void;
  onClear: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  paused?: boolean;
  pausedPendingCount?: number;
  onTogglePause?: () => void;
  onExportTxt?: () => void;
  lineCount?: number;
  capacity?: number;
}

export const ConsoleToolbar: React.FC<ConsoleToolbarProps> = ({
  autoScroll,
  onToggleAutoScroll,
  onClear,
  searchQuery,
  onSearchChange,
  paused,
  pausedPendingCount = 0,
  onTogglePause,
  onExportTxt,
  lineCount,
  capacity,
}) => {
  const { t } = useI18n();
  const [localSearch, setLocalSearch] = useState(searchQuery);

  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== searchQuery) {
        onSearchChange(localSearch);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [localSearch]);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '6px 12px',
        backgroundColor: 'var(--color-surface)',
        borderBottom: '1px solid var(--color-border)',
        fontSize: '11px',
        gap: '8px',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          backgroundColor: 'var(--color-surface-hover)',
          borderRadius: '6px',
          padding: '4px 8px',
          border: '1px solid var(--color-border)',
          maxWidth: '220px',
          flex: 1,
        }}
      >
        <Search size={12} color="var(--color-text-muted)" />
        <input
          type="text"
          value={localSearch}
          onChange={(e) => setLocalSearch(e.target.value)}
          placeholder={t('console.filterPlaceholder')}
          style={{
            background: 'none',
            border: 'none',
            outline: 'none',
            color: 'var(--color-text)',
            fontSize: '11px',
            width: '100%',
          }}
        />
        {localSearch && (
          <button
            type="button"
            onClick={() => {
              setLocalSearch('');
              onSearchChange('');
            }}
            style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', padding: 0 }}
          >
            ×
          </button>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        {typeof lineCount === 'number' && typeof capacity === 'number' && (
          <span
            className="font-mono tabular-nums"
            style={{ fontSize: '10.5px', color: 'var(--color-text-muted)', marginRight: '4px' }}
          >
            {lineCount.toLocaleString()}/{capacity.toLocaleString()}
          </span>
        )}

        {onTogglePause && (
          <button
            type="button"
            onClick={onTogglePause}
            className="btn-interactive"
            title={paused ? 'Tiếp tục hiển thị log' : 'Tạm dừng hiển thị log'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              height: '26px',
              padding: paused && pausedPendingCount > 0 ? '0 8px' : '0 6px',
              borderRadius: '6px',
              backgroundColor: paused ? 'rgba(245, 158, 11, 0.14)' : 'var(--color-surface-hover)',
              border: `1px solid ${paused ? 'rgba(245, 158, 11, 0.4)' : 'var(--color-border)'}`,
              color: paused ? 'var(--color-warning)' : 'var(--color-text-muted)',
              cursor: 'pointer',
              fontSize: '11px',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {paused ? <Play size={12} /> : <Pause size={12} />}
            {paused && pausedPendingCount > 0 && <span>+{pausedPendingCount}</span>}
          </button>
        )}

        {onExportTxt && (
          <button
            type="button"
            onClick={onExportTxt}
            className="btn-interactive"
            title="Xuất console (.txt)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '26px',
              height: '26px',
              borderRadius: '6px',
              backgroundColor: 'var(--color-surface-hover)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text-muted)',
              cursor: 'pointer',
            }}
          >
            <Download size={12} />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleAutoScroll}
          className="btn-interactive"
          title={autoScroll ? t('console.autoScrollEnabled') : t('console.autoScrollDisabled')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '26px',
            height: '26px',
            borderRadius: '6px',
            backgroundColor: autoScroll ? 'var(--color-primary-muted)' : 'var(--color-surface-hover)',
            border: `1px solid ${autoScroll ? 'var(--color-primary)' : 'var(--color-border)'}`,
            color: autoScroll ? 'var(--color-primary-light)' : 'var(--color-text-muted)',
            cursor: 'pointer',
          }}
        >
          <ArrowDown size={13} />
        </button>

        <button
          type="button"
          onClick={onClear}
          className="btn-interactive"
          title={t('console.clearConsole')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '26px',
            height: '26px',
            borderRadius: '6px',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            color: 'var(--color-error)',
            cursor: 'pointer',
          }}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
};

export interface VirtualizedConsoleProps {
  buffer: ConsoleRingBuffer;
  version: number;
  searchQuery?: string;
  autoScroll: boolean;
  onAutoScrollChange: (enabled: boolean) => void;
  droppedCount?: number;
  emptyState?: React.ReactNode;
  padding?: string;
  fontSize?: string;
}

export const VirtualizedConsole: React.FC<VirtualizedConsoleProps> = ({
  buffer,
  version,
  searchQuery = '',
  autoScroll,
  onAutoScrollChange,
  droppedCount = 0,
  emptyState,
  padding = '12px 14px',
  fontSize = '12px',
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const programmaticScrollRef = useRef(false);

  const queryLower = searchQuery.trim().toLowerCase();

  const entries: ConsoleLineEntry[] = useMemo(() => {
    void version;
    return buffer.filter(queryLower);
  }, [buffer, version, queryLower]);

  const rowVirtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 20,
    overscan: 16,
    getItemKey: (index) => entries[index]?.id ?? index,
  });

  // Smart auto-scroll: tracks buffer version / entry count so it keeps scrolling even at 20,000-line cap
  useEffect(() => {
    if (!autoScroll || entries.length === 0) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    programmaticScrollRef.current = true;
    rowVirtualizer.scrollToIndex(entries.length - 1, { align: 'end' });
    const raf = requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [version, autoScroll, entries.length]);

  const handleScroll = () => {
    if (programmaticScrollRef.current) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
    if (isAtBottom !== autoScroll) {
      onAutoScrollChange(isAtBottom);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, width: '100%' }}>
      {droppedCount > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 12px',
            fontSize: '11px',
            backgroundColor: 'rgba(245, 158, 11, 0.1)',
            borderBottom: '1px solid rgba(245, 158, 11, 0.25)',
            color: 'var(--color-warning)',
            flexShrink: 0,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <AlertTriangle size={12} />
          <span>
            Bộ đệm đạt giới hạn ({buffer.capacity.toLocaleString()} dòng) — đã lược bỏ {droppedCount.toLocaleString()} dòng cũ
          </span>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="custom-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding,
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
          fontSize,
          lineHeight: 1.45,
          userSelect: 'text',
          position: 'relative',
        }}
      >
        {entries.length === 0 ? (
          emptyState || null
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const entry = entries[virtualRow.index];
              if (!entry) return null;
              return (
                <div
                  key={entry.id}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <ColorizedLine line={entry.raw} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
