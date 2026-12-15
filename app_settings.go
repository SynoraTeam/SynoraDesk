package main

import (
	"encoding/base64"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"pterodesk/internal/logger"
)

// --- Settings & Custom Background ---

// CustomBackgroundInfo holds custom wallpaper configuration
type CustomBackgroundInfo struct {
	Enabled   bool    `json:"enabled"`
	Path      string  `json:"path"`
	DataURL   string  `json:"dataUrl"`
	Opacity   float64 `json:"opacity"`
	Blur      int     `json:"blur"`
	Scale     float64 `json:"scale"`
	PositionX float64 `json:"positionX"`
	PositionY float64 `json:"positionY"`
	FitMode   string  `json:"fitMode"`
}

// GetAppDataDir returns the application data directory
func (a *App) GetAppDataDir() string {
	if err := a.checkSessionLock(); err != nil {
		return ""
	}
	return a.appDataDir
}

// getBackgroundDir returns the dedicated directory where custom backgrounds are saved
func (a *App) getBackgroundDir() string {
	return filepath.Join(a.appDataDir, "backgrounds")
}

// OpenBackgroundFolder opens the dedicated background folder in Windows Explorer
func (a *App) OpenBackgroundFolder() error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	dir := a.getBackgroundDir()
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("failed to create background directory: %w", err)
	}
	cmd := exec.Command("explorer", dir)
	return cmd.Start()
}

// SelectAndSaveBackgroundImage opens a native file dialog to pick an image,
// copies it into the dedicated %APPDATA%/PteroDesk/backgrounds/ directory,
// saves configuration, and returns the data URL and file path.
func (a *App) SelectAndSaveBackgroundImage() (*CustomBackgroundInfo, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	filePath, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Select Background Image",
		Filters: []runtime.FileFilter{
			{
				DisplayName: "Image Files (*.png;*.jpg;*.jpeg;*.webp)",
				Pattern:     "*.png;*.jpg;*.jpeg;*.webp",
			},
		},
	})
	if err != nil {
		return nil, err
	}
	if filePath == "" {
		return a.GetCustomBackground()
	}

	bgDir := a.getBackgroundDir()
	if err := os.MkdirAll(bgDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create background directory: %w", err)
	}

	ext := filepath.Ext(filePath)
	if ext == "" {
		ext = ".png"
	}
	targetPath := filepath.Join(bgDir, "custom_bg"+ext)

	// Copy file to targetPath
	src, err := os.Open(filePath)
	if err != nil {
		return nil, fmt.Errorf("failed to open source image: %w", err)
	}
	defer src.Close()

	dst, err := os.Create(targetPath)
	if err != nil {
		return nil, fmt.Errorf("failed to create destination file: %w", err)
	}
	defer dst.Close()

	if _, err := io.Copy(dst, src); err != nil {
		return nil, fmt.Errorf("failed to copy image: %w", err)
	}

	// Read and generate base64 data URL for fast and secure webview loading
	bytes, err := os.ReadFile(targetPath)
	if err != nil {
		return nil, fmt.Errorf("failed to read copied image: %w", err)
	}

	mimeType := "image/png"
	switch ext {
	case ".jpg", ".jpeg":
		mimeType = "image/jpeg"
	case ".webp":
		mimeType = "image/webp"
	}
	dataURL := fmt.Sprintf("data:%s;base64,%s", mimeType, base64.StdEncoding.EncodeToString(bytes))

	opacity := 0.75
	blur := 0
	scale := 1.0
	posX := 50.0
	posY := 50.0
	fitMode := "cover"
	if existing, err := a.GetCustomBackground(); err == nil && existing != nil && existing.Opacity > 0 {
		opacity = existing.Opacity
		blur = existing.Blur
		if existing.Scale > 0 {
			scale = existing.Scale
		}
		posX = existing.PositionX
		posY = existing.PositionY
		if existing.FitMode != "" {
			fitMode = existing.FitMode
		}
	}

	_ = a.db.SaveSetting("custom_bg_enabled", "true")
	_ = a.db.SaveSetting("custom_bg_path", targetPath)
	_ = a.db.SaveSetting("custom_bg_opacity", fmt.Sprintf("%.2f", opacity))
	_ = a.db.SaveSetting("custom_bg_blur", strconv.Itoa(blur))
	_ = a.db.SaveSetting("custom_bg_scale", fmt.Sprintf("%.2f", scale))
	_ = a.db.SaveSetting("custom_bg_pos_x", fmt.Sprintf("%.1f", posX))
	_ = a.db.SaveSetting("custom_bg_pos_y", fmt.Sprintf("%.1f", posY))
	_ = a.db.SaveSetting("custom_bg_fit_mode", fitMode)

	info := &CustomBackgroundInfo{
		Enabled:   true,
		Path:      targetPath,
		DataURL:   dataURL,
		Opacity:   opacity,
		Blur:      blur,
		Scale:     scale,
		PositionX: posX,
		PositionY: posY,
		FitMode:   fitMode,
	}
	logger.Logger.Info().Str("path", targetPath).Msg("Custom background image saved in separate folder")
	return info, nil
}

// GetCustomBackground retrieves the saved custom background info
func (a *App) GetCustomBackground() (*CustomBackgroundInfo, error) {
	if err := a.checkSessionLock(); err != nil {
		return nil, err
	}
	enabledStr, _ := a.db.GetSetting("custom_bg_enabled")
	enabled := enabledStr == "true"

	path, _ := a.db.GetSetting("custom_bg_path")
	opacityStr, _ := a.db.GetSetting("custom_bg_opacity")
	blurStr, _ := a.db.GetSetting("custom_bg_blur")
	scaleStr, _ := a.db.GetSetting("custom_bg_scale")
	posXStr, _ := a.db.GetSetting("custom_bg_pos_x")
	posYStr, _ := a.db.GetSetting("custom_bg_pos_y")
	fitMode, _ := a.db.GetSetting("custom_bg_fit_mode")

	opacity := 0.75
	if o, err := strconv.ParseFloat(opacityStr, 64); err == nil && o >= 0.1 && o <= 1.0 {
		opacity = o
	}

	blur := 0
	if b, err := strconv.Atoi(blurStr); err == nil && b >= 0 && b <= 50 {
		blur = b
	}

	scale := 1.0
	if s, err := strconv.ParseFloat(scaleStr, 64); err == nil && s >= 0.2 && s <= 5.0 {
		scale = s
	}

	posX := 50.0
	if px, err := strconv.ParseFloat(posXStr, 64); err == nil && px >= 0.0 && px <= 100.0 {
		posX = px
	}

	posY := 50.0
	if py, err := strconv.ParseFloat(posYStr, 64); err == nil && py >= 0.0 && py <= 100.0 {
		posY = py
	}

	if fitMode == "" {
		fitMode = "cover"
	}

	if !enabled || path == "" {
		return &CustomBackgroundInfo{
			Enabled:   false,
			Path:      path,
			DataURL:   "",
			Opacity:   opacity,
			Blur:      blur,
			Scale:     scale,
			PositionX: posX,
			PositionY: posY,
			FitMode:   fitMode,
		}, nil
	}

	bgDir := filepath.Clean(a.getBackgroundDir())
	cleanPath := filepath.Clean(path)
	if !strings.HasPrefix(strings.ToLower(cleanPath), strings.ToLower(bgDir+string(os.PathSeparator))) {
		return &CustomBackgroundInfo{
			Enabled:   false,
			Path:      "",
			DataURL:   "",
			Opacity:   opacity,
			Blur:      blur,
			Scale:     scale,
			PositionX: posX,
			PositionY: posY,
			FitMode:   fitMode,
		}, nil
	}
	if info, lerr := os.Lstat(cleanPath); lerr != nil || info.Mode()&os.ModeSymlink != 0 || info.IsDir() {
		return &CustomBackgroundInfo{
			Enabled:   false,
			Path:      "",
			DataURL:   "",
			Opacity:   opacity,
			Blur:      blur,
			Scale:     scale,
			PositionX: posX,
			PositionY: posY,
			FitMode:   fitMode,
		}, nil
	}

	bytes, err := os.ReadFile(cleanPath)
	if err != nil {
		return &CustomBackgroundInfo{
			Enabled:   false,
			Path:      path,
			DataURL:   "",
			Opacity:   opacity,
			Blur:      blur,
			Scale:     scale,
			PositionX: posX,
			PositionY: posY,
			FitMode:   fitMode,
		}, nil
	}

	ext := filepath.Ext(path)
	mimeType := "image/png"
	switch ext {
	case ".jpg", ".jpeg":
		mimeType = "image/jpeg"
	case ".webp":
		mimeType = "image/webp"
	}
	dataURL := fmt.Sprintf("data:%s;base64,%s", mimeType, base64.StdEncoding.EncodeToString(bytes))

	return &CustomBackgroundInfo{
		Enabled:   true,
		Path:      path,
		DataURL:   dataURL,
		Opacity:   opacity,
		Blur:      blur,
		Scale:     scale,
		PositionX: posX,
		PositionY: posY,
		FitMode:   fitMode,
	}, nil
}

// SaveCustomBackgroundSettings updates opacity, blur, scale, positions and fitMode
func (a *App) SaveCustomBackgroundSettings(opacity float64, blur int, scale float64, positionX float64, positionY float64, fitMode string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	_ = a.db.SaveSetting("custom_bg_opacity", fmt.Sprintf("%.2f", opacity))
	_ = a.db.SaveSetting("custom_bg_blur", strconv.Itoa(blur))
	if scale > 0 {
		_ = a.db.SaveSetting("custom_bg_scale", fmt.Sprintf("%.2f", scale))
	}
	_ = a.db.SaveSetting("custom_bg_pos_x", fmt.Sprintf("%.1f", positionX))
	_ = a.db.SaveSetting("custom_bg_pos_y", fmt.Sprintf("%.1f", positionY))
	if fitMode != "" {
		_ = a.db.SaveSetting("custom_bg_fit_mode", fitMode)
	}
	return nil
}

// RemoveCustomBackground disables and removes the custom background
func (a *App) RemoveCustomBackground() error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	_ = a.db.SaveSetting("custom_bg_enabled", "false")
	path, _ := a.db.GetSetting("custom_bg_path")
	if path != "" {
		_ = os.Remove(path)
	}
	_ = a.db.SaveSetting("custom_bg_path", "")
	return nil
}
