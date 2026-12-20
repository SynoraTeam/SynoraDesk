package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestMediaProxyHandler_AuthAndRangeStreaming(t *testing.T) {
	payload := []byte("0123456789abcdef")
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Simulate Wings returning attachment disposition & range response
		w.Header().Set("Content-Disposition", `attachment; filename="clip.mp4"`)
		w.Header().Set("Accept-Ranges", "bytes")
		if r.Header.Get("Range") == "bytes=0-3" {
			w.Header().Set("Content-Range", "bytes 0-3/16")
			w.Header().Set("Content-Length", "4")
			w.WriteHeader(http.StatusPartialContent)
			_, _ = w.Write(payload[:4])
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(payload)
	}))
	defer upstream.Close()

	app := NewApp()
	handler := app.newMediaProxyHandler(upstream.Client(), func(_ context.Context, _, _ string) (string, error) {
		return upstream.URL, nil
	})

	// 1. Missing/invalid token -> 403
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/_synora_media?server=abc&file=clip.mp4&token=wrong", nil)
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for invalid token, got %d", rec.Code)
	}

	// 2. Locked session -> 401
	app.lockConfigEnabled = true
	app.sessionLocked = true
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/_synora_media?server=abc&file=clip.mp4&token="+app.mediaProxyToken, nil)
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when app is locked, got %d", rec.Code)
	}

	// 3. Valid token & unlocked + Range header -> 206 Partial Content, video/mp4, no Content-Disposition
	app.sessionLocked = false
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/_synora_media?server=abc&file=clip.mp4&token="+app.mediaProxyToken, nil)
	req.Header.Set("Range", "bytes=0-3")
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusPartialContent {
		t.Fatalf("expected 206 Partial Content, got %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "video/mp4" {
		t.Fatalf("expected Content-Type video/mp4, got %q", ct)
	}
	if cd := rec.Header().Get("Content-Disposition"); cd != "" {
		t.Fatalf("expected Content-Disposition to be stripped, got %q", cd)
	}
	if rec.Body.String() != "0123" {
		t.Fatalf("expected body %q, got %q", "0123", rec.Body.String())
	}
}
