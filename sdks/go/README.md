# `github.com/bimcc/fyrax-sdk/sdks/go`

Zero-dependency lightweight Go Backend Integration SDK (`v1.0.0`) for **FyraBase v2 Core** (Go 1.23+, standard library only).

## Installation

```bash
# Public open-source module (no GOPRIVATE or auth token required):
go get github.com/bimcc/fyrax-sdk/sdks/go@v1.0.0
```

For local multi-repo development before tagging new changes, add a temporary workspace or `replace` directive:

```text
replace github.com/bimcc/fyrax-sdk/sdks/go => ../fyraxbase/sdk/go
```

## Scope (Focused on Backend Integration, Not Admin CRUD)

This module is intentionally slim and covers the 4 backend-only / security-sensitive integration surfaces:

1. **Local JWT / JWKS Verification & HTTP/WebSocket Middleware** (`NewOIDCVerifier`, `NewConsumerContextVerifier`, `RequireAuth`, `RequireConsumerContext`, `RequirePermission`, `RequireRole`, `RequireTenantMatch`)
   - Supports **RS256** (`/api/v1/oauth2/jwks`) and **EdDSA / Ed25519** (`/api/v1/auth/consumer-context/jwks`)
   - ETag (`If-None-Match` / `304 Not Modified`) JWKS cache + rate-limited key-rotation refresh
   - Rejects `alg: none` / algorithm confusion and blocks `id_token` from API Bearer routes by default
   - Works with `net/http`, `chi`, `gorilla/mux`, Gin/Echo wrappers, and **WebSocket handshakes** (`VerifyOIDCToken` / `QueryTokenExtractor`)
2. **External App SSO & FyraX-Web (formerly FyraBox) Portal Extensions** (`NewClient`)
   - Standard OIDC PKCE S256 (`GeneratePKCE`, `BuildAuthorizeURL`, `ExchangeAuthorizationCode`, `RefreshToken`, `RevokeToken`, `IntrospectToken`, `GetUserInfo`)
   - 30-second single-use iframe ticket atomic verification (`VerifyEmbedTicket` → `POST /api/v1/oauth2/embed-tickets:verify`)
   - Concurrency-safe cached `client_credentials` token + `SyncModules` (`PUT /api/v1/integrations/modules`) + `PushNotification` (`POST /api/v1/integrations/notifications`)
3. **Native Session & Consumer Context** (`GetMe`, `GetMeWithCookie`, `GetCurrentTenant`, `IssueConsumerContext`)
4. **Resource & AI Gateway F2 SSE Streaming** (`ListAIModelDeployments`, `StreamAIInference`)
   - Auto-generated UUIDv4 `Idempotency-Key`, `: keepalive` skipping, arbitrarily large delta chunks (`bufio.Reader`), `tool_calls` deltas, `usage` settlement, and `context.Context` cancellation

> This module is completely decoupled from `backend/go` (private control-plane implementation).

## Quick Start (Example: Go Chat Service with HTTP + WebSocket + Bell Alerts + AI Stream)

```go
package main

import (
	"context"
	"fmt"
	"log"
	"net/http"

	fyraxbase "github.com/bimcc/fyrax-sdk/sdks/go"
)

func main() {
	baseURL := "https://fyra.example.com"

	// 1. Local RS256 JWKS verifier (cached, ETag-aware, auto key-rotation)
	verifier, err := fyraxbase.NewOIDCVerifier(
		baseURL,
		fyraxbase.WithIssuer(baseURL),
		fyraxbase.WithAudience("chat-app-client-id"),
	)
	if err != nil {
		log.Fatal(err)
	}

	// 2. Confidential server-to-server integration client (keep ClientSecret strictly server-side)
	client, err := fyraxbase.NewClient(fyraxbase.Config{
		BaseURL:      baseURL,
		ClientID:     "chat-app-client-id",
		ClientSecret: "replace-with-env-secret",
	})
	if err != nil {
		log.Fatal(err)
	}

	// 3. Startup: register secondary module in FyraX-Web portal
	_, _ = client.SyncModules(context.Background(), []fyraxbase.ExternalModule{
		{
			ModuleKey:          "team-chat",
			Name:               "团队聊天",
			Path:               "/chat",
			EmbedMode:          fyraxbase.EmbedModeIframe,
			RequiredPermission: "chat:access",
		},
	})

	mux := http.NewServeMux()

	// 4. REST API protected by local RS256 verification + RBAC permission
	sendMessage := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims, _ := fyraxbase.ClaimsFromContext(r.Context())

		// Push an @mention alert to FyraX-Web top-bar bell
		_, _ = client.PushNotification(r.Context(), fyraxbase.PushNotificationInput{
			TenantID:       claims.TenantID,
			TargetUsername: "alice",
			ExternalID:     "chat-mention-42",
			Title:          "团队聊天：你被 @ 了",
			Summary:        claims.Name + " 在研发群提到了你",
			Severity:       "info",
			Category:       "chat",
			ActionURL:      "/chat/rooms/dev",
			ModuleKey:      "team-chat",
		})
		fmt.Fprintf(w, "ok tenant=%s user=%s", claims.TenantID, claims.PreferredUsername)
	})
	mux.Handle("/api/chat/messages",
		fyraxbase.RequireAuth(verifier)(
			fyraxbase.RequirePermission("chat:send")(sendMessage),
		),
	)

	// 5. WebSocket handshake supporting Authorization: Bearer OR ?token=
	wsAuth := fyraxbase.RequireAuth(verifier, fyraxbase.WithTokenExtractor(
		fyraxbase.ChainTokenExtractors(
			fyraxbase.BearerTokenExtractor,
			fyraxbase.QueryTokenExtractor("token"),
		),
	))
	mux.Handle("/ws/chat", wsAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims, _ := fyraxbase.ClaimsFromContext(r.Context())
		// Upgrade to WebSocket using claims.TenantID + claims.Subject
		_ = claims
	})))

	// 6. iframe 30s single-use ticket exchange endpoint (fyra.mfe.v1)
	mux.HandleFunc("/api/auth/embed-exchange", func(w http.ResponseWriter, r *http.Request) {
		ticket := r.URL.Query().Get("ticket")
		verified, err := client.VerifyEmbedTicket(r.Context(), ticket)
		if err != nil {
			http.Error(w, "invalid ticket", http.StatusUnauthorized)
			return
		}
		fmt.Fprintf(w, "signed in as %s (tenant=%s workspace=%s)", verified.Username, verified.TenantID, verified.WorkspaceID)
	})

	log.Fatal(http.ListenAndServe(":8090", mux))
}
```

## Streaming AI Inference (F2 SSE Gateway)

```go
stream, err := client.StreamAIInference(ctx, workloadToken, fyraxbase.AIModelInferenceRequest{
	Workspace:                  workspaceID,
	DeclarationKey:             "assistant",
	ExpectedBindingRevision:    catalog.BindingRevision,
	DeploymentRef:              deployment.DeploymentRef,
	ExpectedDeploymentRevision: deployment.DeploymentRevision,
	Messages: []fyraxbase.AIModelMessage{
		{Role: "user", Content: "总结这条聊天记录的待办项"},
	},
})
if err != nil {
	return err
}
defer stream.Close()

for stream.Next() {
	evt := stream.Event()
	switch evt.Type {
	case "delta":
		fmt.Print(evt.Content)
	case "completed":
		if evt.Usage != nil {
			fmt.Printf("\n[done tokens=%d]\n", evt.Usage.TotalTokens)
		}
	case "failed":
		return fmt.Errorf("ai failed (%s): %s", evt.Code, evt.Message)
	}
}
return stream.Err()
```

## Verification

```bash
go -C sdk/go vet ./...
go -C sdk/go test -count=1 ./...
# On Linux/macOS or Windows with CGO_ENABLED=1:
go -C sdk/go test -race -count=1 ./...
```
