package main

import (
	"context"
	"testing"
)

func TestMockScriptRunIsSimulated(t *testing.T) {
	result := Execute(context.Background(), Job{
		Operation: "script.run",
		Payload:   map[string]any{"script": "disk-check"},
	}, true, Telemetry{})
	if result.Status != "succeeded" || result.ExitCode == nil || *result.ExitCode != 0 {
		t.Fatalf("unexpected result: %+v", result)
	}
}

func TestRealScriptRunIsBlocked(t *testing.T) {
	result := Execute(context.Background(), Job{
		Operation: "script.run",
		Payload:   map[string]any{"script": "disk-check"},
	}, false, Telemetry{})
	if result.Status != "failed" || result.ExitCode == nil || *result.ExitCode != 1 {
		t.Fatalf("expected blocked script, got %+v", result)
	}
}

func TestRealSystemInfoIsAllowed(t *testing.T) {
	result := Execute(context.Background(), Job{Operation: "system.info"}, false, Telemetry{Hostname: "host"})
	if result.Status != "succeeded" {
		t.Fatalf("expected system.info to succeed, got %+v", result)
	}
}
