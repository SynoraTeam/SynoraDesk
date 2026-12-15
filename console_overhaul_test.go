package main

import (
	"runtime"
	"sync/atomic"
	"testing"
	"time"
)

func TestConsoleListenerBoundedBackpressureAndStop(t *testing.T) {
	baselineGoroutines := runtime.NumGoroutine()
	var emittedLines atomic.Uint64
	var emittedDropped atomic.Uint64

	cl := &consoleListener{
		serverID: "stress-srv",
		emitFn: func(eventName string, data ...interface{}) {
			if eventName == "server:console:stress-srv" && len(data) > 0 {
				if batch, ok := data[0].([]string); ok {
					emittedLines.Add(uint64(len(batch)))
				}
			} else if eventName == "server:console-dropped:stress-srv" && len(data) > 0 {
				if d, ok := data[0].(uint64); ok {
					emittedDropped.Add(d)
				}
			}
		},
	}

	// Ingest 100,000 lines rapidly to verify strict queue bound and zero data-accounting loss
	for i := 0; i < 100_000; i++ {
		cl.OnConsoleOutput("[INFO] High-frequency server log line for stress testing")
	}

	cl.mu.Lock()
	pendingLen := len(cl.pending)
	pendingDropped := cl.dropped
	cl.mu.Unlock()

	if pendingLen > maxPendingConsoleLines {
		t.Fatalf("pending queue exceeded cap: got %d, max %d", pendingLen, maxPendingConsoleLines)
	}
	totalAccounted := emittedLines.Load() + emittedDropped.Load() + uint64(pendingLen) + pendingDropped
	if totalAccounted != 100_000 {
		t.Fatalf("line accounting mismatch: emitted=%d droppedEmitted=%d pending=%d pendingDropped=%d total=%d",
			emittedLines.Load(), emittedDropped.Load(), pendingLen, pendingDropped, totalAccounted)
	}

	cl.Stop()
	time.Sleep(30 * time.Millisecond)

	cl.mu.Lock()
	if !cl.closed || cl.pending != nil {
		cl.mu.Unlock()
		t.Fatal("expected consoleListener to be closed and cleared after Stop()")
	}
	cl.mu.Unlock()

	if after := runtime.NumGoroutine(); after > baselineGoroutines+5 {
		t.Fatalf("possible goroutine leak: before=%d after=%d", baselineGoroutines, after)
	}
}

func BenchmarkConsoleListenerIngest100k(b *testing.B) {
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		cl := &consoleListener{serverID: "bench"}
		for j := 0; j < 100_000; j++ {
			cl.OnConsoleOutput("[INFO] Benchmark console output line 1234567890")
		}
		cl.Stop()
	}
}
