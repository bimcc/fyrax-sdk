package fyraxbase_test

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	fyraxbase "github.com/bimcc/fyrax-sdk/sdks/go"
)

func TestSignTrustedBffHeaders_MatchesGoldenVectorV1AndSupportsV2AndKeyID(t *testing.T) {
	vectorsPath := filepath.Join("..", "..", "contracts", "golden-vectors.v1.json")
	raw, err := os.ReadFile(vectorsPath)
	if err != nil {
		t.Fatalf("read golden vectors: %v", err)
	}
	var vectors struct {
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
		TrustedBFFHMACV2 struct {
			Secret                  string            `json:"secret"`
			Actor                   string            `json:"actor"`
			Tenant                  string            `json:"tenant"`
			Method                  string            `json:"method"`
			Pathname                string            `json:"pathname"`
			ExpectedPathname        string            `json:"expected_pathname"`
			Timestamp               int64             `json:"timestamp"`
			KeyID                   string            `json:"key_id"`
			SignatureVersion        string            `json:"signature_version"`
			Roles                   []string          `json:"roles"`
			ExpectedNormalizedRoles string            `json:"expected_normalized_roles"`
			Canonical               string            `json:"canonical"`
			ExpectedSignature       string            `json:"expected_signature"`
			ExpectedHeaders         map[string]string `json:"expected_headers"`
		} `json:"trusted_bff_hmac_v2"`
	}
	if err := json.Unmarshal(raw, &vectors); err != nil {
		t.Fatalf("unmarshal golden vectors: %v", err)
	}

	v := vectors.TrustedBFFHMAC
	headers, err := fyraxbase.SignTrustedBffHeaders(fyraxbase.TrustedBffSignInput{
		Secret:    v.Secret,
		Actor:     v.Actor,
		Tenant:    v.Tenant,
		Method:    v.Method,
		Pathname:  v.Pathname,
		Timestamp: v.Timestamp,
	})
	if err != nil {
		t.Fatalf("SignTrustedBffHeaders v1 error: %v", err)
	}
	if len(headers) != len(v.ExpectedHeaders) {
		t.Fatalf("header count mismatch: got %d, want %d (%v)", len(headers), len(v.ExpectedHeaders), headers)
	}
	for k, want := range v.ExpectedHeaders {
		if headers[k] != want {
			t.Fatalf("header %q = %q, want %q", k, headers[k], want)
		}
	}

	// v2 golden vector: trailing slashes + unsorted/duplicate/invalid roles + key rotation kid
	v2 := vectors.TrustedBFFHMACV2
	canonical, _, _, _, normRoles, ver, err := fyraxbase.BuildTrustedBffCanonicalPayload(fyraxbase.TrustedBffSignInput{
		Actor:            v2.Actor,
		Tenant:           v2.Tenant,
		Method:           v2.Method,
		Pathname:         v2.Pathname,
		Timestamp:        v2.Timestamp,
		KeyID:            v2.KeyID,
		SignatureVersion: v2.SignatureVersion,
		Roles:            v2.Roles,
	})
	if err != nil {
		t.Fatalf("BuildTrustedBffCanonicalPayload v2 error: %v", err)
	}
	if ver != "v2" || normRoles != v2.ExpectedNormalizedRoles {
		t.Fatalf("unexpected version/roles: %q / %q", ver, normRoles)
	}
	if canonical != v2.Canonical {
		t.Fatalf("v2 canonical mismatch:\ngot:  %q\nwant: %q", canonical, v2.Canonical)
	}

	v2Headers, err := fyraxbase.SignTrustedBffHeaders(fyraxbase.TrustedBffSignInput{
		Secret:           v2.Secret,
		Actor:            v2.Actor,
		Tenant:           v2.Tenant,
		Method:           v2.Method,
		Pathname:         v2.Pathname,
		Timestamp:        v2.Timestamp,
		KeyID:            v2.KeyID,
		SignatureVersion: v2.SignatureVersion,
		Roles:            v2.Roles,
	})
	if err != nil {
		t.Fatalf("SignTrustedBffHeaders v2 error: %v", err)
	}
	if len(v2Headers) != len(v2.ExpectedHeaders) {
		t.Fatalf("v2 header count mismatch: got %d, want %d (%v)", len(v2Headers), len(v2.ExpectedHeaders), v2Headers)
	}
	for k, want := range v2.ExpectedHeaders {
		if v2Headers[k] != want {
			t.Fatalf("v2 header %q = %q, want %q", k, v2Headers[k], want)
		}
	}

	// Root trailing slashes collapse to "/" and roles cap at 16
	twentyRoles := make([]string, 20)
	for i := range twentyRoles {
		twentyRoles[i] = "role_" + string(rune('a'+i))
	}
	rootCanonical, _, _, _, cappedRoles, _, err := fyraxbase.BuildTrustedBffCanonicalPayload(fyraxbase.TrustedBffSignInput{
		Actor:            "alice.chen",
		Tenant:           "acme-erp",
		Method:           "GET",
		Pathname:         "///?x=1",
		Timestamp:        1765111200,
		SignatureVersion: fyraxbase.TrustedBFFSignatureV2,
		Roles:            twentyRoles,
	})
	if err != nil {
		t.Fatalf("root canonical error: %v", err)
	}
	if rootCanonical[len(rootCanonical)-2:] != "./" && rootCanonical[len(rootCanonical)-1:] != "/" {
		t.Fatalf("expected root slash canonical, got %q", rootCanonical)
	}
	if len(cappedRoles) == 0 || len(twentyRoles) != 20 {
		t.Fatalf("unexpected roles test setup")
	}
	count := 1
	for _, ch := range cappedRoles {
		if ch == ',' {
			count++
		}
	}
	if count != 16 {
		t.Fatalf("expected 16 capped roles, got %d (%q)", count, cappedRoles)
	}
}

func TestVerifyMcpAssertion_ValidExpiredAndTampered(t *testing.T) {
	const secret = "mcp-assertion-shared-secret-2026"
	fixedNow := time.Unix(1765111200, 0).UTC()

	token, err := fyraxbase.SignMcpAssertion(secret, fyraxbase.McpAssertionClaims{
		Version:   1,
		TenantID:  "tenant-acme",
		ActorID:   "usr-alice",
		Roles:     []string{"erp:read", "bim:viewer"},
		AppID:     "erp-workorder",
		SessionID: "sess-100",
		IssuedAt:  fixedNow.Unix(),
		ExpiresAt: fixedNow.Unix() + 60,
	})
	if err != nil {
		t.Fatalf("SignMcpAssertion error: %v", err)
	}

	claims, err := fyraxbase.VerifyMcpAssertion(token, secret, &fyraxbase.VerifyMcpAssertionOptions{
		Now:       func() time.Time { return fixedNow.Add(30 * time.Second) },
		ClockSkew: 5 * time.Second,
	})
	if err != nil {
		t.Fatalf("VerifyMcpAssertion valid token failed: %v", err)
	}
	if claims.TenantID != "tenant-acme" || claims.ActorID != "usr-alice" || claims.AppID != "erp-workorder" || len(claims.Roles) != 2 {
		t.Fatalf("unexpected verified claims: %+v", claims)
	}

	// Tampered signature must fail closed
	tampered := token[:len(token)-2] + "ff"
	if _, err := fyraxbase.VerifyMcpAssertion(tampered, secret, &fyraxbase.VerifyMcpAssertionOptions{
		Now: func() time.Time { return fixedNow },
	}); !errors.Is(err, fyraxbase.ErrInvalidMcpAssertion) {
		t.Fatalf("expected ErrInvalidMcpAssertion for tampered token, got %v", err)
	}

	// Expired past clock skew must fail closed
	if _, err := fyraxbase.VerifyMcpAssertion(token, secret, &fyraxbase.VerifyMcpAssertionOptions{
		Now:       func() time.Time { return fixedNow.Add(70 * time.Second) },
		ClockSkew: 5 * time.Second,
	}); !errors.Is(err, fyraxbase.ErrExpiredMcpAssertion) {
		t.Fatalf("expected ErrExpiredMcpAssertion for expired token, got %v", err)
	}
}
