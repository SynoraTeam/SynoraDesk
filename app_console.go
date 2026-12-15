package main

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"pterodesk/internal/api"
	"pterodesk/internal/logger"
)

// --- Console WebSocket Streaming Bindings ---

const maxPendingConsoleLines = 4096

type consoleListener struct {
	ctx      context.Context
	serverID string
	emitFn   func(eventName string, optionalData ...interface{})
	mu       sync.Mutex
	pending  []string
	dropped  uint64
	timer    *time.Timer
	closed   bool
}

func (cl *consoleListener) emit(eventName string, data ...interface{}) {
	if cl.emitFn != nil {
		cl.emitFn(eventName, data...)
		return
	}
	if cl.ctx != nil {
		runtime.EventsEmit(cl.ctx, eventName, data...)
	}
}

func (cl *consoleListener) OnConsoleOutput(line string) {
	cl.mu.Lock()
	if cl.closed {
		cl.mu.Unlock()
		return
	}
	if len(cl.pending) >= maxPendingConsoleLines {
		// Drop oldest batch of lines under backpressure (O(1) amortized) to keep queue strictly bounded
		dropN := 512
		if dropN > len(cl.pending) {
			dropN = len(cl.pending)
		}
		copy(cl.pending, cl.pending[dropN:])
		cl.pending = cl.pending[:len(cl.pending)-dropN]
		cl.dropped += uint64(dropN)
	}
	cl.pending = append(cl.pending, line)
	if cl.timer == nil {
		cl.timer = time.AfterFunc(20*time.Millisecond, cl.flushConsoleOutput)
	}
	cl.mu.Unlock()
}

func (cl *consoleListener) Stop() {
	cl.mu.Lock()
	cl.closed = true
	if cl.timer != nil {
		cl.timer.Stop()
		cl.timer = nil
	}
	cl.pending = nil
	cl.dropped = 0
	cl.mu.Unlock()
}

func (cl *consoleListener) flushConsoleOutput() {
	cl.mu.Lock()
	if cl.closed {
		cl.timer = nil
		cl.pending = nil
		cl.mu.Unlock()
		return
	}
	lines := cl.pending
	dropped := cl.dropped
	cl.pending = nil
	cl.dropped = 0
	cl.timer = nil
	cl.mu.Unlock()

	if dropped > 0 {
		cl.emit(fmt.Sprintf("server:console-dropped:%s", cl.serverID), dropped)
	}

	for len(lines) > 0 {
		count := min(len(lines), 256)
		batch := lines[:count]
		lines = lines[count:]
		cl.emit("console:output", map[string]interface{}{
			"server_id": cl.serverID,
			"lines":     batch,
		})
		cl.emit(fmt.Sprintf("server:console:%s", cl.serverID), batch)
	}
}

func (cl *consoleListener) OnStats(statsJSON string) {
	runtime.EventsEmit(cl.ctx, "console:stats", map[string]string{
		"server_id": cl.serverID,
		"stats":     statsJSON,
	})
	runtime.EventsEmit(cl.ctx, fmt.Sprintf("server:stats:%s", cl.serverID), statsJSON)
}

func (cl *consoleListener) OnStatus(status string) {
	runtime.EventsEmit(cl.ctx, "console:status", map[string]string{
		"server_id": cl.serverID,
		"status":    status,
	})
	runtime.EventsEmit(cl.ctx, fmt.Sprintf("server:status:%s", cl.serverID), status)
}

func (cl *consoleListener) OnError(err error) {
	runtime.EventsEmit(cl.ctx, "console:error", map[string]string{
		"server_id": cl.serverID,
		"error":     err.Error(),
	})
}

// ConnectServerConsole starts live WebSocket log & resource streaming for a server.
// Supports multiple concurrent server streams keyed by (panelID, serverID) and does not hold wsMu during HTTP auth.
func (a *App) ConnectServerConsole(serverID string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	client, err := a.panelManager.GetClientAPI()
	if err != nil {
		return err
	}

	activePanel, err := a.panelManager.GetActivePanel()
	if err != nil || activePanel == nil {
		return fmt.Errorf("no active panel selected")
	}
	connKey := activePanel.ID + ":" + serverID

	a.wsMu.Lock()
	if a.wsConns == nil {
		a.wsConns = make(map[string]*managedConsoleWS)
	}
	if existing, ok := a.wsConns[connKey]; ok && existing != nil && existing.ws != nil {
		a.activeConsoleWS = existing.ws
		a.activeConsoleServer = serverID
		a.wsMu.Unlock()
		return nil
	}
	a.wsMu.Unlock()

	authCtx, cancel := context.WithTimeout(a.ctx, 15*time.Second)
	auth, err := client.GetWebSocketAuth(authCtx, serverID)
	cancel()
	if err != nil {
		return fmt.Errorf("failed to get websocket credentials: %w", err)
	}

	refresher := func(ctx context.Context) (*api.WebSocketAuth, error) {
		return client.GetWebSocketAuth(ctx, serverID)
	}

	listener := &consoleListener{
		ctx:      a.ctx,
		serverID: serverID,
	}

	ws := api.NewServerWebSocket(
		serverID,
		auth.Socket,
		auth.Token,
		activePanel.URL,
		refresher,
		listener,
		logger.Logger,
	)

	if err := ws.Connect(a.ctx); err != nil {
		listener.Stop()
		return fmt.Errorf("failed to connect to server console: %w", err)
	}

	a.wsMu.Lock()
	if a.wsConns == nil {
		a.wsConns = make(map[string]*managedConsoleWS)
	}
	// If another goroutine connected the same (panelID, serverID) while we fetched auth, close the duplicate
	if existing, ok := a.wsConns[connKey]; ok && existing != nil && existing.ws != nil {
		a.activeConsoleWS = existing.ws
		a.activeConsoleServer = serverID
		a.wsMu.Unlock()
		listener.Stop()
		ws.Close()
		return nil
	}
	a.wsConns[connKey] = &managedConsoleWS{
		ws:       ws,
		listener: listener,
		panelID:  activePanel.ID,
		serverID: serverID,
	}
	a.activeConsoleWS = ws
	a.activeConsoleServer = serverID
	a.wsMu.Unlock()

	logger.Logger.Info().Str("server_id", serverID).Str("panel_id", activePanel.ID).Msg("Connected to server live console WebSocket")
	return nil
}

// SendServerCommand sends a command through the live WebSocket console
func (a *App) SendServerCommand(command string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	a.wsMu.Lock()
	ws := a.activeConsoleWS
	a.wsMu.Unlock()

	if ws == nil {
		return fmt.Errorf("console websocket is not connected")
	}
	return ws.SendCommand(command)
}

// SendServerPowerWS sends a power action through WebSocket
func (a *App) SendServerPowerWS(signal string) error {
	if err := a.checkSessionLock(); err != nil {
		return err
	}
	a.wsMu.Lock()
	ws := a.activeConsoleWS
	a.wsMu.Unlock()

	if ws == nil {
		return fmt.Errorf("console websocket is not connected")
	}
	return ws.SendPower(signal)
}

// DisconnectServerConsoleByID closes the WebSocket console for a specific server without disturbing other open servers.
func (a *App) DisconnectServerConsoleByID(serverID string) {
	a.wsMu.Lock()
	var toClose []*managedConsoleWS
	for k, entry := range a.wsConns {
		if entry != nil && entry.serverID == serverID {
			toClose = append(toClose, entry)
			delete(a.wsConns, k)
		}
	}
	if a.activeConsoleServer == serverID {
		a.activeConsoleWS = nil
		a.activeConsoleServer = ""
		for _, entry := range a.wsConns {
			if entry != nil && entry.ws != nil {
				a.activeConsoleWS = entry.ws
				a.activeConsoleServer = entry.serverID
				break
			}
		}
	}
	a.wsMu.Unlock()

	for _, entry := range toClose {
		if entry.listener != nil {
			entry.listener.Stop()
		}
		if entry.ws != nil {
			entry.ws.Close()
		}
	}
}

// DisconnectServerConsole closes all active WebSocket consoles
func (a *App) DisconnectServerConsole() {
	a.disconnectServerConsole()
}

func (a *App) disconnectServerConsole() {
	a.wsMu.Lock()
	var toClose []*managedConsoleWS
	for k, entry := range a.wsConns {
		if entry != nil {
			toClose = append(toClose, entry)
		}
		delete(a.wsConns, k)
	}
	legacyWS := a.activeConsoleWS
	a.activeConsoleWS = nil
	a.activeConsoleServer = ""
	a.wsMu.Unlock()

	closedAny := false
	for _, entry := range toClose {
		if entry.listener != nil {
			entry.listener.Stop()
		}
		if entry.ws != nil {
			if entry.ws == legacyWS {
				closedAny = true
			}
			entry.ws.Close()
		}
	}
	if legacyWS != nil && !closedAny {
		legacyWS.Close()
	}
}
