# Multi-stage Dockerfile for Fyra Connector Sidecar (zero-dependency Go binary).
#
# Build from the repository `sdks/` directory so the local `replace ../go` module resolves:
#   docker build -f sdks/connector-sidecar/Dockerfile -t fyra-connector-sidecar:local sdks/

FROM golang:1.23-alpine AS builder

WORKDIR /src

# Copy local Go SDK dependency referenced by `replace github.com/bimcc/fyrax-sdk/sdks/go => ../go`
COPY go/ ./go/
COPY connector-sidecar/ ./connector-sidecar/

WORKDIR /src/connector-sidecar
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/fyra-connector-sidecar .

FROM alpine:3.21

RUN apk add --no-cache ca-certificates \
  && addgroup -S sidecar \
  && adduser -S -G sidecar sidecar

COPY --from=builder /out/fyra-connector-sidecar /usr/local/bin/fyra-connector-sidecar

ENV SIDECAR_ADDR=0.0.0.0:8790
EXPOSE 8790

USER sidecar

HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8790/healthz >/dev/null 2>&1 || exit 1

ENTRYPOINT ["/usr/local/bin/fyra-connector-sidecar"]
