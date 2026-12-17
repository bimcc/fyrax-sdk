package fyraxbase

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"slices"
	"strings"
	"time"
)

const (
	// OIDC / OAuth2 token_use values issued by Fyraxbase v2 Core.
	TokenUseAccess            = "access_token"
	TokenUseID                = "id_token"
	TokenUseClientCredentials = "client_credentials"

	// Standard M2M integration scope for module sync & notification push.
	ScopeIntegrationsWrite = "integrations:write"

	// Embed modes for secondary portal modules.
	EmbedModeRedirect = "redirect"
	EmbedModeIframe   = "iframe"

	// Consumer Context JWT header typ values.
	ConsumerContextTypeV1 = "at+jwt"
	ConsumerContextTypeV2 = "fyraxbase-context-v2+jwt"
	ConsumerContextTypeV3 = "fyraxbase-context-v3+jwt"
)

// OIDCDiscovery represents /.well-known/openid-configuration metadata.
type OIDCDiscovery struct {
	Issuer                            string   `json:"issuer"`
	AuthorizationEndpoint             string   `json:"authorization_endpoint"`
	TokenEndpoint                     string   `json:"token_endpoint"`
	UserInfoEndpoint                  string   `json:"userinfo_endpoint"`
	JWKSURI                           string   `json:"jwks_uri"`
	IntrospectionEndpoint             string   `json:"introspection_endpoint"`
	RevocationEndpoint                string   `json:"revocation_endpoint"`
	EmbedTicketEndpoint               string   `json:"embed_ticket_endpoint"`
	EmbedTicketVerifyEndpoint         string   `json:"embed_ticket_verify_endpoint"`
	ResponseTypesSupported            []string `json:"response_types_supported"`
	SubjectTypesSupported             []string `json:"subject_types_supported"`
	IDTokenSigningAlgValuesSupported  []string `json:"id_token_signing_alg_values_supported"`
	GrantTypesSupported               []string `json:"grant_types_supported"`
	CodeChallengeMethodsSupported     []string `json:"code_challenge_methods_supported"`
	TokenEndpointAuthMethodsSupported []string `json:"token_endpoint_auth_methods_supported"`
	ScopesSupported                   []string `json:"scopes_supported"`
	ClaimsSupported                   []string `json:"claims_supported"`
}

// JWK represents one public signing key returned by /api/v1/oauth2/jwks (RSA RS256)
// or /api/v1/auth/consumer-context/jwks (OKP Ed25519 EdDSA).
type JWK struct {
	Kty string `json:"kty"`
	Use string `json:"use,omitempty"`
	Alg string `json:"alg,omitempty"`
	Kid string `json:"kid"`
	// RSA fields (RS256)
	N string `json:"n,omitempty"`
	E string `json:"e,omitempty"`
	// OKP fields (Ed25519 / EdDSA)
	Crv string `json:"crv,omitempty"`
	X   string `json:"x,omitempty"`
}

// JWKS represents a JSON Web Key Set.
type JWKS struct {
	Keys []JWK `json:"keys"`
}

// OIDCClaims represents the verified claims inside a Fyraxbase OIDC / OAuth2 JWT.
type OIDCClaims struct {
	Issuer            string   `json:"iss"`
	Subject           string   `json:"sub"`
	Audience          string   `json:"aud"`
	AuthorizedParty   string   `json:"azp,omitempty"`
	IssuedAt          int64    `json:"iat"`
	ExpiresAt         int64    `json:"exp"`
	NotBefore         int64    `json:"nbf,omitempty"`
	JWTID             string   `json:"jti"`
	TokenUse          string   `json:"token_use"`
	Scope             string   `json:"scope,omitempty"`
	Nonce             string   `json:"nonce,omitempty"`
	PreferredUsername string   `json:"preferred_username,omitempty"`
	Name              string   `json:"name,omitempty"`
	Email             string   `json:"email,omitempty"`
	TenantID          string   `json:"tenant_id,omitempty"`
	TenantCode        string   `json:"tenant_code,omitempty"`
	WorkspaceID       string   `json:"workspace_id,omitempty"`
	ClientID          string   `json:"client_id,omitempty"`
	Roles             []string `json:"roles,omitempty"`
	Permissions       []string `json:"permissions,omitempty"`
	Actions           []string `json:"actions,omitempty"`
}

// HasRole reports whether the token carries the given role key.
func (c *OIDCClaims) HasRole(role string) bool {
	if c == nil || role == "" {
		return false
	}
	return slices.Contains(c.Roles, role)
}

// HasPermission reports whether the token carries the given exact permission key.
func (c *OIDCClaims) HasPermission(permission string) bool {
	if c == nil || permission == "" {
		return false
	}
	return slices.Contains(c.Permissions, permission)
}

// HasAction reports whether the token carries the given exact action key.
func (c *OIDCClaims) HasAction(action string) bool {
	if c == nil || action == "" {
		return false
	}
	return slices.Contains(c.Actions, action)
}

// HasScope reports whether the space-delimited scope claim contains target.
func (c *OIDCClaims) HasScope(target string) bool {
	if c == nil || target == "" {
		return false
	}
	for _, s := range strings.Fields(c.Scope) {
		if s == target {
			return true
		}
	}
	return false
}

// PKCEPair holds a freshly generated S256 PKCE verifier/challenge pair.
type PKCEPair struct {
	CodeVerifier        string
	CodeChallenge       string
	CodeChallengeMethod string
}

// AuthorizeURLParams configures an OIDC authorization redirect URL.
type AuthorizeURLParams struct {
	RedirectURI         string
	Scope               string
	State               string
	Nonce               string
	CodeChallenge       string
	CodeChallengeMethod string
	LoginHint           string
	Provider            string
}

// ExchangeCodeInput exchanges an authorization code for OAuth2/OIDC tokens.
type ExchangeCodeInput struct {
	Code         string
	RedirectURI  string
	CodeVerifier string
}

// TokenSet is the response returned by POST /api/v1/oauth2/token.
type TokenSet struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int64  `json:"expires_in"`
	Scope        string `json:"scope,omitempty"`
	IDToken      string `json:"id_token,omitempty"`
	RefreshToken string `json:"refresh_token,omitempty"`
}

// UserInfo is the response returned by GET /api/v1/oauth2/userinfo.
type UserInfo struct {
	Sub               string   `json:"sub"`
	PreferredUsername string   `json:"preferred_username,omitempty"`
	Name              string   `json:"name,omitempty"`
	Email             string   `json:"email,omitempty"`
	TenantID          string   `json:"tenant_id,omitempty"`
	TenantCode        string   `json:"tenant_code,omitempty"`
	WorkspaceID       string   `json:"workspace_id,omitempty"`
	Roles             []string `json:"roles,omitempty"`
	Permissions       []string `json:"permissions,omitempty"`
	Scope             string   `json:"scope,omitempty"`
}

// IntrospectResult is the RFC 7662 response from POST /api/v1/oauth2/introspect.
type IntrospectResult struct {
	Active      bool     `json:"active"`
	Sub         string   `json:"sub,omitempty"`
	ClientID    string   `json:"client_id,omitempty"`
	Scope       string   `json:"scope,omitempty"`
	TokenUse    string   `json:"token_use,omitempty"`
	Exp         int64    `json:"exp,omitempty"`
	Iat         int64    `json:"iat,omitempty"`
	Iss         string   `json:"iss,omitempty"`
	Username    string   `json:"username,omitempty"`
	Name        string   `json:"name,omitempty"`
	Email       string   `json:"email,omitempty"`
	TenantID    string   `json:"tenant_id,omitempty"`
	TenantCode  string   `json:"tenant_code,omitempty"`
	WorkspaceID string   `json:"workspace_id,omitempty"`
	Roles       []string `json:"roles,omitempty"`
	Permissions []string `json:"permissions,omitempty"`
}

// ExternalModule declares one secondary navigation module displayed in FyraBox
// and filtered by each user's RBAC permissions.
type ExternalModule struct {
	ModuleKey             string `json:"moduleKey"`
	Name                  string `json:"name"`
	Description           string `json:"description,omitempty"`
	Path                  string `json:"path"`
	Icon                  string `json:"icon,omitempty"`
	EmbedMode             string `json:"embedMode,omitempty"`
	RequiredPermission    string `json:"requiredPermission,omitempty"`
	SortOrder             int    `json:"sortOrder,omitempty"`
	ResolvedLaunchURL     string `json:"resolvedLaunchUrl,omitempty"`
	PermissionEnforcement string `json:"permissionEnforcement,omitempty"`
}

// SyncModulesResult is returned by PUT /api/v1/integrations/modules.
type SyncModulesResult struct {
	ClientID string           `json:"clientId"`
	Modules  []ExternalModule `json:"modules"`
	Version  int64            `json:"version"`
}

// EmbedTicketVerifyResult is the authoritative user identity returned by
// POST /api/v1/oauth2/embed-tickets:verify upon atomically consuming a 30s ticket.
type EmbedTicketVerifyResult struct {
	Active        bool     `json:"active"`
	ClientID      string   `json:"clientId"`
	Sub           string   `json:"sub"`
	Username      string   `json:"username"`
	DisplayName   string   `json:"displayName"`
	Email         string   `json:"email,omitempty"`
	TenantID      string   `json:"tenantId,omitempty"`
	TenantCode    string   `json:"tenantCode,omitempty"`
	TenantName    string   `json:"tenantName,omitempty"`
	WorkspaceID   string   `json:"workspaceId,omitempty"`
	WorkspaceCode string   `json:"workspaceCode,omitempty"`
	WorkspaceName string   `json:"workspaceName,omitempty"`
	ModuleKey     string   `json:"moduleKey,omitempty"`
	Roles         []string `json:"roles"`
	Permissions   []string `json:"permissions"`
	Actions       []string `json:"actions,omitempty"`
}

// PushNotificationInput pushes a business reminder, @mention, or approval to-do
// into FyraBox's notification bell via POST /api/v1/integrations/notifications.
type PushNotificationInput struct {
	TenantID       string     `json:"tenantId,omitempty"`
	WorkspaceID    string     `json:"workspaceId,omitempty"`
	TargetUserID   *int64     `json:"targetUserId,omitempty"`
	TargetUsername string     `json:"targetUsername,omitempty"`
	ExternalID     string     `json:"externalId,omitempty"`
	Title          string     `json:"title"`
	Summary        string     `json:"summary,omitempty"`
	Severity       string     `json:"severity,omitempty"`
	Category       string     `json:"category,omitempty"`
	ActionURL         string     `json:"actionUrl,omitempty"`
	ResolvedActionURL string     `json:"resolvedActionUrl,omitempty"`
	ModuleKey         string     `json:"moduleKey,omitempty"`
	ExpiresAt      *time.Time `json:"expiresAt,omitempty"`
}

// ExternalNotification is returned by POST /api/v1/integrations/notifications.
type ExternalNotification struct {
	ID             string     `json:"id"`
	TenantID       string     `json:"tenantId"`
	WorkspaceID    string     `json:"workspaceId,omitempty"`
	ClientID       string     `json:"clientId"`
	AppKey         string     `json:"appKey,omitempty"`
	ClientName     string     `json:"clientName,omitempty"`
	TargetUserID   *int64     `json:"targetUserId,omitempty"`
	TargetUsername string     `json:"targetUsername,omitempty"`
	ExternalID     string     `json:"externalId,omitempty"`
	Title          string     `json:"title"`
	Summary        string     `json:"summary,omitempty"`
	Severity       string     `json:"severity"`
	Category       string     `json:"category"`
	ActionURL         string     `json:"actionUrl,omitempty"`
	ResolvedActionURL string     `json:"resolvedActionUrl,omitempty"`
	ModuleKey         string     `json:"moduleKey,omitempty"`
	Unread         bool       `json:"unread"`
	ReadAt         *time.Time `json:"readAt,omitempty"`
	ExpiresAt      *time.Time `json:"expiresAt,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
}

// AuthUser represents the user summary returned by GET /api/v1/auth/me.
type AuthUser struct {
	ID             int64    `json:"id"`
	Username       string   `json:"username"`
	DisplayName    string   `json:"displayName"`
	Email          string   `json:"email,omitempty"`
	Phone          string   `json:"phone,omitempty"`
	AvatarURL      string   `json:"avatarUrl,omitempty"`
	AvatarSource   string   `json:"avatarSource"`
	TenantID       string   `json:"tenantId,omitempty"`
	TenantCode     string   `json:"tenantCode,omitempty"`
	HomeTenantID   string   `json:"homeTenantId,omitempty"`
	MembershipType string   `json:"membershipType,omitempty"`
	AppKey         string   `json:"appKey,omitempty"`
	Scope          string   `json:"scope"`
	Roles          []string `json:"roles"`
	Permissions    []string `json:"permissions"`
}

// AuthSessionSummary holds expiration and scope metadata for an active native session.
type AuthSessionSummary struct {
	ExpiresAt time.Time `json:"expiresAt"`
	Scope     string    `json:"scope"`
}

// AuthMeResponse is returned by GET /api/v1/auth/me.
type AuthMeResponse struct {
	Authenticated bool                `json:"authenticated"`
	User          AuthUser            `json:"user"`
	Session       *AuthSessionSummary `json:"session,omitempty"`
}

// TenantSummary represents tenant metadata returned by GET /api/v1/tenant/current.
type TenantSummary struct {
	ID     string `json:"id"`
	Code   string `json:"code"`
	Name   string `json:"name"`
	Status string `json:"status"`
}

// TenantActor represents actor metadata returned by GET /api/v1/tenant/current.
type TenantActor struct {
	ID          string   `json:"id"`
	Username    string   `json:"username"`
	Roles       []string `json:"roles"`
	Permissions []string `json:"permissions"`
}

// CurrentTenantResponse is returned by GET /api/v1/tenant/current.
type CurrentTenantResponse struct {
	DeploymentMode         string        `json:"deploymentMode"`
	TenantMode             string        `json:"tenantMode"`
	Scope                  string        `json:"scope"`
	Tenant                 TenantSummary `json:"tenant"`
	OrgMode                string        `json:"orgMode"`
	Actor                  TenantActor   `json:"actor"`
	PlatformConsoleEnabled bool          `json:"platformConsoleEnabled"`
}

// ConsumerContextRequest requests an EdDSA-signed consumer context JWT from
// POST /api/v1/auth/consumer-context.
type ConsumerContextRequest struct {
	Workspace      string `json:"workspace,omitempty"`
	ContextVersion int    `json:"contextVersion,omitempty"`
}

// ConsumerContextTokenResponse is returned by POST /api/v1/auth/consumer-context.
type ConsumerContextTokenResponse struct {
	AccessToken string `json:"accessToken"`
	TokenType   string `json:"tokenType"`
	ExpiresIn   int64  `json:"expiresIn"`
	ExpiresAt   string `json:"expiresAt"`
}

// ConsumerContextClaims represents verified claims inside a Fyraxbase Consumer Context JWT
// (v1, v2, or v3 signed with Ed25519 / EdDSA).
type ConsumerContextClaims struct {
	Issuer            string          `json:"iss"`
	Subject           string          `json:"sub"`
	Audience          string          `json:"aud"`
	AuthorizedParty   string          `json:"azp"`
	Username          string          `json:"preferred_username,omitempty"`
	TenantID          string          `json:"tenant_id"`
	TenantCode        string          `json:"tenant_code,omitempty"`
	WorkspaceID       string          `json:"workspace_id,omitempty"`
	WorkspaceCode     string          `json:"workspace_code,omitempty"`
	WorkspaceType     string          `json:"workspace_type,omitempty"`
	AppKey            string          `json:"app_key"`
	Roles             []string        `json:"roles"`
	Permissions       []string        `json:"permissions"`
	SessionID         string          `json:"sid"`
	SessionGeneration int64           `json:"session_generation"`
	SessionExpiresAt  int64           `json:"session_exp"`
	CorrelationID     string          `json:"correlation_id,omitempty"`
	JWTID             string          `json:"jti"`
	IssuedAt          int64           `json:"iat"`
	ExpiresAt         int64           `json:"exp"`
	ContextVersion    int             `json:"context_version,omitempty"`
	ContextScope      string          `json:"context_scope,omitempty"`
	ModuleAccess      json.RawMessage `json:"module_access,omitempty"`
}

// AIModelDeploymentsQuery specifies the closed selector query parameters for
// GET /api/v1/resources/ai-model-deployments.
type AIModelDeploymentsQuery struct {
	Workspace      string
	DeclarationKey string
	ModuleKey      string
	PermissionKey  string
	CorrelationID  string
}

// AIModelDeployment describes one authorized model deployment returned by the AI Gateway.
type AIModelDeployment struct {
	DeploymentRef      string   `json:"deploymentRef"`
	DeploymentRevision string   `json:"deploymentRevision"`
	DisplayName        string   `json:"displayName"`
	Capabilities       []string `json:"capabilities"`
	Status             string   `json:"status"`
	MaxInputTokens     int      `json:"maxInputTokens,omitempty"`
	MaxOutputTokens    int      `json:"maxOutputTokens,omitempty"`
}

// AIModelDeploymentsResponse is returned by GET /api/v1/resources/ai-model-deployments,
// including R7 read-only supply & billing class governance metadata.
type AIModelDeploymentsResponse struct {
	Workspace         string              `json:"workspace"`
	DeclarationKey    string              `json:"declarationKey"`
	BindingRevision   string              `json:"bindingRevision"`
	GeneratedAt       time.Time           `json:"generatedAt"`
	CorrelationID     string              `json:"correlationId"`
	SupplyScope       string              `json:"supplyScope,omitempty"`
	OwnerScope        string              `json:"ownerScope,omitempty"`
	BillingClass      string              `json:"billingClass,omitempty"`
	AllowPersonalByok bool                `json:"allowPersonalByok,omitempty"`
	Items             []AIModelDeployment `json:"items"`
}

// AIModelMessage represents one chat message in an AI inference request.
type AIModelMessage struct {
	Role       string            `json:"role"`
	Content    string            `json:"content,omitempty"`
	Name       string            `json:"name,omitempty"`
	ToolCalls  []AIModelToolCall `json:"tool_calls,omitempty"`
	ToolCallID string            `json:"tool_call_id,omitempty"`
}

// AIModelFunctionDefinition describes a callable function tool.
type AIModelFunctionDefinition struct {
	Name        string          `json:"name"`
	Description string          `json:"description,omitempty"`
	Parameters  json.RawMessage `json:"parameters"`
}

// AIModelTool declares one tool passed to the AI Gateway.
type AIModelTool struct {
	Type     string                    `json:"type"`
	Function AIModelFunctionDefinition `json:"function"`
}

// AIModelToolCallFunction holds the invoked function name and JSON arguments string.
type AIModelToolCallFunction struct {
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}

// AIModelToolCall represents an assistant tool call in message history.
type AIModelToolCall struct {
	ID       string                  `json:"id"`
	Type     string                  `json:"type"`
	Function AIModelToolCallFunction `json:"function"`
}

// AIModelToolChoice encodes the OpenAI-compatible tool_choice wire union:
// either a string mode ("auto", "none", "required") or a forced function object.
type AIModelToolChoice struct {
	Mode         string `json:"-"`
	FunctionName string `json:"-"`
}

func (c AIModelToolChoice) MarshalJSON() ([]byte, error) {
	if c.FunctionName != "" {
		return json.Marshal(struct {
			Type     string `json:"type"`
			Function struct {
				Name string `json:"name"`
			} `json:"function"`
		}{
			Type: "function",
			Function: struct {
				Name string `json:"name"`
			}{Name: c.FunctionName},
		})
	}
	return json.Marshal(c.Mode)
}

func (c *AIModelToolChoice) UnmarshalJSON(raw []byte) error {
	if c == nil {
		return errors.New("AIModelToolChoice target is nil")
	}
	raw = bytes.TrimSpace(raw)
	if len(raw) > 0 && raw[0] == '"' {
		var mode string
		if err := json.Unmarshal(raw, &mode); err != nil {
			return err
		}
		*c = AIModelToolChoice{Mode: mode}
		return nil
	}
	var selected struct {
		Type     string `json:"type"`
		Function struct {
			Name string `json:"name"`
		} `json:"function"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&selected); err != nil {
		return err
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return errors.New("AIModelToolChoice must be a single JSON value")
	}
	if selected.Type != "function" {
		return errors.New("AIModelToolChoice type must be function")
	}
	*c = AIModelToolChoice{FunctionName: selected.Function.Name}
	return nil
}

// AIModelInferenceRequest is the closed wire body for POST /api/v1/resources/ai-model-inference:stream.
type AIModelInferenceRequest struct {
	Workspace                  string             `json:"workspace"`
	DeclarationKey             string             `json:"declarationKey"`
	ModuleKey                  string             `json:"moduleKey,omitempty"`
	PermissionKey              string             `json:"permissionKey,omitempty"`
	ExpectedBindingRevision    string             `json:"expectedBindingRevision"`
	DeploymentRef              string             `json:"deploymentRef"`
	ExpectedDeploymentRevision string             `json:"expectedDeploymentRevision"`
	Messages                   []AIModelMessage   `json:"messages"`
	Tools                      []AIModelTool      `json:"tools,omitempty"`
	ToolChoice                 *AIModelToolChoice `json:"tool_choice,omitempty"`
	Temperature                *float64           `json:"temperature,omitempty"`
	MaxOutputTokens            *int               `json:"maxOutputTokens,omitempty"`
	ResponseFormat             string             `json:"responseFormat,omitempty"`

	// Transport headers (not serialized into the closed JSON body).
	IdempotencyKey string `json:"-"`
	CorrelationID  string `json:"-"`
}

// AIModelToolCallDeltaFunction holds incremental tool call name/arguments fragments.
type AIModelToolCallDeltaFunction struct {
	Name      string `json:"name,omitempty"`
	Arguments string `json:"arguments,omitempty"`
}

// AIModelToolCallDelta holds one incremental tool call delta in an SSE delta frame.
type AIModelToolCallDelta struct {
	Index    int                          `json:"index"`
	ID       string                       `json:"id,omitempty"`
	Type     string                       `json:"type,omitempty"`
	Function AIModelToolCallDeltaFunction `json:"function"`
}

// AIModelUsage holds token usage settled by the AI Gateway.
type AIModelUsage struct {
	InputTokens  int64 `json:"inputTokens"`
	OutputTokens int64 `json:"outputTokens"`
	TotalTokens  int64 `json:"totalTokens"`
}

// AIStreamEvent represents one typed SSE event from /api/v1/resources/ai-model-inference:stream.
// Lifecycle: "accepted" -> "delta"* -> "completed" | "failed".
type AIStreamEvent struct {
	Type               string                 `json:"type,omitempty"`
	CorrelationID      string                 `json:"correlationId,omitempty"`
	DeploymentRef      string                 `json:"deploymentRef,omitempty"`
	DeploymentRevision string                 `json:"deploymentRevision,omitempty"`
	BindingRevision    string                 `json:"bindingRevision,omitempty"`
	Sequence           int64                  `json:"sequence,omitempty"`
	Content            string                 `json:"content,omitempty"`
	ToolCalls          []AIModelToolCallDelta `json:"tool_calls,omitempty"`
	FinishReason       string                 `json:"finishReason,omitempty"`
	Usage              *AIModelUsage          `json:"usage,omitempty"`
	ReplayTruncated    bool                   `json:"replayTruncated,omitempty"`
	Code               string                 `json:"code,omitempty"`
	Message            string                 `json:"message,omitempty"`
}

// ConvertQuotaBalance represents aggregated active quota pack balance for one metering unit.
type ConvertQuotaBalance struct {
	UnitKey        string     `json:"unitKey"`
	TotalUnits     int64      `json:"totalUnits"`
	HeldUnits      int64      `json:"heldUnits"`
	ConsumedUnits  int64      `json:"consumedUnits"`
	AvailableUnits int64      `json:"availableUnits"`
	EarliestExpiry *time.Time `json:"earliestExpiry,omitempty"`
}

// ConvertEntitlement is returned by GET /api/v1/apps/fyraconvert/entitlement.
type ConvertEntitlement struct {
	AppKey             string                `json:"appKey"`
	TenantID           string                `json:"tenantId"`
	UserID             string                `json:"userId"`
	Edition            string                `json:"edition"`
	Source             string                `json:"source"`
	AllowedPackIds     []string              `json:"allowedPackIds"`
	AddonPackIds       []string              `json:"addonPackIds"`
	LocalUnlimited     bool                  `json:"localUnlimited"`
	DailyFreeLimit     int64                 `json:"dailyFreeLimit"`
	DailyFreeUsed      int64                 `json:"dailyFreeUsed"`
	DailyFreeRemaining int64                 `json:"dailyFreeRemaining"`
	QuotaBalances      []ConvertQuotaBalance `json:"quotaBalances"`
	AvailableCredits   int64                 `json:"availableCredits"`
	EffectiveEndsAt    *time.Time            `json:"effectiveEndsAt,omitempty"`
	PurchaseURL        string                `json:"purchaseUrl"`
}
