//go:build windows

package resource

import (
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

type processMemoryCountersEx struct {
	CB                         uint32
	PageFaultCount             uint32
	PeakWorkingSetSize         uintptr
	WorkingSetSize             uintptr
	QuotaPeakPagedPoolUsage    uintptr
	QuotaPagedPoolUsage        uintptr
	QuotaPeakNonPagedPoolUsage uintptr
	QuotaNonPagedPoolUsage     uintptr
	PagefileUsage              uintptr
	PeakPagefileUsage          uintptr
	PrivateUsage               uintptr
}

var (
	dllPsapi                 = windows.NewLazySystemDLL("psapi.dll")
	procGetProcessMemoryInfo = dllPsapi.NewProc("GetProcessMemoryInfo")
)

func readProcessMemoryBytes() (workingSet uint64, privateBytes uint64) {
	handle := windows.CurrentProcess()
	var pmc processMemoryCountersEx
	pmc.CB = uint32(unsafe.Sizeof(pmc))
	r1, _, _ := procGetProcessMemoryInfo.Call(
		uintptr(handle),
		uintptr(unsafe.Pointer(&pmc)),
		uintptr(pmc.CB),
	)
	if r1 != 0 {
		return uint64(pmc.WorkingSetSize), uint64(pmc.PrivateUsage)
	}
	return 0, 0
}

func readProcessCPUTime() (time.Duration, bool) {
	handle := windows.CurrentProcess()
	var creation, exit, kernel, user windows.Filetime
	err := syscall.GetProcessTimes(syscall.Handle(handle), (*syscall.Filetime)(unsafe.Pointer(&creation)), (*syscall.Filetime)(unsafe.Pointer(&exit)), (*syscall.Filetime)(unsafe.Pointer(&kernel)), (*syscall.Filetime)(unsafe.Pointer(&user)))
	if err != nil {
		return 0, false
	}
	kNs := (uint64(kernel.HighDateTime)<<32 | uint64(kernel.LowDateTime)) * 100
	uNs := (uint64(user.HighDateTime)<<32 | uint64(user.LowDateTime)) * 100
	return time.Duration(kNs + uNs), true
}
