package resource

import (
	"context"
	"runtime"
	"sync"
	"sync/atomic"
	"time"
)

// DiagnosticsSnapshot holds live process, Go runtime, and application resource metrics.
type DiagnosticsSnapshot struct {
	ProcessWorkingSetBytes uint64  `json:"processWorkingSetBytes"`
	ProcessPrivateBytes    uint64  `json:"processPrivateBytes"`
	GoHeapAllocBytes       uint64  `json:"goHeapAllocBytes"`
	GoHeapSysBytes         uint64  `json:"goHeapSysBytes"`
	GoStackInuseBytes      uint64  `json:"goStackInuseBytes"`
	GoGCCycles             uint32  `json:"goGCCycles"`
	CPUPercent             float64 `json:"cpuPercent"`
	Goroutines             int     `json:"goroutines"`
	ActiveWebSockets       int     `json:"activeWebSockets"`
	ActiveFileTransfers    int64   `json:"activeFileTransfers"`
	PendingTasks           int64   `json:"pendingTasks"`
	WorkerPoolActive       int64   `json:"workerPoolActive"`
	WorkerPoolMax          int     `json:"workerPoolMax"`
	CapturedAt             string  `json:"capturedAt"`
}

// Manager tracks process/runtime resource usage and bounds concurrent background work.
type Manager struct {
	maxWorkers      int
	sem             chan struct{}
	pendingTasks    atomic.Int64
	activeWorkers   atomic.Int64
	activeTransfers atomic.Int64

	cpuMu        sync.Mutex
	lastWallTime time.Time
	lastCPUTime  time.Duration
}

// NewManager creates a resource manager with a bounded worker pool.
func NewManager(maxWorkers int) *Manager {
	if maxWorkers <= 0 {
		maxWorkers = 4
	}
	return &Manager{
		maxWorkers: maxWorkers,
		sem:        make(chan struct{}, maxWorkers),
	}
}

// Submit runs fn in the bounded worker pool, respecting context cancellation.
func (m *Manager) Submit(ctx context.Context, fn func(context.Context)) error {
	m.pendingTasks.Add(1)
	defer m.pendingTasks.Add(-1)

	select {
	case m.sem <- struct{}{}:
		m.activeWorkers.Add(1)
		defer func() {
			m.activeWorkers.Add(-1)
			<-m.sem
		}()
		fn(ctx)
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// RunBounded executes up to maxWorkers concurrent tasks over items [0..count) and waits for completion.
func (m *Manager) RunBounded(ctx context.Context, count int, fn func(ctx context.Context, index int)) {
	if count <= 0 {
		return
	}
	var wg sync.WaitGroup
	for i := 0; i < count; i++ {
		idx := i
		wg.Add(1)
		go func() {
			defer wg.Done()
			_ = m.Submit(ctx, func(taskCtx context.Context) {
				fn(taskCtx, idx)
			})
		}()
	}
	wg.Wait()
}

func (m *Manager) IncTransfers() { m.activeTransfers.Add(1) }
func (m *Manager) DecTransfers() { m.activeTransfers.Add(-1) }

// Snapshot returns current OS process memory, Go heap, CPU %, goroutines, and active counts.
func (m *Manager) Snapshot(activeWebSockets int) DiagnosticsSnapshot {
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)

	workingSet, privateBytes := readProcessMemoryBytes()
	cpuPct := m.sampleCPUPercent()

	return DiagnosticsSnapshot{
		ProcessWorkingSetBytes: workingSet,
		ProcessPrivateBytes:    privateBytes,
		GoHeapAllocBytes:       mem.HeapAlloc,
		GoHeapSysBytes:         mem.HeapSys,
		GoStackInuseBytes:      mem.StackInuse,
		GoGCCycles:             mem.NumGC,
		CPUPercent:             cpuPct,
		Goroutines:             runtime.NumGoroutine(),
		ActiveWebSockets:       activeWebSockets,
		ActiveFileTransfers:    m.activeTransfers.Load(),
		PendingTasks:           m.pendingTasks.Load(),
		WorkerPoolActive:       m.activeWorkers.Load(),
		WorkerPoolMax:          m.maxWorkers,
		CapturedAt:             time.Now().Format(time.RFC3339),
	}
}

func (m *Manager) sampleCPUPercent() float64 {
	cpuTime, ok := readProcessCPUTime()
	if !ok {
		return 0
	}
	now := time.Now()

	m.cpuMu.Lock()
	defer m.cpuMu.Unlock()

	if m.lastWallTime.IsZero() {
		m.lastWallTime = now
		m.lastCPUTime = cpuTime
		return 0
	}

	wallDelta := now.Sub(m.lastWallTime)
	cpuDelta := cpuTime - m.lastCPUTime
	m.lastWallTime = now
	m.lastCPUTime = cpuTime

	if wallDelta <= 0 || cpuDelta < 0 {
		return 0
	}
	cpus := float64(runtime.NumCPU())
	if cpus <= 0 {
		cpus = 1
	}
	pct := (float64(cpuDelta) / float64(wallDelta) / cpus) * 100.0
	if pct < 0 {
		return 0
	}
	if pct > 100 {
		return 100
	}
	return pct
}
