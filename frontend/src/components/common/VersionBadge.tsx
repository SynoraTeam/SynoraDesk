import React from 'react';
import { Sparkles, Layers } from 'lucide-react';
import { Panel } from '../../stores/panelStore';

interface VersionBadgeProps {
  panel?: Panel | null;
  version?: string;
  apiVersion?: string;
  isV2?: boolean;
  compact?: boolean;
  showPanelVersion?: boolean;
}

/**
 * Displays a crisp Pterodactyl API generation badge (API v2 / API v1)
 * and optional detected panel software version (e.g. v2.0.0, v1.11.10).
 */
export const VersionBadge: React.FC<VersionBadgeProps> = ({
  panel,
  version,
  apiVersion,
  isV2,
  compact = false,
  showPanelVersion = true,
}) => {
  const rawVersion = (version ?? panel?.version ?? '').trim();
  const effectiveIsV2 =
    isV2 ??
    panel?.isV2 ??
    (apiVersion === 'v2' ||
      panel?.apiVersion === 'v2' ||
      rawVersion.replace(/^v/i, '').startsWith('2.'));

  const apiLabel = effectiveIsV2 ? 'API v2' : 'API v1';
  const normalizedVer = rawVersion
    ? rawVersion.startsWith('v')
      ? rawVersion
      : `v${rawVersion}`
    : '';
  const showDetailVer =
    showPanelVersion &&
    normalizedVer &&
    normalizedVer.toLowerCase() !== 'v1.x' &&
    normalizedVer.toLowerCase() !== 'v2.x';

  const title = effectiveIsV2
    ? `Pterodactyl API v2${normalizedVer ? ` (${normalizedVer})` : ''}`
    : `Pterodactyl API v1${normalizedVer ? ` (${normalizedVer})` : ''}`;

  return (
    <span
      title={title}
      className={effectiveIsV2 ? 'api-badge-v2' : 'api-badge-v1'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? '3px' : '5px',
        padding: compact ? '1px 5px' : '2px 7px',
        borderRadius: '9999px',
        fontSize: compact ? '9.5px' : '10.5px',
        fontWeight: 600,
        fontFamily: 'var(--font-mono)',
        lineHeight: 1.35,
        letterSpacing: '0.01em',
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      {effectiveIsV2 ? (
        <Sparkles size={compact ? 9 : 10} style={{ flexShrink: 0 }} />
      ) : (
        <Layers size={compact ? 9 : 10} style={{ flexShrink: 0 }} />
      )}
      <span>{apiLabel}</span>
      {showDetailVer && (
        <>
          <span style={{ opacity: 0.45 }}>•</span>
          <span style={{ opacity: 0.92 }}>{normalizedVer}</span>
        </>
      )}
    </span>
  );
};
