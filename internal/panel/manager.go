package panel

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"

	"pterodesk/internal/api"
	"pterodesk/internal/database"
	"pterodesk/internal/security"
)

// Manager handles multi-panel configuration and API client management
type Manager struct {
	mu          sync.RWMutex
	db          *database.DB
	credentials *security.CredentialStore
	clientAPIs  map[string]*api.ClientAPI
	appAPIs     map[string]*api.ApplicationAPI
	maskedCache map[string]string
	activePanel string
}

// NewManager creates a new panel manager
func NewManager(db *database.DB, credentials *security.CredentialStore) *Manager {
	return &Manager{
		db:          db,
		credentials: credentials,
		clientAPIs:  make(map[string]*api.ClientAPI),
		appAPIs:     make(map[string]*api.ApplicationAPI),
		maskedCache: make(map[string]string),
	}
}

// Initialize loads all panels and sets up API clients
func (m *Manager) Initialize() error {
	panels, err := m.db.GetAllPanels()
	if err != nil {
		return fmt.Errorf("failed to load panels: %w", err)
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	m.clientAPIs = make(map[string]*api.ClientAPI)
	m.appAPIs = make(map[string]*api.ApplicationAPI)
	m.maskedCache = make(map[string]string)
	m.activePanel = ""

	for _, p := range panels {
		if p.IsActive {
			m.activePanel = p.ID
		}
		if err := m.initAPIsLocked(p); err != nil {
			// Log but don't fail - panel might have invalid credentials
			continue
		}
	}

	// If panels exist in DB but none is marked active, auto-activate the first panel
	if m.activePanel == "" && len(panels) > 0 {
		m.activePanel = panels[0].ID
		_ = m.db.SetActivePanel(panels[0].ID)
	}

	return nil
}

func normalizeAPIVersion(v string) string {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "v1", "1":
		return "v1"
	case "v2", "2":
		return "v2"
	default:
		return "auto"
	}
}

func resolveEffectiveAPIVersion(apiVersion, detectedVersion string) (string, bool) {
	mode := normalizeAPIVersion(apiVersion)
	if mode == "v2" {
		return "v2", true
	}
	if mode == "v1" {
		return "v1", false
	}
	v := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(detectedVersion)), "v")
	if strings.HasPrefix(v, "2.") || v == "2" {
		return "v2", true
	}
	return "v1", false
}

func (m *Manager) initAPIsLocked(p database.PanelRecord) error {
	var firstErr error
	effectiveAPI, _ := resolveEffectiveAPIVersion(p.APIVersion, p.Version)

	if p.ClientAPIKey != "" {
		token, err := m.credentials.DecryptString(p.ClientAPIKey)
		if err != nil {
			firstErr = fmt.Errorf("failed to decrypt client API key: %w", err)
		} else {
			client := api.NewClientAPI(p.URL, token)
			client.SetAPIVersion(effectiveAPI)
			m.clientAPIs[p.ID] = client
		}
	}

	if p.AppAPIKey != "" {
		token, err := m.credentials.DecryptString(p.AppAPIKey)
		if err != nil && firstErr == nil {
			firstErr = fmt.Errorf("failed to decrypt app API key: %w", err)
		} else if err == nil {
			appClient := api.NewApplicationAPI(p.URL, token)
			appClient.SetAPIVersion(effectiveAPI)
			m.appAPIs[p.ID] = appClient
		}
	}

	return firstErr
}

// AddPanel adds a new panel
func (m *Manager) AddPanel(input PanelInput) (*Panel, error) {
	// Validate URL
	if err := validatePanelURL(input.URL); err != nil {
		return nil, err
	}

	id := uuid.New().String()
	now := time.Now()

	m.mu.RLock()
	shouldActivate := m.activePanel == ""
	m.mu.RUnlock()

	apiVer := normalizeAPIVersion(input.APIVersion)
	initialVersion := ""
	if apiVer == "v2" {
		initialVersion = "2.x"
	} else if apiVer == "v1" {
		initialVersion = "1.x"
	}

	record := database.PanelRecord{
		ID:         id,
		Name:       input.Name,
		URL:        strings.TrimRight(input.URL, "/"),
		Version:    initialVersion,
		APIVersion: apiVer,
		IsActive:   shouldActivate,
		CreatedAt:  now,
		UpdatedAt:  now,
	}

	// Encrypt and store credentials
	if input.ClientAPIKey != "" {
		encrypted, err := m.credentials.EncryptString(input.ClientAPIKey)
		if err != nil {
			return nil, fmt.Errorf("failed to encrypt client API key: %w", err)
		}
		record.ClientAPIKey = encrypted
	}

	if input.AppAPIKey != "" {
		encrypted, err := m.credentials.EncryptString(input.AppAPIKey)
		if err != nil {
			return nil, fmt.Errorf("failed to encrypt app API key: %w", err)
		}
		record.AppAPIKey = encrypted
	}

	if err := m.db.SavePanel(record); err != nil {
		return nil, fmt.Errorf("failed to save panel: %w", err)
	}

	// Initialize API clients
	m.mu.Lock()
	if record.IsActive {
		m.activePanel = record.ID
	}
	_ = m.initAPIsLocked(record)
	m.mu.Unlock()

	return m.recordToPanel(record), nil
}

// UpdatePanel updates an existing panel
func (m *Manager) UpdatePanel(id string, input PanelInput) (*Panel, error) {
	existing, err := m.db.GetPanel(id)
	if err != nil {
		return nil, fmt.Errorf("panel not found: %w", err)
	}

	if err := validatePanelURL(input.URL); err != nil {
		return nil, err
	}

	existing.Name = input.Name
	existing.URL = strings.TrimRight(input.URL, "/")
	if input.APIVersion != "" {
		existing.APIVersion = normalizeAPIVersion(input.APIVersion)
		if existing.APIVersion == "v2" && !strings.HasPrefix(strings.TrimPrefix(strings.ToLower(existing.Version), "v"), "2.") {
			existing.Version = "2.x"
		} else if existing.APIVersion == "v1" && strings.HasPrefix(strings.TrimPrefix(strings.ToLower(existing.Version), "v"), "2.") {
			existing.Version = "1.x"
		}
	}
	existing.UpdatedAt = time.Now()

	// Update credentials if provided
	if input.ClientAPIKey != "" {
		encrypted, err := m.credentials.EncryptString(input.ClientAPIKey)
		if err != nil {
			return nil, fmt.Errorf("failed to encrypt client API key: %w", err)
		}
		existing.ClientAPIKey = encrypted
	}

	if input.AppAPIKey != "" {
		encrypted, err := m.credentials.EncryptString(input.AppAPIKey)
		if err != nil {
			return nil, fmt.Errorf("failed to encrypt app API key: %w", err)
		}
		existing.AppAPIKey = encrypted
	}

	if err := m.db.SavePanel(*existing); err != nil {
		return nil, fmt.Errorf("failed to update panel: %w", err)
	}

	// Reinitialize API clients
	m.mu.Lock()
	delete(m.clientAPIs, id)
	delete(m.appAPIs, id)
	_ = m.initAPIsLocked(*existing)
	m.mu.Unlock()

	return m.recordToPanel(*existing), nil
}

// DeletePanel removes a panel
func (m *Manager) DeletePanel(id string) error {
	m.mu.Lock()
	delete(m.clientAPIs, id)
	delete(m.appAPIs, id)

	if m.activePanel == id {
		m.activePanel = ""
	}
	m.mu.Unlock()

	return m.db.DeletePanel(id)
}

// SetActivePanel switches the active panel
func (m *Manager) SetActivePanel(id string) error {
	if err := m.db.SetActivePanel(id); err != nil {
		return fmt.Errorf("failed to set active panel: %w", err)
	}
	m.mu.Lock()
	m.activePanel = id
	m.mu.Unlock()
	return nil
}

// GetActivePanel returns the currently active panel
func (m *Manager) GetActivePanel() (*Panel, error) {
	m.mu.RLock()
	activeID := m.activePanel
	m.mu.RUnlock()
	if activeID == "" {
		return nil, nil
	}
	record, err := m.db.GetPanel(activeID)
	if err != nil {
		return nil, err
	}
	return m.recordToPanel(*record), nil
}

// GetAllPanels returns all configured panels (with masked credentials)
func (m *Manager) GetAllPanels() ([]Panel, error) {
	records, err := m.db.GetAllPanels()
	if err != nil {
		return nil, err
	}

	panels := make([]Panel, 0, len(records))
	for _, r := range records {
		panels = append(panels, *m.recordToPanel(r))
	}
	return panels, nil
}

// TestConnection tests API connectivity for a panel
func (m *Manager) TestConnection(id string) (*ConnectionTestResult, error) {
	record, err := m.db.GetPanel(id)
	if err != nil {
		return nil, fmt.Errorf("panel not found: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	result := &ConnectionTestResult{}

	// Test Client API
	m.mu.RLock()
	clientAPI, clientOk := m.clientAPIs[id]
	appAPI, appOk := m.appAPIs[id]
	m.mu.RUnlock()

	if record.ClientAPIKey != "" {
		if clientOk {
			account, err := clientAPI.GetAccount(ctx)
			if err != nil {
				result.ClientError = err.Error()
			} else {
				result.ClientAPI = true
				result.AccountName = account.Username
				result.AccountEmail = account.Email
				result.AccountAdmin = account.Admin
			}
		} else {
			result.ClientError = "Client API not initialized"
		}
	} else {
		result.ClientError = "No Client API key configured"
	}

	// Test Application API
	if record.AppAPIKey != "" {
		if appOk {
			err := appAPI.TestConnection(ctx)
			if err != nil {
				result.AppError = err.Error()
			} else {
				result.AppAPI = true
			}
		} else {
			result.AppError = "Application API not initialized"
		}
	} else {
		result.AppError = "No Application API key configured"
	}

	// Detect Pterodactyl panel version & API generation (v1 vs v2)
	if result.ClientAPI || result.AppAPI {
		det := api.DetectPanelVersion(ctx, record.URL, clientAPI, appAPI, record.APIVersion)
		result.Version = det.Version
		result.APIVersion = det.APIVersion
		result.IsV2 = det.IsV2
		result.DetectionBasis = det.DetectionBasis

		// Persist detected version and update live API clients
		if det.Version != "" && det.Version != record.Version {
			_ = m.db.UpdatePanelVersion(id, det.Version, "")
		}
		m.mu.Lock()
		if c, ok := m.clientAPIs[id]; ok {
			c.SetAPIVersion(det.APIVersion)
		}
		if a, ok := m.appAPIs[id]; ok {
			a.SetAPIVersion(det.APIVersion)
		}
		m.mu.Unlock()
	}

	return result, nil
}

// DetectPanelVersion explicitly probes and persists the version & API generation for a panel
func (m *Manager) DetectPanelVersion(id string) (*api.PanelVersionDetection, error) {
	record, err := m.db.GetPanel(id)
	if err != nil {
		return nil, fmt.Errorf("panel not found: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	m.mu.RLock()
	clientAPI := m.clientAPIs[id]
	appAPI := m.appAPIs[id]
	m.mu.RUnlock()

	det := api.DetectPanelVersion(ctx, record.URL, clientAPI, appAPI, record.APIVersion)
	if det.Version != "" {
		_ = m.db.UpdatePanelVersion(id, det.Version, "")
	}

	m.mu.Lock()
	if c, ok := m.clientAPIs[id]; ok {
		c.SetAPIVersion(det.APIVersion)
	}
	if a, ok := m.appAPIs[id]; ok {
		a.SetAPIVersion(det.APIVersion)
	}
	m.mu.Unlock()

	return &det, nil
}

// GetClientAPI returns the Client API for the active panel
func (m *Manager) GetClientAPI() (*api.ClientAPI, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if m.activePanel == "" {
		return nil, fmt.Errorf("no active panel selected")
	}
	client, ok := m.clientAPIs[m.activePanel]
	if !ok {
		return nil, fmt.Errorf("client API not initialized for active panel")
	}
	return client, nil
}

// GetActivePanelLatencyMs returns the last recorded latency in ms for the active panel
func (m *Manager) GetActivePanelLatencyMs() int64 {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if m.activePanel == "" {
		return 0
	}
	if client, ok := m.clientAPIs[m.activePanel]; ok {
		return client.GetLastLatencyMs()
	}
	return 0
}

// GetClientAPIForPanel returns the Client API for a specific panel ID
func (m *Manager) GetClientAPIForPanel(id string) (*api.ClientAPI, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	client, ok := m.clientAPIs[id]
	if !ok {
		return nil, fmt.Errorf("client API not initialized for panel %s", id)
	}
	return client, nil
}

// GetAppAPI returns the Application API for the active panel
func (m *Manager) GetAppAPI() (*api.ApplicationAPI, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if m.activePanel == "" {
		return nil, fmt.Errorf("no active panel selected")
	}
	appAPI, ok := m.appAPIs[m.activePanel]
	if !ok {
		return nil, fmt.Errorf("application API not initialized for active panel")
	}
	return appAPI, nil
}

// GetActivePanelID returns the active panel ID
func (m *Manager) GetActivePanelID() string {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.activePanel
}

func (m *Manager) recordToPanel(r database.PanelRecord) *Panel {
	_, isV2 := resolveEffectiveAPIVersion(r.APIVersion, r.Version)
	p := &Panel{
		ID:           r.ID,
		Name:         r.Name,
		URL:          r.URL,
		Version:      r.Version,
		APIVersion:   normalizeAPIVersion(r.APIVersion),
		IsV2:         isV2,
		IsActive:     r.IsActive,
		HasClientKey: r.ClientAPIKey != "",
		HasAppKey:    r.AppAPIKey != "",
		CreatedAt:    r.CreatedAt,
		UpdatedAt:    r.UpdatedAt,
	}

	// Provide masked credentials for display (cached by ciphertext to avoid repeated TPM/DPAPI calls)
	if r.ClientAPIKey != "" {
		m.mu.RLock()
		cached, ok := m.maskedCache[r.ClientAPIKey]
		m.mu.RUnlock()
		if ok {
			p.MaskedClientKey = cached
		} else if decrypted, err := m.credentials.DecryptString(r.ClientAPIKey); err == nil {
			masked := m.credentials.MaskCredential(decrypted)
			m.mu.Lock()
			m.maskedCache[r.ClientAPIKey] = masked
			m.mu.Unlock()
			p.MaskedClientKey = masked
		}
	}
	if r.AppAPIKey != "" {
		m.mu.RLock()
		cached, ok := m.maskedCache[r.AppAPIKey]
		m.mu.RUnlock()
		if ok {
			p.MaskedAppKey = cached
		} else if decrypted, err := m.credentials.DecryptString(r.AppAPIKey); err == nil {
			masked := m.credentials.MaskCredential(decrypted)
			m.mu.Lock()
			m.maskedCache[r.AppAPIKey] = masked
			m.mu.Unlock()
			p.MaskedAppKey = masked
		}
	}

	return p
}

func validatePanelURL(rawURL string) error {
	_, err := security.ValidateHTTPURL(rawURL, false)
	return err
}
