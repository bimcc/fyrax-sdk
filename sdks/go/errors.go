package fyraxbase

import (
	"errors"
	"fmt"
	"net/http"
)

var (
	// Configuration and input errors.
	ErrInvalidConfig = errors.New("fyraxbase: invalid configuration")

	// Token and JWKS verification errors.
	ErrMissingBearerToken = errors.New("fyraxbase: missing bearer token")
	ErrInvalidToken       = errors.New("fyraxbase: invalid token")
	ErrTokenExpired       = errors.New("fyraxbase: token expired")
	ErrTokenNotYetValid   = errors.New("fyraxbase: token not yet valid")
	ErrInvalidAlgorithm   = errors.New("fyraxbase: unsupported or mismatched JWT algorithm")
	ErrInvalidIssuer      = errors.New("fyraxbase: token issuer mismatch")
	ErrInvalidAudience    = errors.New("fyraxbase: token audience mismatch")
	ErrInvalidClientID    = errors.New("fyraxbase: token client_id mismatch")
	ErrInvalidTokenUse    = errors.New("fyraxbase: unexpected token_use claim")
	ErrInvalidTokenType   = errors.New("fyraxbase: unexpected JWT typ header")
	ErrUnknownKeyID       = errors.New("fyraxbase: signing key id not found in JWKS")

	// Authorization errors.
	ErrForbidden         = errors.New("fyraxbase: forbidden")
	ErrInsufficientScope = errors.New("fyraxbase: insufficient scope")
)

// APIError represents a structured HTTP error response from the Fyraxbase control plane,
// covering both standard JSON API errors ({code, message, correlationId}) and RFC 6749
// OAuth2 errors ({error, error_description}).
type APIError struct {
	StatusCode    int
	Code          string
	Message       string
	CorrelationID string
	Details       map[string]any
}

func (e *APIError) Error() string {
	if e == nil {
		return "<nil>"
	}
	if e.CorrelationID != "" {
		return fmt.Sprintf("fyraxbase api error (status=%d code=%s correlationId=%s): %s", e.StatusCode, e.Code, e.CorrelationID, e.Message)
	}
	return fmt.Sprintf("fyraxbase api error (status=%d code=%s): %s", e.StatusCode, e.Code, e.Message)
}

// IsUnauthorized reports whether the control plane rejected credentials (HTTP 401).
func (e *APIError) IsUnauthorized() bool {
	return e != nil && e.StatusCode == http.StatusUnauthorized
}

// IsForbidden reports whether the control plane denied access (HTTP 403).
func (e *APIError) IsForbidden() bool {
	return e != nil && e.StatusCode == http.StatusForbidden
}

// IsNotFound reports whether the target resource was not found (HTTP 404).
func (e *APIError) IsNotFound() bool {
	return e != nil && e.StatusCode == http.StatusNotFound
}

// IsConflict reports whether a CAS / idempotency / resource conflict occurred (HTTP 409).
func (e *APIError) IsConflict() bool {
	return e != nil && e.StatusCode == http.StatusConflict
}
