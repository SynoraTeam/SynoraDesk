package main

import (
	"context"
	"fmt"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"pterodesk/internal/api"
	"pterodesk/internal/logger"
	"pterodesk/internal/panel"
	"pterodesk/internal/pterodactyl/discovery"
)

// --- Panel Management Bindings ---

// GetPanels returns all configured panels
func (a *App) GetPanels() ([]panel.Panel, error) {
	a.waitForStartup()
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	if a.panelManager == nil {
		return []panel.Panel{}, nil
	}
	return a.panelManager.GetAllPanels()
}

// GetActivePanel returns the currently active panel
func (a *App) GetActivePanel() (*panel.Panel, error) {
	a.waitForStartup()
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	if a.panelManager == nil {
		return nil, nil
	}
	return a.panelManager.GetActivePanel()
}

// GetAccount returns the authenticated user account for the active panel (alias for GetCurrentAccount)
func (a *App) GetAccount() (*api.Account, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	return a.GetCurrentAccount()
}

// GetCurrentAccount returns the authenticated user account for the active panel
func (a *App) GetCurrentAccount() (*api.Account, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 5*time.Second)
	defer cancel()
	return client.GetAccount(ctx)
}

// GetPanelAccount returns the authenticated user account for a specific panel
func (a *App) GetPanelAccount(panelID string) (*api.Account, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	client, err := a.panelManager.GetClientAPIForPanel(panelID)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(a.ctx, 5*time.Second)
	defer cancel()
	return client.GetAccount(ctx)
}

// UpdateAccountEmail updates the email for the active account
func (a *App) UpdateAccountEmail(email, password string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.UpdateEmail(a.ctx, email, password)
}

// UpdateAccountPassword updates the password for the active account
func (a *App) UpdateAccountPassword(currentPassword, newPassword, confirmPassword string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.UpdatePassword(a.ctx, currentPassword, newPassword, confirmPassword)
}

// GetTwoFactorDetails retrieves 2FA setup details (secret & QR data)
func (a *App) GetTwoFactorDetails() (*api.TwoFactorDetails, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.GetTwoFactorDetails(a.ctx)
}

// EnableTwoFactor verifies TOTP code and enables 2FA, returning backup recovery tokens
func (a *App) EnableTwoFactor(code string) ([]string, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.EnableTwoFactor(a.ctx, code)
}

// DisableTwoFactor disables 2FA for the active account
func (a *App) DisableTwoFactor(password string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.DisableTwoFactor(a.ctx, password)
}

// ListAccountAPIKeys retrieves all API keys for the current account
func (a *App) ListAccountAPIKeys() ([]api.AccountApiKey, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListAPIKeys(a.ctx)
}

// CreateAccountAPIKey creates a new API key
func (a *App) CreateAccountAPIKey(description string, allowedIPs []string) (*api.AccountApiKey, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.CreateAPIKey(a.ctx, description, allowedIPs)
}

// DeleteAccountAPIKey deletes an API key
func (a *App) DeleteAccountAPIKey(identifier string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.DeleteAPIKey(a.ctx, identifier)
}

// ListAccountSSHKeys retrieves all SSH keys for the current account
func (a *App) ListAccountSSHKeys() ([]api.AccountSSHKey, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.ListSSHKeys(a.ctx)
}

// CreateAccountSSHKey creates a new SSH key
func (a *App) CreateAccountSSHKey(name, publicKey string) (*api.AccountSSHKey, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.CreateSSHKey(a.ctx, name, publicKey)
}

// RemoveAccountSSHKey removes an SSH key by fingerprint
func (a *App) RemoveAccountSSHKey(fingerprint string) error {
	client, err := a.requireClientAPI()
	if err != nil {
		return err
	}
	return client.RemoveSSHKey(a.ctx, fingerprint)
}

// GetAccountActivity retrieves activity log for the current account
func (a *App) GetAccountActivity() ([]api.AccountActivity, error) {
	client, err := a.requireClientAPI()
	if err != nil {
		return nil, err
	}
	return client.GetAccountActivity(a.ctx)
}

// AddPanel adds a new panel configuration
func (a *App) AddPanel(input panel.PanelInput) (*panel.Panel, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	p, err := a.panelManager.AddPanel(input)
	if err != nil {
		logger.Logger.Error().Err(err).Str("name", input.Name).Msg("Failed to add panel")
		return nil, err
	}
	logger.Logger.Info().Str("name", input.Name).Str("id", p.ID).Msg("Panel added")
	a.logActivity(p.ID, p.Name, "", "panel.add", "success", "")
	return p, nil
}

// UpdatePanel updates an existing panel
func (a *App) UpdatePanel(id string, input panel.PanelInput) (*panel.Panel, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	p, err := a.panelManager.UpdatePanel(id, input)
	if err != nil {
		logger.Logger.Error().Err(err).Str("id", id).Msg("Failed to update panel")
		return nil, err
	}
	logger.Logger.Info().Str("id", id).Msg("Panel updated")
	a.logActivity(id, p.Name, "", "panel.update", "success", "")
	return p, nil
}

// DeletePanel removes a panel
func (a *App) DeletePanel(id string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if err := a.panelManager.DeletePanel(id); err != nil {
		logger.Logger.Error().Err(err).Str("id", id).Msg("Failed to delete panel")
		return err
	}
	logger.Logger.Info().Str("id", id).Msg("Panel deleted")
	a.logActivity(id, "", "", "panel.delete", "success", "")
	return nil
}

// SwitchPanel switches the active panel
func (a *App) SwitchPanel(id string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	if err := a.panelManager.SetActivePanel(id); err != nil {
		return err
	}
	a.disconnectServerConsole()
	logger.Logger.Info().Str("id", id).Msg("Active panel switched")
	// Emit event to frontend
	runtime.EventsEmit(a.ctx, "panel:switched", id)
	return nil
}

// TestPanelConnection tests API connectivity
func (a *App) TestPanelConnection(id string) (*panel.ConnectionTestResult, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	result, err := a.panelManager.TestConnection(id)
	if err != nil {
		return nil, err
	}
	logger.Logger.Info().
		Str("id", id).
		Bool("clientOk", result.ClientAPI).
		Bool("appOk", result.AppAPI).
		Str("version", result.Version).
		Str("apiVersion", result.APIVersion).
		Msg("Panel connection tested")
	return result, nil
}

// DetectPanelVersion probes and persists the panel's Pterodactyl version and API generation (v1/v2)
func (a *App) DetectPanelVersion(id string) (*api.PanelVersionDetection, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	targetID := id
	if targetID == "" {
		targetID = a.panelManager.GetActivePanelID()
	}
	if targetID == "" {
		return nil, fmt.Errorf("no active panel selected")
	}
	det, err := a.panelManager.DetectPanelVersion(targetID)
	if err != nil {
		return nil, err
	}
	logger.Logger.Info().
		Str("id", targetID).
		Str("version", det.Version).
		Str("apiVersion", det.APIVersion).
		Str("basis", det.DetectionBasis).
		Msg("Panel version detected")
	return det, nil
}

// --- Discovery, Capabilities & Permissions Bindings ---

// GetPanelCapabilities returns active capabilities and compatibility for the current panel
func (a *App) GetPanelCapabilities() (*discovery.CompatibilityReport, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	active, err := a.panelManager.GetActivePanel()
	if err != nil || active == nil {
		return nil, fmt.Errorf("no active panel selected")
	}

	hasClient := active.HasClientKey
	hasApp := active.HasAppKey
	v := discovery.ParseVersion(active.Version)
	if active.IsV2 {
		v.IsV2 = true
		if v.Major < 2 {
			v.Major = 2
		}
	}

	report := discovery.GenerateCompatibilityReport(v, hasClient, hasApp)
	return &report, nil
}

// GetAPIRegistry returns the full authoritative API endpoint registry
func (a *App) GetAPIRegistry() *discovery.Registry {
	return discovery.DefaultRegistry()
}

// GetAvailablePermissions returns the list of known client permissions
func (a *App) GetAvailablePermissions() []discovery.Permission {
	return discovery.ClientPermissions
}

// GetActivePanelPing returns the ping/latency in milliseconds from the client to the active panel
func (a *App) GetActivePanelPing() int64 {
	if a.checkSessionLock() != nil {
		return 0
	}
	if a.panelManager == nil {
		return 0
	}
	return a.panelManager.GetActivePanelLatencyMs()
}

// PingActivePanel sends a lightweight ping to the active panel and returns latency in ms
func (a *App) PingActivePanel() (int64, error) {
	if err := a.checkSessionLock(); err != nil {
		return 0, err
	}
	if a.panelManager == nil {
		return 0, fmt.Errorf("bộ quản lý panel chưa khởi tạo")
	}
	pingCtx, cancel := context.WithTimeout(a.ctx, 5*time.Second)
	defer cancel()

	if client, err := a.panelManager.GetClientAPI(); err == nil {
		start := time.Now()
		_, err = client.GetAccount(pingCtx)
		elapsed := time.Since(start).Milliseconds()
		if err != nil {
			return elapsed, err
		}
		return elapsed, nil
	}
	if appAPI, err := a.panelManager.GetAppAPI(); err == nil {
		start := time.Now()
		err = appAPI.TestConnection(pingCtx)
		elapsed := time.Since(start).Milliseconds()
		if err != nil {
			return elapsed, err
		}
		return elapsed, nil
	}
	return 0, fmt.Errorf("panel chưa cấu hình API key")
}
