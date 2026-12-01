package fyraxbase

import (
	"context"
	"crypto"
	"crypto/ed25519"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"math/big"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	defaultJWKSClockSkew          = 30 * time.Second
	defaultJWKSCacheTTL           = 5 * time.Minute
	defaultJWKSMinRefreshInterval = 15 * time.Second
	maxJWKSResponseBytes          = 512 << 10 // 512 KiB
)

type parsedPublicKey struct {
	kid string
	alg string
	rsa *rsa.PublicKey
	ed  ed25519.PublicKey
}

// Verifier verifies Fyraxbase OIDC RS256 JWTs (/api/v1/oauth2/jwks) and
// Consumer Context EdDSA Ed25519 JWTs (/api/v1/auth/consumer-context/jwks)
// locally with zero third-party dependencies, automatic ETag-aware JWKS caching,
// and rate-limited refresh on key rotation.
type Verifier struct {
	jwksURL            string
	issuer             string
	audience           string
	clientID           string
	allowedTokenUses   []string
	clockSkew          time.Duration
	cacheTTL           time.Duration
	minRefreshInterval time.Duration
	httpClient         *http.Client
	userAgent          string
	now                func() time.Time

	mu             sync.RWMutex
	keys           map[string]parsedPublicKey
	etag           string
	fetchedAt      time.Time
	lastRefreshTry time.Time
	refreshMu      sync.Mutex
}

// VerifierOption customizes a Verifier instance.
type VerifierOption func(*Verifier)

// WithJWKSURL overrides the default JWKS endpoint URL.
func WithJWKSURL(rawURL string) VerifierOption {
	return func(v *Verifier) {
		v.jwksURL = strings.TrimSpace(rawURL)
	}
}

// WithIssuer enforces an exact iss claim match. Recommended in production.
func WithIssuer(issuer string) VerifierOption {
	return func(v *Verifier) {
		v.issuer = strings.TrimRight(strings.TrimSpace(issuer), "/")
	}
}

// WithAudience enforces an exact aud claim match.
func WithAudience(audience string) VerifierOption {
	return func(v *Verifier) {
		v.audience = strings.TrimSpace(audience)
	}
}

// WithClientID enforces that client_id (or azp when client_id is empty) matches clientID.
func WithClientID(clientID string) VerifierOption {
	return func(v *Verifier) {
		v.clientID = strings.TrimSpace(clientID)
	}
}

// WithAllowedTokenUses restricts accepted OIDC token_use values.
// Defaults to []string{TokenUseAccess} so id_token is never mistakenly accepted as a Bearer API token.
func WithAllowedTokenUses(uses ...string) VerifierOption {
	return func(v *Verifier) {
		out := make([]string, 0, len(uses))
		for _, u := range uses {
			if trimmed := strings.TrimSpace(u); trimmed != "" {
				out = append(out, trimmed)
			}
		}
		v.allowedTokenUses = out
	}
}

// WithClockSkew sets allowed clock skew for exp/nbf/iat validation (default 30s).
func WithClockSkew(skew time.Duration) VerifierOption {
	return func(v *Verifier) {
		if skew >= 0 {
			v.clockSkew = skew
		}
	}
}

// WithCacheTTL sets how long cached JWKS keys remain fresh before revalidation (default 5m).
func WithCacheTTL(ttl time.Duration) VerifierOption {
	return func(v *Verifier) {
		if ttl > 0 {
			v.cacheTTL = ttl
		}
	}
}

// WithMinRefreshInterval sets the cooldown between forced cache-miss JWKS refreshes (default 15s).
func WithMinRefreshInterval(interval time.Duration) VerifierOption {
	return func(v *Verifier) {
		if interval >= 0 {
			v.minRefreshInterval = interval
		}
	}
}

// WithVerifierHTTPClient overrides the HTTP client used to fetch JWKS.
func WithVerifierHTTPClient(client *http.Client) VerifierOption {
	return func(v *Verifier) {
		if client != nil {
			v.httpClient = client
		}
	}
}

// WithVerifierNow overrides the clock function used for expiry & cache calculations.
func WithVerifierNow(fn func() time.Time) VerifierOption {
	return func(v *Verifier) {
		if fn != nil {
			v.now = fn
		}
	}
}

// NewOIDCVerifier creates a local JWT verifier backed by <baseURL>/api/v1/oauth2/jwks.
// By default it only accepts token_use="access_token" (rejecting id_token on API routes).
func NewOIDCVerifier(baseURL string, opts ...VerifierOption) (*Verifier, error) {
	return newVerifier(baseURL, "/api/v1/oauth2/jwks", []string{TokenUseAccess}, opts...)
}

// NewConsumerContextVerifier creates a local EdDSA (Ed25519) verifier backed by
// <baseURL>/api/v1/auth/consumer-context/jwks.
func NewConsumerContextVerifier(baseURL string, opts ...VerifierOption) (*Verifier, error) {
	return newVerifier(baseURL, "/api/v1/auth/consumer-context/jwks", nil, opts...)
}

func newVerifier(baseURL, defaultPath string, defaultTokenUses []string, opts ...VerifierOption) (*Verifier, error) {
	v := &Verifier{
		allowedTokenUses:   defaultTokenUses,
		clockSkew:          defaultJWKSClockSkew,
		cacheTTL:           defaultJWKSCacheTTL,
		minRefreshInterval: defaultJWKSMinRefreshInterval,
		httpClient:         &http.Client{Timeout: defaultHTTPTimeout},
		userAgent:          defaultUserAgent,
		now:                time.Now,
		keys:               make(map[string]parsedPublicKey),
	}
	trimmedBase := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if trimmedBase != "" {
		v.jwksURL = trimmedBase + defaultPath
	}
	for _, opt := range opts {
		if opt != nil {
			opt(v)
		}
	}
	if v.jwksURL == "" {
		return nil, fmt.Errorf("%w: BaseURL or JWKSURL is required", ErrInvalidConfig)
	}
	parsed, err := url.Parse(v.jwksURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, fmt.Errorf("%w: JWKSURL must be a valid http(s) URL", ErrInvalidConfig)
	}
	return v, nil
}

// Refresh forces an immediate JWKS fetch (honoring ETag / 304 Not Modified).
func (v *Verifier) Refresh(ctx context.Context) error {
	return v.refresh(ctx, true)
}

func (v *Verifier) refresh(ctx context.Context, force bool) error {
	v.refreshMu.Lock()
	defer v.refreshMu.Unlock()

	now := v.now().UTC()
	v.mu.RLock()
	hasKeys := len(v.keys) > 0
	fresh := hasKeys && now.Sub(v.fetchedAt) < v.cacheTTL
	cooldownActive := !v.lastRefreshTry.IsZero() && now.Sub(v.lastRefreshTry) < v.minRefreshInterval
	etag := v.etag
	v.mu.RUnlock()

	if !force && fresh {
		return nil
	}
	if !force && hasKeys && cooldownActive {
		return nil
	}
	if force && hasKeys && cooldownActive {
		// Prevent refresh DoS when invalid random kids flood an endpoint.
		return nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	if v.userAgent != "" {
		req.Header.Set("User-Agent", v.userAgent)
	}
	if etag != "" {
		req.Header.Set("If-None-Match", etag)
	}

	v.mu.Lock()
	v.lastRefreshTry = now
	v.mu.Unlock()

	resp, err := v.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotModified {
		v.mu.Lock()
		v.fetchedAt = now
		v.mu.Unlock()
		return nil
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxJWKSResponseBytes))
	if err != nil {
		return err
	}
	if resp.StatusCode != http.StatusOK {
		return parseAPIError(resp.StatusCode, resp.Status, raw)
	}

	var set JWKS
	if err := json.Unmarshal(raw, &set); err != nil {
		return fmt.Errorf("fyraxbase: decode JWKS: %w", err)
	}
	nextKeys := make(map[string]parsedPublicKey, len(set.Keys))
	for _, jwk := range set.Keys {
		pk, err := parseJWK(jwk)
		if err != nil {
			continue
		}
		nextKeys[pk.kid] = pk
	}

	v.mu.Lock()
	v.keys = nextKeys
	v.fetchedAt = now
	if respETag := strings.TrimSpace(resp.Header.Get("ETag")); respETag != "" {
		v.etag = respETag
	}
	v.mu.Unlock()
	return nil
}

func (v *Verifier) lookupKey(ctx context.Context, kid string) (parsedPublicKey, error) {
	kid = strings.TrimSpace(kid)
	if kid == "" {
		return parsedPublicKey{}, ErrUnknownKeyID
	}

	now := v.now().UTC()
	v.mu.RLock()
	key, found := v.keys[kid]
	expired := now.Sub(v.fetchedAt) >= v.cacheTTL
	hasAny := len(v.keys) > 0
	v.mu.RUnlock()

	if found && !expired {
		return key, nil
	}

	// Refresh on empty cache, expired cache, or unknown kid (key rotation).
	if err := v.refresh(ctx, !found || !hasAny); err != nil {
		if found {
			// Serve previously cached key if transient JWKS refresh failed.
			return key, nil
		}
		return parsedPublicKey{}, err
	}

	v.mu.RLock()
	key, found = v.keys[kid]
	v.mu.RUnlock()
	if !found {
		return parsedPublicKey{}, ErrUnknownKeyID
	}
	return key, nil
}

type jwtHeader struct {
	Alg string `json:"alg"`
	Typ string `json:"typ"`
	Kid string `json:"kid"`
}

func splitAndDecodeJWTHeader(rawToken string) (string, string, string, jwtHeader, error) {
	trimmed := strings.TrimSpace(rawToken)
	parts := strings.Split(trimmed, ".")
	if len(parts) != 3 || parts[0] == "" || parts[1] == "" || parts[2] == "" {
		return "", "", "", jwtHeader{}, ErrInvalidToken
	}
	headerBytes, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", "", "", jwtHeader{}, ErrInvalidToken
	}
	var hdr jwtHeader
	if err := json.Unmarshal(headerBytes, &hdr); err != nil {
		return "", "", "", jwtHeader{}, ErrInvalidToken
	}
	return parts[0], parts[1], parts[2], hdr, nil
}

// VerifyOIDCToken verifies a Fyraxbase OIDC / OAuth2 RS256 JWT locally using cached JWKS.
// Suitable for HTTP middleware, WebSocket handshake upgrade auth, gRPC interceptors, and workers.
func (v *Verifier) VerifyOIDCToken(ctx context.Context, rawToken string) (*OIDCClaims, error) {
	hPart, pPart, sPart, hdr, err := splitAndDecodeJWTHeader(rawToken)
	if err != nil {
		return nil, err
	}
	if hdr.Alg != "RS256" {
		return nil, ErrInvalidAlgorithm
	}

	key, err := v.lookupKey(ctx, hdr.Kid)
	if err != nil {
		return nil, err
	}
	if key.rsa == nil || (key.alg != "" && key.alg != "RS256") {
		return nil, ErrInvalidAlgorithm
	}

	sig, err := base64.RawURLEncoding.DecodeString(sPart)
	if err != nil {
		return nil, ErrInvalidToken
	}
	digest := sha256.Sum256([]byte(hPart + "." + pPart))
	if err := rsa.VerifyPKCS1v15(key.rsa, crypto.SHA256, digest[:], sig); err != nil {
		return nil, ErrInvalidToken
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(pPart)
	if err != nil {
		return nil, ErrInvalidToken
	}
	var claims OIDCClaims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return nil, ErrInvalidToken
	}

	now := v.now().UTC().Unix()
	skew := int64(v.clockSkew.Seconds())

	if claims.ExpiresAt <= 0 || now-skew >= claims.ExpiresAt {
		return nil, ErrTokenExpired
	}
	if claims.NotBefore > 0 && now+skew < claims.NotBefore {
		return nil, ErrTokenNotYetValid
	}
	if claims.IssuedAt > 0 && claims.IssuedAt > now+skew {
		return nil, ErrTokenNotYetValid
	}
	if v.issuer != "" && strings.TrimRight(claims.Issuer, "/") != v.issuer {
		return nil, ErrInvalidIssuer
	}
	if v.audience != "" && claims.Audience != v.audience {
		return nil, ErrInvalidAudience
	}
	if v.clientID != "" {
		tokenClient := claims.ClientID
		if tokenClient == "" {
			tokenClient = claims.AuthorizedParty
		}
		if tokenClient != v.clientID {
			return nil, ErrInvalidClientID
		}
	}
	if len(v.allowedTokenUses) > 0 && !slices.Contains(v.allowedTokenUses, claims.TokenUse) {
		return nil, ErrInvalidTokenUse
	}
	if strings.TrimSpace(claims.Subject) == "" {
		return nil, ErrInvalidToken
	}

	return &claims, nil
}

// VerifyConsumerContextToken verifies a Fyraxbase Consumer Context EdDSA (Ed25519) JWT locally
// against /api/v1/auth/consumer-context/jwks. expectedVersion must be 1, 2, or 3 (no auto-downgrade).
func (v *Verifier) VerifyConsumerContextToken(ctx context.Context, rawToken string, expectedVersion int) (*ConsumerContextClaims, error) {
	var expectedTyp string
	switch expectedVersion {
	case 1:
		expectedTyp = ConsumerContextTypeV1
	case 2:
		expectedTyp = ConsumerContextTypeV2
	case 3:
		expectedTyp = ConsumerContextTypeV3
	default:
		return nil, fmt.Errorf("%w: expectedVersion must be 1, 2, or 3", ErrInvalidConfig)
	}

	hPart, pPart, sPart, hdr, err := splitAndDecodeJWTHeader(rawToken)
	if err != nil {
		return nil, err
	}
	if hdr.Alg != "EdDSA" {
		return nil, ErrInvalidAlgorithm
	}
	if hdr.Typ != expectedTyp {
		return nil, ErrInvalidTokenType
	}

	key, err := v.lookupKey(ctx, hdr.Kid)
	if err != nil {
		return nil, err
	}
	if len(key.ed) != ed25519.PublicKeySize || (key.alg != "" && key.alg != "EdDSA") {
		return nil, ErrInvalidAlgorithm
	}

	sig, err := base64.RawURLEncoding.DecodeString(sPart)
	if err != nil || !ed25519.Verify(key.ed, []byte(hPart+"."+pPart), sig) {
		return nil, ErrInvalidToken
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(pPart)
	if err != nil {
		return nil, ErrInvalidToken
	}
	var claims ConsumerContextClaims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return nil, ErrInvalidToken
	}

	if expectedVersion == 1 && claims.ContextVersion != 0 {
		return nil, ErrInvalidToken
	}
	if expectedVersion >= 2 && claims.ContextVersion != expectedVersion {
		return nil, ErrInvalidToken
	}

	now := v.now().UTC().Unix()
	skew := int64(v.clockSkew.Seconds())
	if claims.ExpiresAt <= 0 || now-skew >= claims.ExpiresAt {
		return nil, ErrTokenExpired
	}
	if claims.SessionExpiresAt > 0 && now-skew >= claims.SessionExpiresAt {
		return nil, ErrTokenExpired
	}
	if claims.IssuedAt > 0 && claims.IssuedAt > now+skew {
		return nil, ErrTokenNotYetValid
	}
	if v.issuer != "" && strings.TrimRight(claims.Issuer, "/") != v.issuer {
		return nil, ErrInvalidIssuer
	}
	if v.audience != "" && claims.Audience != v.audience {
		return nil, ErrInvalidAudience
	}
	if v.clientID != "" && claims.AuthorizedParty != v.clientID {
		return nil, ErrInvalidClientID
	}
	if strings.TrimSpace(claims.Subject) == "" || strings.TrimSpace(claims.TenantID) == "" || strings.TrimSpace(claims.AppKey) == "" {
		return nil, ErrInvalidToken
	}

	return &claims, nil
}

func parseJWK(jwk JWK) (parsedPublicKey, error) {
	kid := strings.TrimSpace(jwk.Kid)
	if kid == "" {
		return parsedPublicKey{}, errors.New("missing kid")
	}
	if jwk.Use != "" && jwk.Use != "sig" {
		return parsedPublicKey{}, errors.New("unsupported key use")
	}
	switch jwk.Kty {
	case "RSA":
		nBytes, err := base64.RawURLEncoding.DecodeString(jwk.N)
		if err != nil || len(nBytes) == 0 {
			return parsedPublicKey{}, errors.New("invalid RSA modulus")
		}
		eBytes, err := base64.RawURLEncoding.DecodeString(jwk.E)
		if err != nil || len(eBytes) == 0 || len(eBytes) > 8 {
			return parsedPublicKey{}, errors.New("invalid RSA exponent")
		}
		n := new(big.Int).SetBytes(nBytes)
		eBig := new(big.Int).SetBytes(eBytes)
		if n.Sign() <= 0 || n.BitLen() < 1024 || !eBig.IsInt64() {
			return parsedPublicKey{}, errors.New("invalid RSA key parameters")
		}
		eVal := eBig.Int64()
		if eVal < 3 || eVal > math.MaxInt32 {
			return parsedPublicKey{}, errors.New("RSA exponent out of range")
		}
		return parsedPublicKey{
			kid: kid,
			alg: jwk.Alg,
			rsa: &rsa.PublicKey{N: n, E: int(eVal)},
		}, nil
	case "OKP":
		if jwk.Crv != "Ed25519" {
			return parsedPublicKey{}, errors.New("unsupported OKP curve")
		}
		xBytes, err := base64.RawURLEncoding.DecodeString(jwk.X)
		if err != nil || len(xBytes) != ed25519.PublicKeySize {
			return parsedPublicKey{}, errors.New("invalid Ed25519 public key")
		}
		return parsedPublicKey{
			kid: kid,
			alg: jwk.Alg,
			ed:  ed25519.PublicKey(xBytes),
		}, nil
	default:
		return parsedPublicKey{}, errors.New("unsupported key type")
	}
}
