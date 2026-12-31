package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

func main() {
	controlPlaneURL := getenv("CONTROL_PLANE_URL", "http://127.0.0.1:3001")
	enrollmentToken := os.Getenv("ENROLLMENT_TOKEN")
	stateFile := getenv("DEVICE_STATE_FILE", "rmm-agent.state.json")
	mockMode := getenv("MOCK_MODE", "true") != "false"
	pollInterval := time.Duration(parseDuration("POLL_INTERVAL", 2*time.Second))
	heartbeatInterval := time.Duration(parseDuration("HEARTBEAT_INTERVAL", 30*time.Second))

	client := NewClient(controlPlaneURL)
	state, err := loadState(stateFile)
	if err != nil {
		log.Printf("cannot load state: %v", err)
		return
	}
	if state.DeviceID == "" {
		if enrollmentToken == "" {
			log.Fatal("ENROLLMENT_TOKEN is required for first enrollment")
		}
		telemetry, err := CollectTelemetry(mockMode)
		if err != nil {
			log.Fatal(err)
		}
		state, err = client.Enroll(context.Background(), enrollmentToken, telemetry)
		if err != nil {
			log.Fatal(err)
		}
		if err := saveState(stateFile, state); err != nil {
			log.Fatal(err)
		}
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	log.Printf("agent started device=%s mock=%t", state.DeviceID, mockMode)

	pollTicker := time.NewTicker(pollInterval)
	heartbeatTicker := time.NewTicker(heartbeatInterval)
	defer pollTicker.Stop()
	defer heartbeatTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-heartbeatTicker.C:
			telemetry, err := CollectTelemetry(mockMode)
			if err != nil {
				log.Printf("telemetry: %v", err)
				continue
			}
			if err := client.Heartbeat(ctx, state.DeviceSecret, telemetry); err != nil {
				log.Printf("heartbeat: %v", err)
			}
		case <-pollTicker.C:
			job, err := client.PollJob(ctx, state.DeviceSecret)
			if err != nil {
				log.Printf("poll: %v", err)
				continue
			}
			if job == nil {
				continue
			}
			telemetry, err := CollectTelemetry(mockMode)
			if err != nil {
				log.Printf("telemetry: %v", err)
				continue
			}
			timeout := time.Duration(job.TimeoutMS) * time.Millisecond
			if timeout <= 0 {
				timeout = 30 * time.Second
			}
			jobCtx, cancel := context.WithTimeout(ctx, timeout)
			result := Execute(jobCtx, *job, mockMode, telemetry)
			cancel()
			if err := client.SendResult(ctx, state.DeviceSecret, job.ID, result); err != nil {
				log.Printf("result: %v", err)
			}
		}
	}
}

func getenv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func parseDuration(key string, fallback time.Duration) time.Duration {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	parsed, err := time.ParseDuration(value)
	if err != nil {
		return fallback
	}
	return parsed
}

func loadState(path string) (State, error) {
	encoded, err := os.ReadFile(filepath.Clean(path))
	if errors.Is(err, os.ErrNotExist) {
		return State{}, nil
	}
	if err != nil {
		return State{}, err
	}
	var state State
	if err := json.Unmarshal(encoded, &state); err != nil {
		return State{}, err
	}
	return state, nil
}

func saveState(path string, state State) error {
	encoded, err := json.Marshal(state)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Clean(path), encoded, 0o600)
}
