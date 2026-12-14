package main

import (
	"bufio"
	"bytes"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSidecar_HealthzZeroSecret(t *testing.T) {
	secret := "super-secret-hmac-value-never-leak"
	s, err := NewSidecar(Config{
		HarnessUpstreamURL: "http://127.0.0.1:8787",
		BffHMACSecret:      secret,
		BffKeyID:           "kid-1",
		SignatureVersion:   "v2",
	})
	if err != nil {
		t.Fatalf("NewSidecar error: %v", err)
	}

	rec := httptest.NewRecorder()
	s.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	bodyStr := rec.Body.String()
	if strings.Contains(bodyStr, secret) {
		t.Fatalf("healthz leaked HMAC secret!")
	}
	var payload map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode healthz JSON: %v", err)
	}
	if payload["ok"] != true || payload["signatureVersion"] != "v2" || payload["keyIdConfigured"] != true {
		t.Fatalf("unexpected healthz payload: %+v", payload)
	}
}

func TestSidecar_HarnessProxy_StripsCredentials_SignsHMAC_ForwardsHeaders_AndFlushesSSE(t *testing.T) {
	// Load golden vector to assert exact v1 HMAC match through live reverse proxy
	vectorsPath := filepath.Join("..", "..", "contracts", "golden-vectors.v1.json")
	rawVec, err := os.ReadFile(vectorsPath)
	if err != nil {
		t.Fatalf("read golden vectors: %v", err)
	}
	var vectors struct {
		TrustedBFFHMAC struct {
			Secret            string `json:"secret"`
			Actor             string `json:"actor"`
			Tenant            string `json:"tenant"`
			Method            string `json:"method"`
			Pathname          string `json:"pathname"`
			Timestamp         int64  `json:"timestamp"`
			ExpectedSignature string `json:"expected_signature"`
		} `json:"trusted_bff_hmac"`
	}
	if err := json.Unmarshal(rawVec, &vectors); err != nil {
		t.Fatalf("parse golden vectors: %v", err)
	}
	gv := vectors.TrustedBFFHMAC

	chunk2Gate := make(chan struct{})
	var gotHeaders http.Header

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotHeaders = r.Header.Clone()
		w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		flusher, _ := w.(http.Flusher)
		_, _ = io.WriteString(w, "event: message.delta\ndata: {\"delta\":\"chunk1\"}\n\n")
		if flusher != nil {
			flusher.Flush()
		}
		select {
		case <-chunk2Gate:
		case <-time.After(3 * time.Second):
		}
		_, _ = io.WriteString(w, "event: run.completed\ndata: {\"run_id\":\"r1\"}\n\n")
		if flusher != nil {
			flusher.Flush()
		}
	}))
	defer upstream.Close()

	sidecar, err := NewSidecar(Config{
		HarnessUpstreamURL: upstream.URL,
		BffHMACSecret:      gv.Secret,
		SignatureVersion:   "v1",
		Now:                func() time.Time { return time.Unix(gv.Timestamp, 0).UTC() },
	})
	if err != nil {
		t.Fatalf("NewSidecar error: %v", err)
	}
	proxySrv := httptest.NewServer(sidecar)
	defer proxySrv.Close()

	req, err := http.NewRequest(http.MethodPost, proxySrv.URL+gv.Pathname, strings.NewReader(`{"prompt":"hello"}`))
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	// Browser-supplied forbidden headers must be stripped; allowed headers & sidecar identity preserved
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer stolen-browser-jwt")
	req.Header.Set("Cookie", "session=browser-cookie")
	req.Header.Set("x-deepseek-api-key", "sk-forbidden-key")
	req.Header.Set("x-custom-secret", "should-be-stripped")
	req.Header.Set("Idempotency-Key", "idem-sidecar-12345")
	req.Header.Set("X-Fyra-Data-Class", "confidential")
	req.Header.Set("X-Fyra-Scope-Key", "erp:ws-1")
	req.Header.Set("X-Sidecar-Actor", gv.Actor)
	req.Header.Set("X-Sidecar-Tenant", gv.Tenant)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("do request: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
	if resp.Header.Get("X-Accel-Buffering") != "no" {
		t.Fatalf("expected X-Accel-Buffering=no for SSE response, got %q", resp.Header.Get("X-Accel-Buffering"))
	}

	// Prove zero-buffering SSE: chunk 1 arrives BEFORE chunk2Gate is closed!
	reader := bufio.NewReader(resp.Body)
	line1, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(line1, "event: message.delta") {
		t.Fatalf("expected immediate SSE chunk 1, got %q (err=%v)", line1, err)
	}
	line2, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(line2, "chunk1") {
		t.Fatalf("expected chunk1 data line, got %q (err=%v)", line2, err)
	}
	close(chunk2Gate)
	rest, _ := io.ReadAll(reader)
	if !strings.Contains(string(rest), "event: run.completed") {
		t.Fatalf("expected run.completed in trailing SSE, got %q", string(rest))
	}

	// Verify upstream saw exact Golden Vector HMAC signature and stripped credentials
	if gotHeaders.Get("X-Fyra-Signature") != gv.ExpectedSignature {
		t.Fatalf("signature mismatch:\ngot:  %s\nwant: %s", gotHeaders.Get("X-Fyra-Signature"), gv.ExpectedSignature)
	}
	if gotHeaders.Get("Authorization") != "" || gotHeaders.Get("Cookie") != "" ||
		gotHeaders.Get("x-deepseek-api-key") != "" || gotHeaders.Get("x-custom-secret") != "" ||
		gotHeaders.Get("X-Sidecar-Actor") != "" {
		t.Fatalf("forbidden/internal header leaked upstream: %v", gotHeaders)
	}
	if gotHeaders.Get("Idempotency-Key") != "idem-sidecar-12345" ||
		gotHeaders.Get("X-Fyra-Data-Class") != "confidential" ||
		gotHeaders.Get("X-Fyra-Scope-Key") != "erp:ws-1" {
		t.Fatalf("required pass-through headers missing: %v", gotHeaders)
	}
}

func TestSidecar_HarnessProxy_V2SignedRolesAndKeyID(t *testing.T) {
	var gotHeaders http.Header
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotHeaders = r.Header.Clone()
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"ok":true}`)
	}))
	defer upstream.Close()

	sidecar, err := NewSidecar(Config{
		HarnessUpstreamURL: upstream.URL,
		BffHMACSecret:      "rotation-secret-key-2026",
		BffKeyID:           "k-2026-v2",
		SignatureVersion:   "v2",
		Now:                func() time.Time { return time.Unix(1765111200, 0).UTC() },
	})
	if err != nil {
		t.Fatalf("NewSidecar: %v", err)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/dsh/v1/sessions", nil)
	req.Header.Set("X-Sidecar-Actor", "alice")
	req.Header.Set("X-Sidecar-Tenant", "t1")
	req.Header.Set("X-Sidecar-Roles", "erp:write, admin, erp:read")

	rec := httptest.NewRecorder()
	sidecar.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if gotHeaders.Get("X-Fyra-Key-Id") != "k-2026-v2" ||
		gotHeaders.Get("X-Fyra-Signature-Version") != "v2" ||
		gotHeaders.Get("X-Fyra-Roles") != "admin,erp:read,erp:write" {
		t.Fatalf("unexpected v2 signed headers: %v", gotHeaders)
	}
}

func TestSidecar_LocalFyraBaseDelegates(t *testing.T) {
	// Generate test RSA keypair for RS256 JWKS verification
	privKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("rsa keygen: %v", err)
	}
	nB64 := base64.RawURLEncoding.EncodeToString(privKey.N.Bytes())
	eB64 := base64.RawURLEncoding.EncodeToString(big.NewInt(int64(privKey.E)).Bytes())
	fixedNow := time.Unix(1765111200, 0).UTC()

	signJWT := func(claims map[string]any) string {
		hdr, _ := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT", "kid": "rsa-k1"})
		pl, _ := json.Marshal(claims)
		signingInput := base64.RawURLEncoding.EncodeToString(hdr) + "." + base64.RawURLEncoding.EncodeToString(pl)
		sum := sha256.Sum256([]byte(signingInput))
		sig, err := rsa.SignPKCS1v15(rand.Reader, privKey, crypto.SHA256, sum[:])
		if err != nil {
			t.Fatalf("sign jwt: %v", err)
		}
		return signingInput + "." + base64.RawURLEncoding.EncodeToString(sig)
	}

	fyraMock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/oauth2/token":
			_, _ = io.WriteString(w, `{"access_token":"m2m-tok-1","token_type":"Bearer","expires_in":3600}`)
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/oauth2/embed-tickets:verify":
			_, _ = io.WriteString(w, `{"active":true,"clientId":"erp-app","sub":"u1","username":"alice","displayName":"Alice","tenantId":"t1","roles":["erp:user"],"permissions":["erp:read"]}`)
		case r.Method == http.MethodPut && r.URL.Path == "/api/v1/integrations/modules":
			_, _ = io.WriteString(w, `{"clientId":"erp-app","version":3,"modules":[{"moduleKey":"wo","name":"Work Orders","path":"/wo"}]}`)
		case r.Method == http.MethodPost && r.URL.Path == "/api/v1/integrations/notifications":
			_, _ = io.WriteString(w, `{"id":"notif-1","tenantId":"t1","clientId":"erp-app","externalId":"wo-42-alert","title":"Order Alert","severity":"info","category":"workflow","unread":true,"createdAt":"2026-12-14T00:00:00Z"}`)
		case r.Method == http.MethodGet && r.URL.Path == "/api/v1/oauth2/jwks":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"keys": []map[string]string{{"kty": "RSA", "use": "sig", "alg": "RS256", "kid": "rsa-k1", "n": nB64, "e": eB64}},
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer fyraMock.Close()

	sidecar, err := NewSidecar(Config{
		FyraBaseURL:  fyraMock.URL,
		ClientID:     "erp-app",
		ClientSecret: "erp-client-secret-test",
		OIDCIssuer:   "https://fyra.example.com",
		OIDCAudience: "erp-app",
		Now:          func() time.Time { return fixedNow },
	})
	if err != nil {
		t.Fatalf("NewSidecar: %v", err)
	}

	// 1. /local/embed-tickets/verify
	rec := httptest.NewRecorder()
	sidecar.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/local/embed-tickets/verify", bytes.NewBufferString(`{"ticket":"tk_single_use_123"}`)))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"username":"alice"`) {
		t.Fatalf("embed-tickets verify failed: %d %s", rec.Code, rec.Body.String())
	}

	// 2. /local/modules/sync
	rec = httptest.NewRecorder()
	sidecar.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/local/modules/sync", bytes.NewBufferString(`{"modules":[{"moduleKey":"wo","name":"Work Orders","path":"/wo"}]}`)))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"version":3`) {
		t.Fatalf("modules sync failed: %d %s", rec.Code, rec.Body.String())
	}

	// 3. /local/notifications/push (enforces externalId)
	rec = httptest.NewRecorder()
	sidecar.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/local/notifications/push", bytes.NewBufferString(`{"title":"Missing External ID"}`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when externalId missing, got %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	sidecar.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/local/notifications/push", bytes.NewBufferString(`{"externalId":"wo-42-alert","title":"Order Alert","targetUsername":"alice"}`)))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"id":"notif-1"`) {
		t.Fatalf("notifications push failed: %d %s", rec.Code, rec.Body.String())
	}

	// 4. /local/jwt/verify (RS256 JWKS verification)
	validToken := signJWT(map[string]any{
		"iss":       "https://fyra.example.com",
		"sub":       "u1",
		"aud":       "erp-app",
		"client_id": "erp-app",
		"token_use": "access_token",
		"tenant_id": "t1",
		"iat":       fixedNow.Unix() - 10,
		"exp":       fixedNow.Unix() + 600,
	})
	rec = httptest.NewRecorder()
	sidecar.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/local/jwt/verify", bytes.NewBufferString(`{"token":"`+validToken+`"}`)))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"active":true`) {
		t.Fatalf("jwt verify valid failed: %d %s", rec.Code, rec.Body.String())
	}

	// Invalid token returns 401
	rec = httptest.NewRecorder()
	sidecar.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/local/jwt/verify", bytes.NewBufferString(`{"token":"bad.jwt.token"}`)))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for bad jwt, got %d", rec.Code)
	}
}
