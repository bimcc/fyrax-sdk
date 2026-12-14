package main

import (
	"log"
	"net/http"
	"os"
	"strings"
)

func main() {
	cfg := Config{
		ListenAddr:         envOr("SIDECAR_ADDR", defaultListenAddr),
		HarnessUpstreamURL: os.Getenv("HARNESS_UPSTREAM_URL"),
		BffHMACSecret:      os.Getenv("HARNESS_BFF_HMAC_SECRET"),
		BffKeyID:           os.Getenv("HARNESS_BFF_KEY_ID"),
		SignatureVersion:   envOr("HARNESS_BFF_SIGNATURE_VERSION", "v1"),
		DefaultActor:       os.Getenv("SIDECAR_DEFAULT_ACTOR"),
		DefaultTenant:      envOr("SIDECAR_DEFAULT_TENANT", defaultTenantHeader),
		FyraBaseURL:        os.Getenv("FYRAXBASE_URL"),
		ClientID:           os.Getenv("FYRAXBASE_CLIENT_ID"),
		ClientSecret:       os.Getenv("FYRAXBASE_CLIENT_SECRET"),
		OIDCIssuer:         os.Getenv("FYRAXBASE_OIDC_ISSUER"),
		OIDCAudience:       os.Getenv("FYRAXBASE_OIDC_AUDIENCE"),
	}

	sidecar, err := NewSidecar(cfg)
	if err != nil {
		log.Fatalf("[fyra-connector-sidecar] configuration error: %v", err)
	}

	log.Printf("[fyra-connector-sidecar] listening on http://%s (sigVersion=%s, harness=%v, fyraxbase=%v)",
		cfg.ListenAddr,
		cfg.SignatureVersion,
		strings.TrimSpace(cfg.HarnessUpstreamURL) != "",
		strings.TrimSpace(cfg.FyraBaseURL) != "",
	)
	if err := http.ListenAndServe(cfg.ListenAddr, sidecar); err != nil {
		log.Fatalf("[fyra-connector-sidecar] server stopped: %v", err)
	}
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}
