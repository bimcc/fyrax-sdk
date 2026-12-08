package fyraxbase

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

// GetMe validates an active native Fyraxbase Bearer session token via GET /api/v1/auth/me
// and returns authoritative user profile, tenant, Home+Guest membership, roles, and permissions.
func (c *Client) GetMe(ctx context.Context, bearerToken string) (*AuthMeResponse, error) {
	token := strings.TrimSpace(bearerToken)
	if token == "" {
		return nil, ErrMissingBearerToken
	}
	req, err := c.newRequest(ctx, http.MethodGet, "/api/v1/auth/me", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	var out AuthMeResponse
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// GetMeWithCookie validates a forwarded browser Cookie header against GET /api/v1/auth/me.
// Useful when a same-site Go BFF (such as a chat backend under the same domain) authenticates
// browser requests or WebSocket upgrades via the Fyraxbase session cookie.
func (c *Client) GetMeWithCookie(ctx context.Context, cookieHeader string) (*AuthMeResponse, error) {
	cookieHeader = strings.TrimSpace(cookieHeader)
	if cookieHeader == "" {
		return nil, ErrMissingBearerToken
	}
	req, err := c.newRequest(ctx, http.MethodGet, "/api/v1/auth/me", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Cookie", cookieHeader)
	var out AuthMeResponse
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// GetCurrentTenant retrieves the current tenant and actor summary via GET /api/v1/tenant/current.
func (c *Client) GetCurrentTenant(ctx context.Context, bearerToken string) (*CurrentTenantResponse, error) {
	token := strings.TrimSpace(bearerToken)
	if token == "" {
		return nil, ErrMissingBearerToken
	}
	req, err := c.newRequest(ctx, http.MethodGet, "/api/v1/tenant/current", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	var out CurrentTenantResponse
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// IssueConsumerContext exchanges a user's active Fyraxbase tenant browser session cookie
// plus this client's Basic Auth credentials for an EdDSA-signed Consumer Context JWT
// via POST /api/v1/auth/consumer-context.
func (c *Client) IssueConsumerContext(ctx context.Context, sessionCookieHeader string, input ConsumerContextRequest) (*ConsumerContextTokenResponse, error) {
	if c.clientID == "" || c.clientSecret == "" {
		return nil, fmt.Errorf("%w: ClientID and ClientSecret are required to issue consumer context", ErrInvalidConfig)
	}
	cookieHeader := strings.TrimSpace(sessionCookieHeader)
	if cookieHeader == "" {
		return nil, ErrMissingBearerToken
	}
	body, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	req, err := c.newRequest(ctx, http.MethodPost, "/api/v1/auth/consumer-context", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cookie", cookieHeader)
	c.applyBasicAuth(req)

	var out ConsumerContextTokenResponse
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}
