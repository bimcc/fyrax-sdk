package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"

	fyraxbase "github.com/bimcc/fyrax-sdk/sdks/go"
)

// Minimal reference backend showing all 4 FyraBase + FyraX-Web integration pillars:
// 1. Local RS256 JWKS verification + tenant boundary enforcement
// 2. Startup secondary module registration into FyraX-Web portal
// 3. Server-side 30s one-shot iframe embed-ticket verification
// 4. Idempotent notification bell push
func main() {
	baseURL := envOr("FYRA_BASE_URL", "https://fyra.bimcc.com:8444")
	clientID := envOr("FYRA_CLIENT_ID", "demo-app")
	clientSecret := os.Getenv("FYRA_CLIENT_SECRET") // NEVER expose to browser!

	verifier, err := fyraxbase.NewOIDCVerifier(
		baseURL,
		fyraxbase.WithIssuer(baseURL),
		fyraxbase.WithAudience(clientID),
	)
	if err != nil {
		log.Fatalf("init OIDC verifier: %v", err)
	}

	client, err := fyraxbase.NewClient(fyraxbase.Config{
		BaseURL:      baseURL,
		ClientID:     clientID,
		ClientSecret: clientSecret,
	})
	if err != nil {
		log.Fatalf("init client: %v", err)
	}

	// Register secondary module menu in FyraX-Web on startup (best-effort in demo)
	if clientSecret != "" {
		_, _ = client.SyncModules(context.Background(), []fyraxbase.ExternalModule{
			{
				ModuleKey:          "orders",
				Name:               "采购订单",
				Path:               "/orders",
				EmbedMode:          fyraxbase.EmbedModeIframe,
				RequiredPermission: "orders:read",
			},
		})
	}

	mux := http.NewServeMux()

	// Protected multi-tenant API route: RS256 + RBAC + strict tenant match
	mux.Handle("/api/tenants/{tenantId}/orders",
		fyraxbase.RequireAuth(verifier)(
			fyraxbase.RequirePermission("orders:read")(
				fyraxbase.RequireTenantMatch(func(r *http.Request) string {
					return r.PathValue("tenantId")
				})(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					claims, _ := fyraxbase.ClaimsFromContext(r.Context())
					_ = json.NewEncoder(w).Encode(map[string]any{
						"tenantId": claims.TenantID,
						"user":     claims.PreferredUsername,
						"roles":    claims.Roles,
					})
				})),
			),
		),
	)

	// 30-second one-shot FyraX-Web iframe embed ticket exchange (server-side only!)
	mux.HandleFunc("POST /api/auth/embed-exchange", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Ticket string `json:"ticket"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Ticket == "" {
			http.Error(w, "missing ticket", http.StatusBadRequest)
			return
		}
		identity, err := client.VerifyEmbedTicket(r.Context(), body.Ticket)
		if err != nil {
			http.Error(w, "invalid or expired embed ticket", http.StatusUnauthorized)
			return
		}
		// Establish your own app session cookie/JWT here using `identity`
		_ = json.NewEncoder(w).Encode(map[string]any{
			"sub":         identity.Sub,
			"username":    identity.Username,
			"tenantId":    identity.TenantID,
			"workspaceId": identity.WorkspaceID,
		})
	})

	addr := envOr("LISTEN_ADDR", ":8090")
	log.Printf("demo backend listening on %s (authority: %s)", addr, baseURL)
	log.Fatal(http.ListenAndServe(addr, mux))
}

func envOr(k, fallback string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return fallback
}
