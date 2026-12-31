package main

import (
	"os"
	"runtime"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/mem"
)

type Service struct {
	Name   string `json:"name"`
	Status string `json:"status"`
}

type Telemetry struct {
	Hostname      string    `json:"hostname"`
	OS            string    `json:"os"`
	OSVersion     string    `json:"os_version"`
	Arch          string    `json:"arch"`
	CPUPercent    float64   `json:"cpu_percent"`
	MemoryPercent float64   `json:"memory_percent"`
	DiskPercent   float64   `json:"disk_percent"`
	UptimeSeconds int64     `json:"uptime_seconds"`
	Services      []Service `json:"services"`
}

func CollectTelemetry(mock bool) (Telemetry, error) {
	hostname, err := os.Hostname()
	if err != nil {
		return Telemetry{}, err
	}
	telemetry := Telemetry{
		Hostname: hostname,
		OS:       runtime.GOOS,
		Arch:     runtime.GOARCH,
		Services: []Service{},
	}
	if mock {
		telemetry.OSVersion = "mock-os"
		telemetry.CPUPercent = 23.5
		telemetry.MemoryPercent = 41.2
		telemetry.DiskPercent = 42.0
		telemetry.UptimeSeconds = 3600
		telemetry.Services = []Service{{Name: "mock-service", Status: "running"}}
		return telemetry, nil
	}

	info, err := host.Info()
	if err != nil {
		return Telemetry{}, err
	}
	telemetry.OSVersion = info.PlatformVersion
	uptime, err := host.Uptime()
	if err == nil {
		telemetry.UptimeSeconds = int64(uptime)
	}
	cpuPercent, err := cpu.Percent(0, false)
	if err == nil && len(cpuPercent) > 0 {
		telemetry.CPUPercent = cpuPercent[0]
	}
	memory, err := mem.VirtualMemory()
	if err != nil {
		return Telemetry{}, err
	}
	telemetry.MemoryPercent = memory.UsedPercent
	diskPath := "/"
	if runtime.GOOS == "windows" {
		diskPath = `C:\`
	}
	diskUsage, err := disk.Usage(diskPath)
	if err != nil {
		return Telemetry{}, err
	}
	telemetry.DiskPercent = diskUsage.UsedPercent
	return telemetry, nil
}
