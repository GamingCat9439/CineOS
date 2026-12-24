package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var ole = syscall.NewLazyDLL("ole32.dll")
var kernel = syscall.NewLazyDLL("kernel32.dll")

func guid(id string) *syscall.GUID {
	p, _ := syscall.UTF16PtrFromString("{" + id + "}")
	g := new(syscall.GUID)
	r, _, _ := ole.NewProc("CLSIDFromString").Call(uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(g)))
	if int32(r) < 0 {
		panic("GUID")
	}
	return g
}

type object struct{ table *[32]uintptr }

//go:uintptrescapes
func (o *object) call(slot int, args ...uintptr) bool {
	if o == nil {
		return false
	}
	hr, _, _ := syscall.SyscallN(o.table[slot], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return int32(hr) >= 0
}
func (o *object) release() { o.call(2) }
func (o *object) query(id string) *object {
	var r *object
	o.call(0, uintptr(unsafe.Pointer(guid(id))), uintptr(unsafe.Pointer(&r)))
	return r
}
func (o *object) activate(id string) *object {
	var r *object
	o.call(3, uintptr(unsafe.Pointer(guid(id))), 23, 0, uintptr(unsafe.Pointer(&r)))
	return r
}
func process(pid uint32) string {
	handle, _, _ := kernel.NewProc("OpenProcess").Call(0x1000, 0, uintptr(pid))
	if handle == 0 {
		return ""
	}
	defer syscall.CloseHandle(syscall.Handle(handle))
	var path [2048]uint16
	size := uint32(len(path))
	ok, _, _ := kernel.NewProc("QueryFullProcessImageNameW").Call(handle, 0, uintptr(unsafe.Pointer(&path[0])), uintptr(unsafe.Pointer(&size)))
	if ok == 0 {
		return ""
	}
	n := strings.ToLower(filepath.Base(syscall.UTF16ToString(path[:])))
	if n == "cineos.exe" {
		return "CineOS"
	}
	if n == "emulator.exe" || strings.HasPrefix(n, "qemu-system-") {
		return "Emulator"
	}
	return ""
}

func main() {
	if len(os.Args) != 2 {
		return
	}
	id, e := strconv.ParseUint(os.Args[1], 10, 32)
	if e != nil || id == 0 || process(uint32(id)) != "Emulator" {
		return
	}
	pid := uint32(id)
	// The parent pipe closes even if the Electron process crashes.
	done := make(chan struct{})
	go func() { io.Copy(io.Discard, os.Stdin); close(done) }()

	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hr, _, _ := ole.NewProc("CoInitializeEx").Call(0, 0)
	if int32(hr) < 0 {
		fmt.Println("Windows audio unavailable")
		return
	}
	defer ole.NewProc("CoUninitialize").Call()
	var devices *object
	hr, _, _ = ole.NewProc("CoCreateInstance").Call(uintptr(unsafe.Pointer(guid("BCDE0395-E52F-467C-8E3D-C4579291692E"))), 0, 1, uintptr(unsafe.Pointer(guid("A95664D2-9614-4F35-A746-DE8DB63617E6"))), uintptr(unsafe.Pointer(&devices)))
	if int32(hr) < 0 {
		fmt.Println("Cannot read devices")
		return
	}
	defer devices.release()
	changed := map[string]*object{}
	defer func() {
		for _, v := range changed {
			v.call(5, 0, 0)
			v.release()
		}
	}()
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	reported := false
	for {
		if process(pid) != "Emulator" {
			return
		}
		if scan(devices, pid, changed) && !reported {
			fmt.Println("ready")
			reported = true
		}
		select {
		case <-done:
			return
		case <-tick.C:
		}
	}
}
func scan(devices *object, target uint32, changed map[string]*object) bool {
	var outputs *object
	var found bool
	// IMMDeviceEnumerator.EnumAudioEndpoints, eRender and DEVICE_STATE_ACTIVE.
	if !devices.call(3, 0, 1, uintptr(unsafe.Pointer(&outputs))) {
		return false
	}
	defer outputs.release()
	var n uint32
	outputs.call(3, uintptr(unsafe.Pointer(&n)))

	for i := uint32(0); i < n; i++ {
		var dev, mgr, list *object
		if !outputs.call(4, uintptr(i), uintptr(unsafe.Pointer(&dev))) {
			continue
		}
		defer dev.release()
		mgr = dev.activate("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F")
		defer mgr.release()
		if !mgr.call(5, uintptr(unsafe.Pointer(&list))) {
			continue
		}
		defer list.release()
		var count uint32
		list.call(3, uintptr(unsafe.Pointer(&count)))
		for j := uint32(0); j < count; j++ {
			var s *object
			if !list.call(4, uintptr(j), uintptr(unsafe.Pointer(&s))) {
				continue
			}
			defer s.release()
			control := s.query("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D")
			defer control.release()
			var pid uint32
			if !control.call(14, uintptr(unsafe.Pointer(&pid))) {
				continue
			}
			if pid != target {
				continue
			}
			// A session instance ID is unique even across audio output switches.
			var id *uint16
			if !control.call(13, uintptr(unsafe.Pointer(&id))) || id == nil {
				continue
			}
			key := syscall.UTF16ToString(unsafe.Slice(id, utf16len(id)))
			ole.NewProc("CoTaskMemFree").Call(uintptr(unsafe.Pointer(id)))
			if key == "" {
				continue
			}
			if changed[key] != nil {
				found = true
				continue
			}
			v := s.query("87CE5498-68D6-44E5-9215-6DA47EF883D8")
			if v == nil {
				continue
			}
			var muted int32
			if v.call(6, uintptr(unsafe.Pointer(&muted))) {
				if muted != 0 {
					found = true
				} else if v.call(5, 1, 0) {
					changed[key] = v
					found = true
					continue
				}
			}
			v.release()
		}
	}
	return found
}
func utf16len(s *uint16) int {
	for n := 0; n < 32768; n++ {
		if *(*uint16)(unsafe.Add(unsafe.Pointer(s), n*2)) == 0 {
			return n
		}
	}
	return 0
}
