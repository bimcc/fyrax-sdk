package fyraxbase_test

import (
	"context"
	"crypto"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	fyraxbase "github.com/bimcc/fyrax-sdk/sdks/go"
)

// --- Test signing helpers (matching Fyraxbase control-plane wire format) ---

func mustGenerateRSAKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate rsa key: %v", err)
	}
	return key
}

func rsaToJWK(kid string, pub *rsa.PublicKey) fyraxbase.JWK {
	return fyraxbase.JWK{
		Kty: "RSA",
		Use: "sig",
		Alg: "RS256",
		Kid: kid,
		N:   base64.RawURLEncoding.EncodeToString(pub.N.Bytes()),
		E:   base64.RawURLEncoding.EncodeToString(big.NewInt(int64(pub.E)).Bytes()),
	}
}

func signRS256JWT(t *testing.T, key *rsa.PrivateKey, header map[string]string, claims any) string {
	t.Helper()
	hRaw, err := json.Marshal(header)
	if err != nil {
		t.Fatalf("marshal header: %v", err)
	}
	pRaw, err := json.Marshal(claims)
	if err != nil {
		t.Fatalf("marshal claims: %v", err)
	}
	input := base64.RawURLEncoding.EncodeToString(hRaw) + "." + base64.RawURLEncoding.EncodeToString(pRaw)
	digest := sha256.Sum256([]byte(input))
	sig, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		t.Fatalf("sign rsa: %v", err)
	}
	return input + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func signEdDSAJWT(t *testing.T, priv ed25519.PrivateKey, kid, typ string, claims any) string {
	t.Helper()
	hRaw, err := json.Marshal(map[string]string{"alg": "EdDSA", "kid": kid, "typ": typ})
	if err != nil {
		t.Fatalf("marshal header: %v", err)
	}
	pRaw, err := json.Marshal(claims)
	if err != nil {
		t.Fatalf("marshal claims: %v", err)
	}
	input := base64.RawURLEncoding.EncodeToString(hRaw) + "." + base64.RawURLEncoding.EncodeToString(pRaw)
	sig := ed25519.Sign(priv, []byte(input))
	return input + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func TestOIDCVerifier_RS256_ETag_KeyRotation_And_SecurityGuards(t *testing.T) {
	key1 := mustGenerateRSAKey(t)
	key2 := mustGenerateRSAKey(t)

	var mu sync.Mutex
	currentKeys := []fyraxbase.JWK{rsaToJWK("kid-1", &key1.PublicKey)}
	currentETag := `"etag-v1"`
	var jwksRequests atomic.Int32
	var notModifiedCount atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/oauth2/jwks" {
			http.NotFound(w, r)
			return
		}
		jwksRequests.Add(1)
		mu.Lock()
		etag := currentETag
		keys := append([]fyraxbase.JWK(nil), currentKeys...)
		mu.Unlock()

		w.Header().Set("ETag", etag)
		if r.Header.Get("If-None-Match") == etag {
			notModifiedCount.Add(1)
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(fyraxbase.JWKS{Keys: keys})
	}))
	defer srv.Close()

	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	nowMu := sync.Mutex{}
	clock := func() time.Time {
		nowMu.Lock()
		defer nowMu.Unlock()
		return now
	}
	advance := func(d time.Duration) {
		nowMu.Lock()
		now = now.Add(d)
		nowMu.Unlock()
	}

	verifier, err := fyraxbase.NewOIDCVerifier(
		srv.URL,
		fyraxbase.WithIssuer(srv.URL),
		fyraxbase.WithAudience("chat-client"),
		fyraxbase.WithClientID("chat-client"),
		fyraxbase.WithCacheTTL(2*time.Minute),
		fyraxbase.WithMinRefreshInterval(10*time.Second),
		fyraxbase.WithVerifierNow(clock),
	)
	if err != nil {
		t.Fatalf("NewOIDCVerifier: %v", err)
	}

	makeClaims := func(tokenUse string, exp time.Time) fyraxbase.OIDCClaims {
		return fyraxbase.OIDCClaims{
			Issuer:            srv.URL,
			Subject:           "42",
			Audience:          "chat-client",
			ClientID:          "chat-client",
			IssuedAt:          clock().Add(-time.Minute).Unix(),
			ExpiresAt:         exp.Unix(),
			JWTID:             "jti-1",
			TokenUse:          tokenUse,
			Scope:             "openid profile fyraxbase.tenant fyraxbase.roles",
			PreferredUsername: "alice",
			Name:              "Alice Zhang",
			Email:             "alice@example.com",
			TenantID:          "tenant-uuid-1",
			TenantCode:        "acme",
			Roles:             []string{"member", "chat_admin"},
			Permissions:       []string{"chat:access", "chat:send"},
		}
	}

	validAccess := signRS256JWT(t, key1, map[string]string{"alg": "RS256", "typ": "JWT", "kid": "kid-1"}, makeClaims(fyraxbase.TokenUseAccess, clock().Add(15*time.Minute)))
	claims, err := verifier.VerifyOIDCToken(context.Background(), validAccess)
	if err != nil {
		t.Fatalf("VerifyOIDCToken valid failed: %v", err)
	}
	if claims.TenantID != "tenant-uuid-1" || claims.PreferredUsername != "alice" || !claims.HasPermission("chat:send") || !claims.HasRole("chat_admin") || !claims.HasScope("fyraxbase.roles") {
		t.Fatalf("unexpected verified claims: %+v", claims)
	}
	if jwksRequests.Load() != 1 {
		t.Fatalf("expected 1 JWKS fetch, got %d", jwksRequests.Load())
	}

	// Second verify hits local cache without any HTTP call.
	if _, err := verifier.VerifyOIDCToken(context.Background(), validAccess); err != nil {
		t.Fatalf("cached verify failed: %v", err)
	}
	if jwksRequests.Load() != 1 {
		t.Fatalf("expected cached verify to avoid JWKS fetch, got %d", jwksRequests.Load())
	}

	// Security guard 1: id_token MUST be rejected by default on API routes.
	idToken := signRS256JWT(t, key1, map[string]string{"alg": "RS256", "typ": "JWT", "kid": "kid-1"}, makeClaims(fyraxbase.TokenUseID, clock().Add(15*time.Minute)))
	if _, err := verifier.VerifyOIDCToken(context.Background(), idToken); !errors.Is(err, fyraxbase.ErrInvalidTokenUse) {
		t.Fatalf("expected ErrInvalidTokenUse for id_token, got %v", err)
	}

	// Security guard 2: alg=none / HS256 rejected before signature verification.
	algNoneHeader := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"none","kid":"kid-1"}`))
	parts := strings.Split(validAccess, ".")
	if _, err := verifier.VerifyOIDCToken(context.Background(), algNoneHeader+"."+parts[1]+"."+parts[2]); !errors.Is(err, fyraxbase.ErrInvalidAlgorithm) {
		t.Fatalf("expected ErrInvalidAlgorithm for alg=none, got %v", err)
	}

	// Security guard 3: expired token rejected.
	expiredToken := signRS256JWT(t, key1, map[string]string{"alg": "RS256", "typ": "JWT", "kid": "kid-1"}, makeClaims(fyraxbase.TokenUseAccess, clock().Add(-2*time.Minute)))
	if _, err := verifier.VerifyOIDCToken(context.Background(), expiredToken); !errors.Is(err, fyraxbase.ErrTokenExpired) {
		t.Fatalf("expected ErrTokenExpired, got %v", err)
	}

	// Security guard 4: audience mismatch rejected.
	wrongAud := makeClaims(fyraxbase.TokenUseAccess, clock().Add(15*time.Minute))
	wrongAud.Audience = "other-client"
	wrongAudTok := signRS256JWT(t, key1, map[string]string{"alg": "RS256", "typ": "JWT", "kid": "kid-1"}, wrongAud)
	if _, err := verifier.VerifyOIDCToken(context.Background(), wrongAudTok); !errors.Is(err, fyraxbase.ErrInvalidAudience) {
		t.Fatalf("expected ErrInvalidAudience, got %v", err)
	}

	// Cache TTL expiry triggers conditional ETag request -> 304 Not Modified.
	advance(3 * time.Minute)
	if _, err := verifier.VerifyOIDCToken(context.Background(), validAccess); err != nil {
		t.Fatalf("verify after TTL failed: %v", err)
	}
	if notModifiedCount.Load() != 1 {
		t.Fatalf("expected 1 ETag 304 response, got %d", notModifiedCount.Load())
	}

	// Key rotation: server adds kid-2, client rotates automatically after minRefreshInterval.
	mu.Lock()
	currentKeys = []fyraxbase.JWK{rsaToJWK("kid-1", &key1.PublicKey), rsaToJWK("kid-2", &key2.PublicKey)}
	currentETag = `"etag-v2"`
	mu.Unlock()

	advance(15 * time.Second)
	rotatedToken := signRS256JWT(t, key2, map[string]string{"alg": "RS256", "typ": "JWT", "kid": "kid-2"}, makeClaims(fyraxbase.TokenUseAccess, clock().Add(15*time.Minute)))
	if _, err := verifier.VerifyOIDCToken(context.Background(), rotatedToken); err != nil {
		t.Fatalf("verify rotated key failed: %v", err)
	}

	// Unknown kid DoS protection: immediate burst of bogus kids must not trigger extra JWKS calls within cooldown.
	beforeBurst := jwksRequests.Load()
	bogusToken := signRS256JWT(t, key2, map[string]string{"alg": "RS256", "typ": "JWT", "kid": "bogus-kid"}, makeClaims(fyraxbase.TokenUseAccess, clock().Add(15*time.Minute)))
	for range 5 {
		if _, err := verifier.VerifyOIDCToken(context.Background(), bogusToken); !errors.Is(err, fyraxbase.ErrUnknownKeyID) {
			t.Fatalf("expected ErrUnknownKeyID, got %v", err)
		}
	}
	if jwksRequests.Load() != beforeBurst {
		t.Fatalf("expected refresh cooldown to suppress bogus kid flood: before=%d after=%d", beforeBurst, jwksRequests.Load())
	}
}

func TestConsumerContextVerifier_EdDSA_StrictVersion(t *testing.T) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate ed25519: %v", err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/auth/consumer-context/jwks" {
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(fyraxbase.JWKS{
			Keys: []fyraxbase.JWK{{
				Kty: "OKP",
				Crv: "Ed25519",
				Alg: "EdDSA",
				Use: "sig",
				Kid: "ctx-ed-1",
				X:   base64.RawURLEncoding.EncodeToString(pub),
			}},
		})
	}))
	defer srv.Close()

	now := time.Now().UTC()
	verifier, err := fyraxbase.NewConsumerContextVerifier(
		srv.URL,
		fyraxbase.WithIssuer("fyraxbase"),
		fyraxbase.WithAudience("chat-bff"),
		fyraxbase.WithClientID("chat-client"),
	)
	if err != nil {
		t.Fatalf("NewConsumerContextVerifier: %v", err)
	}

	v3Claims := fyraxbase.ConsumerContextClaims{
		Issuer:            "fyraxbase",
		Subject:           "42",
		Audience:          "chat-bff",
		AuthorizedParty:   "chat-client",
		Username:          "alice",
		TenantID:          "tenant-1",
		WorkspaceID:       "ws-1",
		AppKey:            "fyrachat",
		Roles:             []string{"member"},
		Permissions:       []string{},
		SessionID:         "sess-1",
		SessionGeneration: 1,
		SessionExpiresAt:  now.Add(time.Hour).Unix(),
		JWTID:             "jti-v3",
		IssuedAt:          now.Unix(),
		ExpiresAt:         now.Add(5 * time.Minute).Unix(),
		ContextVersion:    3,
		ContextScope:      "workspace",
		ModuleAccess:      json.RawMessage(`{"policyRevision":"rev-1"}`),
	}

	tokV3 := signEdDSAJWT(t, priv, "ctx-ed-1", fyraxbase.ConsumerContextTypeV3, v3Claims)
	got, err := verifier.VerifyConsumerContextToken(context.Background(), tokV3, 3)
	if err != nil {
		t.Fatalf("VerifyConsumerContextToken v3 failed: %v", err)
	}
	if got.WorkspaceID != "ws-1" || got.AppKey != "fyrachat" || got.ContextVersion != 3 {
		t.Fatalf("unexpected v3 claims: %+v", got)
	}

	// No auto-downgrade: verifying v3 token when expecting v2 must fail on typ mismatch.
	if _, err := verifier.VerifyConsumerContextToken(context.Background(), tokV3, 2); !errors.Is(err, fyraxbase.ErrInvalidTokenType) {
		t.Fatalf("expected ErrInvalidTokenType on version mismatch, got %v", err)
	}
}

func TestMiddleware_Auth_WebSocketQueryExtractor_RBAC_And_TenantMatch(t *testing.T) {
	key := mustGenerateRSAKey(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(fyraxbase.JWKS{Keys: []fyraxbase.JWK{rsaToJWK("k1", &key.PublicKey)}})
	}))
	defer srv.Close()

	verifier, err := fyraxbase.NewOIDCVerifier(srv.URL)
	if err != nil {
		t.Fatalf("NewOIDCVerifier: %v", err)
	}

	token := signRS256JWT(t, key, map[string]string{"alg": "RS256", "kid": "k1"}, fyraxbase.OIDCClaims{
		Issuer:            srv.URL,
		Subject:           "7",
		Audience:          "chat",
		TokenUse:          fyraxbase.TokenUseAccess,
		PreferredUsername: "bob",
		TenantID:          "t-alpha",
		Roles:             []string{"member"},
		Permissions:       []string{"chat:read", "chat:send"},
		IssuedAt:          time.Now().Add(-time.Minute).Unix(),
		ExpiresAt:         time.Now().Add(time.Hour).Unix(),
	})

	handler := fyraxbase.RequireAuth(verifier, fyraxbase.WithTokenExtractor(
		fyraxbase.ChainTokenExtractors(
			fyraxbase.BearerTokenExtractor,
			fyraxbase.QueryTokenExtractor("token"),
		),
	))(
		fyraxbase.RequirePermission("chat:send")(
			fyraxbase.RequireTenantMatch(func(r *http.Request) string {
				return r.Header.Get("X-Tenant-ID")
			})(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				claims, ok := fyraxbase.ClaimsFromContext(r.Context())
				if !ok {
					t.Error("missing claims in context")
				}
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(claims.PreferredUsername))
			})),
		),
	)

	// 1. Missing token -> 401
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/ws/chat", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing token, got %d", rec.Code)
	}

	// 2. WebSocket query ?token= + matching tenant -> 200
	req := httptest.NewRequest(http.MethodGet, "/ws/chat?token="+url.QueryEscape(token), nil)
	req.Header.Set("X-Tenant-ID", "t-alpha")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Body.String() != "bob" {
		t.Fatalf("expected 200 bob via query token, got %d %q", rec.Code, rec.Body.String())
	}

	// 3. Cross-tenant attempt -> 403 tenant_mismatch
	reqCross := httptest.NewRequest(http.MethodGet, "/ws/chat", nil)
	reqCross.Header.Set("Authorization", "Bearer "+token)
	reqCross.Header.Set("X-Tenant-ID", "t-beta")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, reqCross)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-tenant request, got %d", rec.Code)
	}
}

func TestExternalAppClient_OIDC_EmbedTicket_Modules_Notifications_And_TokenCache(t *testing.T) {
	var tokenCalls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v1/oauth2/.well-known/openid-configuration":
			_ = json.NewEncoder(w).Encode(fyraxbase.OIDCDiscovery{
				Issuer:        "https://fyra.example.com",
				TokenEndpoint: "https://fyra.example.com/api/v1/oauth2/token",
				JWKSURI:       "https://fyra.example.com/api/v1/oauth2/jwks",
			})
		case "/api/v1/oauth2/token":
			user, pass, ok := r.BasicAuth()
			if !ok || user != "chat-app" || pass != "top-secret" {
				w.WriteHeader(http.StatusUnauthorized)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "invalid_client", "error_description": "bad secret"})
				return
			}
			_ = r.ParseForm()
			switch r.Form.Get("grant_type") {
			case "authorization_code":
				if r.Form.Get("code") != "auth-code-1" || r.Form.Get("code_verifier") == "" {
					w.WriteHeader(http.StatusBadRequest)
					_ = json.NewEncoder(w).Encode(map[string]string{"error": "invalid_grant"})
					return
				}
				_ = json.NewEncoder(w).Encode(fyraxbase.TokenSet{
					AccessToken: "user-access-1", TokenType: "Bearer", ExpiresIn: 1800,
					IDToken: "id-jwt-1", RefreshToken: "refresh-1",
				})
			case "client_credentials":
				n := tokenCalls.Add(1)
				_ = json.NewEncoder(w).Encode(fyraxbase.TokenSet{
					AccessToken: fmt.Sprintf("m2m-token-%d", n), TokenType: "Bearer", ExpiresIn: 1800, Scope: r.Form.Get("scope"),
				})
			default:
				w.WriteHeader(http.StatusBadRequest)
			}
		case "/api/v1/oauth2/embed-tickets:verify":
			user, pass, ok := r.BasicAuth()
			if !ok || user != "chat-app" || pass != "top-secret" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			var body map[string]string
			_ = json.NewDecoder(r.Body).Decode(&body)
			if body["ticket"] != "ticket-30s" {
				w.WriteHeader(http.StatusUnauthorized)
				_ = json.NewEncoder(w).Encode(map[string]string{"code": "invalid_ticket", "message": "already consumed"})
				return
			}
			_ = json.NewEncoder(w).Encode(fyraxbase.EmbedTicketVerifyResult{
				Active: true, ClientID: "chat-app", Sub: "42", Username: "alice",
				DisplayName: "Alice", Email: "alice@example.com", TenantID: "t-1",
				WorkspaceID: "ws-1", ModuleKey: "chat", Roles: []string{"member"}, Permissions: []string{"chat:access"},
			})
		case "/api/v1/integrations/modules":
			if r.Header.Get("Authorization") != "Bearer m2m-token-1" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			var req struct {
				Modules []fyraxbase.ExternalModule `json:"modules"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			_ = json.NewEncoder(w).Encode(fyraxbase.SyncModulesResult{
				ClientID: "chat-app", Modules: req.Modules, Version: 3,
			})
		case "/api/v1/integrations/notifications":
			if r.Header.Get("Authorization") != "Bearer m2m-token-1" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			var in fyraxbase.PushNotificationInput
			_ = json.NewDecoder(r.Body).Decode(&in)
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(fyraxbase.ExternalNotification{
				ID: "notif-1", TenantID: in.TenantID, ClientID: "chat-app",
				TargetUsername: in.TargetUsername, ExternalID: in.ExternalID,
				Title: in.Title, Severity: "info", Category: in.Category, Unread: true,
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client, err := fyraxbase.NewClient(fyraxbase.Config{
		BaseURL:      srv.URL,
		ClientID:     "chat-app",
		ClientSecret: "top-secret",
		RedirectURI:  "https://chat.example.com/callback",
	})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	// PKCE + Authorize URL
	pkce, err := fyraxbase.GeneratePKCE()
	if err != nil {
		t.Fatalf("GeneratePKCE: %v", err)
	}
	sum := sha256.Sum256([]byte(pkce.CodeVerifier))
	if pkce.CodeChallengeMethod != "S256" || pkce.CodeChallenge != base64.RawURLEncoding.EncodeToString(sum[:]) {
		t.Fatalf("PKCE S256 mismatch: %+v", pkce)
	}
	authURL, err := client.BuildAuthorizeURL(fyraxbase.AuthorizeURLParams{
		State: "st-1", Nonce: "nn-1", CodeChallenge: pkce.CodeChallenge,
	})
	if err != nil || !strings.Contains(authURL, "code_challenge_method=S256") || !strings.Contains(authURL, "client_id=chat-app") {
		t.Fatalf("unexpected authorize URL: %q err=%v", authURL, err)
	}

	// Code exchange
	tokens, err := client.ExchangeAuthorizationCode(context.Background(), fyraxbase.ExchangeCodeInput{
		Code: "auth-code-1", CodeVerifier: pkce.CodeVerifier,
	})
	if err != nil || tokens.AccessToken != "user-access-1" {
		t.Fatalf("ExchangeAuthorizationCode: %+v err=%v", tokens, err)
	}

	// Embed ticket verify & structured APIError on replay
	verified, err := client.VerifyEmbedTicket(context.Background(), "ticket-30s")
	if err != nil || !verified.Active || verified.WorkspaceID != "ws-1" {
		t.Fatalf("VerifyEmbedTicket: %+v err=%v", verified, err)
	}
	_, err = client.VerifyEmbedTicket(context.Background(), "replayed")
	var apiErr *fyraxbase.APIError
	if !errors.As(err, &apiErr) || !apiErr.IsUnauthorized() || apiErr.Code != "invalid_ticket" {
		t.Fatalf("expected structured 401 APIError, got %v", err)
	}

	// Concurrent SyncModules + PushNotification share a single cached client_credentials token.
	var wg sync.WaitGroup
	for i := range 6 {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			if idx%2 == 0 {
				res, err := client.SyncModules(context.Background(), []fyraxbase.ExternalModule{{
					ModuleKey: "chat", Name: "团队聊天", Path: "/chat", EmbedMode: fyraxbase.EmbedModeIframe,
				}})
				if err != nil || res.Version != 3 {
					t.Errorf("SyncModules failed: %+v %v", res, err)
				}
			} else {
				notif, err := client.PushNotification(context.Background(), fyraxbase.PushNotificationInput{
					TenantID: "t-1", TargetUsername: "alice", ExternalID: fmt.Sprintf("msg-%d", idx),
					Title: "新消息", Category: "chat",
				})
				if err != nil || notif.ID != "notif-1" {
					t.Errorf("PushNotification failed: %+v %v", notif, err)
				}
			}
		}(i)
	}
	wg.Wait()
	if tokenCalls.Load() != 1 {
		t.Fatalf("expected exactly 1 client_credentials call under concurrency, got %d", tokenCalls.Load())
	}

	// InvalidateClientToken forces refresh on next call.
	client.InvalidateClientToken(fyraxbase.ScopeIntegrationsWrite)
	tok2, err := client.GetClientCredentialsToken(context.Background(), "")
	if err != nil || tok2 != "m2m-token-2" {
		t.Fatalf("expected refreshed m2m-token-2, got %q err=%v", tok2, err)
	}
}

func TestSession_And_AIGateway_SSE_Keepalive_LargeDelta_ToolCalls(t *testing.T) {
	largeChunk := strings.Repeat("你好世界", 25000) // > 200 KiB to prove no bufio.Scanner 64KiB overflow

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v1/auth/me":
			if r.Header.Get("Cookie") != "fyraxbase_tenant_session=abc" && r.Header.Get("Authorization") != "Bearer native-tok" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_ = json.NewEncoder(w).Encode(fyraxbase.AuthMeResponse{
				Authenticated: true,
				User: fyraxbase.AuthUser{
					ID: 101, Username: "alice", DisplayName: "Alice", TenantID: "t-1",
					HomeTenantID: "t-home", MembershipType: "guest", Roles: []string{"member"},
				},
			})
		case "/api/v1/resources/ai-model-deployments":
			if r.Header.Get("Authorization") != "Bearer wl-tok" || r.URL.Query().Get("workspace") != "ws-1" || r.URL.Query().Get("declarationKey") != "assistant" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(fyraxbase.AIModelDeploymentsResponse{
				Workspace: "ws-1", DeclarationKey: "assistant", BindingRevision: "bind-rev-9",
				SupplyScope: "platform_or_tenant", OwnerScope: "tenant", BillingClass: "byoc_tenant", AllowPersonalByok: true,
				Items: []fyraxbase.AIModelDeployment{{
					DeploymentRef: "deepseek-chat", DeploymentRevision: "dep-rev-3", DisplayName: "DeepSeek Chat", Status: "active",
				}},
			})
		case "/api/v1/resources/ai-model-inference:stream":
			if r.Header.Get("Idempotency-Key") == "" || r.Header.Get("Accept") != "text/event-stream" || r.Header.Get("Cookie") != "" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			rawBody, _ := io.ReadAll(r.Body)
			var parsed map[string]any
			if err := json.Unmarshal(rawBody, &parsed); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			// Verify tool_choice marshaled as OpenAI function object
			tc, ok := parsed["tool_choice"].(map[string]any)
			if !ok || tc["type"] != "function" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}

			w.Header().Set("Content-Type", "text/event-stream")
			w.WriteHeader(http.StatusOK)
			delta2JSON, _ := json.Marshal(map[string]any{"sequence": 2, "content": largeChunk})
			_, _ = io.WriteString(w, ": keepalive\n\n")
			_, _ = io.WriteString(w, "event: accepted\ndata: {\"correlationId\":\"corr-1\",\"deploymentRef\":\"deepseek-chat\",\"deploymentRevision\":\"dep-rev-3\",\"bindingRevision\":\"bind-rev-9\"}\n\n")
			_, _ = io.WriteString(w, ": keepalive\n\n")
			_, _ = io.WriteString(w, "event: delta\ndata: {\"sequence\":1,\"content\":\"Hello \",\"tool_calls\":[{\"index\":0,\"id\":\"call_1\",\"type\":\"function\",\"function\":{\"name\":\"search_chat\",\"arguments\":\"{\\\"q\\\":\\\"ok\\\"}\"}}]}\n\n")
			_, _ = io.WriteString(w, "event: delta\ndata: "+string(delta2JSON)+"\n\n")
			_, _ = io.WriteString(w, "event: completed\ndata: {\"deploymentRef\":\"deepseek-chat\",\"deploymentRevision\":\"dep-rev-3\",\"finishReason\":\"tool_calls\",\"usage\":{\"inputTokens\":12,\"outputTokens\":34,\"totalTokens\":46},\"correlationId\":\"corr-1\"}\n\n")
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client, err := fyraxbase.NewClient(fyraxbase.Config{BaseURL: srv.URL})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	// Native session via cookie & bearer
	meCookie, err := client.GetMeWithCookie(context.Background(), "fyraxbase_tenant_session=abc")
	if err != nil || !meCookie.Authenticated || meCookie.User.MembershipType != "guest" {
		t.Fatalf("GetMeWithCookie: %+v err=%v", meCookie, err)
	}
	meBearer, err := client.GetMe(context.Background(), "native-tok")
	if err != nil || meBearer.User.ID != 101 {
		t.Fatalf("GetMe: %+v err=%v", meBearer, err)
	}

	// R7 AI model deployment catalog
	catalog, err := client.ListAIModelDeployments(context.Background(), "wl-tok", fyraxbase.AIModelDeploymentsQuery{
		Workspace: "ws-1", DeclarationKey: "assistant",
	})
	if err != nil || catalog.BillingClass != "byoc_tenant" || !catalog.AllowPersonalByok || len(catalog.Items) != 1 {
		t.Fatalf("ListAIModelDeployments: %+v err=%v", catalog, err)
	}

	// F2 AI SSE stream with forced function tool_choice, keepalives, and >200KiB delta chunk
	stream, err := client.StreamAIInference(context.Background(), "wl-tok", fyraxbase.AIModelInferenceRequest{
		Workspace:                  "ws-1",
		DeclarationKey:             "assistant",
		ExpectedBindingRevision:    catalog.BindingRevision,
		DeploymentRef:              catalog.Items[0].DeploymentRef,
		ExpectedDeploymentRevision: catalog.Items[0].DeploymentRevision,
		Messages:                   []fyraxbase.AIModelMessage{{Role: "user", Content: "查一下消息"}},
		ToolChoice:                 &fyraxbase.AIModelToolChoice{FunctionName: "search_chat"},
	})
	if err != nil {
		t.Fatalf("StreamAIInference: %v", err)
	}
	defer stream.Close()

	var events []fyraxbase.AIStreamEvent
	for stream.Next() {
		events = append(events, stream.Event())
	}
	if err := stream.Err(); err != nil {
		t.Fatalf("stream.Err: %v", err)
	}
	if len(events) != 4 {
		t.Fatalf("expected 4 events (accepted, 2 deltas, completed), got %d", len(events))
	}
	if events[0].Type != "accepted" || events[0].BindingRevision != "bind-rev-9" {
		t.Fatalf("unexpected accepted event: %+v", events[0])
	}
	if events[1].Type != "delta" || len(events[1].ToolCalls) != 1 || events[1].ToolCalls[0].Function.Name != "search_chat" {
		t.Fatalf("unexpected delta[1]: %+v", events[1])
	}
	if events[2].Type != "delta" || events[2].Content != largeChunk {
		t.Fatalf("large delta mismatch: len=%d want=%d", len(events[2].Content), len(largeChunk))
	}
	if events[3].Type != "completed" || events[3].Usage == nil || events[3].Usage.TotalTokens != 46 {
		t.Fatalf("unexpected completed event: %+v", events[3])
	}
}

func TestRemainingOIDC_Session_ConsumerContext_And_StreamEdgeCases(t *testing.T) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("ed25519 key: %v", err)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v1/oauth2/.well-known/openid-configuration":
			_ = json.NewEncoder(w).Encode(fyraxbase.OIDCDiscovery{Issuer: "https://fyra.example.com"})
		case "/api/v1/oauth2/token":
			_ = r.ParseForm()
			if r.Form.Get("grant_type") != "refresh_token" || r.Form.Get("refresh_token") != "rt-old" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(fyraxbase.TokenSet{AccessToken: "at-new", RefreshToken: "rt-new", ExpiresIn: 1800, TokenType: "Bearer"})
		case "/api/v1/oauth2/revoke":
			_ = r.ParseForm()
			if r.Form.Get("token") != "rt-new" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			w.WriteHeader(http.StatusOK)
		case "/api/v1/oauth2/introspect":
			_ = r.ParseForm()
			_ = json.NewEncoder(w).Encode(fyraxbase.IntrospectResult{Active: true, Sub: "42", ClientID: "app-1", Username: "alice", TenantID: "t-1"})
		case "/api/v1/oauth2/userinfo":
			if r.Header.Get("Authorization") != "Bearer at-new" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_ = json.NewEncoder(w).Encode(fyraxbase.UserInfo{Sub: "42", PreferredUsername: "alice", TenantID: "t-1", Roles: []string{"admin"}})
		case "/api/v1/tenant/current":
			if r.Header.Get("Authorization") != "Bearer native-tok" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_ = json.NewEncoder(w).Encode(fyraxbase.CurrentTenantResponse{
				DeploymentMode: "saas", TenantMode: "saas_multi_tenant", Scope: "tenant",
				Tenant: fyraxbase.TenantSummary{ID: "t-1", Code: "acme", Name: "Acme", Status: "active"},
				Actor:  fyraxbase.TenantActor{ID: "42", Username: "alice", Roles: []string{"owner"}},
			})
		case "/api/v1/auth/consumer-context":
			user, pass, ok := r.BasicAuth()
			if !ok || user != "app-1" || pass != "sec-1" || r.Header.Get("Cookie") != "fyraxbase_tenant_session=xyz" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			var req fyraxbase.ConsumerContextRequest
			_ = json.NewDecoder(r.Body).Decode(&req)
			if req.Workspace != "ws-1" || req.ContextVersion != 3 {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			now := time.Now().UTC()
			tok := signEdDSAJWT(t, priv, "cc-1", fyraxbase.ConsumerContextTypeV3, fyraxbase.ConsumerContextClaims{
				Issuer: "fyra", Subject: "42", Audience: "app-aud", AuthorizedParty: "app-1",
				TenantID: "t-1", WorkspaceID: "ws-1", AppKey: "chat", Roles: []string{"member"}, Permissions: []string{},
				SessionID: "s-1", SessionGeneration: 1, SessionExpiresAt: now.Add(time.Hour).Unix(),
				JWTID: "j-1", IssuedAt: now.Unix(), ExpiresAt: now.Add(5 * time.Minute).Unix(),
				ContextVersion: 3, ContextScope: "workspace",
			})
			_ = json.NewEncoder(w).Encode(fyraxbase.ConsumerContextTokenResponse{AccessToken: tok, TokenType: "Bearer", ExpiresIn: 300})
		case "/api/v1/auth/consumer-context/jwks":
			_ = json.NewEncoder(w).Encode(fyraxbase.JWKS{Keys: []fyraxbase.JWK{{
				Kty: "OKP", Crv: "Ed25519", Alg: "EdDSA", Use: "sig", Kid: "cc-1",
				X: base64.RawURLEncoding.EncodeToString(pub),
			}}})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	client, err := fyraxbase.NewClient(fyraxbase.Config{BaseURL: srv.URL, ClientID: "app-1", ClientSecret: "sec-1"})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	disc, err := client.GetDiscovery(context.Background())
	if err != nil || disc.Issuer != "https://fyra.example.com" {
		t.Fatalf("GetDiscovery: %+v %v", disc, err)
	}
	refreshed, err := client.RefreshToken(context.Background(), "rt-old")
	if err != nil || refreshed.AccessToken != "at-new" {
		t.Fatalf("RefreshToken: %+v %v", refreshed, err)
	}
	ui, err := client.GetUserInfo(context.Background(), refreshed.AccessToken)
	if err != nil || ui.PreferredUsername != "alice" {
		t.Fatalf("GetUserInfo: %+v %v", ui, err)
	}
	intro, err := client.IntrospectToken(context.Background(), refreshed.AccessToken)
	if err != nil || !intro.Active || intro.TenantID != "t-1" {
		t.Fatalf("IntrospectToken: %+v %v", intro, err)
	}
	if err := client.RevokeToken(context.Background(), refreshed.RefreshToken); err != nil {
		t.Fatalf("RevokeToken: %v", err)
	}
	cur, err := client.GetCurrentTenant(context.Background(), "native-tok")
	if err != nil || cur.Tenant.Code != "acme" {
		t.Fatalf("GetCurrentTenant: %+v %v", cur, err)
	}

	// IssueConsumerContext + RequireConsumerContext middleware roundtrip
	ccResp, err := client.IssueConsumerContext(context.Background(), "fyraxbase_tenant_session=xyz", fyraxbase.ConsumerContextRequest{
		Workspace: "ws-1", ContextVersion: 3,
	})
	if err != nil || ccResp.AccessToken == "" {
		t.Fatalf("IssueConsumerContext: %+v %v", ccResp, err)
	}
	ccVerifier, err := fyraxbase.NewConsumerContextVerifier(srv.URL, fyraxbase.WithIssuer("fyra"), fyraxbase.WithAudience("app-aud"))
	if err != nil {
		t.Fatalf("NewConsumerContextVerifier: %v", err)
	}
	ccHandler := fyraxbase.RequireConsumerContext(ccVerifier, 3)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, ok := fyraxbase.ConsumerContextFromContext(r.Context())
		if !ok || c.WorkspaceID != "ws-1" {
			t.Errorf("unexpected consumer context in middleware: %+v ok=%v", c, ok)
		}
		w.WriteHeader(http.StatusOK)
	}))
	ccReq := httptest.NewRequest(http.MethodGet, "/internal", nil)
	ccReq.Header.Set("Authorization", "Bearer "+ccResp.AccessToken)
	ccRec := httptest.NewRecorder()
	ccHandler.ServeHTTP(ccRec, ccReq)
	if ccRec.Code != http.StatusOK {
		t.Fatalf("RequireConsumerContext status=%d body=%s", ccRec.Code, ccRec.Body.String())
	}

	// Role & AnyPermission middlewares
	roleCheck := fyraxbase.RequireRole("admin")(fyraxbase.RequireAnyPermission([]string{"p1", "p2"})(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))
	roleReq := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(fyraxbase.ContextWithClaims(context.Background(), &fyraxbase.OIDCClaims{
		Roles: []string{"admin"}, Permissions: []string{"p2"},
	}))
	roleRec := httptest.NewRecorder()
	roleCheck.ServeHTTP(roleRec, roleReq)
	if roleRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for RequireRole+RequireAnyPermission, got %d", roleRec.Code)
	}

	// AIModelToolChoice JSON mode & function roundtrip
	var tcMode fyraxbase.AIModelToolChoice
	if err := json.Unmarshal([]byte(`"auto"`), &tcMode); err != nil || tcMode.Mode != "auto" {
		t.Fatalf("unmarshal tool_choice mode: %+v %v", tcMode, err)
	}
	rawMode, _ := json.Marshal(tcMode)
	if string(rawMode) != `"auto"` {
		t.Fatalf("marshal tool_choice mode: %s", rawMode)
	}
	var tcFunc fyraxbase.AIModelToolChoice
	if err := json.Unmarshal([]byte(`{"type":"function","function":{"name":"lookup"}}`), &tcFunc); err != nil || tcFunc.FunctionName != "lookup" {
		t.Fatalf("unmarshal tool_choice func: %+v %v", tcFunc, err)
	}

	// AIStream edge cases: CRLF, multi-line data, failed event, [DONE], and context cancel
	rawSSE := "event: failed\r\ndata: {\"code\":\"quota_exceeded\",\r\ndata: \"message\":\"limit reached\"}\r\n\r\ndata: [DONE]\r\n\r\n"
	st := fyraxbase.NewAIStream(context.Background(), io.NopCloser(strings.NewReader(rawSSE)))
	if !st.Next() {
		t.Fatalf("expected failed event, err=%v", st.Err())
	}
	if got := st.Event(); got.Type != "failed" || got.Code != "quota_exceeded" || got.Message != "limit reached" {
		t.Fatalf("unexpected failed event: %+v", got)
	}
	if st.Next() || st.Err() != nil {
		t.Fatalf("expected clean EOF after [DONE], err=%v", st.Err())
	}
	_ = st.Close()

	// Context cancellation stops AIStream immediately
	cancelCtx, cancel := context.WithCancel(context.Background())
	cancel()
	canceledStream := fyraxbase.NewAIStream(cancelCtx, io.NopCloser(strings.NewReader("event: delta\ndata: {\"sequence\":1,\"content\":\"x\"}\n\n")))
	if canceledStream.Next() || !errors.Is(canceledStream.Err(), context.Canceled) {
		t.Fatalf("expected context.Canceled, got err=%v", canceledStream.Err())
	}
	_ = canceledStream.Close()
}

func TestOIDCVerifier_DelegatedAppToken_WorkspaceID_And_GetConvertEntitlement(t *testing.T) {
	rsaPriv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("rsa.GenerateKey: %v", err)
	}
	now := time.Now().UTC()
	jwks := fyraxbase.JWKS{
		Keys: []fyraxbase.JWK{rsaToJWK("kid-app-1", &rsaPriv.PublicKey)},
	}
	delegatedTok := signRS256JWT(t, rsaPriv, map[string]string{"alg": "RS256", "typ": "JWT", "kid": "kid-app-1"}, map[string]any{
		"iss":                "https://fyra.example.test",
		"sub":                "42",
		"aud":                "fyracubesite",
		"client_id":          "fyracubesite",
		"azp":                "fyraconvert-desktop",
		"iat":                now.Unix(),
		"exp":                now.Add(5 * time.Minute).Unix(),
		"jti":                "jti-delegated-1",
		"token_use":          fyraxbase.TokenUseAccess,
		"scope":              "openid profile fyraxbase.tenant fyraxbase.roles",
		"preferred_username": "alice",
		"tenant_id":          "11111111-1111-4111-8111-111111111111",
		"tenant_code":        "acme",
		"workspace_id":       "22222222-2222-4222-8222-222222222222",
		"roles":              []string{"member"},
		"permissions":        []string{"projects.read"},
	})

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v1/oauth2/jwks":
			_ = json.NewEncoder(w).Encode(jwks)
		case "/api/v1/oauth2/userinfo":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"sub":                "42",
				"preferred_username": "alice",
				"tenant_id":          "11111111-1111-4111-8111-111111111111",
				"tenant_code":        "acme",
				"workspace_id":       "22222222-2222-4222-8222-222222222222",
			})
		case "/api/v1/oauth2/introspect":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"active":       true,
				"sub":          "42",
				"client_id":    "fyracubesite",
				"token_use":    "access_token",
				"tenant_id":    "11111111-1111-4111-8111-111111111111",
				"workspace_id": "22222222-2222-4222-8222-222222222222",
			})
		case "/api/v1/apps/fyraconvert/entitlement":
			if r.Header.Get("Authorization") != "Bearer dsk-valid-token" {
				w.WriteHeader(http.StatusUnauthorized)
				_ = json.NewEncoder(w).Encode(map[string]any{"code": "unauthorized", "message": "login required"})
				return
			}
			if r.URL.Query().Get("workspaceId") != "22222222-2222-4222-8222-222222222222" {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(fyraxbase.ConvertEntitlement{
				AppKey:             "fyraconvert",
				TenantID:           "11111111-1111-4111-8111-111111111111",
				UserID:             "42",
				Edition:            "pro",
				Source:             "enterprise_seat",
				AllowedPackIds:     []string{"pack:bim-ifc", "pack:core"},
				AddonPackIds:       []string{"pack:bim-rvt"},
				LocalUnlimited:     true,
				DailyFreeLimit:     50,
				DailyFreeUsed:      2,
				DailyFreeRemaining: 48,
				QuotaBalances: []fyraxbase.ConvertQuotaBalance{{
					UnitKey: "conversion_job", TotalUnits: 100, AvailableUnits: 95, ConsumedUnits: 5,
				}},
				AvailableCredits: 500,
				PurchaseURL:      "https://fyra.example.test/billing/fyraconvert",
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	// Verify delegated RS256 app-token using WithClientID("fyracubesite")
	verifier, err := fyraxbase.NewOIDCVerifier(
		srv.URL,
		fyraxbase.WithIssuer("https://fyra.example.test"),
		fyraxbase.WithAudience("fyracubesite"),
		fyraxbase.WithClientID("fyracubesite"),
	)
	if err != nil {
		t.Fatalf("NewOIDCVerifier: %v", err)
	}
	claims, err := verifier.VerifyOIDCToken(context.Background(), delegatedTok)
	if err != nil {
		t.Fatalf("VerifyOIDCToken: %v", err)
	}
	if claims.Audience != "fyracubesite" || claims.ClientID != "fyracubesite" || claims.AuthorizedParty != "fyraconvert-desktop" ||
		claims.WorkspaceID != "22222222-2222-4222-8222-222222222222" || claims.HasScope(fyraxbase.ScopeIntegrationsWrite) {
		t.Fatalf("unexpected delegated OIDC claims: %+v", claims)
	}

	wrongClientVerifier, _ := fyraxbase.NewOIDCVerifier(srv.URL, fyraxbase.WithClientID("other-app"))
	if _, err := wrongClientVerifier.VerifyOIDCToken(context.Background(), delegatedTok); !errors.Is(err, fyraxbase.ErrInvalidClientID) {
		t.Fatalf("expected ErrInvalidClientID for mismatched client_id, got %v", err)
	}

	client, err := fyraxbase.NewClient(fyraxbase.Config{
		BaseURL:      srv.URL,
		ClientID:     "fyracubesite",
		ClientSecret: "test-secret",
	})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	ui, err := client.GetUserInfo(context.Background(), delegatedTok)
	if err != nil || ui.WorkspaceID != "22222222-2222-4222-8222-222222222222" {
		t.Fatalf("GetUserInfo WorkspaceID mismatch: %+v err=%v", ui, err)
	}
	intro, err := client.IntrospectToken(context.Background(), delegatedTok)
	if err != nil || !intro.Active || intro.WorkspaceID != "22222222-2222-4222-8222-222222222222" {
		t.Fatalf("IntrospectToken WorkspaceID mismatch: %+v err=%v", intro, err)
	}

	ent, err := client.GetConvertEntitlement(context.Background(), "dsk-valid-token", "22222222-2222-4222-8222-222222222222")
	if err != nil {
		t.Fatalf("GetConvertEntitlement: %v", err)
	}
	if ent.Edition != "pro" || !ent.LocalUnlimited || ent.AvailableCredits != 500 || len(ent.QuotaBalances) != 1 || ent.PurchaseURL != "https://fyra.example.test/billing/fyraconvert" {
		t.Fatalf("unexpected ConvertEntitlement: %+v", ent)
	}
	if _, err := client.GetConvertEntitlement(context.Background(), "", ""); !errors.Is(err, fyraxbase.ErrMissingBearerToken) {
		t.Fatalf("expected ErrMissingBearerToken, got %v", err)
	}
}

func TestBuildAuthorizeURL_LoginHintAndProvider(t *testing.T) {
	client, err := fyraxbase.NewClient(fyraxbase.Config{
		BaseURL:     "https://fyra.example.test",
		ClientID:    "erp-web",
		RedirectURI: "https://erp.example.test/auth/callback",
	})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	rawURL, err := client.BuildAuthorizeURL(fyraxbase.AuthorizeURLParams{
		State:         "st-adr016",
		CodeChallenge: "cc-123",
		LoginHint:     "alice@bimcc.com",
		Provider:      "wecom",
	})
	if err != nil {
		t.Fatalf("BuildAuthorizeURL: %v", err)
	}
	parsed, err := url.Parse(rawURL)
	if err != nil {
		t.Fatalf("url.Parse: %v", err)
	}
	q := parsed.Query()
	if q.Get("login_hint") != "alice@bimcc.com" {
		t.Fatalf("expected login_hint=alice@bimcc.com, got %q", q.Get("login_hint"))
	}
	if q.Get("provider") != "wecom" {
		t.Fatalf("expected provider=wecom, got %q", q.Get("provider"))
	}
}

func TestEmbedExchangeHandler_RequireWorkspaceMatch_And_RequireAction(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/oauth2/embed-tickets:verify" {
			http.NotFound(w, r)
			return
		}
		var req map[string]string
		_ = json.NewDecoder(r.Body).Decode(&req)
		if req["ticket"] != "tk-valid-go" {
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]any{"active": false})
			return
		}
		_ = json.NewEncoder(w).Encode(fyraxbase.EmbedTicketVerifyResult{
			Active:        true,
			ClientID:      "erp-go",
			Sub:           "u-42",
			Username:      "alice",
			DisplayName:   "Alice",
			TenantID:      "t-acme",
			TenantCode:    "acme",
			TenantName:    "Acme Corp",
			WorkspaceID:   "ws-eng",
			WorkspaceCode: "eng",
			WorkspaceName: "Engineering",
			Roles:         []string{"editor"},
			Permissions:   []string{"doc:read"},
			Actions:       []string{"doc.export"},
		})
	}))
	defer srv.Close()

	client, err := fyraxbase.NewClient(fyraxbase.Config{
		BaseURL:      srv.URL,
		ClientID:     "erp-go",
		ClientSecret: "erp-secret-123",
	})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	handler := fyraxbase.EmbedExchangeHandler(client, fyraxbase.EmbedExchangeConfig{
		AllowedOrigins: []string{"https://fyrax.bimcc.com"},
		SessionSecret:  "0123456789abcdef0123456789abcdef",
	})

	// 1. Missing ticket -> 401
	recMissing := httptest.NewRecorder()
	reqMissing := httptest.NewRequest(http.MethodPost, "/api/auth/embed-exchange", strings.NewReader(`{}`))
	reqMissing.Header.Set("Origin", "https://fyrax.bimcc.com")
	handler.ServeHTTP(recMissing, reqMissing)
	if recMissing.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing ticket, got %d", recMissing.Code)
	}

	// 2. Untrusted origin -> 403
	recBadOrigin := httptest.NewRecorder()
	reqBadOrigin := httptest.NewRequest(http.MethodPost, "/api/auth/embed-exchange", strings.NewReader(`{"ticket":"tk-valid-go"}`))
	reqBadOrigin.Header.Set("Origin", "https://evil.invalid")
	handler.ServeHTTP(recBadOrigin, reqBadOrigin)
	if recBadOrigin.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for untrusted origin, got %d", recBadOrigin.Code)
	}

	// 3. Invalid ticket -> 401
	recBadTicket := httptest.NewRecorder()
	reqBadTicket := httptest.NewRequest(http.MethodPost, "/api/auth/embed-exchange", strings.NewReader(`{"ticket":"tk-bogus"}`))
	reqBadTicket.Header.Set("Origin", "https://fyrax.bimcc.com")
	handler.ServeHTTP(recBadTicket, reqBadTicket)
	if recBadTicket.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for bogus ticket, got %d", recBadTicket.Code)
	}

	// 4. Valid ticket over HTTPS -> 200 + Set-Cookie HttpOnly SameSite=None Secure + enriched fields
	recOK := httptest.NewRecorder()
	reqOK := httptest.NewRequest(http.MethodPost, "/api/auth/embed-exchange", strings.NewReader(`{"ticket":"tk-valid-go"}`))
	reqOK.Header.Set("Origin", "https://fyrax.bimcc.com")
	reqOK.Header.Set("X-Forwarded-Proto", "https")
	handler.ServeHTTP(recOK, reqOK)
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid ticket, got %d: %s", recOK.Code, recOK.Body.String())
	}
	var payload struct {
		OK          bool                              `json:"ok"`
		EmbedToken  string                            `json:"embedToken"`
		WorkspaceID string                            `json:"workspaceId"`
		Session     fyraxbase.EmbedTicketVerifyResult `json:"session"`
	}
	if err := json.Unmarshal(recOK.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if !payload.OK || payload.EmbedToken == "" || payload.WorkspaceID != "ws-eng" || payload.Session.TenantName != "Acme Corp" || payload.Session.WorkspaceName != "Engineering" || payload.Session.WorkspaceCode != "eng" || len(payload.Session.Actions) != 1 || payload.Session.Actions[0] != "doc.export" {
		t.Fatalf("unexpected embed exchange payload: %+v", payload)
	}
	setCookie := recOK.Header().Get("Set-Cookie")
	if !strings.Contains(setCookie, "HttpOnly") || !strings.Contains(setCookie, "Secure") || !strings.Contains(setCookie, "SameSite=None") {
		t.Fatalf("unexpected Set-Cookie header: %q", setCookie)
	}

	// 5. RequireWorkspaceMatch & RequireAction
	claims := &fyraxbase.OIDCClaims{
		Subject:     "u-42",
		TenantID:    "t-acme",
		WorkspaceID: "ws-eng",
		Actions:     []string{"doc.export"},
	}
	protected := fyraxbase.RequireWorkspaceMatch(func(r *http.Request) string {
		return r.Header.Get("X-Workspace-Id")
	})(fyraxbase.RequireAction("doc.export")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	recMatch := httptest.NewRecorder()
	reqMatch := httptest.NewRequest(http.MethodGet, "/api/export", nil).WithContext(fyraxbase.ContextWithClaims(context.Background(), claims))
	reqMatch.Header.Set("X-Workspace-Id", "ws-eng")
	protected.ServeHTTP(recMatch, reqMatch)
	if recMatch.Code != http.StatusOK {
		t.Fatalf("expected 200 on workspace+action match, got %d", recMatch.Code)
	}

	recWsMismatch := httptest.NewRecorder()
	reqWsMismatch := httptest.NewRequest(http.MethodGet, "/api/export", nil).WithContext(fyraxbase.ContextWithClaims(context.Background(), claims))
	reqWsMismatch.Header.Set("X-Workspace-Id", "ws-other")
	protected.ServeHTTP(recWsMismatch, reqWsMismatch)
	if recWsMismatch.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on workspace mismatch, got %d", recWsMismatch.Code)
	}

	recActionDeny := httptest.NewRecorder()
	denyActionHandler := fyraxbase.RequireAction("doc.delete")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	denyActionHandler.ServeHTTP(recActionDeny, reqMatch)
	if recActionDeny.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on missing action, got %d", recActionDeny.Code)
	}
}



