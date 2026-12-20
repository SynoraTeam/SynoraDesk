let cachedProxyToken: string | null = null;
let inflightTokenPromise: Promise<string> | null = null;

/**
 * Fetches and caches the per-process secret token for /_synora_media.
 */
export async function getMediaProxyToken(): Promise<string> {
  if (cachedProxyToken) return cachedProxyToken;
  if (inflightTokenPromise) return inflightTokenPromise;

  inflightTokenPromise = (async () => {
    try {
      const app = (window as any).go?.main?.App;
      if (!app?.GetMediaProxyToken) {
        return '';
      }
      const token: string = await app.GetMediaProxyToken();
      if (token) {
        cachedProxyToken = token;
      }
      return token || '';
    } catch {
      return '';
    } finally {
      inflightTokenPromise = null;
    }
  })();

  return inflightTokenPromise;
}

export function clearCachedMediaProxyToken(): void {
  cachedProxyToken = null;
}

/**
 * Builds a Range-capable, session-authenticated local proxy URL served by Wails AssetServer.
 * Falls back to Pterodactyl presigned download URL if the local media proxy token is unavailable.
 */
export async function resolveMediaPreviewUrl(serverId: string, filePath: string): Promise<string> {
  const token = await getMediaProxyToken();
  if (token) {
    const params = new URLSearchParams({
      server: serverId,
      file: filePath,
      token,
    });
    return `/_synora_media?${params.toString()}`;
  }
  // Fallback: direct Wings presigned download URL
  const app = (window as any).go?.main?.App;
  if (app?.GetFileDownloadURL) {
    return (await app.GetFileDownloadURL(serverId, filePath)) || '';
  }
  return '';
}

export function formatFileSizeShort(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
