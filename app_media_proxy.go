package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"io"
	"mime"
	"net/http"
	"path/filepath"
	"strings"
	"time"
)

func generateMediaProxyToken() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return ""
	}
	return hex.EncodeToString(b)
}

// GetMediaProxyToken returns the per-process secret token required to access /_synora_media.
func (a *App) GetMediaProxyToken() (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	if a.mediaProxyToken == "" {
		a.mediaProxyToken = generateMediaProxyToken()
	}
	return a.mediaProxyToken, nil
}

// detectMediaContentType returns a reliable MIME type for common previewable extensions.
func detectMediaContentType(filePath string, upstreamType string) string {
	ext := strings.ToLower(filepath.Ext(filePath))
	switch ext {
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	case ".webp":
		return "image/webp"
	case ".bmp":
		return "image/bmp"
	case ".ico":
		return "image/x-icon"
	case ".avif":
		return "image/avif"
	case ".svg":
		return "image/svg+xml"
	case ".mp4", ".m4v":
		return "video/mp4"
	case ".webm":
		return "video/webm"
	case ".mov":
		return "video/quicktime"
	case ".mkv":
		return "video/x-matroska"
	case ".mp3":
		return "audio/mpeg"
	case ".wav":
		return "audio/wav"
	case ".ogg":
		return "audio/ogg"
	case ".flac":
		return "audio/flac"
	case ".m4a":
		return "audio/mp4"
	case ".aac":
		return "audio/aac"
	case ".pdf":
		return "application/pdf"
	}
	if ext != "" {
		if m := mime.TypeByExtension(ext); m != "" {
			return m
		}
	}
	if upstreamType != "" && upstreamType != "application/octet-stream" {
		return upstreamType
	}
	return "application/octet-stream"
}

// mediaProxyHandler serves /_synora_media requests by streaming Pterodactyl Wings files
// with HTTP Range support (for smooth video/audio seeking) while enforcing session lock & token auth.
func (a *App) mediaProxyHandler() http.Handler {
	httpClient := &http.Client{
		Timeout: 0, // Streaming responses are bounded by request context cancellation
	}
	return a.newMediaProxyHandler(httpClient, func(ctx context.Context, serverID, filePath string) (string, error) {
		client, err := a.requireClientAPI()
		if err != nil {
			return "", err
		}
		return client.GetFileDownloadURL(ctx, serverID, filePath)
	})
}

func (a *App) newMediaProxyHandler(
	httpClient *http.Client,
	resolveURL func(ctx context.Context, serverID, filePath string) (string, error),
) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/_synora_media" {
			http.NotFound(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if err := a.checkSessionLock(); err != nil {
			http.Error(w, "app is locked", http.StatusUnauthorized)
			return
		}
		token := r.URL.Query().Get("token")
		if a.mediaProxyToken == "" || len(token) != len(a.mediaProxyToken) ||
			subtle.ConstantTimeCompare([]byte(token), []byte(a.mediaProxyToken)) != 1 {
			http.Error(w, "unauthorized media token", http.StatusForbidden)
			return
		}

		serverID := strings.TrimSpace(r.URL.Query().Get("server"))
		filePath := strings.TrimSpace(r.URL.Query().Get("file"))
		if serverID == "" || filePath == "" {
			http.Error(w, "missing server or file parameter", http.StatusBadRequest)
			return
		}

		urlCtx, cancelURL := context.WithTimeout(r.Context(), 15*time.Second)
		downloadURL, err := resolveURL(urlCtx, serverID, filePath)
		cancelURL()
		if err != nil || downloadURL == "" {
			http.Error(w, "failed to resolve media download URL", http.StatusBadGateway)
			return
		}

		upReq, err := http.NewRequestWithContext(r.Context(), r.Method, downloadURL, nil)
		if err != nil {
			http.Error(w, "invalid upstream request", http.StatusBadGateway)
			return
		}
		if rng := r.Header.Get("Range"); rng != "" {
			upReq.Header.Set("Range", rng)
		}

		resp, err := httpClient.Do(upReq)
		if err != nil {
			http.Error(w, "failed to stream media from node", http.StatusBadGateway)
			return
		}
		defer resp.Body.Close()

		contentType := detectMediaContentType(filePath, resp.Header.Get("Content-Type"))
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=60")
		if ar := resp.Header.Get("Accept-Ranges"); ar != "" {
			w.Header().Set("Accept-Ranges", ar)
		} else {
			w.Header().Set("Accept-Ranges", "bytes")
		}
		if cr := resp.Header.Get("Content-Range"); cr != "" {
			w.Header().Set("Content-Range", cr)
		}
		if cl := resp.Header.Get("Content-Length"); cl != "" {
			w.Header().Set("Content-Length", cl)
		}

		w.WriteHeader(resp.StatusCode)
		if r.Method != http.MethodHead {
			_, _ = io.Copy(w, resp.Body)
		}
	})
}
