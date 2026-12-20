import React from 'react';
import {
  Folder,
  FolderOpen,
  FileText,
  FileCode2,
  FileImage,
  FileArchive,
  FileAudio,
  FileVideo,
  FileSpreadsheet,
  Database,
  Terminal,
  Lock,
  Settings,
  Shield,
  Package,
  Braces,
  FileJson,
  Globe,
  Cpu,
  BookOpen,
} from 'lucide-react';

export type IdeIconPack = 'material' | 'minimal' | 'classic';

export const IDE_ICON_PACK_LABELS: Record<IdeIconPack, string> = {
  material: 'Material Vivid',
  minimal: 'Minimal Mono',
  classic: 'Classic',
};

interface FileTypeIconProps {
  name: string;
  isDir?: boolean;
  isExpanded?: boolean;
  size?: number;
  pack?: IdeIconPack;
}

interface BadgeSpec {
  label: string;
  bg: string;
  fg: string;
}

const FOLDER_COLORS: Record<string, { closed: string; open: string }> = {
  // Source / App
  src: { closed: '#38BDF8', open: '#7DD3FC' },
  app: { closed: '#38BDF8', open: '#7DD3FC' },
  components: { closed: '#60A5FA', open: '#93C5FD' },
  pages: { closed: '#60A5FA', open: '#93C5FD' },
  views: { closed: '#60A5FA', open: '#93C5FD' },
  frontend: { closed: '#38BDF8', open: '#7DD3FC' },
  // Public / Assets / Media
  public: { closed: '#10B981', open: '#34D399' },
  static: { closed: '#10B981', open: '#34D399' },
  assets: { closed: '#14B8A6', open: '#2DD4BF' },
  images: { closed: '#EC4899', open: '#F472B6' },
  img: { closed: '#EC4899', open: '#F472B6' },
  media: { closed: '#EC4899', open: '#F472B6' },
  uploads: { closed: '#10B981', open: '#34D399' },
  // Config / Hidden / Git
  config: { closed: '#A78BFA', open: '#C4B5FD' },
  configs: { closed: '#A78BFA', open: '#C4B5FD' },
  settings: { closed: '#A78BFA', open: '#C4B5FD' },
  '.github': { closed: '#818CF8', open: '#A5B4FC' },
  '.vscode': { closed: '#3B82F6', open: '#60A5FA' },
  '.git': { closed: '#F97316', open: '#FB923C' },
  // Plugins / Mods
  plugins: { closed: '#C084FC', open: '#D8B4FE' },
  mods: { closed: '#C084FC', open: '#D8B4FE' },
  addons: { closed: '#C084FC', open: '#D8B4FE' },
  extensions: { closed: '#C084FC', open: '#D8B4FE' },
  // Data / World / Logs
  data: { closed: '#F97316', open: '#FB923C' },
  database: { closed: '#F97316', open: '#FB923C' },
  db: { closed: '#F97316', open: '#FB923C' },
  world: { closed: '#22C55E', open: '#4ADE80' },
  world_nether: { closed: '#EF4444', open: '#F87171' },
  world_the_end: { closed: '#A855F7', open: '#C084FC' },
  worlds: { closed: '#22C55E', open: '#4ADE80' },
  logs: { closed: '#94A3B8', open: '#CBD5E1' },
  backups: { closed: '#06B6D4', open: '#22D3EE' },
  // Build / Vendor / Cache
  node_modules: { closed: '#64748B', open: '#94A3B8' },
  vendor: { closed: '#64748B', open: '#94A3B8' },
  dist: { closed: '#64748B', open: '#94A3B8' },
  build: { closed: '#64748B', open: '#94A3B8' },
  cache: { closed: '#64748B', open: '#94A3B8' },
  tmp: { closed: '#64748B', open: '#94A3B8' },
  // Backend / API
  api: { closed: '#06B6D4', open: '#22D3EE' },
  server: { closed: '#06B6D4', open: '#22D3EE' },
  internal: { closed: '#06B6D4', open: '#22D3EE' },
  routes: { closed: '#06B6D4', open: '#22D3EE' },
  scripts: { closed: '#10B981', open: '#34D399' },
};

const EXT_BADGES: Record<string, BadgeSpec> = {
  // Web
  html: { label: 'H', bg: '#E34F26', fg: '#FFFFFF' },
  htm: { label: 'H', bg: '#E34F26', fg: '#FFFFFF' },
  css: { label: '#', bg: '#264DE4', fg: '#FFFFFF' },
  scss: { label: 'S', bg: '#CD6799', fg: '#FFFFFF' },
  sass: { label: 'S', bg: '#CD6799', fg: '#FFFFFF' },
  less: { label: 'L', bg: '#1D365D', fg: '#FFFFFF' },
  js: { label: 'JS', bg: '#F7DF1E', fg: '#111827' },
  mjs: { label: 'JS', bg: '#F7DF1E', fg: '#111827' },
  cjs: { label: 'JS', bg: '#F7DF1E', fg: '#111827' },
  jsx: { label: 'JX', bg: '#61DAFB', fg: '#0B0F19' },
  ts: { label: 'TS', bg: '#3178C6', fg: '#FFFFFF' },
  mts: { label: 'TS', bg: '#3178C6', fg: '#FFFFFF' },
  tsx: { label: 'TX', bg: '#0EA5E9', fg: '#FFFFFF' },
  vue: { label: 'V', bg: '#42B883', fg: '#FFFFFF' },
  svelte: { label: 'Sv', bg: '#FF3E00', fg: '#FFFFFF' },
  php: { label: 'php', bg: '#777BB4', fg: '#FFFFFF' },
  svg: { label: 'SVG', bg: '#FFB13B', fg: '#111827' },
  xml: { label: '<>', bg: '#F97316', fg: '#FFFFFF' },
  webmanifest: { label: 'W', bg: '#38BDF8', fg: '#0B0F19' },
  // Data & Config
  json: { label: '{}', bg: '#EAB308', fg: '#111827' },
  jsonc: { label: '{}', bg: '#EAB308', fg: '#111827' },
  yml: { label: 'Y', bg: '#CB171E', fg: '#FFFFFF' },
  yaml: { label: 'Y', bg: '#CB171E', fg: '#FFFFFF' },
  toml: { label: 'T', bg: '#9C4221', fg: '#FFFFFF' },
  ini: { label: 'IN', bg: '#64748B', fg: '#FFFFFF' },
  conf: { label: 'CF', bg: '#64748B', fg: '#FFFFFF' },
  cfg: { label: 'CF', bg: '#64748B', fg: '#FFFFFF' },
  properties: { label: 'PR', bg: '#0D9488', fg: '#FFFFFF' },
  // Backend & Game Servers
  go: { label: 'Go', bg: '#00ADD8', fg: '#FFFFFF' },
  py: { label: 'Py', bg: '#3776AB', fg: '#FFD43B' },
  java: { label: 'J', bg: '#E76F00', fg: '#FFFFFF' },
  jar: { label: 'JAR', bg: '#DC2626', fg: '#FFFFFF' },
  kt: { label: 'Kt', bg: '#7F52FF', fg: '#FFFFFF' },
  rs: { label: 'Rs', bg: '#DEA584', fg: '#111827' },
  c: { label: 'C', bg: '#555555', fg: '#FFFFFF' },
  cpp: { label: 'C+', bg: '#00599C', fg: '#FFFFFF' },
  h: { label: 'H', bg: '#6D28D9', fg: '#FFFFFF' },
  cs: { label: 'C#', bg: '#239120', fg: '#FFFFFF' },
  rb: { label: 'Rb', bg: '#CC342D', fg: '#FFFFFF' },
  lua: { label: 'Lu', bg: '#2C2D72', fg: '#FFFFFF' },
  sk: { label: 'Sk', bg: '#06B6D4', fg: '#0B0F19' },
  sql: { label: 'SQL', bg: '#F59E0B', fg: '#111827' },
  md: { label: 'MD', bg: '#3B82F6', fg: '#FFFFFF' },
  mdx: { label: 'MX', bg: '#F59E0B', fg: '#111827' },
  pdf: { label: 'PDF', bg: '#EF4444', fg: '#FFFFFF' },
};

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'avif']);
const ARCHIVE_EXTS = new Set(['zip', 'tar', 'gz', 'tgz', 'rar', '7z', 'bz2', 'xz']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mkv', 'avi', 'mov']);
const SHELL_EXTS = new Set(['sh', 'bash', 'zsh', 'bat', 'cmd', 'ps1']);
const DB_EXTS = new Set(['db', 'sqlite', 'sqlite3', 'mdb']);

const MicroBadge: React.FC<{ spec: BadgeSpec; size: number }> = ({ spec, size }) => {
  const fontSize = spec.label.length >= 3 ? Math.max(6, Math.round(size * 0.42)) : Math.max(7, Math.round(size * 0.52));
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '3.5px',
        backgroundColor: spec.bg,
        color: spec.fg,
        fontSize: `${fontSize}px`,
        fontWeight: 800,
        fontFamily: 'var(--font-mono)',
        lineHeight: 1,
        letterSpacing: spec.label.length >= 3 ? '-0.04em' : '-0.02em',
        flexShrink: 0,
        userSelect: 'none',
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)',
      }}
    >
      {spec.label}
    </span>
  );
};

export const FileTypeIcon: React.FC<FileTypeIconProps> = ({
  name,
  isDir = false,
  isExpanded = false,
  size = 15,
  pack = 'material',
}) => {
  const lower = name.toLowerCase();

  // 1. Folders
  if (isDir) {
    if (pack === 'minimal') {
      const color = isExpanded ? 'var(--color-primary-light)' : 'var(--color-text-secondary)';
      return isExpanded ? (
        <FolderOpen size={size} color={color} style={{ flexShrink: 0 }} />
      ) : (
        <Folder size={size} color={color} style={{ flexShrink: 0 }} />
      );
    }
    const palette =
      pack === 'material'
        ? FOLDER_COLORS[lower] || { closed: '#F59E0B', open: '#FBBF24' }
        : { closed: '#F59E0B', open: '#FBBF24' };
    const color = isExpanded ? palette.open : palette.closed;
    return isExpanded ? (
      <FolderOpen size={size} color={color} fill={color} fillOpacity={0.18} style={{ flexShrink: 0 }} />
    ) : (
      <Folder size={size} color={color} fill={color} fillOpacity={0.18} style={{ flexShrink: 0 }} />
    );
  }

  // Extract extension
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx > 0 ? lower.slice(dotIdx + 1) : '';

  // Minimal Mono pack
  if (pack === 'minimal') {
    if (lower.startsWith('.env') || lower.endsWith('.lock') || lower === 'go.sum') {
      return <Lock size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
    }
    if (IMAGE_EXTS.has(ext) || ext === 'svg') {
      return <FileImage size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
    }
    if (ARCHIVE_EXTS.has(ext)) {
      return <FileArchive size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
    }
    if (SHELL_EXTS.has(ext)) {
      return <Terminal size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
    }
    if (DB_EXTS.has(ext) || ext === 'sql') {
      return <Database size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
    }
    if (ext === 'json' || ext === 'jsonc') {
      return <Braces size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
    }
    if (ext === 'txt' || ext === 'log' || ext === 'md') {
      return <FileText size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
    }
    return <FileCode2 size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
  }

  // Special Filenames
  if (lower === '.env' || lower.startsWith('.env.')) {
    return pack === 'material' ? (
      <MicroBadge spec={{ label: 'ENV', bg: '#16A34A', fg: '#FFFFFF' }} size={size} />
    ) : (
      <Lock size={size} color="#22C55E" style={{ flexShrink: 0 }} />
    );
  }
  if (lower === 'dockerfile' || lower.startsWith('docker-compose')) {
    return pack === 'material' ? (
      <MicroBadge spec={{ label: 'DK', bg: '#2496ED', fg: '#FFFFFF' }} size={size} />
    ) : (
      <Package size={size} color="#2496ED" style={{ flexShrink: 0 }} />
    );
  }
  if (lower === 'package.json' || lower === 'composer.json' || lower === 'go.mod' || lower === 'cargo.toml') {
    return <Package size={size} color="#22C55E" style={{ flexShrink: 0 }} />;
  }
  if (lower === 'package-lock.json' || lower === 'yarn.lock' || lower === 'pnpm-lock.yaml' || lower === 'go.sum' || ext === 'lock') {
    return <Lock size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
  }
  if (lower === '.gitignore' || lower === '.gitattributes' || lower === '.htaccess') {
    return <Settings size={size} color="#F97316" style={{ flexShrink: 0 }} />;
  }
  if (lower === 'license' || lower === 'license.md' || lower === 'license.txt') {
    return <Shield size={size} color="#EAB308" style={{ flexShrink: 0 }} />;
  }
  if (lower === 'readme.md' || lower === 'changelog.md') {
    return <BookOpen size={size} color="#38BDF8" style={{ flexShrink: 0 }} />;
  }
  if (lower === 'server.properties' || lower === 'eula.txt' || lower === 'bukkit.yml' || lower === 'spigot.yml' || lower === 'paper.yml') {
    return <Cpu size={size} color="#10B981" style={{ flexShrink: 0 }} />;
  }

  // Media / Archive / Shell / DB
  if (IMAGE_EXTS.has(ext)) {
    return <FileImage size={size} color="#10B981" style={{ flexShrink: 0 }} />;
  }
  if (ARCHIVE_EXTS.has(ext)) {
    return <FileArchive size={size} color="#F59E0B" style={{ flexShrink: 0 }} />;
  }
  if (AUDIO_EXTS.has(ext)) {
    return <FileAudio size={size} color="#A855F7" style={{ flexShrink: 0 }} />;
  }
  if (VIDEO_EXTS.has(ext)) {
    return <FileVideo size={size} color="#F43F5E" style={{ flexShrink: 0 }} />;
  }
  if (SHELL_EXTS.has(ext)) {
    return <Terminal size={size} color="#10B981" style={{ flexShrink: 0 }} />;
  }
  if (DB_EXTS.has(ext)) {
    return <Database size={size} color="#F97316" style={{ flexShrink: 0 }} />;
  }
  if (ext === 'csv' || ext === 'tsv' || ext === 'xlsx') {
    return <FileSpreadsheet size={size} color="#22C55E" style={{ flexShrink: 0 }} />;
  }

  // Material Vivid micro-badges
  if (pack === 'material' && EXT_BADGES[ext]) {
    return <MicroBadge spec={EXT_BADGES[ext]} size={size} />;
  }

  // Classic color-coded Lucide icons
  if (ext === 'json' || ext === 'jsonc') {
    return <FileJson size={size} color="#EAB308" style={{ flexShrink: 0 }} />;
  }
  if (ext === 'html' || ext === 'htm' || ext === 'xml' || ext === 'webmanifest') {
    return <Globe size={size} color="#F97316" style={{ flexShrink: 0 }} />;
  }
  if (ext === 'txt' || ext === 'log') {
    return <FileText size={size} color="#94A3B8" style={{ flexShrink: 0 }} />;
  }
  if (EXT_BADGES[ext]) {
    return <FileCode2 size={size} color={EXT_BADGES[ext].bg} style={{ flexShrink: 0 }} />;
  }

  return <FileText size={size} color="var(--color-text-muted)" style={{ flexShrink: 0 }} />;
};
