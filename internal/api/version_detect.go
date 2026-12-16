package api

import (
	"context"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"pterodesk/internal/security"
)

var (
	metaVersionRegex   = regexp.MustCompile(`(?i)<meta[^>]+name=["'](?:pterodactyl-version|panel-version|version)["'][^>]+content=["']([^"']+)["']`)
	jsonVersionRegex   = regexp.MustCompile(`(?i)["'](?:panel_version|pterodactyl_version|version)["']\s*:\s*["'](v?\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)["']`)
	semverExtractRegex = regexp.MustCompile(`\bv?(\d+\.\d+(?:\.\d+)?(?:-(?:alpha|beta|rc)[0-9A-Za-z.-]*)?)\b`)
)

// ExtractVersionFromHeaderValue extracts a clean version string from HTTP headers
func ExtractVersionFromHeaders(h http.Header) string {
	if h == nil {
		return ""
	}
	for _, key := range []string{
		"X-Pterodactyl-Version",
		"X-Panel-Version",
		"X-API-Version",
		"X-App-Version",
	} {
		if val := strings.TrimSpace(h.Get(key)); val != "" {
			return normalizeVersionString(val)
		}
	}
	return ""
}

// ExtractVersionFromHTML inspects panel HTML/config snippets for a Pterodactyl version string
func ExtractVersionFromHTML(body string) string {
	if len(body) == 0 {
		return ""
	}
	if m := metaVersionRegex.FindStringSubmatch(body); len(m) > 1 {
		return normalizeVersionString(m[1])
	}
	if m := jsonVersionRegex.FindStringSubmatch(body); len(m) > 1 {
		return normalizeVersionString(m[1])
	}
	return ""
}

func normalizeVersionString(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if strings.EqualFold(raw, "v2") || strings.EqualFold(raw, "2") {
		return "2.x"
	}
	if strings.EqualFold(raw, "v1") || strings.EqualFold(raw, "1") {
		return "1.x"
	}
	if m := semverExtractRegex.FindStringSubmatch(raw); len(m) > 1 {
		return m[1]
	}
	return raw
}

func isV2VersionString(v string) bool {
	v = strings.TrimSpace(strings.ToLower(v))
	v = strings.TrimPrefix(v, "v")
	return strings.HasPrefix(v, "2.") || v == "2"
}

// DetectPanelVersion probes a Pterodactyl panel to determine its software version and API generation (v1 vs v2).
func DetectPanelVersion(
	ctx context.Context,
	baseURL string,
	clientAPI *ClientAPI,
	appAPI *ApplicationAPI,
	configuredAPIVersion string,
) PanelVersionDetection {
	mode := strings.ToLower(strings.TrimSpace(configuredAPIVersion))
	if mode != "v1" && mode != "v2" {
		mode = "auto"
	}

	result := PanelVersionDetection{
		APIVersion:     "v1",
		IsV2:           false,
		Detected:       false,
		DetectionBasis: "default",
	}

	// 1. Check already-captured headers from ClientAPI or ApplicationAPI
	if clientAPI != nil && clientAPI.http != nil {
		for _, hdr := range []string{"X-Pterodactyl-Version", "X-Panel-Version", "X-API-Version"} {
			if v := normalizeVersionString(clientAPI.http.GetLastResponseHeader(hdr)); v != "" {
				result.Version = v
				result.Detected = true
				result.DetectionBasis = "client_header"
				if isV2VersionString(v) {
					result.IsV2 = true
					result.APIVersion = "v2"
				}
				break
			}
		}
	}

	if !result.Detected && appAPI != nil && appAPI.http != nil {
		for _, hdr := range []string{"X-Pterodactyl-Version", "X-Panel-Version", "X-API-Version"} {
			if v := normalizeVersionString(appAPI.http.GetLastResponseHeader(hdr)); v != "" {
				result.Version = v
				result.Detected = true
				result.DetectionBasis = "app_header"
				if isV2VersionString(v) {
					result.IsV2 = true
					result.APIVersion = "v2"
				}
				break
			}
		}
	}

	// 2. Probe Application API v2 vs v1 structural differences (/eggs vs /nests)
	if appAPI != nil && appAPI.http != nil {
		appAPI.http.mu.RLock()
		cfg := appAPI.http.config
		appAPI.http.mu.RUnlock()

		cfg.MaxRetries = -1
		cfg.Timeout = 5 * time.Second
		probe := NewHTTPClient(cfg)

		_, eggsStatus, eggsErr := probe.Get(ctx, "/eggs?per_page=1")
		if v := normalizeVersionString(probe.GetLastResponseHeader("X-Pterodactyl-Version")); v != "" && result.Version == "" {
			result.Version = v
			result.Detected = true
			result.DetectionBasis = "app_header"
		}

		_, nestsStatus, nestsErr := probe.Get(ctx, "/nests?per_page=1")
		if v := normalizeVersionString(probe.GetLastResponseHeader("X-Pterodactyl-Version")); v != "" && result.Version == "" {
			result.Version = v
			result.Detected = true
			result.DetectionBasis = "app_header"
		}

		if eggsErr == nil && eggsStatus >= 200 && eggsStatus < 300 && nestsErr != nil && nestsStatus == http.StatusNotFound {
			// Pterodactyl v2 removed /api/application/nests and provides flat /api/application/eggs
			result.IsV2 = true
			result.APIVersion = "v2"
			result.Detected = true
			if result.DetectionBasis == "default" {
				result.DetectionBasis = "v2_eggs_endpoint"
			}
			if result.Version == "" {
				result.Version = "2.x"
			}
		} else if nestsErr == nil && nestsStatus >= 200 && nestsStatus < 300 {
			if !result.IsV2 {
				result.APIVersion = "v1"
				result.Detected = true
				if result.DetectionBasis == "default" {
					result.DetectionBasis = "v1_nests_endpoint"
				}
			}
		}
	}

	// 3. Lightweight root page probe for exact panel version string if not yet known
	if (result.Version == "" || result.Version == "1.x" || result.Version == "2.x") && strings.TrimSpace(baseURL) != "" {
		if _, err := security.ValidateHTTPURL(baseURL, false); err == nil {
			probeCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
			defer cancel()

			req, err := http.NewRequestWithContext(probeCtx, http.MethodGet, strings.TrimRight(baseURL, "/"), nil)
			if err == nil {
				req.Header.Set("User-Agent", "SynoraDesk/1.08A")
				req.Header.Set("Accept", "text/html,application/json;q=0.9,*/*;q=0.8")
				httpClient := &http.Client{Timeout: 4 * time.Second}
				if appAPI != nil && appAPI.http != nil && appAPI.http.config.Transport != nil {
					httpClient.Transport = appAPI.http.config.Transport
				} else if clientAPI != nil && clientAPI.http != nil && clientAPI.http.config.Transport != nil {
					httpClient.Transport = clientAPI.http.config.Transport
				}
				if resp, err := httpClient.Do(req); err == nil {
					defer resp.Body.Close()
					if hv := ExtractVersionFromHeaders(resp.Header); hv != "" {
						result.Version = hv
						result.Detected = true
						result.DetectionBasis = "root_header"
						if isV2VersionString(hv) {
							result.IsV2 = true
							result.APIVersion = "v2"
						}
					} else {
						bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
						if htmlVer := ExtractVersionFromHTML(string(bodyBytes)); htmlVer != "" {
							result.Version = htmlVer
							result.Detected = true
							if result.DetectionBasis == "default" {
								result.DetectionBasis = "html_meta"
							}
							if isV2VersionString(htmlVer) {
								result.IsV2 = true
								result.APIVersion = "v2"
							}
						}
					}
				}
			}
		}
	}

	// 4. Respect explicit manual API version override if user selected v1 or v2
	if mode == "v2" {
		result.APIVersion = "v2"
		result.IsV2 = true
		if result.Version == "" {
			result.Version = "2.x"
		}
		if !result.Detected {
			result.Detected = true
			result.DetectionBasis = "manual"
		}
	} else if mode == "v1" {
		result.APIVersion = "v1"
		result.IsV2 = false
		if result.Version == "" {
			result.Version = "1.x"
		}
		if !result.Detected {
			result.Detected = true
			result.DetectionBasis = "manual"
		}
	} else if result.Version == "" {
		if result.IsV2 {
			result.Version = "2.x"
		} else {
			result.Version = "1.x"
		}
	}

	return result
}
