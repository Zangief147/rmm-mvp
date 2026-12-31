package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestEnroll(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/enroll" || r.Method != http.MethodPost {
			t.Fatalf("unexpected request: %s %s", r.Method, r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(State{DeviceID: "device-1", DeviceSecret: "secret-1"})
	}))
	defer server.Close()

	state, err := NewClient(server.URL).Enroll(context.Background(), "test-token", Telemetry{
		Hostname: "host", OS: "linux", OSVersion: "1", Arch: "amd64",
	})
	if err != nil {
		t.Fatal(err)
	}
	if state.DeviceID != "device-1" || state.DeviceSecret != "secret-1" {
		t.Fatalf("unexpected state: %+v", state)
	}
}
