export const FILE_SIZE_THRESHOLDS = {
  STANDARD_MAX_BYTES: 1 * 1024 * 1024, // 1 MiB
  SAFEGUARD_MAX_BYTES: 5 * 1024 * 1024, // 5 MiB
  LIGHTWEIGHT_MAX_BYTES: 20 * 1024 * 1024, // 20 MiB
  PREVIEW_MAX_BYTES: 100 * 1024 * 1024, // 100 MiB
  DEFAULT_CHUNK_BYTES: 256 * 1024, // 256 KiB
};

export type FileHandlingMode =
  | 'standard'
  | 'safeguard'
  | 'lightweight'
  | 'preview'
  | 'external_only';

export interface FileTierPolicy {
  mode: FileHandlingMode;
  canEdit: boolean;
  canPreview: boolean;
  disableMinimap: boolean;
  disableWordWrap: boolean;
  disableColorization: boolean;
  label: string;
}

export function classifyFileSize(bytes: number): FileTierPolicy {
  if (bytes <= FILE_SIZE_THRESHOLDS.STANDARD_MAX_BYTES) {
    return {
      mode: 'standard',
      canEdit: true,
      canPreview: true,
      disableMinimap: false,
      disableWordWrap: false,
      disableColorization: false,
      label: 'Standard Editor',
    };
  }
  if (bytes <= FILE_SIZE_THRESHOLDS.SAFEGUARD_MAX_BYTES) {
    return {
      mode: 'safeguard',
      canEdit: true,
      canPreview: true,
      disableMinimap: true,
      disableWordWrap: false,
      disableColorization: false,
      label: 'Safeguard Editor (1–5 MB)',
    };
  }
  if (bytes <= FILE_SIZE_THRESHOLDS.LIGHTWEIGHT_MAX_BYTES) {
    return {
      mode: 'lightweight',
      canEdit: true,
      canPreview: true,
      disableMinimap: true,
      disableWordWrap: true,
      disableColorization: true,
      label: 'Lightweight Editor (5–20 MB)',
    };
  }
  if (bytes <= FILE_SIZE_THRESHOLDS.PREVIEW_MAX_BYTES) {
    return {
      mode: 'preview',
      canEdit: false,
      canPreview: true,
      disableMinimap: true,
      disableWordWrap: true,
      disableColorization: true,
      label: 'Large File Preview (20–100 MB)',
    };
  }
  return {
    mode: 'external_only',
    canEdit: false,
    canPreview: true,
    disableMinimap: true,
    disableWordWrap: true,
    disableColorization: true,
    label: 'Streaming Preview / External Download (>100 MB)',
  };
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
