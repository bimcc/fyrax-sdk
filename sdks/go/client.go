package fyraxbase

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Version is the semantic release version of the Fyraxbase Go Backend Integration SDK.
const Version = "1.0.0"

const (
	defaultHTTPTimeout    = 30 * time.Second
	defaultUserAgent      = "fyraxbase-sdk-go/" + Version
	maxJSONResponseBytes  = 4 << 20 // 4 MiB safety cap for control-plane JSON responses
	clientTokenSafetySkew = 30 * time.Second
)

// Config configures a Fyraxbase Go Integration Client.
type Config struct {
	// BaseURL is the Fyraxbase control-plane base URL (e.g. "https://fyra.example.com"). Required.
	BaseURL string
	// ClientID is the OAuth2 / Consumer Context client identifier (optional for public/session-only calls).
	ClientID string
	// ClientSecret is the confidential client secret (keep strictly server-side).
	ClientSecret string
	// RedirectURI is the default OAuth2 redirect_uri used by BuildAuthorizeURL & ExchangeAuthorizationCode.
	RedirectURI string
	// HTTPClient is used for standard JSON/form control-plane calls (defaults to 30s timeout).
	HTTPClient *http.Client
	// StreamHTTPClient is used for long-lived AI Gateway SSE streams (defaults to no client-level timeout;
	// cancellation is governed by context.Context and F2 server heartbeats).
	StreamHTTPClient *http.Client
	// UserAgent overrides the default SDK User-Agent header.
	UserAgent string
	// Now overrides the wall clock (useful for deterministic unit tests).
	Now func() time.Time
}

type cachedMachineToken struct {
	token     string
	expiresAt time.Time
}

// Client is a concurrency-safe, zero-dependency Go integration client for Fyraxbase v2 Core.
type Client struct {
	baseURL          string
	clientID         string
	clientSecret     string
	redirectURI      string
	httpClient       *http.Client
	streamHTTPClient *http.Client
	userAgent        string
	now              func() time.Time

	tokenMu      sync.Mutex
	clientTokens map[string]cachedMachineToken
}

// NewClient validates cfg and creates a new Fyraxbase integration Client.
func NewClient(cfg Config) (*Client, error) {
	baseURL := strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	if baseURL == "" {
		return nil, fmt.Errorf("%w: BaseURL is required", ErrInvalidConfig)
	}
	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, fmt.Errorf("%w: BaseURL must be a valid http(s) URL", ErrInvalidConfig)
	}

	httpClient := cfg.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultHTTPTimeout}
	}
	streamHTTPClient := cfg.StreamHTTPClient
	if streamHTTPClient == nil {
		// Copy transport when provided on HTTPClient, but keep Timeout=0 so long SSE streams are not truncated.
		streamHTTPClient = &http.Client{
			Transport: httpClient.Transport,
			Timeout:   0,
		}
	}
	userAgent := strings.TrimSpace(cfg.UserAgent)
	if userAgent == "" {
		userAgent = defaultUserAgent
	}
	nowFn := cfg.Now
	if nowFn == nil {
		nowFn = time.Now
	}

	return &Client{
		baseURL:          baseURL,
		clientID:         strings.TrimSpace(cfg.ClientID),
		clientSecret:     strings.TrimSpace(cfg.ClientSecret),
		redirectURI:      strings.TrimSpace(cfg.RedirectURI),
		httpClient:       httpClient,
		streamHTTPClient: streamHTTPClient,
		userAgent:        userAgent,
		now:              nowFn,
		clientTokens:     make(map[string]cachedMachineToken),
	}, nil
}

// BaseURL returns the normalized Fyraxbase control-plane base URL.
func (c *Client) BaseURL() string {
	return c.baseURL
}

// InvalidateClientToken evicts cached client_credentials tokens.
// Pass an empty scope to clear all cached scopes.
func (c *Client) InvalidateClientToken(scope string) {
	c.tokenMu.Lock()
	defer c.tokenMu.Unlock()
	scope = strings.TrimSpace(scope)
	if scope == "" {
		clear(c.clientTokens)
		return
	}
	delete(c.clientTokens, scope)
}

func (c *Client) applyBasicAuth(req *http.Request) {
	if c.clientID != "" && c.clientSecret != "" {
		req.SetBasicAuth(c.clientID, c.clientSecret)
	}
}

func (c *Client) newRequest(ctx context.Context, method, path string, body io.Reader) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
	if err != nil {
		return nil, err
	}
	if c.userAgent != "" {
		req.Header.Set("User-Agent", c.userAgent)
	}
	return req, nil
}

func (c *Client) doJSON(req *http.Request, out any) error {
	req.Header.Set("Accept", "application/json")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxJSONResponseBytes))
	if err != nil {
		return err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return parseAPIError(resp.StatusCode, resp.Status, raw)
	}
	if out == nil || resp.StatusCode == http.StatusNoContent || len(bytes.TrimSpace(raw)) == 0 {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return fmt.Errorf("fyraxbase: decode response JSON: %w", err)
	}
	return nil
}

func parseAPIError(statusCode int, statusText string, raw []byte) *APIError {
	apiErr := &APIError{
		StatusCode: statusCode,
		Code:       fmt.Sprintf("http_%d", statusCode),
		Message:    strings.TrimSpace(statusText),
	}
	if apiErr.Message == "" {
		apiErr.Message = fmt.Sprintf("HTTP %d", statusCode)
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return apiErr
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return apiErr
	}
	if code, ok := payload["code"].(string); ok && strings.TrimSpace(code) != "" {
		apiErr.Code = strings.TrimSpace(code)
	} else if errCode, ok := payload["error"].(string); ok && strings.TrimSpace(errCode) != "" {
		apiErr.Code = strings.TrimSpace(errCode)
	}
	if msg, ok := payload["message"].(string); ok && strings.TrimSpace(msg) != "" {
		apiErr.Message = strings.TrimSpace(msg)
	} else if desc, ok := payload["error_description"].(string); ok && strings.TrimSpace(desc) != "" {
		apiErr.Message = strings.TrimSpace(desc)
	}
	if corr, ok := payload["correlationId"].(string); ok {
		apiErr.CorrelationID = strings.TrimSpace(corr)
	}
	if details, ok := payload["details"].(map[string]any); ok {
		apiErr.Details = details
	} else {
		apiErr.Details = payload
	}
	return apiErr
}

// GetConvertEntitlement fetches the caller's live FyraConvert commercial entitlement
// via GET /api/v1/apps/fyraconvert/entitlement using either a live dsk_ session token
// or an RS256 OIDC access_token for a fyraconvert client. Pass an empty workspaceID
// when querying tenant-wide entitlement.
func (c *Client) GetConvertEntitlement(ctx context.Context, bearerToken, workspaceID string) (*ConvertEntitlement, error) {
	token := strings.TrimSpace(bearerToken)
	if token == "" {
		return nil, ErrMissingBearerToken
	}
	path := "/api/v1/apps/fyraconvert/entitlement"
	if ws := strings.TrimSpace(workspaceID); ws != "" {
		path += "?workspaceId=" + url.QueryEscape(ws)
	}
	req, err := c.newRequest(ctx, http.MethodGet, path, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	var out ConvertEntitlement
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func generateUUIDv4() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		b[0:4], b[4:6], b[6:8], b[8:10], b[10:16]), nil
}

func encodeBase64URL(data []byte) string {
	return base64.RawURLEncoding.EncodeToString(data)
}
