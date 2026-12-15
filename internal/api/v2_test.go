package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAPIv2FlatEggsAndAcceptHeader(t *testing.T) {
	var seenAccept string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenAccept = r.Header.Get("Accept")
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("X-Pterodactyl-Version", "2.0.0")

		switch {
		case strings.HasPrefix(r.URL.Path, "/api/application/nests"):
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"errors":[{"code":"NotFoundHttpException","status":"404","detail":"Nests removed in v2"}]}`))
		case r.URL.Path == "/api/application/eggs":
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"object": "list",
				"data": []map[string]interface{}{
					{
						"object": "egg",
						"attributes": map[string]interface{}{
							"id":           42,
							"uuid":         "egg-v2-uuid",
							"name":         "Paper Minecraft",
							"author":       "support@pterodactyl.io",
							"docker_image": "ghcr.io/pterodactyl/yolks:java_21",
							"tags":         []string{"minecraft", "java"},
						},
					},
				},
				"meta": map[string]interface{}{
					"pagination": map[string]interface{}{
						"total":        1,
						"count":        1,
						"per_page":     25,
						"current_page": 1,
						"total_pages":  1,
					},
				},
			})
		case r.URL.Path == "/api/application/eggs/42":
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"object": "egg",
				"attributes": map[string]interface{}{
					"id":           42,
					"name":         "Paper Minecraft",
					"docker_image": "ghcr.io/pterodactyl/yolks:java_21",
					"tags":         []string{"minecraft", "java"},
				},
			})
		default:
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"object":"list","data":[],"meta":{"pagination":{"total":0,"count":0,"per_page":1,"current_page":1,"total_pages":1}}}`))
		}
	}))
	defer srv.Close()

	appAPI := NewApplicationAPI(srv.URL, "ptla_test_token")
	appAPI.SetAPIVersion("v2")

	ctx := context.Background()
	page, err := appAPI.ListAllEggsPage(ctx, ListOptions{Page: 1, PerPage: 25})
	if err != nil {
		t.Fatalf("ListAllEggsPage failed: %v", err)
	}
	if len(page.Items) != 1 || page.Items[0].ID != 42 || len(page.Items[0].Tags) != 2 {
		t.Fatalf("unexpected v2 egg result: %+v", page.Items)
	}
	if strings.Contains(seenAccept, "vnd.pterodactyl.v1") {
		t.Fatalf("expected v2 Accept header without v1 vendor type, got: %s", seenAccept)
	}

	egg, err := appAPI.GetEgg(ctx, 0, 42)
	if err != nil {
		t.Fatalf("GetEgg v2 failed: %v", err)
	}
	if egg.ID != 42 || egg.Name != "Paper Minecraft" {
		t.Fatalf("unexpected egg detail: %+v", egg)
	}

	// ProbePermissions should mark eggs allowed even though nests returns 404
	perms := appAPI.ProbePermissions(ctx)
	if !perms["eggs"].Allowed {
		t.Fatalf("expected eggs permission to be allowed on v2, got: %+v", perms["eggs"])
	}
	if perms["nests"].Allowed {
		t.Fatalf("expected nests permission to be false on v2 (404), got: %+v", perms["nests"])
	}

	// Auto-detect should identify v2 and version 2.0.0
	det := DetectPanelVersion(ctx, srv.URL, nil, appAPI, "auto")
	if !det.IsV2 || det.APIVersion != "v2" {
		t.Fatalf("expected v2 detection, got: %+v", det)
	}
	if det.Version != "2.0.0" {
		t.Fatalf("expected version 2.0.0, got: %+v", det)
	}
}

func TestExtractVersionFromHTML(t *testing.T) {
	html := `<!doctype html><html><head><meta name="pterodactyl-version" content="2.0.0-beta.1"></head></html>`
	if got := ExtractVersionFromHTML(html); got != "2.0.0-beta.1" {
		t.Fatalf("expected 2.0.0-beta.1, got %q", got)
	}

	jsonSnippet := `window.SiteConfiguration = {"name":"Panel","version":"1.11.10"};`
	if got := ExtractVersionFromHTML(jsonSnippet); got != "1.11.10" {
		t.Fatalf("expected 1.11.10, got %q", got)
	}
}
