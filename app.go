package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"pterodesk/internal/api"
	"pterodesk/internal/database"
	"pterodesk/internal/logger"
	"pterodesk/internal/panel"
	"pterodesk/internal/resource"
	"pterodesk/internal/security"
)

type DetachedWindowConfig struct {
	IsDetached bool   `json:"isDetached"`
	Type       string `json:"type"`     // "server", "file-editor", "nodes", "settings", "apikeys", "ide", etc.
	Server     string `json:"server"`   // server identifier
	Subtab     string `json:"subtab"`   // console, files, startup, etc.
	FilePath   string `json:"filePath"` // for file editor
	Title      string `json:"title"`
}

type managedConsoleWS struct {
	ws       *api.ServerWebSocket
	listener *consoleListener
	panelID  string
	serverID string
}

// App struct holds the application state
type App struct {
	ctx                 context.Context
	db                  *database.DB
	credentials         *security.CredentialStore
	panelManager        *panel.Manager
	activeConsoleWS     *api.ServerWebSocket
	activeConsoleServer string
	wsConns             map[string]*managedConsoleWS
	wsMu                sync.Mutex
	appDataDir          string
	detachedConfig      DetachedWindowConfig
	lockoutManager      *security.LockoutManager

	// In-memory Session Lock Guard
	sessionMu         sync.RWMutex
	lockConfigEnabled bool
	sessionLocked     bool
	lockConfigType    string
	lockConfigHash    string
	lockConfigSalt    string
	lockConfigEncSalt string
	detachedMu        sync.Mutex
	detachedCount     int
	appStartTime      time.Time
	startupDone       chan struct{}
	activeTransfers   sync.Map
	resourceManager   *resource.Manager
	mediaProxyToken   string
}

func (a *App) ensureResourceManager() *resource.Manager {
	if a.resourceManager == nil {
		a.resourceManager = resource.NewManager(4)
	}
	return a.resourceManager
}

func (a *App) waitForStartup() {
	if a.startupDone != nil {
		<-a.startupDone
	}
}

// NewApp creates a new App instance
func NewApp() *App {
	return &App{
		resourceManager: resource.NewManager(4),
		mediaProxyToken: generateMediaProxyToken(),
	}
}

// startup is called when the app starts
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.appStartTime = time.Now()
	defer func() {
		if a.startupDone != nil {
			close(a.startupDone)
		}
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "app:ready")
		}
	}()

	// Determine fixed app data directory (persists across renames and releases)
	a.appDataDir = GetFixedAppDataDir()

	// Initialize logger
	if err := logger.Init(a.appDataDir, false); err != nil {
		fmt.Fprintf(os.Stderr, "Failed to initialize logger: %v\n", err)
	}
	logger.Logger.Info().Str("dataDir", a.appDataDir).Msg("SynoraDesk starting up")

	// Clean old logs
	go logger.CleanOldLogs(a.appDataDir, 30)

	// Initialize lockout before creating the database so a fresh install is distinguishable
	// from an existing installation whose lockout file was deleted.
	a.credentials = security.NewCredentialStore()
	a.lockoutManager = security.NewLockoutManager(filepath.Join(a.appDataDir, "data"), a.credentials, func() { _ = a.wipeAllData() })
	// Initialize database
	db, err := database.New(a.appDataDir)
	if err != nil {
		logger.Logger.Fatal().Err(err).Msg("Failed to initialize database")
		return
	}
	a.db = db
	// Load the verifier before exposing any IPC methods to the WebView.
	lockPath := filepath.Join(a.appDataDir, "data", "app_lock.dat")
	markerPath := filepath.Join(a.appDataDir, "data", "app_lock_enabled")
	raw, err := os.ReadFile(lockPath)
	if err != nil && os.IsNotExist(err) && a.db != nil {
		// Recovery from persistent database backup: ensures security lock survives reinstallations or file cleanups
		if backupB64, dbErr := a.db.GetSetting("app_lock"); dbErr == nil && backupB64 != "" {
			if decoded, decErr := base64.StdEncoding.DecodeString(backupB64); decErr == nil && len(decoded) > 0 {
				raw = decoded
				err = nil
				_ = os.WriteFile(lockPath, raw, 0600)
				_ = os.WriteFile(markerPath, []byte("enabled"), 0600)
				logger.Logger.Info().Msg("Restored app lock configuration from persistent database backup")
			}
		}
	}
	if err == nil {
		if plain, err := security.Decrypt(raw); err == nil {
			var stored struct{ Type, Salt, EncSalt, Hash string }
			if json.Unmarshal(plain, &stored) == nil && stored.Hash != "" && stored.Salt != "" {
				a.lockConfigType, a.lockConfigSalt, a.lockConfigEncSalt, a.lockConfigHash = stored.Type, stored.Salt, stored.EncSalt, stored.Hash
				a.lockConfigEnabled, a.sessionLocked = true, true
				if a.db != nil {
					_ = a.db.SaveSetting("app_lock", base64.StdEncoding.EncodeToString(raw))
					_ = a.db.SaveSetting("app_lock_type", stored.Type)
				}
			} else {
				logger.Logger.Error().Msg("Invalid app lock configuration; refusing to unlock")
				a.lockConfigEnabled, a.sessionLocked = true, true
			}
		} else {
			logger.Logger.Error().Err(err).Msg("Cannot decrypt app lock; refusing to unlock")
			a.lockConfigEnabled, a.sessionLocked = true, true
		}
	} else if err != nil && !os.IsNotExist(err) {
		a.lockConfigEnabled, a.sessionLocked = true, true
	} else if os.IsNotExist(err) {
		// If a previously configured installation loses its verifier, fail closed.
		if _, dbErr := os.Stat(filepath.Join(a.appDataDir, "data", "pterodesk.db")); dbErr == nil {
			if _, legacyErr := os.Stat(filepath.Join(a.appDataDir, "data", "app_lock_enabled")); legacyErr == nil {
				a.lockConfigEnabled, a.sessionLocked = true, true
			}
		}
	}
	logger.Logger.Info().Msg("Database initialized")

	// Pre-warm TPM 2.0 KEK once during startup if available
	_ = security.IsTPMHardwareBacked()
	// If this is a detached window spawned by an already-unlocked main window,
	// consume the one-time DPAPI/TPM-sealed session handoff so it starts unlocked.
	if a.detachedConfig.IsDetached && a.lockConfigEnabled && a.sessionLocked {
		if a.consumeDetachedSessionHandoff() {
			logger.Logger.Info().Msg("Detached window unlocked via one-time parent session handoff")
		}
	}
	// Initialize panel manager (skip credential decryption while locked; UnlockSession re-initializes)
	a.panelManager = panel.NewManager(a.db, a.credentials)
	if !a.lockConfigEnabled || !a.sessionLocked {
		if err := a.panelManager.Initialize(); err != nil {
			logger.Logger.Error().Err(err).Msg("Failed to initialize panel manager")
		}
	}
	logger.Logger.Info().Msg("Panel manager initialized")

	// Restore window state for main window
	if !a.detachedConfig.IsDetached {
		go func() {
			time.Sleep(100 * time.Millisecond)
			if state, err := a.GetWindowState(); err == nil && state != nil {
				if state.IsMaximised {
					runtime.WindowMaximise(a.ctx)
				} else {
					if state.X > -5000 && state.Y > -5000 && (state.X != 0 || state.Y != 0) {
						runtime.WindowSetPosition(a.ctx, state.X, state.Y)
					}
					if state.Width >= 1024 && state.Height >= 700 {
						runtime.WindowSetSize(a.ctx, state.Width, state.Height)
					}
				}
			}
		}()
	}
}

// WindowState represents persisted window geometry and state
type WindowState struct {
	Width       int  `json:"width"`
	Height      int  `json:"height"`
	X           int  `json:"x"`
	Y           int  `json:"y"`
	IsMaximised bool `json:"is_maximised"`
}

func (a *App) getWindowStatePath() string {
	return filepath.Join(a.appDataDir, "data", "window_state.json")
}

// SaveWindowState stores window dimensions, coordinates, and maximize status
func (a *App) SaveWindowState(width, height, x, y int, isMaximised bool) error {
	if a.detachedConfig.IsDetached {
		return nil
	}
	state := WindowState{
		Width:       width,
		Height:      height,
		X:           x,
		Y:           y,
		IsMaximised: isMaximised,
	}
	data, err := json.MarshalIndent(state, "", "  ")
	if err != nil {
		return err
	}
	path := a.getWindowStatePath()
	_ = os.MkdirAll(filepath.Dir(path), 0700)
	return os.WriteFile(path, data, 0600)
}

// GetWindowState returns the saved window state
func (a *App) GetWindowState() (*WindowState, error) {
	path := a.getWindowStatePath()
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var state WindowState
	if err := json.Unmarshal(data, &state); err != nil {
		return nil, err
	}
	return &state, nil
}

// shutdown is called when the app is closing
func (a *App) shutdown(ctx context.Context) {
	logger.Logger.Info().Msg("SynoraDesk shutting down")
	security.ClearPasscodeKey()
	if a.lockoutManager != nil {
		a.lockoutManager.Close()
	}
	if a.ctx != nil && !a.detachedConfig.IsDetached {
		isMax := runtime.WindowIsMaximised(a.ctx)
		w, h := runtime.WindowGetSize(a.ctx)
		x, y := runtime.WindowGetPosition(a.ctx)
		_ = a.SaveWindowState(w, h, x, y, isMax)
	}
	a.disconnectServerConsole()
	if a.db != nil {
		a.db.Close()
	}
}

// requireClientAPI verifies session unlock and returns the active panel's Client API.
func (a *App) requireClientAPI() (*api.ClientAPI, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	return a.panelManager.GetClientAPI()
}

// requireAppAPI verifies session unlock and returns the active panel's Application API.
func (a *App) requireAppAPI() (*api.ApplicationAPI, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	return a.panelManager.GetAppAPI()
}

// OpenDetachedWindow launches a new process of PteroDesk configured in detached mode
func (a *App) OpenDetachedWindow(config DetachedWindowConfig) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if a.detachedConfig.IsDetached {
		return fmt.Errorf("detached windows cannot open additional windows")
	}
	switch config.Type {
	case "", "server", "file-editor", "nodes", "settings", "apikeys", "ide", "activity", "admin":
	default:
		return fmt.Errorf("invalid detached window type")
	}
	for _, field := range []string{config.Type, config.Server, config.Subtab, config.FilePath, config.Title} {
		if strings.ContainsAny(field, "\r\n\x00") || len(field) > 512 {
			return fmt.Errorf("invalid detached window parameter")
		}
	}
	a.detachedMu.Lock()
	defer a.detachedMu.Unlock()
	if a.detachedCount >= 5 {
		return fmt.Errorf("maximum of 5 detached windows reached")
	}
	exe, err := os.Executable()
	if err != nil {
		return fmt.Errorf("failed to get executable path: %w", err)
	}

	args := []string{
		"-detached=true",
		fmt.Sprintf("-type=%s", config.Type),
		fmt.Sprintf("-server=%s", config.Server),
		fmt.Sprintf("-subtab=%s", config.Subtab),
		fmt.Sprintf("-file=%s", config.FilePath),
		fmt.Sprintf("-title=%s", config.Title),
	}

	cmd := exec.Command(exe, args...)
	setIndependentProcessFlags(cmd)
	if a.lockConfigEnabled {
		if token, cleanupPath, err := a.createDetachedSessionHandoff(); err == nil && token != "" {
			cmd.Env = append(os.Environ(), "SYNORADESK_DETACHED_HANDOFF="+token)
			// Ensure orphan handoff file is cleaned up if child fails to start or consume it
			go func(p string) {
				time.Sleep(35 * time.Second)
				_ = os.Remove(p)
			}(cleanupPath)
		} else if err != nil {
			logger.Logger.Warn().Err(err).Msg("OpenDetachedWindow: failed to create session handoff; detached window will prompt for unlock")
		}
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	a.detachedCount++
	go func() { _ = cmd.Wait(); a.detachedMu.Lock(); a.detachedCount--; a.detachedMu.Unlock() }()
	return nil
}

type detachedSessionHandoff struct {
	Exp int64  `json:"exp"`
	Key string `json:"key,omitempty"`
}

func (a *App) createDetachedSessionHandoff() (string, string, error) {
	nonce := make([]byte, 16)
	if _, err := rand.Read(nonce); err != nil {
		return "", "", err
	}
	token := hex.EncodeToString(nonce)
	sealedKey, err := security.ExportSealedPasscodeKey()
	if err != nil {
		return "", "", err
	}
	payload := detachedSessionHandoff{
		Exp: time.Now().Add(30 * time.Second).Unix(),
	}
	if len(sealedKey) > 0 {
		payload.Key = base64.StdEncoding.EncodeToString(sealedKey)
	}
	rawJSON, err := json.Marshal(payload)
	if err != nil {
		return "", "", err
	}
	encrypted, err := security.EncryptSystem(rawJSON)
	if err != nil {
		return "", "", err
	}
	handoffPath := filepath.Join(a.appDataDir, "data", "handoff_"+token+".dat")
	if err := os.MkdirAll(filepath.Dir(handoffPath), 0700); err != nil {
		return "", "", err
	}
	if err := os.WriteFile(handoffPath, encrypted, 0600); err != nil {
		return "", "", err
	}
	return token, handoffPath, nil
}

func (a *App) consumeDetachedSessionHandoff() bool {
	token := strings.TrimSpace(os.Getenv("SYNORADESK_DETACHED_HANDOFF"))
	_ = os.Unsetenv("SYNORADESK_DETACHED_HANDOFF")
	if len(token) != 32 {
		return false
	}
	if _, err := hex.DecodeString(token); err != nil {
		return false
	}
	handoffPath := filepath.Join(a.appDataDir, "data", "handoff_"+token+".dat")
	raw, err := os.ReadFile(handoffPath)
	_ = os.Remove(handoffPath) // One-time use: always delete immediately
	if err != nil || len(raw) == 0 {
		return false
	}
	plain, err := security.Decrypt(raw)
	if err != nil {
		logger.Logger.Warn().Err(err).Msg("Detached session handoff decryption failed")
		return false
	}
	var payload detachedSessionHandoff
	if err := json.Unmarshal(plain, &payload); err != nil {
		return false
	}
	if time.Now().Unix() > payload.Exp {
		logger.Logger.Warn().Msg("Detached session handoff token expired")
		return false
	}
	if payload.Key != "" {
		sealedKey, err := base64.StdEncoding.DecodeString(payload.Key)
		if err != nil {
			return false
		}
		if err := security.ImportSealedPasscodeKey(sealedKey); err != nil {
			logger.Logger.Warn().Err(err).Msg("Failed to import detached session passcode key")
			return false
		}
	}
	a.sessionMu.Lock()
	a.sessionLocked = false
	a.sessionMu.Unlock()
	return true
}

// GetDetachedModeInfo returns the detached configuration of the current process
func (a *App) GetDetachedModeInfo() DetachedWindowConfig {
	return a.detachedConfig
}

// CloseCurrentWindow terminates the current Wails window/process
func (a *App) CloseCurrentWindow() {
	runtime.Quit(a.ctx)
}

// Helper to log activities
func (a *App) logActivity(panelID, panelName, serverID, action, result, errMsg string) {
	if a.db == nil {
		return
	}
	a.db.SaveActivity(database.ActivityRecord{
		PanelID:   panelID,
		PanelName: panelName,
		ServerID:  serverID,
		Action:    action,
		Result:    result,
		Error:     logger.RedactString(errMsg),
	})
}
