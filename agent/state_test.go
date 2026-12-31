package main

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestSaveStateIsPrivateAndReloadable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "agent-state.json")
	expected := State{DeviceID: "device-1", DeviceSecret: "test-secret"}
	if err := saveState(path, expected); err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" {
		info, err := os.Stat(path)
		if err != nil {
			t.Fatal(err)
		}
		if info.Mode().Perm() != 0o600 {
			t.Fatalf("expected mode 0600, got %o", info.Mode().Perm())
		}
		if err := os.Chmod(path, 0o644); err != nil {
			t.Fatal(err)
		}
	}

	expected.DeviceSecret = "rotated-test-secret"
	if err := saveState(path, expected); err != nil {
		t.Fatal(err)
	}
	loaded, err := loadState(path)
	if err != nil {
		t.Fatal(err)
	}
	if loaded != expected {
		t.Fatalf("expected %+v, got %+v", expected, loaded)
	}
	if runtime.GOOS != "windows" {
		info, err := os.Stat(path)
		if err != nil {
			t.Fatal(err)
		}
		if info.Mode().Perm() != 0o600 {
			t.Fatalf("expected mode 0600 after rotation, got %o", info.Mode().Perm())
		}
	}
}

func TestLoadStateMissing(t *testing.T) {
	state, err := loadState(filepath.Join(t.TempDir(), "missing.json"))
	if err != nil {
		t.Fatal(err)
	}
	if state.DeviceID != "" || state.DeviceSecret != "" {
		t.Fatalf("expected empty state, got %+v", state)
	}
}
