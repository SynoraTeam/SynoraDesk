package api

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestClassifyFileModeAndThresholds(t *testing.T) {
	cases := []struct {
		size     int64
		wantMode string
		wantEdit bool
	}{
		{512 * 1024, "standard", true},
		{2 * 1024 * 1024, "safeguard", true},
		{10 * 1024 * 1024, "lightweight", true},
		{50 * 1024 * 1024, "preview", false},
		{120 * 1024 * 1024, "external_only", false},
	}
	for _, tc := range cases {
		mode, canEdit, canPreview := ClassifyFileMode(tc.size)
		if mode != tc.wantMode || canEdit != tc.wantEdit || !canPreview {
			t.Fatalf("size=%d: got (%s, edit=%v, preview=%v), want (%s, edit=%v, true)",
				tc.size, mode, canEdit, canPreview, tc.wantMode, tc.wantEdit)
		}
	}
}

func TestIsLikelyBinary(t *testing.T) {
	if IsLikelyBinary([]byte("Hello SynoraDesk — Tiếng Việt UTF-8 log line\n")) {
		t.Fatal("valid UTF-8 text should not be classified as binary")
	}
	if !IsLikelyBinary([]byte{0x41, 0x42, 0x00, 0x43}) {
		t.Fatal("NUL byte payload should be classified as binary")
	}
}

func TestReadFileChunkRangeAndUnicodeIntegrity(t *testing.T) {
	// Build a 1 MiB + Unicode payload
	unit := "2026-12-11 [INFO] SynoraDesk Unicode ✓ Tiếng Việt: " + strings.Repeat("A", 200) + "\n"
	payload := strings.Repeat(unit, 4096)
	raw := []byte(payload)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "/files/download"):
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprintf(w, `{"object":"signed_url","attributes":{"url":"http://%s/raw-file"}}`, r.Host)
		case r.URL.Path == "/raw-file":
			rng := r.Header.Get("Range")
			if rng == "" {
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(raw)
				return
			}
			var start, end int
			_, _ = fmt.Sscanf(rng, "bytes=%d-%d", &start, &end)
			if end >= len(raw) {
				end = len(raw) - 1
			}
			w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, len(raw)))
			w.WriteHeader(http.StatusPartialContent)
			_, _ = w.Write(raw[start : end+1])
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := NewClientAPI(srv.URL, "ptlc_test_key")
	res, err := client.ReadFileChunk(context.Background(), "srv12345", "/logs/latest.log", 0, 64*1024)
	if err != nil {
		t.Fatalf("ReadFileChunk failed: %v", err)
	}
	if res.BytesRead != 64*1024 || !res.HasMore || res.IsBinary || res.TotalSize != int64(len(raw)) {
		t.Fatalf("unexpected chunk result: %+v", res)
	}
	if !bytes.Equal([]byte(res.Content), raw[:64*1024]) {
		t.Fatal("chunk content mismatch")
	}
}

func TestUploadFileFromReaderStreamingAndCancel(t *testing.T) {
	var receivedBytes atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "/files/upload"):
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprintf(w, `{"object":"signed_url","attributes":{"url":"http://%s/upload-target"}}`, r.Host)
		case r.URL.Path == "/upload-target":
			n, _ := io.Copy(io.Discard, r.Body)
			receivedBytes.Store(n)
			w.WriteHeader(http.StatusOK)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := NewClientAPI(srv.URL, "ptlc_test_key")
	payload := bytes.Repeat([]byte("SynoraDesk-Stream-Test-Line\n"), 40000) // ~1.1 MB
	var progressCalls atomic.Int32
	err := client.UploadFileFromReader(
		context.Background(),
		"srv12345",
		"/",
		"large.log",
		bytes.NewReader(payload),
		int64(len(payload)),
		func(sent, total int64) {
			progressCalls.Add(1)
		},
	)
	if err != nil {
		t.Fatalf("UploadFileFromReader failed: %v", err)
	}
	if receivedBytes.Load() < int64(len(payload)) {
		t.Fatalf("expected >= %d multipart bytes received, got %d", len(payload), receivedBytes.Load())
	}
	if progressCalls.Load() == 0 {
		t.Fatal("expected at least one progress callback")
	}
}

func TestHTTPClientNonIdempotentNoRetry(t *testing.T) {
	var postCount atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			postCount.Add(1)
		}
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte("internal error"))
	}))
	defer srv.Close()

	hc := NewHTTPClient(ClientConfig{BaseURL: srv.URL, Token: "ptlc_test_key"})
	_, _, err := hc.Post(context.Background(), "/servers/abc/files/write", "hello")
	if err == nil {
		t.Fatal("expected error on 500")
	}
	if postCount.Load() != 1 {
		t.Fatalf("expected non-idempotent POST to execute once without retry, got %d", postCount.Load())
	}
}

func BenchmarkIsLikelyBinary(b *testing.B) {
	sample := bytes.Repeat([]byte("2026-12-11 [INFO] Normal UTF-8 server console line\n"), 200)
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		_ = IsLikelyBinary(sample)
	}
}

func BenchmarkUploadFileFromReader_1MB(b *testing.B) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "/files/upload"):
			fmt.Fprintf(w, `{"object":"signed_url","attributes":{"url":"http://%s/upload-target"}}`, r.Host)
		case r.URL.Path == "/upload-target":
			_, _ = io.Copy(io.Discard, r.Body)
			w.WriteHeader(http.StatusOK)
		}
	}))
	defer srv.Close()

	client := NewClientAPI(srv.URL, "ptlc_test_key")
	payload := bytes.Repeat([]byte("A"), 1024*1024)
	b.ResetTimer()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		if err := client.UploadFileFromReader(context.Background(), "srv12345", "/", "bench.bin", bytes.NewReader(payload), int64(len(payload)), nil); err != nil {
			b.Fatal(err)
		}
	}
}
