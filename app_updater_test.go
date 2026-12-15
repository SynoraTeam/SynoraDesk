package main

import "testing"

func TestCompareReleaseVersions(t *testing.T) {
	cases := []struct {
		remote  string
		current string
		want    int
	}{
		{"v1.08A", "1.07A", 1},
		{"v1.07A", "1.07A", 0},
		{"v1.06A", "1.07A", -1},
		{"v1.07B", "1.07A", 1},
		{"v2.0.0", "1.07A", 1},
		{"1.07A", "1.07A", 0},
	}

	for _, tc := range cases {
		got := compareReleaseVersions(tc.remote, tc.current)
		if got != tc.want {
			t.Errorf("compareReleaseVersions(%q, %q) = %d, want %d", tc.remote, tc.current, got, tc.want)
		}
	}
}

func TestIsTrustedGitHubReleaseURL(t *testing.T) {
	if !isTrustedGitHubReleaseURL("https://github.com/synoraww/SynoraDesk/releases/download/v1.07A/SynoraDesk-Installer-v1.07A-x64.msi") {
		t.Fatal("expected github.com HTTPS release URL to be trusted")
	}
	if !isTrustedGitHubReleaseURL("https://objects.githubusercontent.com/github-production-release-asset-123/file.msi") {
		t.Fatal("expected objects.githubusercontent.com HTTPS URL to be trusted")
	}
	if isTrustedGitHubReleaseURL("http://github.com/synoraww/SynoraDesk/file.msi") {
		t.Fatal("expected HTTP URL to be rejected")
	}
	if isTrustedGitHubReleaseURL("https://evil.example.com/file.msi") {
		t.Fatal("expected untrusted host to be rejected")
	}
}
