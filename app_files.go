package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"pterodesk/internal/api"
	"pterodesk/internal/resource"
	"pterodesk/internal/security"
)

// --- File Manager Bindings ---

// ListFiles lists files in a directory on a server
func (a *App) ListFiles(identifier, directory string) ([]api.FileObject, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListFiles(a.ctx, identifier, directory)
}

// GetFileContents gets file contents
func (a *App) GetFileContents(identifier, filePath string) (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	client, err := a.panelManager.GetClientAPI()
	if err != nil {
		return "", err
	}
	return client.GetFileContents(a.ctx, identifier, filePath)
}

// WriteFile writes content to a file
func (a *App) WriteFile(identifier, filePath, content string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.WriteFile(a.ctx, identifier, filePath, content)
}

// CreateFile creates a new folder/file
func (a *App) CreateFile(identifier, root, name string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.CreateFile(a.ctx, identifier, root, name)
}

// DeleteFiles deletes files/folders
func (a *App) DeleteFiles(identifier, root string, files []string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.DeleteFiles(a.ctx, identifier, root, files)
}

// RenameFile renames or moves a file
func (a *App) RenameFile(identifier, root, from, to string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.RenameFile(a.ctx, identifier, root, []map[string]string{
		{"from": from, "to": to},
	})
}

// GetFileDownloadURL retrieves a presigned URL to download a file
func (a *App) GetFileDownloadURL(identifier, filePath string) (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	client, err := a.panelManager.GetClientAPI()
	if err != nil {
		return "", err
	}
	return client.GetFileDownloadURL(a.ctx, identifier, filePath)
}

// ChmodFile modifies file permissions via REST API
func (a *App) ChmodFile(identifier, root, file, mode string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.ChmodFiles(a.ctx, identifier, root, []api.ChmodFileEntry{
		{File: file, Mode: mode},
	})
}

// CompressFiles archives files/directories to a tar.gz archive
func (a *App) CompressFiles(identifier, root string, files []string) (*api.FileObject, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.CompressFiles(a.ctx, identifier, root, files)
}

// DecompressFile extracts an archive
func (a *App) DecompressFile(identifier, root, file string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.DecompressFile(a.ctx, identifier, root, file)
}

// CopyFile duplicates a file
func (a *App) CopyFile(identifier, location string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.CopyFile(a.ctx, identifier, location)
}

// PullRemoteFile pulls a remote file from an HTTP/HTTPS URL directly onto the server
func (a *App) PullRemoteFile(identifier, directory, url, filename string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.PullFile(a.ctx, identifier, directory, url, filename, false, false)
}

// UploadServerFileDirect uploads file content directly using Wings presigned upload URL (capped at 25 MiB for base64 IPC).
func (a *App) UploadServerFileDirect(identifier, directory, filename, base64Content string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if len(base64Content) > 36*1024*1024 {
		return fmt.Errorf("file exceeds 25 MiB IPC limit; use streaming upload")
	}
	client, err := a.panelManager.GetClientAPI()
	if err != nil {
		return err
	}
	data, err := base64.StdEncoding.DecodeString(base64Content)
	if err != nil {
		return fmt.Errorf("failed to decode base64 file data: %w", err)
	}
	return client.UploadFileDirect(a.ctx, identifier, directory, filename, data)
}

// PreflightServerFile checks file size and determines safe edit vs preview mode before loading.
func (a *App) PreflightServerFile(identifier, filePath string) (*api.FilePreflight, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 15*time.Second)
	defer cancel()
	return client.PreflightFileRead(ctx, identifier, filePath)
}

// ReadServerFileChunk streams a bounded byte chunk from a server file for Large File Preview.
func (a *App) ReadServerFileChunk(transferID, identifier, filePath string, offset, limit int64) (*api.FileChunkResult, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	ctx, cleanup := a.registerTransferContext(transferID)
	defer cleanup()
	return client.ReadFileChunk(ctx, identifier, filePath, offset, limit)
}

// UploadServerFileFromPath streams a local file to Wings via io.Pipe with progress events and cancellation.
func (a *App) UploadServerFileFromPath(transferID, identifier, directory, localPath string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	info, err := os.Stat(localPath)
	if err != nil {
		return err
	}
	if info.IsDir() {
		return fmt.Errorf("cannot upload a directory")
	}
	f, err := os.Open(localPath)
	if err != nil {
		return err
	}
	defer f.Close()

	ctx, cleanup := a.registerTransferContext(transferID)
	defer cleanup()

	return client.UploadFileFromReader(ctx, identifier, directory, filepath.Base(localPath), f, info.Size(), func(sent, total int64) {
		if a.ctx != nil && transferID != "" {
			runtime.EventsEmit(a.ctx, "file:transfer-progress", map[string]interface{}{
				"transferId": transferID,
				"sent":       sent,
				"total":      total,
			})
		}
	})
}

// CancelFileTransfer cancels an in-flight upload, download, or chunk read by transferID.
func (a *App) CancelFileTransfer(transferID string) bool {
	if transferID == "" {
		return false
	}
	if val, ok := a.activeTransfers.Load(transferID); ok {
		if cancel, ok := val.(context.CancelFunc); ok {
			cancel()
			return true
		}
	}
	return false
}

func (a *App) registerTransferContext(transferID string) (context.Context, func()) {
	base := a.ctx
	if base == nil {
		base = context.Background()
	}
	rm := a.ensureResourceManager()
	rm.IncTransfers()
	ctx, cancel := context.WithCancel(base)
	if transferID != "" {
		a.activeTransfers.Store(transferID, cancel)
	}
	return ctx, func() {
		if transferID != "" {
			a.activeTransfers.Delete(transferID)
		}
		rm.DecTransfers()
		cancel()
	}
}

// GetResourceDiagnostics returns real-time OS process memory, Go heap, CPU, goroutine, WS, and transfer metrics.
func (a *App) GetResourceDiagnostics() (*resource.DiagnosticsSnapshot, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	a.wsMu.Lock()
	wsCount := len(a.wsConns)
	if wsCount == 0 && a.activeConsoleWS != nil {
		wsCount = 1
	}
	a.wsMu.Unlock()

	snap := a.ensureResourceManager().Snapshot(wsCount)
	return &snap, nil
}

func safeDownloadToFile(ctx context.Context, downloadURL, targetPath string, allowOverwrite bool) error {
	if _, err := security.ValidateHTTPURL(downloadURL, false); err != nil {
		return fmt.Errorf("unsafe download URL: %w", err)
	}
	if info, err := os.Lstat(targetPath); err == nil {
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("refusing to write to symlink destination")
		}
		if !allowOverwrite {
			return fmt.Errorf("download destination already exists")
		}
	} else if !os.IsNotExist(err) {
		return err
	}

	dlClient := &http.Client{
		Transport: &http.Transport{
			ResponseHeaderTimeout: 30 * time.Second,
		},
		CheckRedirect: func(r *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return fmt.Errorf("too many redirects")
			}
			if len(via) > 0 && strings.EqualFold(via[0].URL.Scheme, "https") && !strings.EqualFold(r.URL.Scheme, "https") {
				return fmt.Errorf("refusing HTTPS downgrade redirect")
			}
			_, err := security.ValidateHTTPURL(r.URL.String(), false)
			return err
		},
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, downloadURL, nil)
	if err != nil {
		return fmt.Errorf("failed to create download request: %w", err)
	}
	resp, err := dlClient.Do(req)
	if err != nil {
		return fmt.Errorf("failed to download file: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return fmt.Errorf("download returned HTTP status %d", resp.StatusCode)
	}

	partPath := targetPath + ".part"
	outFile, err := os.OpenFile(partPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0600)
	if err != nil {
		return fmt.Errorf("failed to create local file: %w", err)
	}
	success := false
	defer func() {
		_ = outFile.Close()
		if !success {
			_ = os.Remove(partPath)
		}
	}()

	if _, err := io.Copy(outFile, resp.Body); err != nil {
		return fmt.Errorf("failed to save file: %w", err)
	}
	if err := outFile.Close(); err != nil {
		return fmt.Errorf("failed to flush downloaded file: %w", err)
	}
	if err := os.Rename(partPath, targetPath); err != nil {
		return fmt.Errorf("failed to finalize downloaded file: %w", err)
	}
	success = true
	return nil
}

// DownloadServerFileTo downloads a server file to user's specified path (default to Desktop or Downloads)
func (a *App) DownloadServerFileTo(identifier, filePath, destinationDir string) (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	if destinationDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		destinationDir = filepath.Join(home, "Downloads")
	}
	if !isAllowedDownloadDir(destinationDir) {
		return "", fmt.Errorf("access denied: unauthorized destination directory")
	}
	fileName := filepath.Base(filePath)
	if fileName == "." || fileName == ".." || fileName == "" || strings.ContainsAny(fileName, "\\/:*?\"<>|\x00\r\n") || strings.IndexFunc(fileName, func(r rune) bool { return r < 32 }) >= 0 {
		return "", fmt.Errorf("invalid download filename")
	}
	targetFilePath := filepath.Join(destinationDir, fileName)
	client, err := a.panelManager.GetClientAPI()
	if err != nil {
		return "", err
	}
	downloadURL, err := client.GetFileDownloadURL(a.ctx, identifier, filePath)
	if err != nil {
		return "", err
	}

	if err := safeDownloadToFile(a.ctx, downloadURL, targetFilePath, false); err != nil {
		return "", err
	}

	a.logActivity("", "", identifier, "file:download_local", "success", fmt.Sprintf("Downloaded %s to %s", filePath, targetFilePath))
	return targetFilePath, nil
}

func isAllowedDownloadDir(dir string) bool {
	home, err := os.UserHomeDir()
	if err != nil || !filepath.IsAbs(dir) {
		return false
	}
	dir = filepath.Clean(dir)
	for _, name := range []string{"Downloads", "Desktop"} {
		if strings.EqualFold(dir, filepath.Join(home, name)) {
			info, err := os.Lstat(dir)
			return err == nil && info.IsDir() && info.Mode()&os.ModeSymlink == 0
		}
	}
	return false
}

// DownloadServerFileWithDialog opens a native Windows Save File dialog and downloads the server file to chosen path
func (a *App) DownloadServerFileWithDialog(identifier, filePath, defaultFileName string) (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	if defaultFileName == "" {
		defaultFileName = filepath.Base(filePath)
	} else {
		defaultFileName = filepath.Base(defaultFileName)
	}
	targetPath, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename: defaultFileName,
		Title:           "Save Server File",
	})
	if err != nil {
		return "", err
	}
	if targetPath == "" {
		return "", nil // user cancelled
	}

	client, err := a.panelManager.GetClientAPI()
	if err != nil {
		return "", err
	}
	downloadURL, err := client.GetFileDownloadURL(a.ctx, identifier, filePath)
	if err != nil {
		return "", err
	}

	if err := safeDownloadToFile(a.ctx, downloadURL, targetPath, true); err != nil {
		return "", err
	}

	a.logActivity("", "", identifier, "file:download_dialog", "success", fmt.Sprintf("Downloaded %s to %s", filePath, targetPath))
	return targetPath, nil
}
