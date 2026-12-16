package fyraxbase

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// GeneratePKCE creates a cryptographically random RFC 7636 S256 PKCE verifier and challenge pair.
func GeneratePKCE() (PKCEPair, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return PKCEPair{}, err
	}
	verifier := encodeBase64URL(buf)
	sum := sha256.Sum256([]byte(verifier))
	challenge := encodeBase64URL(sum[:])
	return PKCEPair{
		CodeVerifier:        verifier,
		CodeChallenge:       challenge,
		CodeChallengeMethod: "S256",
	}, nil
}

// GetDiscovery fetches /.well-known/openid-configuration from Fyraxbase.
func (c *Client) GetDiscovery(ctx context.Context) (*OIDCDiscovery, error) {
	req, err := c.newRequest(ctx, http.MethodGet, "/api/v1/oauth2/.well-known/openid-configuration", nil)
	if err != nil {
		return nil, err
	}
	var out OIDCDiscovery
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// BuildAuthorizeURL constructs the OIDC Authorization Code redirect URL.
func (c *Client) BuildAuthorizeURL(params AuthorizeURLParams) (string, error) {
	if c.clientID == "" {
		return "", fmt.Errorf("%w: ClientID is required", ErrInvalidConfig)
	}
	redirectURI := strings.TrimSpace(params.RedirectURI)
	if redirectURI == "" {
		redirectURI = c.redirectURI
	}
	if redirectURI == "" {
		return "", fmt.Errorf("%w: RedirectURI is required", ErrInvalidConfig)
	}
	scope := strings.TrimSpace(params.Scope)
	if scope == "" {
		scope = "openid profile email fyraxbase.tenant fyraxbase.roles"
	}

	q := url.Values{}
	q.Set("client_id", c.clientID)
	q.Set("redirect_uri", redirectURI)
	q.Set("response_type", "code")
	q.Set("scope", scope)
	if state := strings.TrimSpace(params.State); state != "" {
		q.Set("state", state)
	}
	if nonce := strings.TrimSpace(params.Nonce); nonce != "" {
		q.Set("nonce", nonce)
	}
	if challenge := strings.TrimSpace(params.CodeChallenge); challenge != "" {
		q.Set("code_challenge", challenge)
		method := strings.TrimSpace(params.CodeChallengeMethod)
		if method == "" {
			method = "S256"
		}
		q.Set("code_challenge_method", method)
	}
	if loginHint := strings.TrimSpace(params.LoginHint); loginHint != "" {
		q.Set("login_hint", loginHint)
	}
	if provider := strings.TrimSpace(params.Provider); provider != "" {
		q.Set("provider", provider)
	}
	return c.baseURL + "/api/v1/oauth2/authorize?" + q.Encode(), nil
}

// ExchangeAuthorizationCode exchanges an OAuth2 authorization code (with optional PKCE verifier)
// for RS256 access_token, id_token, and refresh_token via POST /api/v1/oauth2/token.
func (c *Client) ExchangeAuthorizationCode(ctx context.Context, input ExchangeCodeInput) (*TokenSet, error) {
	redirectURI := strings.TrimSpace(input.RedirectURI)
	if redirectURI == "" {
		redirectURI = c.redirectURI
	}
	form := url.Values{}
	form.Set("grant_type", "authorization_code")
	form.Set("code", strings.TrimSpace(input.Code))
	form.Set("redirect_uri", redirectURI)
	if verifier := strings.TrimSpace(input.CodeVerifier); verifier != "" {
		form.Set("code_verifier", verifier)
	}
	if c.clientSecret == "" && c.clientID != "" {
		form.Set("client_id", c.clientID)
	}
	return c.postTokenForm(ctx, form)
}

// RefreshToken rotates a refresh token via POST /api/v1/oauth2/token.
func (c *Client) RefreshToken(ctx context.Context, refreshToken string) (*TokenSet, error) {
	form := url.Values{}
	form.Set("grant_type", "refresh_token")
	form.Set("refresh_token", strings.TrimSpace(refreshToken))
	if c.clientSecret == "" && c.clientID != "" {
		form.Set("client_id", c.clientID)
	}
	return c.postTokenForm(ctx, form)
}

// RevokeToken revokes a refresh token via POST /api/v1/oauth2/revoke (RFC 7009).
func (c *Client) RevokeToken(ctx context.Context, token string) error {
	form := url.Values{}
	form.Set("token", strings.TrimSpace(token))
	if c.clientSecret == "" && c.clientID != "" {
		form.Set("client_id", c.clientID)
	}
	req, err := c.newRequest(ctx, http.MethodPost, "/api/v1/oauth2/revoke", strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	c.applyBasicAuth(req)
	return c.doJSON(req, nil)
}

// IntrospectToken introspects an access or client_credentials token via POST /api/v1/oauth2/introspect (RFC 7662).
// Requires confidential client credentials (ClientID + ClientSecret).
func (c *Client) IntrospectToken(ctx context.Context, token string) (*IntrospectResult, error) {
	if c.clientID == "" || c.clientSecret == "" {
		return nil, fmt.Errorf("%w: ClientID and ClientSecret are required for token introspection", ErrInvalidConfig)
	}
	form := url.Values{}
	form.Set("token", strings.TrimSpace(token))
	req, err := c.newRequest(ctx, http.MethodPost, "/api/v1/oauth2/introspect", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	c.applyBasicAuth(req)
	var out IntrospectResult
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// GetUserInfo retrieves authoritative OIDC UserInfo claims via GET /api/v1/oauth2/userinfo.
func (c *Client) GetUserInfo(ctx context.Context, accessToken string) (*UserInfo, error) {
	req, err := c.newRequest(ctx, http.MethodGet, "/api/v1/oauth2/userinfo", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(accessToken))
	var out UserInfo
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// VerifyEmbedTicket atomically consumes and verifies a 30-second single-use iframe SSO ticket
// (fyra.mfe.v1) via POST /api/v1/oauth2/embed-tickets:verify using confidential client Basic Auth.
// A ticket cannot be verified twice; replay attempts fail closed.
func (c *Client) VerifyEmbedTicket(ctx context.Context, ticket string) (*EmbedTicketVerifyResult, error) {
	if c.clientID == "" || c.clientSecret == "" {
		return nil, fmt.Errorf("%w: ClientID and ClientSecret are required to verify embed tickets", ErrInvalidConfig)
	}
	body, err := json.Marshal(map[string]string{"ticket": strings.TrimSpace(ticket)})
	if err != nil {
		return nil, err
	}
	req, err := c.newRequest(ctx, http.MethodPost, "/api/v1/oauth2/embed-tickets:verify", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	c.applyBasicAuth(req)
	var out EmbedTicketVerifyResult
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// EmbedExchangeConfig configures EmbedExchangeHandler for POST /api/auth/embed-exchange.
type EmbedExchangeConfig struct {
	// AllowedOrigins restricts accepted browser Origin headers (wildcard "*" is rejected).
	AllowedOrigins []string
	// SessionSecret (optional, >= 32 bytes when set) signs an HttpOnly embed-session cookie & embedToken.
	SessionSecret string
	// CookieName defaults to "fyra_embed_session" when SessionSecret is set.
	CookieName string
	// SessionTTL defaults to 8 hours when SessionSecret is set.
	SessionTTL time.Duration
	// OnVerified overrides the default response writer after ticket verification succeeds.
	OnVerified func(w http.ResponseWriter, r *http.Request, verified *EmbedTicketVerifyResult)
}

// EmbedExchangeHandler returns a fail-closed HTTP POST handler for `/api/auth/embed-exchange`.
// It reads JSON `{"ticket":"...","workspaceId":"..."}` (never query `?ticket=`), validates Origin,
// verifies the 30s single-use ticket via FyraBase, and rejects missing/invalid tickets with HTTP 401.
func EmbedExchangeHandler(client *Client, cfg EmbedExchangeConfig) http.Handler {
	allowedOrigins := make(map[string]struct{}, len(cfg.AllowedOrigins))
	for _, raw := range cfg.AllowedOrigins {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" || trimmed == "*" {
			continue
		}
		if parsed, err := url.Parse(trimmed); err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Host != "" {
			allowedOrigins[strings.ToLower(parsed.Scheme)+"://"+strings.ToLower(parsed.Host)] = struct{}{}
		}
	}
	cookieName := strings.TrimSpace(cfg.CookieName)
	if cookieName == "" {
		cookieName = "fyra_embed_session"
	}
	sessionTTL := cfg.SessionTTL
	if sessionTTL <= 0 {
		sessionTTL = 8 * time.Hour
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if client == nil {
			writeDefaultMiddlewareError(w, r, http.StatusInternalServerError, "client_unconfigured", ErrInvalidConfig)
			return
		}
		if r.Method != http.MethodPost {
			writeDefaultMiddlewareError(w, r, http.StatusMethodNotAllowed, "method_not_allowed", fmt.Errorf("embed-exchange requires POST"))
			return
		}

		reqOrigin := strings.TrimSpace(r.Header.Get("Origin"))
		if reqOrigin != "" && len(cfg.AllowedOrigins) > 0 {
			normOrigin := ""
			if parsed, err := url.Parse(reqOrigin); err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Host != "" {
				normOrigin = strings.ToLower(parsed.Scheme) + "://" + strings.ToLower(parsed.Host)
			}
			if _, ok := allowedOrigins[normOrigin]; !ok {
				writeDefaultMiddlewareError(w, r, http.StatusForbidden, "forbidden_origin", ErrForbidden)
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", normOrigin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Vary", "Origin")
		}

		var body struct {
			Ticket      string `json:"ticket"`
			WorkspaceID string `json:"workspaceId"`
		}
		if r.Body != nil {
			dec := json.NewDecoder(io.LimitReader(r.Body, 64<<10))
			if err := dec.Decode(&body); err != nil {
				writeDefaultMiddlewareError(w, r, http.StatusBadRequest, "invalid_json", err)
				return
			}
		}

		ticket := strings.TrimSpace(body.Ticket)
		if ticket == "" {
			writeDefaultMiddlewareError(w, r, http.StatusUnauthorized, "unauthenticated", fmt.Errorf("embed ticket is required"))
			return
		}

		verified, err := client.VerifyEmbedTicket(r.Context(), ticket)
		if err != nil || verified == nil || !verified.Active || strings.TrimSpace(verified.Sub) == "" {
			writeDefaultMiddlewareError(w, r, http.StatusUnauthorized, "invalid_embed_ticket", fmt.Errorf("embed ticket is invalid or expired"))
			return
		}
		if verified.WorkspaceID == "" && strings.TrimSpace(body.WorkspaceID) != "" {
			verified.WorkspaceID = strings.TrimSpace(body.WorkspaceID)
		}

		if cfg.OnVerified != nil {
			cfg.OnVerified(w, r, verified)
			return
		}

		resp := map[string]any{
			"ok":          true,
			"session":     verified,
			"workspaceId": verified.WorkspaceID,
		}

		if secret := strings.TrimSpace(cfg.SessionSecret); secret != "" {
			if len(secret) < 32 {
				writeDefaultMiddlewareError(w, r, http.StatusInternalServerError, "invalid_session_secret", ErrInvalidConfig)
				return
			}
			nowSec := client.now().UTC().Unix()
			payloadBytes, err := json.Marshal(map[string]any{
				"sub":           verified.Sub,
				"username":      verified.Username,
				"displayName":   verified.DisplayName,
				"tenantId":      verified.TenantID,
				"tenantCode":    verified.TenantCode,
				"tenantName":    verified.TenantName,
				"workspaceId":   verified.WorkspaceID,
				"workspaceCode": verified.WorkspaceCode,
				"workspaceName": verified.WorkspaceName,
				"roles":         verified.Roles,
				"permissions":   verified.Permissions,
				"actions":       verified.Actions,
				"iat":           nowSec,
				"exp":           nowSec + int64(sessionTTL.Seconds()),
			})
			if err != nil {
				writeDefaultMiddlewareError(w, r, http.StatusInternalServerError, "session_encode_error", err)
				return
			}
			payloadB64 := encodeBase64URL(payloadBytes)
			mac := hmac.New(sha256.New, []byte(secret))
			_, _ = mac.Write([]byte(payloadB64))
			embedToken := payloadB64 + "." + hex.EncodeToString(mac.Sum(nil))
			resp["embedToken"] = embedToken

			isHTTPS := r.TLS != nil || strings.EqualFold(strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0]), "https")
			sameSite := http.SameSiteLaxMode
			if isHTTPS {
				sameSite = http.SameSiteNoneMode
			}
			http.SetCookie(w, &http.Cookie{
				Name:     cookieName,
				Value:    embedToken,
				Path:     "/",
				MaxAge:   int(sessionTTL.Seconds()),
				HttpOnly: true,
				Secure:   isHTTPS,
				SameSite: sameSite,
			})
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(resp)
	})
}

// GetClientCredentialsToken obtains and caches a concurrency-safe machine-to-machine token
// via grant_type=client_credentials. Defaults scope to "integrations:write" when empty.
func (c *Client) GetClientCredentialsToken(ctx context.Context, scope string) (string, error) {
	if c.clientID == "" || c.clientSecret == "" {
		return "", fmt.Errorf("%w: ClientID and ClientSecret are required for client_credentials", ErrInvalidConfig)
	}
	scope = strings.TrimSpace(scope)
	if scope == "" {
		scope = ScopeIntegrationsWrite
	}

	c.tokenMu.Lock()
	defer c.tokenMu.Unlock()

	now := c.now().UTC()
	if cached, ok := c.clientTokens[scope]; ok && cached.expiresAt.After(now.Add(clientTokenSafetySkew)) {
		return cached.token, nil
	}

	form := url.Values{}
	form.Set("grant_type", "client_credentials")
	form.Set("scope", scope)

	tok, err := c.postTokenForm(ctx, form)
	if err != nil {
		return "", err
	}
	ttl := time.Duration(tok.ExpiresIn) * time.Second
	if ttl <= 0 {
		ttl = 30 * time.Minute
	}
	c.clientTokens[scope] = cachedMachineToken{
		token:     tok.AccessToken,
		expiresAt: now.Add(ttl),
	}
	return tok.AccessToken, nil
}

// SyncModules registers or updates this external system's secondary navigation modules in FyraBox
// via PUT /api/v1/integrations/modules using a cached integrations:write client_credentials token.
func (c *Client) SyncModules(ctx context.Context, modules []ExternalModule) (*SyncModulesResult, error) {
	if modules == nil {
		modules = []ExternalModule{}
	}
	bearer, err := c.GetClientCredentialsToken(ctx, ScopeIntegrationsWrite)
	if err != nil {
		return nil, err
	}
	body, err := json.Marshal(map[string]any{"modules": modules})
	if err != nil {
		return nil, err
	}
	req, err := c.newRequest(ctx, http.MethodPut, "/api/v1/integrations/modules", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+bearer)
	req.Header.Set("Content-Type", "application/json")

	var out SyncModulesResult
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// PushNotification delivers an idempotent business reminder, chat @mention, or approval alert
// to the FyraBox top-bar notification bell via POST /api/v1/integrations/notifications.
func (c *Client) PushNotification(ctx context.Context, input PushNotificationInput) (*ExternalNotification, error) {
	bearer, err := c.GetClientCredentialsToken(ctx, ScopeIntegrationsWrite)
	if err != nil {
		return nil, err
	}
	body, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	req, err := c.newRequest(ctx, http.MethodPost, "/api/v1/integrations/notifications", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+bearer)
	req.Header.Set("Content-Type", "application/json")

	var out ExternalNotification
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func (c *Client) postTokenForm(ctx context.Context, form url.Values) (*TokenSet, error) {
	req, err := c.newRequest(ctx, http.MethodPost, "/api/v1/oauth2/token", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	c.applyBasicAuth(req)
	var out TokenSet
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}
