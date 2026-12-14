package fyraxbase

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

const (
	// TrustedBFFSignatureV1 signs "${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}".
	TrustedBFFSignatureV1 = "v1"
	// TrustedBFFSignatureV2 signs "${timestamp}.${tenant}.${actor}.${normalizedRoles}.${METHOD}.${pathname}".
	TrustedBFFSignatureV2 = "v2"

	maxTrustedBffRoles       = 16
	mcpAssertionSecretMinLen = 16
	mcpAssertionMaxTokenLen  = 4096
	mcpAssertionDefaultSkew  = 5 * time.Second
)

var safeTrustedBffRoleRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$`)

var (
	// ErrInvalidMcpAssertion is returned when X-Fyra-MCP-Assertion is malformed or fails HMAC verification.
	ErrInvalidMcpAssertion = errors.New("fyraxbase: invalid X-Fyra-MCP-Assertion")
	// ErrExpiredMcpAssertion is returned when X-Fyra-MCP-Assertion is expired or not yet valid.
	ErrExpiredMcpAssertion = errors.New("fyraxbase: X-Fyra-MCP-Assertion expired or not yet valid")
)

// TrustedBffSignInput configures HMAC-SHA256 signing for HARNESS_AUTH_MODE=trusted-bff.
// Keep Secret strictly server-side; never expose it to browser clients.
type TrustedBffSignInput struct {
	Secret           string
	Actor            string
	Tenant           string
	Method           string
	Pathname         string
	Timestamp        int64    // Unix seconds; defaults to time.Now().UTC().Unix() when <= 0
	KeyID            string   // Optional X-Fyra-Key-Id for zero-downtime key rotation
	SignatureVersion string   // "" or "v1" (default), or "v2" (binds sorted comma-joined Roles)
	Roles            []string // Optional host-verified roles bound under v2
}

// NormalizeTrustedBffRoles filters roles against ^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$,
// deduplicates, caps at 16, lexicographically sorts, and comma-joins them.
func NormalizeTrustedBffRoles(roles []string) string {
	if len(roles) == 0 {
		return ""
	}
	seen := make(map[string]struct{}, len(roles))
	unique := make([]string, 0, maxTrustedBffRoles)
	for _, raw := range roles {
		for _, part := range strings.Split(raw, ",") {
			if len(unique) >= maxTrustedBffRoles {
				break
			}
			clean := strings.TrimSpace(part)
			if clean == "" || !safeTrustedBffRoleRe.MatchString(clean) {
				continue
			}
			if _, exists := seen[clean]; exists {
				continue
			}
			seen[clean] = struct{}{}
			unique = append(unique, clean)
		}
		if len(unique) >= maxTrustedBffRoles {
			break
		}
	}
	slices.Sort(unique)
	return strings.Join(unique, ",")
}

// BuildTrustedBffCanonicalPayload constructs the deterministic canonical signing payload
// matching contracts/golden-vectors.v1.json and FyraHarness Server Mode ADR-014.
func BuildTrustedBffCanonicalPayload(input TrustedBffSignInput) (canonical string, tsStr string, tenant string, actor string, normalizedRoles string, version string, err error) {
	actor = strings.TrimSpace(input.Actor)
	if actor == "" {
		return "", "", "", "", "", "", fmt.Errorf("%w: actor is required", ErrInvalidConfig)
	}
	tenant = strings.TrimSpace(input.Tenant)
	if tenant == "" {
		tenant = "default"
	}
	method := strings.ToUpper(strings.TrimSpace(input.Method))
	if method == "" {
		method = "GET"
	}
	rawPath := strings.TrimSpace(input.Pathname)
	if idx := strings.IndexAny(rawPath, "?#"); idx >= 0 {
		rawPath = strings.TrimSpace(rawPath[:idx])
	}
	if rawPath == "" {
		rawPath = "/"
	} else {
		if !strings.HasPrefix(rawPath, "/") {
			rawPath = "/" + rawPath
		}
		rawPath = strings.TrimRight(rawPath, "/")
		if rawPath == "" {
			rawPath = "/"
		}
	}

	ts := input.Timestamp
	if ts <= 0 {
		ts = time.Now().UTC().Unix()
	}
	tsStr = strconv.FormatInt(ts, 10)

	version = strings.ToLower(strings.TrimSpace(input.SignatureVersion))
	if version == "" {
		version = TrustedBFFSignatureV1
	}
	if version != TrustedBFFSignatureV1 && version != TrustedBFFSignatureV2 {
		return "", "", "", "", "", "", fmt.Errorf("%w: unsupported signatureVersion %q (expected v1 or v2)", ErrInvalidConfig, input.SignatureVersion)
	}

	normalizedRoles = NormalizeTrustedBffRoles(input.Roles)
	if version == TrustedBFFSignatureV2 {
		canonical = fmt.Sprintf("%s.%s.%s.%s.%s.%s", tsStr, tenant, actor, normalizedRoles, method, rawPath)
	} else {
		canonical = fmt.Sprintf("%s.%s.%s.%s.%s", tsStr, tenant, actor, method, rawPath)
	}
	return canonical, tsStr, tenant, actor, normalizedRoles, version, nil
}

// SignTrustedBffHeaders computes server-to-server HARNESS_AUTH_MODE=trusted-bff headers
// supporting v1 (default), v2 signed roles, and optional KeyID rotation (X-Fyra-Key-Id).
func SignTrustedBffHeaders(input TrustedBffSignInput) (map[string]string, error) {
	if input.Secret == "" {
		return nil, fmt.Errorf("%w: secret is required", ErrInvalidConfig)
	}
	canonical, tsStr, tenant, actor, normalizedRoles, version, err := BuildTrustedBffCanonicalPayload(input)
	if err != nil {
		return nil, err
	}

	mac := hmac.New(sha256.New, []byte(input.Secret))
	_, _ = mac.Write([]byte(canonical))
	sig := "sha256=" + hex.EncodeToString(mac.Sum(nil))

	headers := map[string]string{
		"X-Fyra-Actor":     actor,
		"X-Fyra-Tenant":    tenant,
		"X-Fyra-Timestamp": tsStr,
		"X-Fyra-Signature": sig,
	}
	if kid := strings.TrimSpace(input.KeyID); kid != "" {
		headers["X-Fyra-Key-Id"] = kid
	}
	if version == TrustedBFFSignatureV2 {
		headers["X-Fyra-Signature-Version"] = TrustedBFFSignatureV2
	}
	if normalizedRoles != "" {
		headers["X-Fyra-Roles"] = normalizedRoles
	}
	return headers, nil
}

// McpAssertionClaims represents verified claims from an X-Fyra-MCP-Assertion header.
type McpAssertionClaims struct {
	Version   int      `json:"v"`
	TenantID  string   `json:"tenant_id"`
	ActorID   string   `json:"actor_id"`
	Roles     []string `json:"roles,omitempty"`
	AppID     string   `json:"app_id,omitempty"`
	SessionID string   `json:"session_id,omitempty"`
	IssuedAt  int64    `json:"iat"`
	ExpiresAt int64    `json:"exp"`
}

// VerifyMcpAssertionOptions customizes clock and skew behavior for VerifyMcpAssertion.
type VerifyMcpAssertionOptions struct {
	Now       func() time.Time
	ClockSkew time.Duration
}

// SignMcpAssertion creates an X-Fyra-MCP-Assertion token (`<base64url(JSON)>.<hex(HMAC-SHA256)>`).
// Useful for server-to-server testing and gateway integrations.
func SignMcpAssertion(secret string, claims McpAssertionClaims) (string, error) {
	cleanSecret := strings.TrimSpace(secret)
	if len(cleanSecret) < mcpAssertionSecretMinLen {
		return "", fmt.Errorf("%w: MCP assertion secret must be at least %d characters", ErrInvalidConfig, mcpAssertionSecretMinLen)
	}
	claims.TenantID = strings.TrimSpace(claims.TenantID)
	claims.ActorID = strings.TrimSpace(claims.ActorID)
	if claims.TenantID == "" || claims.ActorID == "" {
		return "", fmt.Errorf("%w: tenant_id and actor_id are required", ErrInvalidConfig)
	}
	if claims.Version == 0 {
		claims.Version = 1
	}
	if claims.IssuedAt <= 0 {
		claims.IssuedAt = time.Now().UTC().Unix()
	}
	if claims.ExpiresAt <= 0 {
		claims.ExpiresAt = claims.IssuedAt + 60
	}
	rawJSON, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	payloadB64 := base64.RawURLEncoding.EncodeToString(rawJSON)
	mac := hmac.New(sha256.New, []byte(cleanSecret))
	_, _ = mac.Write([]byte(payloadB64))
	return payloadB64 + "." + hex.EncodeToString(mac.Sum(nil)), nil
}

// VerifyMcpAssertion verifies an incoming X-Fyra-MCP-Assertion header value
// (`<base64url(JSON)>.<hex(HMAC-SHA256(secret, base64url))>`) with constant-time
// signature checking and exp/iat clock-skew enforcement.
func VerifyMcpAssertion(token string, secret string, opts *VerifyMcpAssertionOptions) (*McpAssertionClaims, error) {
	cleanSecret := strings.TrimSpace(secret)
	if len(cleanSecret) < mcpAssertionSecretMinLen {
		return nil, fmt.Errorf("%w: secret must be at least %d characters", ErrInvalidConfig, mcpAssertionSecretMinLen)
	}
	trimmed := strings.TrimSpace(token)
	if trimmed == "" || len(trimmed) > mcpAssertionMaxTokenLen {
		return nil, ErrInvalidMcpAssertion
	}
	parts := strings.Split(trimmed, ".")
	if len(parts) != 2 || parts[0] == "" || len(parts[1]) != 64 {
		return nil, ErrInvalidMcpAssertion
	}
	payloadB64, sigHex := parts[0], parts[1]
	providedSig, err := hex.DecodeString(sigHex)
	if err != nil || len(providedSig) != sha256.Size {
		return nil, ErrInvalidMcpAssertion
	}

	mac := hmac.New(sha256.New, []byte(cleanSecret))
	_, _ = mac.Write([]byte(payloadB64))
	expectedSig := mac.Sum(nil)
	if !hmac.Equal(providedSig, expectedSig) {
		return nil, ErrInvalidMcpAssertion
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(payloadB64)
	if err != nil {
		return nil, ErrInvalidMcpAssertion
	}
	var claims McpAssertionClaims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return nil, ErrInvalidMcpAssertion
	}
	if claims.Version != 1 || strings.TrimSpace(claims.TenantID) == "" || strings.TrimSpace(claims.ActorID) == "" || claims.IssuedAt <= 0 || claims.ExpiresAt <= 0 {
		return nil, ErrInvalidMcpAssertion
	}

	nowFn := time.Now
	skew := mcpAssertionDefaultSkew
	if opts != nil {
		if opts.Now != nil {
			nowFn = opts.Now
		}
		if opts.ClockSkew >= 0 {
			skew = opts.ClockSkew
		}
	}
	nowSec := nowFn().UTC().Unix()
	skewSec := int64(skew.Seconds())
	if nowSec > claims.ExpiresAt+skewSec {
		return nil, ErrExpiredMcpAssertion
	}
	if claims.IssuedAt > nowSec+skewSec {
		return nil, ErrExpiredMcpAssertion
	}

	cleanRoles := make([]string, 0, len(claims.Roles))
	for _, r := range claims.Roles {
		if clean := strings.TrimSpace(r); clean != "" && len(cleanRoles) < 16 {
			cleanRoles = append(cleanRoles, clean)
		}
	}
	claims.TenantID = strings.TrimSpace(claims.TenantID)
	claims.ActorID = strings.TrimSpace(claims.ActorID)
	claims.AppID = strings.TrimSpace(claims.AppID)
	claims.SessionID = strings.TrimSpace(claims.SessionID)
	claims.Roles = cleanRoles
	return &claims, nil
}
