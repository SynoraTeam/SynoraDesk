package api

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"pterodesk/internal/security"
)

// File size thresholds for editor vs preview vs external streaming
const (
	ThresholdStandardMaxBytes    int64 = 1 * 1024 * 1024   // 1 MiB
	ThresholdSafeguardMaxBytes   int64 = 5 * 1024 * 1024   // 5 MiB
	ThresholdLightweightMaxBytes int64 = 20 * 1024 * 1024  // 20 MiB
	ThresholdPreviewMaxBytes     int64 = 100 * 1024 * 1024 // 100 MiB
	DefaultPreviewChunkBytes     int64 = 256 * 1024        // 256 KiB per preview chunk
	MaxPreviewChunkBytes         int64 = 1024 * 1024       // 1 MiB max per chunk
)

// FilePreflight describes file metadata and recommended handling mode before loading content.
type FilePreflight struct {
	Path       string `json:"path"`
	Name       string `json:"name"`
	Size       int64  `json:"size"`
	IsFile     bool   `json:"isFile"`
	MimeType   string `json:"mimeType"`
	Mode       string `json:"mode"` // "standard", "safeguard", "lightweight", "preview", "external_only"
	CanEdit    bool   `json:"canEdit"`
	CanPreview bool   `json:"canPreview"`
}

// FileChunkResult holds a bounded slice of a file for Large File Preview.
type FileChunkResult struct {
	Content   string `json:"content"`
	Offset    int64  `json:"offset"`
	BytesRead int64  `json:"bytesRead"`
	TotalSize int64  `json:"totalSize"`
	HasMore   bool   `json:"hasMore"`
	IsBinary  bool   `json:"isBinary"`
	IsPartial bool   `json:"isPartial"`
}

// ClassifyFileMode determines the safe UI/editor mode for a given file size.
func ClassifyFileMode(size int64) (mode string, canEdit bool, canPreview bool) {
	switch {
	case size <= ThresholdStandardMaxBytes:
		return "standard", true, true
	case size <= ThresholdSafeguardMaxBytes:
		return "safeguard", true, true
	case size <= ThresholdLightweightMaxBytes:
		return "lightweight", true, true
	case size <= ThresholdPreviewMaxBytes:
		return "preview", false, true
	default:
		return "external_only", false, true
	}
}

// IsLikelyBinary checks a sample buffer for NUL bytes or excessive invalid UTF-8 sequences.
func IsLikelyBinary(sample []byte) bool {
	if len(sample) == 0 {
		return false
	}
	if bytes.IndexByte(sample, 0) >= 0 {
		return true
	}
	n := len(sample)
	if n > 8192 {
		n = 8192
	}
	check := sample[:n]
	if utf8.Valid(check) {
		return false
	}
	// Allow up to 3 truncated UTF-8 bytes at chunk boundary
	invalid := 0
	for len(check) > 0 {
		r, size := utf8.DecodeRune(check)
		if r == utf8.RuneError && size == 1 {
			invalid++
		}
		check = check[size:]
	}
	return invalid > 4 && float64(invalid)/float64(n) > 0.05
}

// PreflightFileRead inspects file size & type via directory listing before downloading content.
func (c *ClientAPI) PreflightFileRead(ctx context.Context, identifier, filePath string) (*FilePreflight, error) {
	cleanPath := path.Clean("/" + strings.TrimSpace(filePath))
	dir := path.Dir(cleanPath)
	base := path.Base(cleanPath)

	files, err := c.ListFiles(ctx, identifier, dir)
	if err != nil {
		return nil, err
	}
	for _, f := range files {
		if f.Name == base {
			mode, canEdit, canPreview := ClassifyFileMode(f.Size)
			return &FilePreflight{
				Path:       cleanPath,
				Name:       f.Name,
				Size:       f.Size,
				IsFile:     f.IsFile,
				MimeType:   f.MimeType,
				Mode:       mode,
				CanEdit:    canEdit && f.IsFile,
				CanPreview: canPreview && f.IsFile,
			}, nil
		}
	}
	return nil, fmt.Errorf("file not found: %s", cleanPath)
}

// ReadFileChunk streams a bounded byte range from a server file using Wings download URL + HTTP Range.
func (c *ClientAPI) ReadFileChunk(ctx context.Context, identifier, filePath string, offset, limit int64) (*FileChunkResult, error) {
	if offset < 0 {
		offset = 0
	}
	if limit <= 0 {
		limit = DefaultPreviewChunkBytes
	}
	if limit > MaxPreviewChunkBytes {
		limit = MaxPreviewChunkBytes
	}

	downloadURL, err := c.GetFileDownloadURL(ctx, identifier, filePath)
	if err != nil {
		return nil, fmt.Errorf("failed to get download URL: %w", err)
	}
	if _, err := security.ValidateHTTPURL(downloadURL, false); err != nil {
		return nil, fmt.Errorf("unsafe download URL: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, downloadURL, nil)
	if err != nil {
		return nil, err
	}
	endByte := offset + limit - 1
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", offset, endByte))

	dlClient := &http.Client{
		Transport: &http.Transport{
			ResponseHeaderTimeout: 30 * time.Second,
		},
		CheckRedirect: func(r *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return fmt.Errorf("too many redirects")
			}
			_, vErr := security.ValidateHTTPURL(r.URL.String(), false)
			return vErr
		},
	}

	resp, err := dlClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("chunk request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("chunk download returned HTTP %d", resp.StatusCode)
	}

	var totalSize int64 = -1
	if cr := resp.Header.Get("Content-Range"); cr != "" {
		// Format: bytes start-end/total
		if slash := strings.LastIndex(cr, "/"); slash >= 0 {
			if parsed, pErr := strconv.ParseInt(strings.TrimSpace(cr[slash+1:]), 10, 64); pErr == nil {
				totalSize = parsed
			}
		}
	} else if resp.ContentLength > 0 {
		totalSize = resp.ContentLength
	}

	// If server ignored Range and returned 200 OK, discard up to offset (capped at PreviewMaxBytes)
	if resp.StatusCode == http.StatusOK && offset > 0 {
		if offset > ThresholdPreviewMaxBytes {
			return nil, fmt.Errorf("server does not support HTTP Range requests for offset > 100 MiB")
		}
		if _, err := io.CopyN(io.Discard, resp.Body, offset); err != nil && err != io.EOF {
			return nil, fmt.Errorf("failed to seek chunk: %w", err)
		}
	}

	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, fmt.Errorf("failed to read chunk: %w", err)
	}

	hasMore := int64(len(data)) > limit
	if hasMore {
		data = data[:limit]
	}
	if totalSize > 0 && offset+int64(len(data)) < totalSize {
		hasMore = true
	}

	isBinary := IsLikelyBinary(data)
	content := ""
	if !isBinary {
		content = string(data)
	}

	return &FileChunkResult{
		Content:   content,
		Offset:    offset,
		BytesRead: int64(len(data)),
		TotalSize: totalSize,
		HasMore:   hasMore,
		IsBinary:  isBinary,
		IsPartial: offset > 0 || hasMore,
	}, nil
}

// progressReader wraps an io.Reader to report streaming upload progress.
type progressReader struct {
	r          io.Reader
	total      int64
	sent       int64
	lastReport time.Time
	onProgress func(sent, total int64)
}

func (pr *progressReader) Read(p []byte) (int, error) {
	n, err := pr.r.Read(p)
	if n > 0 {
		pr.sent += int64(n)
		if pr.onProgress != nil && (time.Since(pr.lastReport) >= 100*time.Millisecond || err == io.EOF) {
			pr.lastReport = time.Now()
			pr.onProgress(pr.sent, pr.total)
		}
	}
	return n, err
}

// UploadFileFromReader streams a file upload via io.Pipe without buffering the entire payload in memory.
func (c *ClientAPI) UploadFileFromReader(
	ctx context.Context,
	identifier, directory, filename string,
	src io.Reader,
	size int64,
	onProgress func(sent, total int64),
) error {
	uploadURL, err := c.GetFileUploadURL(ctx, identifier)
	if err != nil {
		return fmt.Errorf("failed to get upload URL: %w", err)
	}

	parsedUpload, err := security.ValidateHTTPURL(uploadURL, false)
	if err != nil {
		return fmt.Errorf("unsafe upload URL: %w", err)
	}

	targetURL := parsedUpload.String()
	if directory != "" && directory != "/" {
		q := parsedUpload.Query()
		q.Set("directory", directory)
		parsedUpload.RawQuery = q.Encode()
		targetURL = parsedUpload.String()
	}

	pr, pw := io.Pipe()
	writer := multipart.NewWriter(pw)
	contentType := writer.FormDataContentType()

	go func() {
		part, pErr := writer.CreateFormFile("files", filename)
		if pErr != nil {
			_ = pw.CloseWithError(fmt.Errorf("failed to create multipart form: %w", pErr))
			return
		}
		reader := src
		if onProgress != nil {
			reader = &progressReader{r: src, total: size, onProgress: onProgress}
		}
		if _, cErr := io.Copy(part, reader); cErr != nil {
			_ = pw.CloseWithError(fmt.Errorf("failed to stream upload payload: %w", cErr))
			return
		}
		if wErr := writer.Close(); wErr != nil {
			_ = pw.CloseWithError(fmt.Errorf("failed to close multipart writer: %w", wErr))
			return
		}
		_ = pw.Close()
	}()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, targetURL, pr)
	if err != nil {
		_ = pr.CloseWithError(err)
		return fmt.Errorf("failed to create upload request: %w", err)
	}
	req.Header.Set("Content-Type", contentType)

	httpClient := &http.Client{
		Transport: &http.Transport{
			ResponseHeaderTimeout: 30 * time.Second,
		},
		CheckRedirect: func(r *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return fmt.Errorf("too many redirects")
			}
			if len(via) > 0 && strings.EqualFold(via[0].URL.Scheme, "https") && !strings.EqualFold(r.URL.Scheme, "https") {
				return fmt.Errorf("refusing HTTPS downgrade redirect")
			}
			_, vErr := security.ValidateHTTPURL(r.URL.String(), false)
			return vErr
		},
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("file upload request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
		return fmt.Errorf("upload returned status %d: %s", resp.StatusCode, string(respBody))
	}

	return nil
}
