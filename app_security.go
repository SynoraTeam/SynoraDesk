package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
	"golang.org/x/crypto/argon2"

	"pterodesk/internal/database"
	"pterodesk/internal/logger"
	"pterodesk/internal/security"
)

// --- Security Lockout & Self-Destruct Bindings ---

// GetSecurityLockoutStatus returns the current lockout state & remaining seconds
func (a *App) GetSecurityLockoutStatus() (security.LockoutStatus, error) {
	a.waitForStartup()
	if a.lockoutManager == nil {
		return security.LockoutStatus{}, fmt.Errorf("lockout manager not initialized")
	}
	return a.lockoutManager.GetStatus(), nil
}

// RecordFailedPasscodeAttempt registers a failed passcode/PIN attempt
func (a *App) RecordFailedPasscodeAttempt() (security.LockoutStatus, error) {
	return security.LockoutStatus{}, fmt.Errorf("passcode attempts are recorded by UnlockSession")
}

// RecordSuccessfulPasscodeAttempt resets the failed attempt counter
func (a *App) RecordSuccessfulPasscodeAttempt() error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if a.lockoutManager == nil {
		return nil
	}
	return a.lockoutManager.RecordSuccess()
}

// UpdateSecurityLockoutConfig updates lockout and auto-wipe preferences
func (a *App) UpdateSecurityLockoutConfig(cfg security.LockoutConfig) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if a.lockoutManager == nil {
		return fmt.Errorf("lockout manager not initialized")
	}
	return a.lockoutManager.UpdateConfig(cfg)
}

// RestartApp finds os.Executable(), spawns a new process (with proper Windows flags so it starts independently),
// and exits the current process with os.Exit(0) or wails runtime.Quit(a.ctx).
func (a *App) RestartApp() error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	return a.restartApp()
}

func (a *App) restartApp() error {
	exe, err := os.Executable()
	if err != nil {
		logger.Logger.Error().Err(err).Msg("RestartApp: failed to find executable")
		return fmt.Errorf("failed to find executable: %w", err)
	}

	cmd := exec.Command(exe)
	setIndependentProcessFlags(cmd)

	if err := cmd.Start(); err != nil {
		logger.Logger.Error().Err(err).Msg("RestartApp: failed to launch new process")
		return fmt.Errorf("failed to launch new process: %w", err)
	}

	logger.Logger.Info().Str("exe", exe).Msg("RestartApp: new process launched successfully, exiting current process")

	go func() {
		time.Sleep(100 * time.Millisecond)
		if a.ctx != nil {
			runtime.Quit(a.ctx)
		}
		os.Exit(0)
	}()

	return nil
}

// WipeAllData safely purges all sensitive credentials, database, and settings
func (a *App) WipeAllData() error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	return a.wipeAllData()
}

func (a *App) wipeAllData() error {
	logger.Logger.Warn().Msg("SECURITY ALERT: Initiating complete data wipe due to maximum failed passcode attempts")
	a.disconnectServerConsole()
	if a.db != nil {
		a.db.Close()
	}

	// Remove SQLite database files
	dbDir := filepath.Join(a.appDataDir, "data")
	_ = os.Remove(filepath.Join(dbDir, "pterodesk.db"))
	_ = os.Remove(filepath.Join(dbDir, "pterodesk.db-wal"))
	_ = os.Remove(filepath.Join(dbDir, "pterodesk.db-shm"))
	_ = os.Remove(filepath.Join(dbDir, "window_state.json"))
	_ = os.Remove(filepath.Join(dbDir, "app_lock.dat"))
	_ = os.Remove(filepath.Join(dbDir, "app_lock_enabled"))
	_ = os.Remove(filepath.Join(dbDir, "sftp_known_hosts"))

	if a.ctx != nil {
		runtime.EventsEmit(a.ctx, "security:data-wiped")
	}

	// Launch goroutine that waits 400ms and calls RestartApp() so the app restarts
	// cleanly with a fresh database and no 'database is closed' error.
	go func() {
		time.Sleep(400 * time.Millisecond)
		_ = a.restartApp()
	}()

	return nil
}

// --- In-Memory Session Lock Guard Bindings ---

type decryptedPanelKeys struct {
	record          database.PanelRecord
	client          string
	app             string
	clientDecrypted bool
	appDecrypted    bool
}

func (a *App) snapshotPanelKeys() ([]decryptedPanelKeys, error) {
	if a.db == nil || a.credentials == nil {
		return nil, nil
	}
	panels, err := a.db.GetAllPanels()
	if err != nil {
		return nil, err
	}
	res := make([]decryptedPanelKeys, 0, len(panels))
	for _, p := range panels {
		var clientPlain, appPlain string
		var clientOK, appOK bool
		if p.ClientAPIKey != "" {
			clientPlain, err = a.credentials.DecryptString(p.ClientAPIKey)
			if err != nil {
				logger.Logger.Warn().Err(err).Str("panel", p.Name).Msg("Could not decrypt client API key during key rotation; preserving existing ciphertext")
			} else {
				clientOK = true
			}
		}
		if p.AppAPIKey != "" {
			appPlain, err = a.credentials.DecryptString(p.AppAPIKey)
			if err != nil {
				logger.Logger.Warn().Err(err).Str("panel", p.Name).Msg("Could not decrypt app API key during key rotation; preserving existing ciphertext")
			} else {
				appOK = true
			}
		}
		res = append(res, decryptedPanelKeys{
			record:          p,
			client:          clientPlain,
			app:             appPlain,
			clientDecrypted: clientOK,
			appDecrypted:    appOK,
		})
	}
	return res, nil
}

func (a *App) commitPanelKeys(snaps []decryptedPanelKeys) error {
	if a.db == nil || a.credentials == nil {
		return nil
	}
	for _, s := range snaps {
		if s.clientDecrypted && s.client != "" {
			enc, err := a.credentials.EncryptString(s.client)
			if err != nil {
				return fmt.Errorf("failed to re-encrypt client API key for panel %s: %w", s.record.Name, err)
			}
			s.record.ClientAPIKey = enc
		}
		if s.appDecrypted && s.app != "" {
			enc, err := a.credentials.EncryptString(s.app)
			if err != nil {
				return fmt.Errorf("failed to re-encrypt app API key for panel %s: %w", s.record.Name, err)
			}
			s.record.AppAPIKey = enc
		}
		if err := a.db.SavePanel(s.record); err != nil {
			return err
		}
	}
	if a.panelManager != nil {
		return a.panelManager.Initialize()
	}
	return nil
}

// SetLockConfig updates the session lock configuration
func (a *App) SetLockConfig(enabled bool, lockType string, passcode string, currentPasscode string) error {
	a.sessionMu.Lock()
	defer a.sessionMu.Unlock()
	if a.lockConfigEnabled {
		if a.lockoutManager != nil {
			status := a.lockoutManager.GetStatus()
			if status.IsLockedOut {
				return fmt.Errorf("app is locked out")
			}
		}
		if !a.verifyPasscode(currentPasscode) {
			if a.lockoutManager != nil {
				_, _ = a.lockoutManager.RecordFailedAttempt()
			}
			return fmt.Errorf("authentication required: invalid current passcode")
		}
		if !security.IsPasscodeKeyActive() && a.lockConfigEncSalt != "" {
			if encSalt, err := hex.DecodeString(a.lockConfigEncSalt); err == nil && len(encSalt) > 0 {
				security.SetPasscodeKey(security.DerivePasscodeKey(currentPasscode, encSalt))
			}
		}
	}
	snaps, err := a.snapshotPanelKeys()
	if err != nil {
		return err
	}
	path := filepath.Join(a.appDataDir, "data", "app_lock.dat")
	marker := filepath.Join(a.appDataDir, "data", "app_lock_enabled")
	if !enabled {
		if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
			return err
		}
		if err := os.Remove(marker); err != nil && !os.IsNotExist(err) {
			return err
		}
		if a.db != nil {
			_ = a.db.SaveSetting("app_lock", "")
			_ = a.db.SaveSetting("app_lock_type", "")
		}
		security.ClearPasscodeKey()
		security.ClearDebugPasscodeKey()
		if err := a.commitPanelKeys(snaps); err != nil {
			return err
		}
		a.lockConfigEnabled, a.sessionLocked = false, false
		a.lockConfigHash, a.lockConfigSalt, a.lockConfigEncSalt, a.lockConfigType = "", "", "", "none"
		return nil
	}
	if lockType != "pin4" && lockType != "pin6" && lockType != "pin8" && lockType != "password" {
		return fmt.Errorf("invalid lock type")
	}
	if len(passcode) < 4 {
		return fmt.Errorf("passcode too short")
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return err
	}
	encSalt := make([]byte, 16)
	if _, err := rand.Read(encSalt); err != nil {
		return err
	}
	hash := argon2.IDKey([]byte(passcode), salt, 3, 64*1024, 4, 32)
	stored, err := json.Marshal(struct{ Type, Salt, EncSalt, Hash string }{
		Type:    lockType,
		Salt:    hex.EncodeToString(salt),
		EncSalt: hex.EncodeToString(encSalt),
		Hash:    hex.EncodeToString(hash),
	})
	if err != nil {
		return err
	}
	// app_lock.dat must remain decryptable at boot before passcode entry (DPAPI/TPM only).
	encrypted, err := security.EncryptSystem(stored)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	if err := os.WriteFile(path, encrypted, 0600); err != nil {
		return err
	}
	if err := os.WriteFile(marker, []byte("enabled"), 0600); err != nil {
		return err
	}
	if a.db != nil {
		_ = a.db.SaveSetting("app_lock", base64.StdEncoding.EncodeToString(encrypted))
		_ = a.db.SaveSetting("app_lock_type", lockType)
		_ = a.db.SaveSetting("security_lock_on_launch", "true")
	}
	security.SetPasscodeKey(security.DerivePasscodeKey(passcode, encSalt))
	if err := a.commitPanelKeys(snaps); err != nil {
		return err
	}
	a.lockConfigType, a.lockConfigSalt, a.lockConfigEncSalt, a.lockConfigHash = lockType, hex.EncodeToString(salt), hex.EncodeToString(encSalt), hex.EncodeToString(hash)
	a.lockConfigEnabled, a.sessionLocked = true, false
	return nil
}

func (a *App) GetLockType() string {
	a.waitForStartup()
	a.sessionMu.RLock()
	defer a.sessionMu.RUnlock()
	if !a.lockConfigEnabled {
		return "none"
	}
	if a.lockConfigType == "" {
		return "password"
	}
	return a.lockConfigType
}

func (a *App) verifyPasscode(passcode string) bool {
	salt, err := hex.DecodeString(a.lockConfigSalt)
	if err != nil || len(salt) != 16 || a.lockConfigHash == "" {
		return false
	}
	actual := argon2.IDKey([]byte(passcode), salt, 3, 64*1024, 4, 32)
	expected, err := hex.DecodeString(a.lockConfigHash)
	return err == nil && subtle.ConstantTimeCompare(actual, expected) == 1
}

// LockSession locks the session if lock is enabled
func (a *App) LockSession() {
	a.sessionMu.Lock()
	defer a.sessionMu.Unlock()
	a.sessionLocked = true
	security.ClearPasscodeKey()
}

// IsSessionLocked returns whether session lock is active and locked
func (a *App) IsSessionLocked() bool {
	a.waitForStartup()
	a.sessionMu.RLock()
	defer a.sessionMu.RUnlock()
	return a.lockConfigEnabled && a.sessionLocked
}

// UnlockSession verifies the provided passcode hash against the configured hash
func (a *App) UnlockSession(passcode string) (bool, error) {
	a.sessionMu.Lock()
	defer a.sessionMu.Unlock()

	// An enabled lock must always verify the passcode, including when not locked.
	if !a.lockConfigEnabled {
		return true, nil
	}

	// If lockout countdown is currently active, prevent unlocking
	if a.lockoutManager != nil {
		status := a.lockoutManager.GetStatus()
		if status.IsLockedOut && status.RemainingLockoutSeconds > 0 {
			return false, fmt.Errorf("app is locked out: %d seconds remaining", status.RemainingLockoutSeconds)
		}
	}

	if a.verifyPasscode(passcode) {
		if a.lockConfigEncSalt != "" {
			if encSalt, err := hex.DecodeString(a.lockConfigEncSalt); err == nil && len(encSalt) > 0 {
				security.SetPasscodeKey(security.DerivePasscodeKey(passcode, encSalt))
			}
			if a.panelManager != nil {
				_ = a.panelManager.Initialize()
			}
		} else {
			// Silent upgrade migration from pre-SDPASS1 versions (app_lock.dat lacked EncSalt).
			a.migrateLegacyLockOnUnlock(passcode)
		}
		a.sessionLocked = false
		if a.lockoutManager != nil {
			_ = a.lockoutManager.RecordSuccess()
		}
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "session:unlocked")
		}
		return true, nil
	}

	if a.lockoutManager != nil {
		_, _ = a.lockoutManager.RecordFailedAttempt()
	}
	return false, fmt.Errorf("invalid passcode")
}

// migrateLegacyLockOnUnlock silently upgrades a pre-SDPASS1 app_lock.dat (without EncSalt)
// and re-encrypts panel credentials under the passcode-derived AES-256-GCM key.
func (a *App) migrateLegacyLockOnUnlock(passcode string) {
	snaps, err := a.snapshotPanelKeys()
	if err != nil {
		logger.Logger.Warn().Err(err).Msg("Legacy lock migration: failed to snapshot panel keys")
		return
	}
	encSalt := make([]byte, 16)
	if _, err := rand.Read(encSalt); err != nil {
		return
	}
	encSaltHex := hex.EncodeToString(encSalt)
	stored, err := json.Marshal(struct{ Type, Salt, EncSalt, Hash string }{
		Type:    a.lockConfigType,
		Salt:    a.lockConfigSalt,
		EncSalt: encSaltHex,
		Hash:    a.lockConfigHash,
	})
	if err != nil {
		return
	}
	encrypted, err := security.EncryptSystem(stored)
	if err != nil {
		return
	}
	path := filepath.Join(a.appDataDir, "data", "app_lock.dat")
	if err := os.WriteFile(path, encrypted, 0600); err != nil {
		return
	}
	if a.db != nil {
		_ = a.db.SaveSetting("app_lock", base64.StdEncoding.EncodeToString(encrypted))
	}
	a.lockConfigEncSalt = encSaltHex
	security.SetPasscodeKey(security.DerivePasscodeKey(passcode, encSalt))
	if err := a.commitPanelKeys(snaps); err != nil {
		logger.Logger.Warn().Err(err).Msg("Legacy lock migration: failed to re-encrypt panel keys")
	} else {
		logger.Logger.Info().Msg("Silently migrated legacy App Lock credentials to SDPASS1")
	}
}

// SecurityPreferences holds session lock preferences persisted in database
type SecurityPreferences struct {
	AutoLockMinutes int  `json:"auto_lock_minutes"`
	LockOnLaunch    bool `json:"lock_on_launch"`
}

// GetSecurityPreferences returns saved security preferences from persistent storage
func (a *App) GetSecurityPreferences() SecurityPreferences {
	a.waitForStartup()
	prefs := SecurityPreferences{
		AutoLockMinutes: 0,
		LockOnLaunch:    true,
	}
	if a.db != nil {
		if val, err := a.db.GetSetting("security_autolock_minutes"); err == nil && val != "" {
			if mins, err := strconv.Atoi(val); err == nil {
				prefs.AutoLockMinutes = mins
			}
		}
		if val, err := a.db.GetSetting("security_lock_on_launch"); err == nil && val != "" {
			prefs.LockOnLaunch = val == "true"
		}
	}
	return prefs
}

// SetSecurityPreferences persists security preferences to database
func (a *App) SetSecurityPreferences(prefs SecurityPreferences) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if a.db != nil {
		_ = a.db.SaveSetting("security_autolock_minutes", strconv.Itoa(prefs.AutoLockMinutes))
		_ = a.db.SaveSetting("security_lock_on_launch", strconv.FormatBool(prefs.LockOnLaunch))
	}
	return nil
}

// checkSessionLock returns error if lock is enabled and session is locked
func (a *App) checkSessionLock() error {
	a.waitForStartup()
	a.sessionMu.RLock()
	defer a.sessionMu.RUnlock()
	if a.lockConfigEnabled && a.sessionLocked {
		return fmt.Errorf("app is locked: authentication required")
	}
	return nil
}
