package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"pterodesk/internal/logger"
)

// GitHubReleaseAsset holds asset download info
type GitHubReleaseAsset struct {
	Name          string `json:"name"`
	Size          int64  `json:"size"`
	DownloadURL   string `json:"downloadUrl"`
	DownloadCount int    `json:"downloadCount"`
}

// GitHubReleaseInfo holds release details for auto-updater
type GitHubReleaseInfo struct {
	TagName        string               `json:"tagName"`
	Name           string               `json:"name"`
	Body           string               `json:"body"`
	Prerelease     bool                 `json:"prerelease"`
	PublishedAt    string               `json:"publishedAt"`
	HTMLURL        string               `json:"htmlUrl"`
	HasUpdate      bool                 `json:"hasUpdate"`
	CurrentVersion string               `json:"currentVersion"`
	Assets         []GitHubReleaseAsset `json:"assets"`
}

// UpdateProgressPayload is emitted to the frontend while downloading/installing an update
type UpdateProgressPayload struct {
	Stage      string `json:"stage"` // "downloading", "verifying", "installing", "error"
	AssetName  string `json:"assetName"`
	Downloaded int64  `json:"downloaded"`
	Total      int64  `json:"total"`
	Percent    int    `json:"percent"`
	Message    string `json:"message,omitempty"`
}

// isTrustedGitHubReleaseURL ensures update downloads only come from official GitHub release hosts over HTTPS
func isTrustedGitHubReleaseURL(rawURL string) bool {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || !strings.EqualFold(u.Scheme, "https") {
		return false
	}
	host := strings.ToLower(u.Hostname())
	switch host {
	case "github.com",
		"objects.githubusercontent.com",
		"release-assets.githubusercontent.com",
		"github-releases.githubusercontent.com":
		return true
	}
	return strings.HasSuffix(host, ".githubusercontent.com")
}

// compareReleaseVersions compares version tags like "v1.07A" vs "1.06A" or "1.0.7" vs "1.0.6".
// Returns >0 if remote > current, 0 if equal, <0 if remote < current.
func compareReleaseVersions(remote, current string) int {
	clean := func(s string) string {
		s = strings.TrimSpace(strings.ToLower(s))
		s = strings.TrimPrefix(s, "v")
		if idx := strings.IndexByte(s, '-'); idx >= 0 {
			s = s[:idx]
		}
		return s
	}
	r := clean(remote)
	c := clean(current)
	if r == c {
		return 0
	}

	splitParts := func(s string) ([]int, string) {
		var suffix string
		for len(s) > 0 && (s[len(s)-1] < '0' || s[len(s)-1] > '9') {
			suffix = string(s[len(s)-1]) + suffix
			s = s[:len(s)-1]
		}
		rawParts := strings.Split(s, ".")
		nums := make([]int, 0, len(rawParts))
		for _, p := range rawParts {
			n, err := strconv.Atoi(p)
			if err != nil {
				n = 0
			}
			nums = append(nums, n)
		}
		return nums, suffix
	}

	rNums, rSuf := splitParts(r)
	cNums, cSuf := splitParts(c)
	maxLen := len(rNums)
	if len(cNums) > maxLen {
		maxLen = len(cNums)
	}
	for i := 0; i < maxLen; i++ {
		rv, cv := 0, 0
		if i < len(rNums) {
			rv = rNums[i]
		}
		if i < len(cNums) {
			cv = cNums[i]
		}
		if rv != cv {
			if rv > cv {
				return 1
			}
			return -1
		}
	}
	if rSuf != cSuf {
		if rSuf > cSuf {
			return 1
		}
		return -1
	}
	return 0
}

// CheckGitHubUpdates queries GitHub releases with support for stable & pre-release channels
func (a *App) CheckGitHubUpdates(includePrerelease bool) (*GitHubReleaseInfo, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	client := &http.Client{Timeout: 10 * time.Second}
	apiURL := fmt.Sprintf("https://api.github.com/repos/%s/releases", AppGitHubRepo)
	req, err := http.NewRequestWithContext(a.ctx, "GET", apiURL, nil)
	if err != nil {
		return nil, fmt.Errorf("lỗi khởi tạo yêu cầu kiểm tra cập nhật: %w", err)
	}
	req.Header.Set("User-Agent", fmt.Sprintf("%s-Updater/%s", AppName, AppVersion))
	req.Header.Set("Accept", "application/vnd.github.v3+json")

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("không thể kết nối tới máy chủ GitHub: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("không thể lấy thông tin phiên bản từ GitHub (mã trạng thái: %d)", resp.StatusCode)
	}

	type ghAsset struct {
		Name               string `json:"name"`
		Size               int64  `json:"size"`
		BrowserDownloadURL string `json:"browser_download_url"`
		DownloadCount      int    `json:"download_count"`
	}
	type ghRelease struct {
		TagName     string    `json:"tag_name"`
		Name        string    `json:"name"`
		Body        string    `json:"body"`
		Prerelease  bool      `json:"prerelease"`
		PublishedAt string    `json:"published_at"`
		HTMLURL     string    `json:"html_url"`
		Assets      []ghAsset `json:"assets"`
	}

	var releases []ghRelease
	if err := json.NewDecoder(resp.Body).Decode(&releases); err != nil {
		return nil, fmt.Errorf("lỗi giải mã dữ liệu release: %w", err)
	}

	if len(releases) == 0 {
		return nil, fmt.Errorf("không tìm thấy bản phát hành nào trên kho lưu trữ GitHub")
	}

	var target *ghRelease
	if includePrerelease {
		target = &releases[0]
	} else {
		for i := range releases {
			if !releases[i].Prerelease {
				target = &releases[i]
				break
			}
		}
	}

	if target == nil {
		return nil, fmt.Errorf("không tìm thấy bản phát hành chính thức (stable) nào trên GitHub")
	}

	currentVer := AppVersion
	hasUpdate := compareReleaseVersions(target.TagName, currentVer) > 0

	var assets []GitHubReleaseAsset
	for _, as := range target.Assets {
		assets = append(assets, GitHubReleaseAsset{
			Name:          as.Name,
			Size:          as.Size,
			DownloadURL:   as.BrowserDownloadURL,
			DownloadCount: as.DownloadCount,
		})
	}

	return &GitHubReleaseInfo{
		TagName:        target.TagName,
		Name:           target.Name,
		Body:           target.Body,
		Prerelease:     target.Prerelease,
		PublishedAt:    target.PublishedAt,
		HTMLURL:        target.HTMLURL,
		HasUpdate:      hasUpdate,
		CurrentVersion: currentVer,
		Assets:         assets,
	}, nil
}

// GetSkippedUpdateVersion returns the release tag the user chose to skip
func (a *App) GetSkippedUpdateVersion() string {
	a.waitForStartup()
	if a.db == nil {
		return ""
	}
	val, _ := a.db.GetSetting("skipped_update_version")
	return strings.TrimSpace(val)
}

// SetSkippedUpdateVersion persists a skipped release tag (pass empty string to clear)
func (a *App) SetSkippedUpdateVersion(tag string) error {
	a.waitForStartup()
	if a.db == nil {
		return fmt.Errorf("database not initialized")
	}
	return a.db.SaveSetting("skipped_update_version", strings.TrimSpace(tag))
}

// GetAutoUpdateEnabled returns whether automatic update check on launch is enabled (default true)
func (a *App) GetAutoUpdateEnabled() bool {
	a.waitForStartup()
	if a.db == nil {
		return true
	}
	val, err := a.db.GetSetting("auto_update_enabled")
	if err != nil || strings.TrimSpace(val) == "" {
		return true
	}
	return strings.EqualFold(strings.TrimSpace(val), "true")
}

// SetAutoUpdateEnabled enables or disables automatic update check on launch
func (a *App) SetAutoUpdateEnabled(enabled bool) error {
	a.waitForStartup()
	if a.db == nil {
		return fmt.Errorf("database not initialized")
	}
	if enabled {
		return a.db.SaveSetting("auto_update_enabled", "true")
	}
	return a.db.SaveSetting("auto_update_enabled", "false")
}

// DownloadAndInstallUpdate downloads a GitHub release asset (.msi or .exe) with progress events
// and launches the installer before quitting the running application.
func (a *App) DownloadAndInstallUpdate(downloadURL, assetName string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if !isTrustedGitHubReleaseURL(downloadURL) {
		return fmt.Errorf("đường dẫn tải xuống không thuộc máy chủ GitHub Releases hợp lệ")
	}

	safeName := filepath.Base(strings.TrimSpace(assetName))
	if safeName == "" || safeName == "." || safeName == ".." {
		return fmt.Errorf("tên tệp cập nhật không hợp lệ")
	}
	ext := strings.ToLower(filepath.Ext(safeName))
	if ext != ".msi" && ext != ".exe" {
		return fmt.Errorf("chỉ hỗ trợ cài đặt trực tiếp tệp .msi hoặc .exe")
	}

	emitProgress := func(p UpdateProgressPayload) {
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "updater:progress", p)
		}
	}

	emitProgress(UpdateProgressPayload{
		Stage:     "downloading",
		AssetName: safeName,
		Percent:   0,
		Message:   "Đang kết nối tới GitHub...",
	})

	updateDir := filepath.Join(os.TempDir(), "SynoraDesk-Update")
	if err := os.MkdirAll(updateDir, 0700); err != nil {
		return fmt.Errorf("không thể tạo thư mục tạm để tải bản cập nhật: %w", err)
	}
	targetPath := filepath.Join(updateDir, safeName)
	tmpPath := targetPath + ".part"
	_ = os.Remove(tmpPath)

	ctx, cancel := context.WithTimeout(a.ctx, 15*time.Minute)
	defer cancel()

	client := &http.Client{
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return fmt.Errorf("quá nhiều lần chuyển hướng")
			}
			if !isTrustedGitHubReleaseURL(req.URL.String()) {
				return fmt.Errorf("chặn chuyển hướng tới tên miền không tin cậy: %s", req.URL.Hostname())
			}
			return nil
		},
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, downloadURL, nil)
	if err != nil {
		return fmt.Errorf("lỗi khởi tạo yêu cầu tải xuống: %w", err)
	}
	req.Header.Set("User-Agent", fmt.Sprintf("%s-Updater/%s", AppName, AppVersion))

	resp, err := client.Do(req)
	if err != nil {
		emitProgress(UpdateProgressPayload{Stage: "error", AssetName: safeName, Message: err.Error()})
		return fmt.Errorf("tải bản cập nhật thất bại: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		errMsg := fmt.Sprintf("máy chủ trả về mã lỗi HTTP %d", resp.StatusCode)
		emitProgress(UpdateProgressPayload{Stage: "error", AssetName: safeName, Message: errMsg})
		return fmt.Errorf("%s", errMsg)
	}

	out, err := os.OpenFile(tmpPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600)
	if err != nil {
		return fmt.Errorf("không thể tạo tệp tạm: %w", err)
	}

	total := resp.ContentLength
	var downloaded int64
	buf := make([]byte, 64*1024)
	lastEmit := time.Now()

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, wErr := out.Write(buf[:n]); wErr != nil {
				out.Close()
				_ = os.Remove(tmpPath)
				return fmt.Errorf("lỗi ghi tệp cập nhật: %w", wErr)
			}
			downloaded += int64(n)
			if time.Since(lastEmit) >= 120*time.Millisecond {
				pct := 0
				if total > 0 {
					pct = int((downloaded * 100) / total)
					if pct > 99 {
						pct = 99
					}
				}
				emitProgress(UpdateProgressPayload{
					Stage:      "downloading",
					AssetName:  safeName,
					Downloaded: downloaded,
					Total:      total,
					Percent:    pct,
				})
				lastEmit = time.Now()
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			out.Close()
			_ = os.Remove(tmpPath)
			emitProgress(UpdateProgressPayload{Stage: "error", AssetName: safeName, Message: readErr.Error()})
			return fmt.Errorf("lỗi trong quá trình tải xuống: %w", readErr)
		}
	}

	if err := out.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("lỗi hoàn tất tệp cập nhật: %w", err)
	}

	_ = os.Remove(targetPath)
	if err := os.Rename(tmpPath, targetPath); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("không thể lưu tệp cài đặt: %w", err)
	}

	emitProgress(UpdateProgressPayload{
		Stage:      "installing",
		AssetName:  safeName,
		Downloaded: downloaded,
		Total:      total,
		Percent:    100,
		Message:    "Đang khởi chạy trình cài đặt...",
	})

	logger.Logger.Info().Str("installer", targetPath).Msg("Launching downloaded SynoraDesk update")

	var cmd *exec.Cmd
	if ext == ".msi" {
		cmd = exec.Command("msiexec.exe", "/i", targetPath)
	} else {
		cmd = exec.Command(targetPath)
	}
	if err := cmd.Start(); err != nil {
		emitProgress(UpdateProgressPayload{Stage: "error", AssetName: safeName, Message: err.Error()})
		return fmt.Errorf("không thể khởi chạy trình cài đặt: %w", err)
	}

	// Quit the current instance shortly after launching the installer so files can be updated cleanly
	go func() {
		time.Sleep(600 * time.Millisecond)
		if a.ctx != nil {
			runtime.Quit(a.ctx)
		}
	}()

	return nil
}
