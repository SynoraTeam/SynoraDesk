package resource

import (
	"context"
	"runtime"
	"sync/atomic"
	"testing"
	"time"
)

func TestResourceManagerBoundedPoolAndSnapshot(t *testing.T) {
	baselineGoroutines := runtime.NumGoroutine()
	mgr := NewManager(4)

	var current atomic.Int32
	var maxObserved atomic.Int32

	mgr.RunBounded(context.Background(), 80, func(ctx context.Context, idx int) {
		c := current.Add(1)
		for {
			prev := maxObserved.Load()
			if c <= prev || maxObserved.CompareAndSwap(prev, c) {
				break
			}
		}
		time.Sleep(2 * time.Millisecond)
		current.Add(-1)
	})

	if maxObserved.Load() > 4 {
		t.Fatalf("expected worker concurrency <= 4, observed %d", maxObserved.Load())
	}

	snap := mgr.Snapshot(2)
	if snap.ActiveWebSockets != 2 || snap.WorkerPoolMax != 4 || snap.GoHeapAllocBytes == 0 {
		t.Fatalf("unexpected snapshot: %+v", snap)
	}

	time.Sleep(20 * time.Millisecond)
	afterGoroutines := runtime.NumGoroutine()
	if afterGoroutines > baselineGoroutines+5 {
		t.Fatalf("possible goroutine leak: before=%d after=%d", baselineGoroutines, afterGoroutines)
	}
}

func BenchmarkResourceManagerSubmit(b *testing.B) {
	mgr := NewManager(4)
	ctx := context.Background()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		if err := mgr.Submit(ctx, func(context.Context) {}); err != nil {
			b.Fatal(err)
		}
	}
}
