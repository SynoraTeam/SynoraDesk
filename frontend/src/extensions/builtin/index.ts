import { useExtensionStore } from '../registry';
import { imageViewerExtension } from './ImageViewerExtension';
import { videoPlayerExtension } from './VideoPlayerExtension';
import { audioPlayerExtension } from './AudioPlayerExtension';
import { svgPreviewExtension } from './SvgPreviewExtension';
import { markdownPreviewExtension } from './MarkdownPreviewExtension';
import { pdfCsvPreviewExtension } from './PdfCsvPreviewExtension';

let initialized = false;

export const BUILTIN_EXTENSIONS = [
  imageViewerExtension,
  videoPlayerExtension,
  audioPlayerExtension,
  svgPreviewExtension,
  markdownPreviewExtension,
  pdfCsvPreviewExtension,
];

export function initBuiltinExtensions(): void {
  if (initialized) return;
  initialized = true;
  useExtensionStore.getState().registerExtensions(BUILTIN_EXTENSIONS);
}
