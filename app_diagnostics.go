package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strconv"
	"strings"
	"time"

	"pterodesk/internal/database"
	"pterodesk/internal/logger"
	"pterodesk/internal/panel"
	"pterodesk/internal/security"
)

// DiagnosticCheck represents a single automated health check item
type DiagnosticCheck struct {
	ID          string `json:"id"`
	Category    string `json:"category"` // "security", "storage", "network", "runtime"
	Title       string `json:"title"`
	Status      string `json:"status"` // "pass", "warn", "fail"
	Summary     string `json:"summary"`
	Detail      string `json:"detail"`
	Remediation string `json:"remediation,omitempty"`
}

// PanelConnectivityDiagnostics holds live network/TLS/API checks for the active panel
type PanelConnectivityDiagnostics struct {
	PanelID          string `json:"panelId"`
	PanelName        string `json:"panelName"`
	PanelURL         string `json:"panelUrl"`
	Scheme           string `json:"scheme"`
	DNSResolvedIPs   string `json:"dnsResolvedIps"`
	DNSLatencyMs     int64  `json:"dnsLatencyMs"`
	DNSError         string `json:"dnsError,omitempty"`
	TLSVersion       string `json:"tlsVersion,omitempty"`
	TLSCipherSuite   string `json:"tlsCipherSuite,omitempty"`
	TLSCertExpiry    string `json:"tlsCertExpiry,omitempty"`
	TLSCertIssuer    string `json:"tlsCertIssuer,omitempty"`
	TLSValid         bool   `json:"tlsValid"`
	TLSError         string `json:"tlsError,omitempty"`
	ClientAPIStatus  string `json:"clientApiStatus"`
	ClientAPILatency int64  `json:"clientApiLatencyMs"`
	ClientAPIError   string `json:"clientApiError,omitempty"`
	AppAPIStatus     string `json:"appApiStatus"`
	AppAPILatency    int64  `json:"appApiLatencyMs"`
	AppAPIError      string `json:"appApiError,omitempty"`
	CheckedAt        string `json:"checkedAt"`
}

// SystemDiagnostics holds diagnostic info for tooling, configuration, and bug reporting
type SystemDiagnostics struct {
	AppVersion          string                    `json:"appVersion"`
	WailsVersion        string                    `json:"wailsVersion"`
	OS                  string                    `json:"os"`
	OSName              string                    `json:"osName"`
	OSDisplayVersion    string                    `json:"osDisplayVersion"`
	OSBuild             string                    `json:"osBuild"`
	WebView2Version     string                    `json:"webView2Version"`
	Arch                string                    `json:"arch"`
	CPUCores            int                       `json:"cpuCores"`
	Hostname            string                    `json:"hostname"`
	GoVersion           string                    `json:"goVersion"`
	UptimeSeconds       int64                     `json:"uptimeSeconds"`
	SQLiteVersion       string                    `json:"sqliteVersion"`
	AppDataDir          string                    `json:"appDataDir"`
	DatabasePath        string                    `json:"databasePath"`
	DatabaseSizeBytes   int64                     `json:"databaseSizeBytes"`
	DatabaseWALBytes    int64                     `json:"databaseWalBytes"`
	DatabaseWALMode     bool                      `json:"databaseWalMode"`
	DatabaseJournalMode string                    `json:"databaseJournalMode"`
	DatabaseIntegrity   string                    `json:"databaseIntegrity"`
	LogFilesCount       int                       `json:"logFilesCount"`
	LogsTotalBytes      int64                     `json:"logsTotalBytes"`
	DiskFreeBytes       uint64                    `json:"diskFreeBytes"`
	PanelsCount         int                       `json:"panelsCount"`
	ActivePanelName     string                    `json:"activePanelName"`
	ActivePanelURL      string                    `json:"activePanelUrl"`
	ActivePanelScheme   string                    `json:"activePanelScheme"`
	ActiveHasClientKey  bool                      `json:"activeHasClientKey"`
	ActiveHasAppKey     bool                      `json:"activeHasAppKey"`
	ConsoleWSConnected  bool                      `json:"consoleWsConnected"`
	ConsoleWSServer     string                    `json:"consoleWsServer"`
	DPAPIActive         bool                      `json:"dpapiActive"`
	DPAPITestPassed     bool                      `json:"dpapiTestPassed"`
	DPAPILatencyMs      float64                   `json:"dpapiLatencyMs"`
	TPMHardwareBacked   bool                      `json:"tpmHardwareBacked"`
	SessionLockEnabled  bool                      `json:"sessionLockEnabled"`
	SessionLockType     string                    `json:"sessionLockType"`
	SecurityLockout     bool                      `json:"securityLockout"`
	AutoWipeEnabled     bool                      `json:"autoWipeEnabled"`
	FailedAttempts      int                       `json:"failedAttempts"`
	AllocatedMemMB      float64                   `json:"allocatedMemMb"`
	TotalAllocMemMB     float64                   `json:"totalAllocMemMb"`
	GCPauseTotalMs      float64                   `json:"gcPauseTotalMs"`
	NumGC               uint32                    `json:"numGc"`
	GoroutinesCount     int                       `json:"goroutinesCount"`
	DetachedCount       int                       `json:"detachedCount"`
	RecentLogErrors     []string                  `json:"recentLogErrors"`
	RecentFailedActions []database.ActivityRecord `json:"recentFailedActions"`
	HealthChecks        []DiagnosticCheck         `json:"healthChecks"`
	Timestamp           string                    `json:"timestamp"`
}

// GetSystemDiagnostics performs a complete system, security, and storage health check
func (a *App) GetSystemDiagnostics() (*SystemDiagnostics, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	var m goruntime.MemStats
	goruntime.ReadMemStats(&m)

	dbPath := filepath.Join(a.appDataDir, "data", "pterodesk.db")
	var dbSize int64
	if fi, err := os.Stat(dbPath); err == nil {
		dbSize = fi.Size()
	}
	var walSize int64
	if fi, err := os.Stat(dbPath + "-wal"); err == nil {
		walSize = fi.Size()
	}

	panelsCount := 0
	activePanelName := "None"
	activePanelURL := ""
	activePanelScheme := ""
	activeHasClientKey := false
	activeHasAppKey := false
	if a.panelManager != nil {
		if active, err := a.panelManager.GetActivePanel(); err == nil && active != nil {
			activePanelName = active.Name
			activePanelURL = active.URL
			activeHasClientKey = active.HasClientKey
			activeHasAppKey = active.HasAppKey
			if parsed, perr := url.Parse(active.URL); perr == nil {
				activePanelScheme = strings.ToLower(parsed.Scheme)
			}
		}
		if panels, err := a.panelManager.GetAllPanels(); err == nil {
			panelsCount = len(panels)
		}
	}

	// In-memory test of Windows DPAPI (+ TPM 2.0 envelope if available)
	start := time.Now()
	testPayload := "synoradesk_diagnostic_dpapi_verify_" + strconv.FormatInt(time.Now().UnixNano(), 10)
	dpapiActive := a.credentials != nil
	dpapiPassed := false
	if a.credentials != nil {
		if enc, err := a.credentials.EncryptString(testPayload); err == nil {
			if dec, err2 := a.credentials.DecryptString(enc); err2 == nil && dec == testPayload {
				dpapiPassed = true
			}
		}
	}
	dpapiLatency := float64(time.Since(start).Microseconds()) / 1000.0
	tpmBacked := security.IsTPMHardwareBacked()

	lockoutActive := false
	autoWipeEnabled := false
	failedAttempts := 0
	if a.lockoutManager != nil {
		status := a.lockoutManager.GetStatus()
		lockoutActive = status.IsLockedOut
		autoWipeEnabled = status.EnableAutoWipe
		failedAttempts = status.FailedAttempts
	}

	a.sessionMu.RLock()
	lockEnabled := a.lockConfigEnabled
	lockType := a.lockConfigType
	a.sessionMu.RUnlock()
	if !lockEnabled || lockType == "" {
		lockType = "none"
	}

	a.wsMu.Lock()
	wsConnected := a.activeConsoleWS != nil
	wsServer := a.activeConsoleServer
	a.wsMu.Unlock()

	a.detachedMu.Lock()
	detachedCount := a.detachedCount
	a.detachedMu.Unlock()

	osName, osDisplayVer, osBuild := getWindowsBuildDetails()
	wv2Ver := getWebView2Version()
	hostName, _ := os.Hostname()

	sqliteVer := "3.x"
	dbIntegrity := "unknown"
	dbJournalMode := "unknown"
	var recentFailed []database.ActivityRecord
	if a.db != nil {
		if ver, err := a.db.GetSQLiteVersion(); err == nil && ver != "" {
			sqliteVer = ver
		}
		dbIntegrity, dbJournalMode = a.db.CheckIntegrity()
		if failed, err := a.db.GetRecentFailedActivities(10); err == nil {
			recentFailed = failed
		}
	}

	logCount, logsBytes := logger.GetLogStats(a.appDataDir)
	recentLogs := logger.ReadRecentErrors(a.appDataDir, 20)
	diskFree := getDiskFreeBytes(a.appDataDir)

	var uptimeSec int64
	if !a.appStartTime.IsZero() {
		uptimeSec = int64(time.Since(a.appStartTime).Seconds())
	}

	// Automated Health Checks
	checks := make([]DiagnosticCheck, 0, 6)
	if dpapiPassed && tpmBacked {
		checks = append(checks, DiagnosticCheck{
			ID:       "crypto_tpm_dpapi",
			Category: "security",
			Title:    "Mã hóa phần cứng TPM 2.0 + Windows DPAPI",
			Status:   "pass",
			Summary:  fmt.Sprintf("Hoạt động tốt (%.2f ms)", dpapiLatency),
			Detail:   "API keys và dữ liệu nhạy cảm được mã hóa 2 lớp: Windows DPAPI (Current User) + AES-256-GCM bọc khóa bởi TPM 2.0.",
		})
	} else if dpapiPassed {
		checks = append(checks, DiagnosticCheck{
			ID:          "crypto_tpm_dpapi",
			Category:    "security",
			Title:       "Mã hóa Windows DPAPI (Fallback)",
			Status:      "warn",
			Summary:     fmt.Sprintf("DPAPI hoạt động (%.2f ms), không có TPM 2.0", dpapiLatency),
			Detail:      "Thiết bị không khả dụng Microsoft Platform Crypto Provider (TPM 2.0); đang sử dụng Windows DPAPI thuần.",
			Remediation: "Bật TPM 2.0 trong BIOS/UEFI hoặc cấu hình vTPM nếu chạy trong máy ảo để tăng cường bảo vệ phần cứng.",
		})
	} else {
		checks = append(checks, DiagnosticCheck{
			ID:          "crypto_tpm_dpapi",
			Category:    "security",
			Title:       "Hệ thống mã hóa DPAPI",
			Status:      "fail",
			Summary:     "Kiểm tra mã hóa/giải mã thất bại",
			Detail:      "Không thể thực hiện roundtrip CryptProtectData/CryptUnprotectData.",
			Remediation: "Kiểm tra quyền tài khoản Windows hiện tại hoặc khởi động lại phiên đăng nhập Windows.",
		})
	}

	if lockEnabled {
		checks = append(checks, DiagnosticCheck{
			ID:       "session_lock",
			Category: "security",
			Title:    "Khóa phiên ứng dụng (App Lock)",
			Status:   "pass",
			Summary:  fmt.Sprintf("Đã bật (%s)", lockType),
			Detail:   "Ứng dụng yêu cầu xác thực Argon2id khi khởi động và hỗ trợ tự khóa khi nhàn rỗi.",
		})
	} else {
		checks = append(checks, DiagnosticCheck{
			ID:          "session_lock",
			Category:    "security",
			Title:       "Khóa phiên ứng dụng (App Lock)",
			Status:      "warn",
			Summary:     "Chưa kích hoạt",
			Detail:      "Bất kỳ ai có quyền truy cập vào phiên Windows hiện tại đều có thể mở SynoraDesk trực tiếp.",
			Remediation: "Vào Cài đặt -> Bảo mật để thiết lập mã PIN hoặc Mật khẩu.",
		})
	}

	if strings.EqualFold(dbIntegrity, "ok") {
		checks = append(checks, DiagnosticCheck{
			ID:       "sqlite_integrity",
			Category: "storage",
			Title:    "Toàn vẹn cơ sở dữ liệu SQLite",
			Status:   "pass",
			Summary:  fmt.Sprintf("OK (journal: %s)", strings.ToUpper(dbJournalMode)),
			Detail:   fmt.Sprintf("PRAGMA quick_check trả về 'ok'. Dung lượng DB: %d bytes, WAL: %d bytes.", dbSize, walSize),
		})
	} else {
		checks = append(checks, DiagnosticCheck{
			ID:          "sqlite_integrity",
			Category:    "storage",
			Title:       "Toàn vẹn cơ sở dữ liệu SQLite",
			Status:      "fail",
			Summary:     "Phát hiện bất thường",
			Detail:      fmt.Sprintf("PRAGMA quick_check: %s", dbIntegrity),
			Remediation: "Sao lưu %APPDATA%\\SynoraDesk\\data\\pterodesk.db và kiểm tra lỗi ổ đĩa.",
		})
	}

	if activePanelName == "None" || activePanelURL == "" {
		checks = append(checks, DiagnosticCheck{
			ID:          "panel_config",
			Category:    "network",
			Title:       "Cấu hình Panel kết nối",
			Status:      "warn",
			Summary:     "Chưa chọn Panel hoạt động",
			Detail:      fmt.Sprintf("Hiện có %d panel được lưu nhưng chưa có panel nào đang kích hoạt.", panelsCount),
			Remediation: "Mở mục Quản lý Panel để thêm hoặc kích hoạt một Pterodactyl Panel.",
		})
	} else if activePanelScheme == "http" {
		checks = append(checks, DiagnosticCheck{
			ID:          "panel_config",
			Category:    "network",
			Title:       "Bảo mật truyền tải Panel",
			Status:      "warn",
			Summary:     "Đang sử dụng HTTP không mã hóa",
			Detail:      "API token được truyền qua HTTP cleartext. Chỉ nên dùng cho mạng nội bộ/localhost đáng tin cậy.",
			Remediation: "Chuyển URL Panel sang HTTPS với chứng chỉ TLS hợp lệ.",
		})
	} else {
		checks = append(checks, DiagnosticCheck{
			ID:       "panel_config",
			Category: "network",
			Title:    "Cấu hình Panel kết nối",
			Status:   "pass",
			Summary:  fmt.Sprintf("%s (HTTPS)", activePanelName),
			Detail:   fmt.Sprintf("Client Key: %v | Application Key: %v", activeHasClientKey, activeHasAppKey),
		})
	}

	if diskFree > 0 && diskFree < 200*1024*1024 {
		checks = append(checks, DiagnosticCheck{
			ID:          "disk_space",
			Category:    "storage",
			Title:       "Dung lượng ổ đĩa khả dụng",
			Status:      "warn",
			Summary:     fmt.Sprintf("Còn trống %.1f MB", float64(diskFree)/(1024*1024)),
			Detail:      "Dung lượng trống thấp có thể ảnh hưởng đến SQLite WAL, log và tải tệp từ server.",
			Remediation: "Giải phóng dung lượng trên ổ đĩa chứa %APPDATA%.",
		})
	} else {
		checks = append(checks, DiagnosticCheck{
			ID:       "disk_space",
			Category: "storage",
			Title:    "Dung lượng ổ đĩa khả dụng",
			Status:   "pass",
			Summary:  fmt.Sprintf("Còn trống %.2f GB", float64(diskFree)/(1024*1024*1024)),
			Detail:   fmt.Sprintf("Thư mục log hiện có %d tệp (%d bytes).", logCount, logsBytes),
		})
	}

	return &SystemDiagnostics{
		AppVersion:          AppVersion,
		WailsVersion:        "v2.17.1",
		OS:                  goruntime.GOOS,
		OSName:              osName,
		OSDisplayVersion:    osDisplayVer,
		OSBuild:             osBuild,
		WebView2Version:     wv2Ver,
		Arch:                goruntime.GOARCH,
		CPUCores:            goruntime.NumCPU(),
		Hostname:            hostName,
		GoVersion:           goruntime.Version(),
		UptimeSeconds:       uptimeSec,
		SQLiteVersion:       sqliteVer,
		AppDataDir:          a.appDataDir,
		DatabasePath:        dbPath,
		DatabaseSizeBytes:   dbSize,
		DatabaseWALBytes:    walSize,
		DatabaseWALMode:     strings.EqualFold(dbJournalMode, "wal"),
		DatabaseJournalMode: dbJournalMode,
		DatabaseIntegrity:   dbIntegrity,
		LogFilesCount:       logCount,
		LogsTotalBytes:      logsBytes,
		DiskFreeBytes:       diskFree,
		PanelsCount:         panelsCount,
		ActivePanelName:     activePanelName,
		ActivePanelURL:      activePanelURL,
		ActivePanelScheme:   activePanelScheme,
		ActiveHasClientKey:  activeHasClientKey,
		ActiveHasAppKey:     activeHasAppKey,
		ConsoleWSConnected:  wsConnected,
		ConsoleWSServer:     wsServer,
		DPAPIActive:         dpapiActive,
		DPAPITestPassed:     dpapiPassed,
		DPAPILatencyMs:      dpapiLatency,
		TPMHardwareBacked:   tpmBacked,
		SessionLockEnabled:  lockEnabled,
		SessionLockType:     lockType,
		SecurityLockout:     lockoutActive,
		AutoWipeEnabled:     autoWipeEnabled,
		FailedAttempts:      failedAttempts,
		AllocatedMemMB:      float64(m.Alloc) / (1024 * 1024),
		TotalAllocMemMB:     float64(m.TotalAlloc) / (1024 * 1024),
		GCPauseTotalMs:      float64(m.PauseTotalNs) / 1e6,
		NumGC:               m.NumGC,
		GoroutinesCount:     goruntime.NumGoroutine(),
		DetachedCount:       detachedCount,
		RecentLogErrors:     recentLogs,
		RecentFailedActions: recentFailed,
		HealthChecks:        checks,
		Timestamp:           time.Now().UTC().Format(time.RFC3339),
	}, nil
}

// RunPanelConnectivityCheck performs live DNS, TLS, and API latency diagnostics for the active panel
func (a *App) RunPanelConnectivityCheck() (*PanelConnectivityDiagnostics, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	if a.panelManager == nil {
		return nil, fmt.Errorf("panel manager not initialized")
	}
	active, err := a.panelManager.GetActivePanel()
	if err != nil || active == nil {
		return nil, fmt.Errorf("no active panel selected")
	}

	res := &PanelConnectivityDiagnostics{
		PanelID:   active.ID,
		PanelName: active.Name,
		PanelURL:  active.URL,
		CheckedAt: time.Now().UTC().Format(time.RFC3339),
	}

	parsed, err := url.Parse(active.URL)
	if err != nil {
		res.DNSError = err.Error()
		return res, nil
	}
	res.Scheme = strings.ToLower(parsed.Scheme)
	hostname := parsed.Hostname()
	port := parsed.Port()
	if port == "" {
		if res.Scheme == "https" {
			port = "443"
		} else {
			port = "80"
		}
	}

	// 1. DNS Lookup
	dnsCtx, dnsCancel := context.WithTimeout(a.ctx, 5*time.Second)
	defer dnsCancel()
	dnsStart := time.Now()
	ips, dnsErr := net.DefaultResolver.LookupHost(dnsCtx, hostname)
	res.DNSLatencyMs = time.Since(dnsStart).Milliseconds()
	if dnsErr != nil {
		res.DNSError = dnsErr.Error()
	} else {
		res.DNSResolvedIPs = strings.Join(ips, ", ")
	}

	// 2. TLS Handshake (if HTTPS)
	if res.Scheme == "https" {
		dialer := &net.Dialer{Timeout: 5 * time.Second}
		conn, tlsErr := tls.DialWithDialer(dialer, "tcp", net.JoinHostPort(hostname, port), &tls.Config{
			ServerName: hostname,
			MinVersion: tls.VersionTLS12,
		})
		if tlsErr != nil {
			res.TLSValid = false
			res.TLSError = tlsErr.Error()
		} else {
			state := conn.ConnectionState()
			res.TLSValid = true
			res.TLSVersion = tls.VersionName(state.Version)
			res.TLSCipherSuite = tls.CipherSuiteName(state.CipherSuite)
			if len(state.PeerCertificates) > 0 {
				cert := state.PeerCertificates[0]
				res.TLSCertExpiry = cert.NotAfter.UTC().Format("2006-01-02 15:04 UTC")
				res.TLSCertIssuer = cert.Issuer.CommonName
			}
			_ = conn.Close()
		}
	}

	// 3. Client API Ping
	if active.HasClientKey {
		clientAPI, cerr := a.panelManager.GetClientAPI()
		if cerr != nil {
			res.ClientAPIStatus = "error"
			res.ClientAPIError = cerr.Error()
		} else {
			ctx, cancel := context.WithTimeout(a.ctx, 8*time.Second)
			start := time.Now()
			_, apiErr := clientAPI.GetAccount(ctx)
			cancel()
			res.ClientAPILatency = time.Since(start).Milliseconds()
			if apiErr != nil {
				res.ClientAPIStatus = "error"
				res.ClientAPIError = logger.RedactString(apiErr.Error())
			} else {
				res.ClientAPIStatus = "ok"
			}
		}
	} else {
		res.ClientAPIStatus = "unconfigured"
	}

	// 4. Application API Ping
	if active.HasAppKey {
		appAPI, aerr := a.panelManager.GetAppAPI()
		if aerr != nil {
			res.AppAPIStatus = "error"
			res.AppAPIError = aerr.Error()
		} else {
			ctx, cancel := context.WithTimeout(a.ctx, 8*time.Second)
			start := time.Now()
			apiErr := appAPI.TestConnection(ctx)
			cancel()
			res.AppAPILatency = time.Since(start).Milliseconds()
			if apiErr != nil {
				res.AppAPIStatus = "error"
				res.AppAPIError = logger.RedactString(apiErr.Error())
			} else {
				res.AppAPIStatus = "ok"
			}
		}
	} else {
		res.AppAPIStatus = "unconfigured"
	}

	return res, nil
}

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

// CheckGitHubUpdates queries GitHub releases with support for stable & pre-release channels
func (a *App) CheckGitHubUpdates(includePrerelease bool) (*GitHubReleaseInfo, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	client := &http.Client{Timeout: 10 * time.Second}
	url := fmt.Sprintf("https://api.github.com/repos/%s/releases", AppGitHubRepo)
	req, err := http.NewRequestWithContext(a.ctx, "GET", url, nil)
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

	// Filter by channel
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
	remoteVer := strings.TrimPrefix(target.TagName, "v")
	hasUpdate := remoteVer != currentVer && target.TagName != "v"+currentVer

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

// --- Debug Manager Bindings (Diagnostic & Fault-Simulation Controls) ---

// DebugStatus holds current runtime debug toggle states
type DebugStatus struct {
	IsDebugBuild bool `json:"isDebugBuild"`
	TPMAvailable bool `json:"tpmAvailable"`
	TPMEnabled   bool `json:"tpmEnabled"`
	DBConnected  bool `json:"dbConnected"`
	DebugLogging bool `json:"debugLogging"`
}

// GetDebugStatus returns the current state of runtime debug controls
func (a *App) GetDebugStatus() (*DebugStatus, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	if !isDebugBuild() {
		return &DebugStatus{IsDebugBuild: false}, nil
	}
	dbConnected := false
	if a.db != nil && a.db.Ping() == nil {
		dbConnected = true
	}
	return &DebugStatus{
		IsDebugBuild: true,
		TPMAvailable: security.IsTPMHardwareBacked(),
		TPMEnabled:   security.IsTPMEnabled(),
		DBConnected:  dbConnected,
		DebugLogging: logger.IsDebugLevel(),
	}, nil
}

// DebugSetTPMEnabled toggles TPM 2.0 envelope wrapping at runtime (for testing DPAPI fallback)
func (a *App) DebugSetTPMEnabled(enabled bool) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if !isDebugBuild() {
		return fmt.Errorf("debug manager is disabled in production builds")
	}
	security.SetTPMEnabled(enabled)
	logger.Logger.Warn().Bool("tpmEnabled", enabled).Msg("Debug Manager toggled TPM 2.0 envelope mode")
	return nil
}

// DebugTestCryptoRoundtrip tests Encrypt/Decrypt with the current TPM setting and reports mode & latency
func (a *App) DebugTestCryptoRoundtrip() (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	if !isDebugBuild() {
		return "", fmt.Errorf("debug manager is disabled in production builds")
	}
	payload := []byte("synoradesk_debug_crypto_test_" + strconv.FormatInt(time.Now().UnixNano(), 10))
	start := time.Now()
	enc, err := security.Encrypt(payload)
	if err != nil {
		return "", fmt.Errorf("encrypt failed: %w", err)
	}
	dec, err := security.Decrypt(enc)
	if err != nil {
		return "", fmt.Errorf("decrypt failed: %w", err)
	}
	elapsed := float64(time.Since(start).Microseconds()) / 1000.0
	if string(dec) != string(payload) {
		return "", fmt.Errorf("roundtrip mismatch")
	}
	mode := "Windows DPAPI only"
	if len(enc) >= 7 && (string(enc[:7]) == "SDTPM2\x00" || string(enc[:7]) == "SDTPM1\x00") {
		mode = "TPM 2.0 + Windows DPAPI (" + string(enc[:6]) + ")"
	}
	return fmt.Sprintf("OK | Mode: %s | Ciphertext: %d bytes | Latency: %.3f ms", mode, len(enc), elapsed), nil
}

// DebugToggleDBConnection disconnects or reconnects the local SQLite database for fault testing
func (a *App) DebugToggleDBConnection(disconnect bool) (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	if !isDebugBuild() {
		return "", fmt.Errorf("debug manager is disabled in production builds")
	}
	if disconnect {
		if a.db != nil {
			_ = a.db.Close()
			a.db = nil
		}
		logger.Logger.Warn().Msg("Debug Manager disconnected SQLite database")
		return "SQLite database disconnected", nil
	}
	if a.db != nil && a.db.Ping() == nil {
		return "SQLite database already connected", nil
	}
	db, err := database.New(a.appDataDir)
	if err != nil {
		return "", fmt.Errorf("failed to reconnect database: %w", err)
	}
	a.db = db
	a.panelManager = panel.NewManager(a.db, a.credentials)
	_ = a.panelManager.Initialize()
	logger.Logger.Info().Msg("Debug Manager reconnected SQLite database")
	return "SQLite database reconnected", nil
}

// DebugRunWALCheckpoint flushes the SQLite WAL journal into the main database file
func (a *App) DebugRunWALCheckpoint() (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	if a.db == nil {
		return "", fmt.Errorf("database is disconnected")
	}
	if err := a.db.WALCheckpoint(); err != nil {
		return "", err
	}
	return "PRAGMA wal_checkpoint(TRUNCATE) completed", nil
}

// DebugSetLogLevel toggles zerolog debug verbosity at runtime
func (a *App) DebugSetLogLevel(debug bool) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	logger.SetDebugLevel(debug)
	logger.Logger.Info().Bool("debug", debug).Msg("Debug Manager updated log level")
	return nil
}

// DebugRunGC forces Go garbage collection and returns post-GC heap stats
func (a *App) DebugRunGC() (string, error) {
	if err := a.checkSessionLock(); err != nil {
		return "", err
	}
	goruntime.GC()
	var m goruntime.MemStats
	goruntime.ReadMemStats(&m)
	return fmt.Sprintf("GC completed | Heap: %.2f MB | Goroutines: %d", float64(m.Alloc)/(1024*1024), goruntime.NumGoroutine()), nil
}
