package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type Client struct {
	baseURL    string
	httpClient *http.Client
}

type State struct {
	DeviceID     string `json:"device_id"`
	DeviceSecret string `json:"device_secret"`
}

type Job struct {
	ID        string         `json:"id"`
	Operation string         `json:"operation"`
	Payload   map[string]any `json:"payload"`
	TimeoutMS int            `json:"timeout_ms"`
}

type JobResult struct {
	Status   string  `json:"status"`
	ExitCode *int    `json:"exit_code"`
	Stdout   string  `json:"stdout"`
	Stderr   string  `json:"stderr"`
}

func NewClient(baseURL string) *Client {
	return &Client{baseURL: strings.TrimRight(baseURL, "/"), httpClient: &http.Client{Timeout: 15 * time.Second}}
}

func (c *Client) Enroll(ctx context.Context, enrollmentToken string, telemetry Telemetry) (State, error) {
	body := map[string]any{
		"token": enrollmentToken, "hostname": telemetry.Hostname, "os": telemetry.OS,
		"os_version": telemetry.OSVersion, "arch": telemetry.Arch,
	}
	var state State
	err := c.doJSON(ctx, http.MethodPost, "/v1/enroll", "", body, &state)
	return state, err
}

func (c *Client) Heartbeat(ctx context.Context, secret string, telemetry Telemetry) error {
	return c.doJSON(ctx, http.MethodPost, "/v1/agent/heartbeat", secret, telemetry, nil)
}

func (c *Client) PollJob(ctx context.Context, secret string) (*Job, error) {
	var response struct {
		Job *Job `json:"job"`
	}
	if err := c.doJSON(ctx, http.MethodGet, "/v1/agent/jobs", secret, nil, &response); err != nil {
		return nil, err
	}
	return response.Job, nil
}

func (c *Client) SendResult(ctx context.Context, secret, jobID string, result JobResult) error {
	return c.doJSON(ctx, http.MethodPost, "/v1/agent/jobs/"+jobID+"/result", secret, result, nil)
}

func (c *Client) doJSON(ctx context.Context, method, path, secret string, body, output any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, reader)
	if err != nil {
		return err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if secret != "" {
		req.Header.Set("Authorization", "Bearer "+secret)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	responseBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("control plane returned %s: %s", resp.Status, strings.TrimSpace(string(responseBody)))
	}
	if output != nil && len(responseBody) > 0 {
		return json.Unmarshal(responseBody, output)
	}
	return nil
}
