"""Zero-dependency Python 3.11+ backend integration SDK for FyraBase & FyraHarness."""

from .fyraxbase_client import EmbedTicketClient, FyraHttpError, IntegrationsClient
from .jwt_verifier import JwtJwksVerifier, JwtVerificationError
from .mcp_server import McpServerHandler
from .trusted_bff import (
    McpAssertionClaims,
    McpAssertionError,
    TrustedBffCanonicalPayload,
    build_trusted_bff_canonical_payload,
    normalize_trusted_bff_roles,
    sign_mcp_assertion,
    sign_trusted_bff_headers,
    verify_mcp_assertion,
)

__all__ = [
    "EmbedTicketClient",
    "FyraHttpError",
    "IntegrationsClient",
    "JwtJwksVerifier",
    "JwtVerificationError",
    "McpAssertionClaims",
    "McpAssertionError",
    "McpServerHandler",
    "TrustedBffCanonicalPayload",
    "build_trusted_bff_canonical_payload",
    "normalize_trusted_bff_roles",
    "sign_mcp_assertion",
    "sign_trusted_bff_headers",
    "verify_mcp_assertion",
]
