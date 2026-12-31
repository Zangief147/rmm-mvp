package main

import (
	"context"
	"encoding/json"
	"fmt"
)

func Execute(ctx context.Context, job Job, mock bool, telemetry Telemetry) JobResult {
	if mock {
		return executeMock(job, telemetry)
	}
	switch job.Operation {
	case "system.info":
		return jsonResult(telemetry)
	case "disk.check":
		return jsonResult(map[string]any{"disk_percent": telemetry.DiskPercent})
	default:
		return failure("operation blocked by agent allowlist")
	}
}

func executeMock(job Job, telemetry Telemetry) JobResult {
	switch job.Operation {
	case "system.info":
		return jsonResult(telemetry)
	case "disk.check":
		return jsonResult(map[string]any{"disk_percent": telemetry.DiskPercent, "warning_percent": job.Payload["warning_percent"]})
	case "mock.echo":
		return jsonResult(job.Payload)
	case "service.status":
		return jsonResult(telemetry.Services)
	case "script.run":
		name, _ := job.Payload["script"].(string)
		if name == "" {
			return failure("script name is required")
		}
		return success(fmt.Sprintf("mock script %s executed", name))
	default:
		return failure("unknown operation")
	}
}

func jsonResult(value any) JobResult {
	encoded, err := json.Marshal(value)
	if err != nil {
		return failure(err.Error())
	}
	return success(string(encoded))
}

func success(stdout string) JobResult {
	exitCode := 0
	return JobResult{Status: "succeeded", ExitCode: &exitCode, Stdout: stdout}
}

func failure(message string) JobResult {
	exitCode := 1
	return JobResult{Status: "failed", ExitCode: &exitCode, Stderr: message}
}
