package fyraxbase

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"fmt"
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
