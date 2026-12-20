import React from 'react';

export type ExtensionCategory = 'preview' | 'editor' | 'tools';

export type FileViewerMode = 'replace' | 'dual';

export interface FileViewerProps {
  serverId: string;
  filePath: string;
  fileName: string;
  fileSize?: number;
  content?: string;
  onDownload?: () => void;
}

export interface FileViewerContribution {
  id: string;
  extensionId: string;
  label: string;
  /** Lowercase file extensions including dot, e.g. ['.png', '.jpg'] */
  extensions: string[];
  /**
   * 'replace' = binary/media viewer that replaces Monaco completely (images, video, audio, pdf)
   * 'dual'    = text-backed viewer that supports Code / Split / Preview modes (markdown, svg, csv)
   */
  mode: FileViewerMode;
  component: React.ComponentType<FileViewerProps>;
}

export interface SynoraExtension {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  category: ExtensionCategory;
  icon: 'image' | 'video' | 'audio' | 'svg' | 'markdown' | 'document' | 'puzzle';
  builtIn: boolean;
  defaultEnabled: boolean;
  contributes: {
    fileViewers?: FileViewerContribution[];
  };
}
