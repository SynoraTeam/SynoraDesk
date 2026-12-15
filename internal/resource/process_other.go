//go:build !windows

package resource

import "time"

func readProcessMemoryBytes() (workingSet uint64, privateBytes uint64) {
	return 0, 0
}

func readProcessCPUTime() (time.Duration, bool) {
	return 0, false
}
