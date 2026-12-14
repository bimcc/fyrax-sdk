package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
	"time"

	fyraxbase "github.com/bimcc/fyrax-sdk/sdks/go"
)

const (
	sidecarVersion      = "1.0.0"
	maxLocalBodyBytes   = 1 << 20 // 1 MiB
	defaultListenAddr   = "127.0.0.1:8790"
	defaultTenantHeader = "default"
)

// Config configures the language-agnostic Fyra Connector Sidecar.
type Config struct {
	ListenAddr string

	// FyraHarness Server Mode upstream configuration
	HarnessUpstreamURL string
	BffHMACSecret      string
	BffKeyID           string
	SignatureVersion   string // "v1" (default) or "v2"
	DefaultActor       string
	DefaultTenant      string

	// FyraBase control-plane configuration for /local/* delegates
	FyraBaseURL     string
	ClientID        string
	ClientSecret    string
	OIDCIssuer      string
	OIDCAudience    string
	HTTPClient      *http.Client
	ProxyTransport  http.RoundTripper
	Now             func() time.Time
}

// Sidecar serves local JSON helpers and zero-buffering signed SSE proxying.
type Sidecar struct {
	cfg            Config
	harnessURL     *url.URL
	proxy          *httputil.ReverseProxy
	fyraClient     *fyraxbase.Client
	oidcVerifier   *fyraxbase.Verifier
	now            func() time.Time
	mux            *http.ServeMux
}

var forbiddenIncomingHeaders = map[string]struct{}{
	"authorization":       {},
	"proxy-authorization": {},
	"cookie":              {},
	"x-api-key":           {},
	"api-key":             {},
	"x-openai-api-key":    {},
	"openai-api-key":      {},
	"x-anthropic-api-key": {},
	"anthropic-api-key":   {},
	"x-deepseek-api-key":  {},
	"deepseek-api-key":    {},
	"x-supplier-key":      {},
	"x-llm-api-key":       {},
}

func isForbiddenBrowserHeader(name string) bool {
	lower := strings.ToLower(strings.TrimSpace(name))
	if _, ok := forbiddenIncomingHeaders[lower]; ok {
		return true
	}
	if strings.Contains(lower, "api-key") || strings.Contains(lower, "apikey") || strings.Contains(lower, "secret") {
		return true
	}
	return false
}

// NewSidecar validates cfg and constructs an HTTP handler implementing the Connector Sidecar.
func NewSidecar(cfg Config) (*Sidecar, error) {
	if strings.TrimSpace(cfg.ListenAddr) == "" {
		cfg.ListenAddr = defaultListenAddr
	}
	if strings.TrimSpace(cfg.DefaultTenant) == "" {
		cfg.DefaultTenant = defaultTenantHeader
	}
	sigVer := strings.ToLower(strings.TrimSpace(cfg.SignatureVersion))
	if sigVer == "" {
		sigVer = fyraxbase.TrustedBFFSignatureV1
	}
	if sigVer != fyraxbase.TrustedBFFSignatureV1 && sigVer != fyraxbase.TrustedBFFSignatureV2 {
		return nil, fmt.Errorf("invalid SignatureVersion %q: expected v1 or v2", cfg.SignatureVersion)
	}
	cfg.SignatureVersion = sigVer

	nowFn := cfg.Now
	if nowFn == nil {
		nowFn = time.Now
	}

	s := &Sidecar{
		cfg: cfg,
		now: nowFn,
		mux: http.NewServeMux(),
	}

	if rawUpstream := strings.TrimRight(strings.TrimSpace(cfg.HarnessUpstreamURL), "/"); rawUpstream != "" {
		parsed, err := url.Parse(rawUpstream)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			return nil, fmt.Errorf("invalid HarnessUpstreamURL %q: must be http(s) URL", cfg.HarnessUpstreamURL)
		}
		s.harnessURL = parsed
		s.proxy = s.buildHarnessProxy(parsed)
	}

	if rawBase := strings.TrimRight(strings.TrimSpace(cfg.FyraBaseURL), "/"); rawBase != "" {
		client, err := fyraxbase.NewClient(fyraxbase.Config{
			BaseURL:      rawBase,
			ClientID:     strings.TrimSpace(cfg.ClientID),
			ClientSecret: strings.TrimSpace(cfg.ClientSecret),
			HTTPClient:   cfg.HTTPClient,
			Now:          nowFn,
		})
		if err != nil {
			return nil, fmt.Errorf("init fyraxbase client: %w", err)
		}
		s.fyraClient = client

		var vOpts []fyraxbase.VerifierOption
		if cfg.HTTPClient != nil {
			vOpts = append(vOpts, fyraxbase.WithVerifierHTTPClient(cfg.HTTPClient))
		}
		if cfg.Now != nil {
			vOpts = append(vOpts, fyraxbase.WithVerifierNow(nowFn))
		}
		if iss := strings.TrimSpace(cfg.OIDCIssuer); iss != "" {
			vOpts = append(vOpts, fyraxbase.WithIssuer(iss))
		}
		if aud := strings.TrimSpace(cfg.OIDCAudience); aud != "" {
			vOpts = append(vOpts, fyraxbase.WithAudience(aud))
		}
		if cid := strings.TrimSpace(cfg.ClientID); cid != "" {
			vOpts = append(vOpts, fyraxbase.WithClientID(cid))
		}
		verifier, err := fyraxbase.NewOIDCVerifier(rawBase, vOpts...)
		if err != nil {
			return nil, fmt.Errorf("init fyraxbase OIDC verifier: %w", err)
		}
		s.oidcVerifier = verifier
	}

	s.registerRoutes()
	return s, nil
}

func (s *Sidecar) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.mux.ServeHTTP(w, r)
}

func (s *Sidecar) registerRoutes() {
	s.mux.HandleFunc("/healthz", s.handleHealthz)
	s.mux.HandleFunc("/api/dsh/v1/", s.handleHarnessProxy)
	s.mux.HandleFunc("/local/embed-tickets/verify", s.handleVerifyEmbedTicket)
	s.mux.HandleFunc("/local/modules/sync", s.handleSyncModules)
	s.mux.HandleFunc("/local/notifications/push", s.handlePushNotification)
	s.mux.HandleFunc("/local/jwt/verify", s.handleVerifyJWT)
}

func (s *Sidecar) buildHarnessProxy(upstream *url.URL) *httputil.ReverseProxy {
	rp := &httputil.ReverseProxy{
		FlushInterval: -1, // Immediate flush for zero-buffering rafter.dsh.sse.v1 streaming
		Transport:     s.cfg.ProxyTransport,
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(upstream)
			pr.Out.Host = upstream.Host

			// Read caller identity from local trusted sidecar headers before stripping them.
			actor := firstNonEmpty(
				pr.In.Header.Get("X-Sidecar-Actor"),
				pr.In.Header.Get("X-Fyra-Actor"),
				s.cfg.DefaultActor,
			)
			tenant := firstNonEmpty(
				pr.In.Header.Get("X-Sidecar-Tenant"),
				pr.In.Header.Get("X-Fyra-Tenant"),
				s.cfg.DefaultTenant,
			)
			rawRoles := firstNonEmpty(
				pr.In.Header.Get("X-Sidecar-Roles"),
				pr.In.Header.Get("X-Fyra-Roles"),
			)

			// Preserve allowed non-secret forwarding headers, strip all forbidden browser credentials & sidecar internals.
			preserved := map[string]string{
				"Idempotency-Key":    pr.In.Header.Get("Idempotency-Key"),
				"X-Fyra-Data-Class":  pr.In.Header.Get("X-Fyra-Data-Class"),
				"X-Fyra-Scope-Key":   pr.In.Header.Get("X-Fyra-Scope-Key"),
				"X-Fyra-App-Id":      pr.In.Header.Get("X-Fyra-App-Id"),
				"X-Fyra-Workspace-Id": pr.In.Header.Get("X-Fyra-Workspace-Id"),
			}

			for k := range pr.Out.Header {
				lower := strings.ToLower(k)
				if isForbiddenBrowserHeader(k) ||
					strings.HasPrefix(lower, "x-sidecar-") ||
					lower == "x-fyra-signature" ||
					lower == "x-fyra-timestamp" ||
					lower == "x-fyra-signature-version" ||
					lower == "x-fyra-key-id" ||
					lower == "x-fyra-actor" ||
					lower == "x-fyra-tenant" ||
					lower == "x-fyra-roles" {
					pr.Out.Header.Del(k)
				}
			}
			for k, v := range preserved {
				if trimmed := strings.TrimSpace(v); trimmed != "" {
					pr.Out.Header.Set(k, trimmed)
				}
			}

			if s.cfg.BffHMACSecret != "" && actor != "" {
				var roles []string
				if rawRoles != "" {
					roles = strings.Split(rawRoles, ",")
				}
				signed, err := fyraxbase.SignTrustedBffHeaders(fyraxbase.TrustedBffSignInput{
					Secret:           s.cfg.BffHMACSecret,
					Actor:            actor,
					Tenant:           tenant,
					Method:           pr.Out.Method,
					Pathname:         pr.Out.URL.Path,
					Timestamp:        s.now().UTC().Unix(),
					KeyID:            s.cfg.BffKeyID,
					SignatureVersion: s.cfg.SignatureVersion,
					Roles:            roles,
				})
				if err == nil {
					for hk, hv := range signed {
						pr.Out.Header.Set(hk, hv)
					}
				}
			}
		},
		ModifyResponse: func(resp *http.Response) error {
			ct := strings.ToLower(resp.Header.Get("Content-Type"))
			if strings.Contains(ct, "text/event-stream") {
				resp.Header.Set("Cache-Control", "no-cache, no-transform")
				resp.Header.Set("X-Accel-Buffering", "no")
			}
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			writeJSON(w, http.StatusBadGateway, map[string]any{
				"ok":      false,
				"code":    "harness_upstream_unreachable",
				"message": "Unable to reach upstream FyraHarness Server Mode.",
			})
		},
	}
	return rp
}

func (s *Sidecar) handleHealthz(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "code": "method_not_allowed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                  true,
		"status":              "ok",
		"service":             "fyra-connector-sidecar",
		"version":             sidecarVersion,
		"harnessConfigured":   s.proxy != nil,
		"hmacConfigured":      s.cfg.BffHMACSecret != "",
		"keyIdConfigured":     strings.TrimSpace(s.cfg.BffKeyID) != "",
		"signatureVersion":    s.cfg.SignatureVersion,
		"fyraxbaseConfigured": s.fyraClient != nil,
	})
}

func (s *Sidecar) handleHarnessProxy(w http.ResponseWriter, r *http.Request) {
	if s.proxy == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{
			"ok":      false,
			"code":    "harness_upstream_not_configured",
			"message": "HARNESS_UPSTREAM_URL is not configured on this connector sidecar.",
		})
		return
	}
	if s.cfg.BffHMACSecret != "" {
		actor := firstNonEmpty(r.Header.Get("X-Sidecar-Actor"), r.Header.Get("X-Fyra-Actor"), s.cfg.DefaultActor)
		if actor == "" {
			writeJSON(w, http.StatusBadRequest, map[string]any{
				"ok":      false,
				"code":    "missing_actor",
				"message": "Provide X-Sidecar-Actor (or configure SIDECAR_DEFAULT_ACTOR) when trusted-bff HMAC signing is enabled.",
			})
			return
		}
	}
	s.proxy.ServeHTTP(w, r)
}

func (s *Sidecar) handleVerifyEmbedTicket(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "code": "method_not_allowed"})
		return
	}
	if s.fyraClient == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false, "code": "fyraxbase_not_configured"})
		return
	}
	var req struct {
		Ticket string `json:"ticket"`
	}
	if err := decodeJSONBody(r, &req); err != nil || strings.TrimSpace(req.Ticket) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "code": "invalid_request", "message": "ticket is required"})
		return
	}
	res, err := s.fyraClient.VerifyEmbedTicket(r.Context(), req.Ticket)
	if err != nil {
		writeUpstreamError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Sidecar) handleSyncModules(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut && r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "code": "method_not_allowed"})
		return
	}
	if s.fyraClient == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false, "code": "fyraxbase_not_configured"})
		return
	}
	var req struct {
		Modules []fyraxbase.ExternalModule `json:"modules"`
	}
	if err := decodeJSONBody(r, &req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "code": "invalid_request", "message": "invalid modules JSON payload"})
		return
	}
	res, err := s.fyraClient.SyncModules(r.Context(), req.Modules)
	if err != nil {
		writeUpstreamError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Sidecar) handlePushNotification(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "code": "method_not_allowed"})
		return
	}
	if s.fyraClient == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false, "code": "fyraxbase_not_configured"})
		return
	}
	var input fyraxbase.PushNotificationInput
	if err := decodeJSONBody(r, &input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "code": "invalid_request", "message": "invalid notification JSON payload"})
		return
	}
	if strings.TrimSpace(input.ExternalID) == "" || strings.TrimSpace(input.Title) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"code":    "invalid_request",
			"message": "externalId and title are required for idempotent notification delivery",
		})
		return
	}
	res, err := s.fyraClient.PushNotification(r.Context(), input)
	if err != nil {
		writeUpstreamError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Sidecar) handleVerifyJWT(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "code": "method_not_allowed"})
		return
	}
	if s.oidcVerifier == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ok": false, "code": "fyraxbase_not_configured"})
		return
	}
	var req struct {
		Token string `json:"token"`
	}
	_ = decodeJSONBody(r, &req)
	token := strings.TrimSpace(req.Token)
	if token == "" {
		if auth := strings.TrimSpace(r.Header.Get("Authorization")); strings.HasPrefix(strings.ToLower(auth), "bearer ") {
			token = strings.TrimSpace(auth[7:])
		}
	}
	if token == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"active": false, "code": "missing_token"})
		return
	}
	claims, err := s.oidcVerifier.VerifyOIDCToken(r.Context(), token)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]any{
			"active": false,
			"code":   "invalid_token",
			"error":  err.Error(),
		})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"active": true,
		"claims": claims,
	})
}

func decodeJSONBody(r *http.Request, dst any) error {
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxLocalBodyBytes))
	if err != nil {
		return err
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		return errors.New("empty request body")
	}
	return json.Unmarshal(raw, dst)
}

func writeUpstreamError(w http.ResponseWriter, err error) {
	var apiErr *fyraxbase.APIError
	if errors.As(err, &apiErr) {
		status := apiErr.StatusCode
		if status < 400 || status > 599 {
			status = http.StatusBadGateway
		}
		writeJSON(w, status, map[string]any{
			"ok":      false,
			"code":    apiErr.Code,
			"message": apiErr.Message,
		})
		return
	}
	if errors.Is(err, context.DeadlineExceeded) {
		writeJSON(w, http.StatusGatewayTimeout, map[string]any{"ok": false, "code": "upstream_timeout"})
		return
	}
	writeJSON(w, http.StatusBadGateway, map[string]any{"ok": false, "code": "upstream_error", "message": err.Error()})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}
