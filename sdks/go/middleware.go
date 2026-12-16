package fyraxbase

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
)

type contextKey int

const (
	oidcClaimsContextKey contextKey = iota + 1
	consumerContextClaimsKey
)

// TokenExtractor extracts a raw JWT from an incoming HTTP request (e.g. Authorization header or WebSocket query param).
type TokenExtractor func(r *http.Request) string

// BearerTokenExtractor extracts the Bearer token from the Authorization header.
func BearerTokenExtractor(r *http.Request) string {
	if r == nil {
		return ""
	}
	authz := strings.TrimSpace(r.Header.Get("Authorization"))
	if len(authz) < 7 || !strings.EqualFold(authz[:7], "Bearer ") {
		return ""
	}
	return strings.TrimSpace(authz[7:])
}

// QueryTokenExtractor extracts a token from a query string parameter (e.g. "token" or "access_token").
// Useful on browser WebSocket upgrade routes where custom Authorization headers are not supported.
func QueryTokenExtractor(param string) TokenExtractor {
	param = strings.TrimSpace(param)
	return func(r *http.Request) string {
		if r == nil || param == "" {
			return ""
		}
		return strings.TrimSpace(r.URL.Query().Get(param))
	}
}

// ChainTokenExtractors tries extractors in order and returns the first non-empty token.
func ChainTokenExtractors(extractors ...TokenExtractor) TokenExtractor {
	return func(r *http.Request) string {
		for _, fn := range extractors {
			if fn == nil {
				continue
			}
			if tok := strings.TrimSpace(fn(r)); tok != "" {
				return tok
			}
		}
		return ""
	}
}

// ContextWithClaims attaches verified OIDCClaims to ctx.
func ContextWithClaims(ctx context.Context, claims *OIDCClaims) context.Context {
	return context.WithValue(ctx, oidcClaimsContextKey, claims)
}

// ClaimsFromContext retrieves verified OIDCClaims previously injected by RequireAuth.
func ClaimsFromContext(ctx context.Context) (*OIDCClaims, bool) {
	if ctx == nil {
		return nil, false
	}
	claims, ok := ctx.Value(oidcClaimsContextKey).(*OIDCClaims)
	return claims, ok && claims != nil
}

// ContextWithConsumerContext attaches verified ConsumerContextClaims to ctx.
func ContextWithConsumerContext(ctx context.Context, claims *ConsumerContextClaims) context.Context {
	return context.WithValue(ctx, consumerContextClaimsKey, claims)
}

// ConsumerContextFromContext retrieves verified ConsumerContextClaims injected by RequireConsumerContext.
func ConsumerContextFromContext(ctx context.Context) (*ConsumerContextClaims, bool) {
	if ctx == nil {
		return nil, false
	}
	claims, ok := ctx.Value(consumerContextClaimsKey).(*ConsumerContextClaims)
	return claims, ok && claims != nil
}

type middlewareConfig struct {
	extractor TokenExtractor
	onError   func(w http.ResponseWriter, r *http.Request, status int, code string, err error)
}

// MiddlewareOption customizes RequireAuth or RequireConsumerContext middleware behavior.
type MiddlewareOption func(*middlewareConfig)

// WithTokenExtractor overrides how the JWT is extracted (defaults to BearerTokenExtractor).
func WithTokenExtractor(extractor TokenExtractor) MiddlewareOption {
	return func(cfg *middlewareConfig) {
		if extractor != nil {
			cfg.extractor = extractor
		}
	}
}

// WithErrorHandler overrides the default JSON error responder on 401/403 rejections.
func WithErrorHandler(fn func(w http.ResponseWriter, r *http.Request, status int, code string, err error)) MiddlewareOption {
	return func(cfg *middlewareConfig) {
		if fn != nil {
			cfg.onError = fn
		}
	}
}

func defaultMiddlewareConfig(opts []MiddlewareOption) middlewareConfig {
	cfg := middlewareConfig{
		extractor: BearerTokenExtractor,
		onError:   writeDefaultMiddlewareError,
	}
	for _, opt := range opts {
		if opt != nil {
			opt(&cfg)
		}
	}
	return cfg
}

func writeDefaultMiddlewareError(w http.ResponseWriter, _ *http.Request, status int, code string, err error) {
	if status == http.StatusUnauthorized {
		w.Header().Set("WWW-Authenticate", `Bearer realm="fyraxbase"`)
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	msg := code
	if err != nil {
		msg = err.Error()
	}
	_ = json.NewEncoder(w).Encode(map[string]string{
		"code":    code,
		"message": msg,
	})
}

// RequireAuth returns standard net/http middleware (compatible with chi, gorilla/mux, stdlib mux)
// that verifies a Fyraxbase OIDC RS256 JWT locally and injects *OIDCClaims into r.Context().
func RequireAuth(verifier *Verifier, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	cfg := defaultMiddlewareConfig(opts)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if verifier == nil {
				cfg.onError(w, r, http.StatusInternalServerError, "verifier_unconfigured", ErrInvalidConfig)
				return
			}
			rawToken := cfg.extractor(r)
			if rawToken == "" {
				cfg.onError(w, r, http.StatusUnauthorized, "unauthorized", ErrMissingBearerToken)
				return
			}
			claims, err := verifier.VerifyOIDCToken(r.Context(), rawToken)
			if err != nil {
				cfg.onError(w, r, http.StatusUnauthorized, "invalid_token", err)
				return
			}
			next.ServeHTTP(w, r.WithContext(ContextWithClaims(r.Context(), claims)))
		})
	}
}

// RequireConsumerContext verifies a Fyraxbase Consumer Context EdDSA JWT (exact version 1, 2, or 3)
// and injects *ConsumerContextClaims into r.Context().
func RequireConsumerContext(verifier *Verifier, expectedVersion int, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	cfg := defaultMiddlewareConfig(opts)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if verifier == nil {
				cfg.onError(w, r, http.StatusInternalServerError, "verifier_unconfigured", ErrInvalidConfig)
				return
			}
			rawToken := cfg.extractor(r)
			if rawToken == "" {
				cfg.onError(w, r, http.StatusUnauthorized, "unauthorized", ErrMissingBearerToken)
				return
			}
			claims, err := verifier.VerifyConsumerContextToken(r.Context(), rawToken, expectedVersion)
			if err != nil {
				cfg.onError(w, r, http.StatusUnauthorized, "invalid_token", err)
				return
			}
			next.ServeHTTP(w, r.WithContext(ContextWithConsumerContext(r.Context(), claims)))
		})
	}
}

// RequirePermission enforces that the authenticated OIDC principal carries the exact permission key.
func RequirePermission(permission string, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	return RequireAnyPermission([]string{permission}, opts...)
}

// RequireAnyPermission enforces that the authenticated OIDC principal carries at least one listed permission.
func RequireAnyPermission(permissions []string, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	cfg := defaultMiddlewareConfig(opts)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := ClaimsFromContext(r.Context())
			if !ok {
				cfg.onError(w, r, http.StatusUnauthorized, "unauthorized", ErrMissingBearerToken)
				return
			}
			for _, p := range permissions {
				if claims.HasPermission(p) {
					next.ServeHTTP(w, r)
					return
				}
			}
			cfg.onError(w, r, http.StatusForbidden, "forbidden", ErrForbidden)
		})
	}
}

// RequireRole enforces that the authenticated OIDC principal carries the given role key.
func RequireRole(role string, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	cfg := defaultMiddlewareConfig(opts)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := ClaimsFromContext(r.Context())
			if !ok {
				cfg.onError(w, r, http.StatusUnauthorized, "unauthorized", ErrMissingBearerToken)
				return
			}
			if !claims.HasRole(role) {
				cfg.onError(w, r, http.StatusForbidden, "forbidden", ErrForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireTenantMatch prevents cross-tenant horizontal privilege escalation by ensuring the
// authenticated token's tenant_id matches the tenant extracted from the request (route param, query, etc.).
func RequireTenantMatch(tenantFromRequest func(r *http.Request) string, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	cfg := defaultMiddlewareConfig(opts)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := ClaimsFromContext(r.Context())
			if !ok {
				cfg.onError(w, r, http.StatusUnauthorized, "unauthorized", ErrMissingBearerToken)
				return
			}
			if tenantFromRequest == nil {
				cfg.onError(w, r, http.StatusForbidden, "tenant_mismatch", ErrForbidden)
				return
			}
			targetTenant := strings.TrimSpace(tenantFromRequest(r))
			if targetTenant == "" || claims.TenantID == "" || claims.TenantID != targetTenant {
				cfg.onError(w, r, http.StatusForbidden, "tenant_mismatch", ErrForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireWorkspaceMatch prevents cross-workspace horizontal privilege escalation by ensuring the
// authenticated token's workspace_id is non-empty and matches the workspace extracted from the request.
func RequireWorkspaceMatch(workspaceFromRequest func(r *http.Request) string, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	cfg := defaultMiddlewareConfig(opts)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := ClaimsFromContext(r.Context())
			if !ok {
				cfg.onError(w, r, http.StatusUnauthorized, "unauthorized", ErrMissingBearerToken)
				return
			}
			if workspaceFromRequest == nil {
				cfg.onError(w, r, http.StatusForbidden, "workspace_mismatch", ErrForbidden)
				return
			}
			targetWorkspace := strings.TrimSpace(workspaceFromRequest(r))
			if targetWorkspace == "" || strings.TrimSpace(claims.WorkspaceID) == "" || strings.TrimSpace(claims.WorkspaceID) != targetWorkspace {
				cfg.onError(w, r, http.StatusForbidden, "workspace_mismatch", ErrForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RequireAction enforces that the authenticated OIDC principal carries the exact action key.
func RequireAction(action string, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	return RequireAnyAction([]string{action}, opts...)
}

// RequireAnyAction enforces that the authenticated OIDC principal carries at least one listed action key.
func RequireAnyAction(actions []string, opts ...MiddlewareOption) func(http.Handler) http.Handler {
	cfg := defaultMiddlewareConfig(opts)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := ClaimsFromContext(r.Context())
			if !ok {
				cfg.onError(w, r, http.StatusUnauthorized, "unauthorized", ErrMissingBearerToken)
				return
			}
			for _, a := range actions {
				if claims.HasAction(a) {
					next.ServeHTTP(w, r)
					return
				}
			}
			cfg.onError(w, r, http.StatusForbidden, "forbidden_action", ErrForbidden)
		})
	}
}
