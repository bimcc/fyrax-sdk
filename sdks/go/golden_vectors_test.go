package fyraxbase_test

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestGoldenVectors_TrustedBFF_HMAC_And_Contracts(t *testing.T) {
	vectorsPath := filepath.Join("..", "..", "contracts", "golden-vectors.v1.json")
	raw, err := os.ReadFile(vectorsPath)
	if err != nil {
		t.Fatalf("read golden vectors %s: %v", vectorsPath, err)
	}

	var vectors struct {
		SchemaVersion  string `json:"schema_version"`
		Protocol       string `json:"protocol"`
		TrustedBFFHMAC struct {
			Secret            string            `json:"secret"`
			Actor             string            `json:"actor"`
			Tenant            string            `json:"tenant"`
			Method            string            `json:"method"`
			Pathname          string            `json:"pathname"`
			Timestamp         int64             `json:"timestamp"`
			Canonical         string            `json:"canonical"`
			ExpectedSignature string            `json:"expected_signature"`
			ExpectedHeaders   map[string]string `json:"expected_headers"`
		} `json:"trusted_bff_hmac"`
		SSEFrames []struct {
			Event string         `json:"event"`
			Raw   string         `json:"raw"`
			Data  map[string]any `json:"data"`
		} `json:"sse_frames"`
		SessionArchivePatch struct {
			Method    string          `json:"method"`
			SessionID string          `json:"session_id"`
			Pathname  string          `json:"pathname"`
			Payload   map[string]bool `json:"payload"`
		} `json:"session_archive_patch"`
	}
	if err := json.Unmarshal(raw, &vectors); err != nil {
		t.Fatalf("unmarshal golden vectors: %v", err)
	}

	v := vectors.TrustedBFFHMAC
	canonical := fmt.Sprintf("%d.%s.%s.%s.%s", v.Timestamp, v.Tenant, v.Actor, strings.ToUpper(v.Method), v.Pathname)
	if canonical != v.Canonical {
		t.Fatalf("canonical mismatch:\ngot:  %q\nwant: %q", canonical, v.Canonical)
	}

	mac := hmac.New(sha256.New, []byte(v.Secret))
	mac.Write([]byte(canonical))
	gotSig := "sha256=" + hex.EncodeToString(mac.Sum(nil))
	if gotSig != v.ExpectedSignature {
		t.Fatalf("HMAC-SHA256 mismatch:\ngot:  %s\nwant: %s", gotSig, v.ExpectedSignature)
	}
	if v.ExpectedHeaders["X-Fyra-Signature"] != gotSig {
		t.Fatalf("expected_headers signature mismatch: %q vs %q", v.ExpectedHeaders["X-Fyra-Signature"], gotSig)
	}

	wantEvents := []string{"run.started", "tool.call", "tool.result", "message.delta", "run.completed"}
	if len(vectors.SSEFrames) != len(wantEvents) {
		t.Fatalf("expected %d sse_frames, got %d", len(wantEvents), len(vectors.SSEFrames))
	}
	for i, wantEv := range wantEvents {
		if vectors.SSEFrames[i].Event != wantEv {
			t.Fatalf("sse_frames[%d].event = %q, want %q", i, vectors.SSEFrames[i].Event, wantEv)
		}
	}
	if gotTool, _ := vectors.SSEFrames[2].Data["tool_name"].(string); gotTool != "scope_context_read" {
		t.Fatalf("sse_frames[2].data.tool_name = %q, want scope_context_read", gotTool)
	}
	if !vectors.SessionArchivePatch.Payload["archived"] || !vectors.SessionArchivePatch.Payload["pinned"] {
		t.Fatalf("unexpected session_archive_patch payload: %+v", vectors.SessionArchivePatch.Payload)
	}
}
