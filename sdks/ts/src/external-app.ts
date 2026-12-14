import {
  FyraxbaseApiError,
  type AuthProviderHint,
  type ExternalModule,
  type ExternalNotificationItem,
  type FetchLike,
  type OAuth2EmbedTicketVerifyResult,
  type PushExternalNotificationInput,
} from "./types.js";

export interface FyraxbaseExternalAppClientOptions {
  baseUrl: string;
  clientId: string;
  clientSecret?: string;
  redirectUri?: string;
  fetch?: FetchLike;
}

export interface PKCEPair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
}

export interface OAuth2TokenSet {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
  id_token?: string;
  refresh_token?: string;
}

export interface OidcUserInfo {
  sub: string;
  preferred_username: string;
  name: string;
  tenant_id?: string;
  tenant_code?: string;
  roles?: string[];
  permissions?: string[];
  scope?: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Zero-dependency OIDC / OAuth2 & External App Integration SDK for third-party systems
 * (ERP, OA, BI, external Web/SaaS, and FyraXCode Studio iframe embedded modules).
 */
export function createFyraxbaseExternalAppClient(options: FyraxbaseExternalAppClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const clientId = options.clientId.trim();
  const clientSecret = options.clientSecret?.trim() ?? "";
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);

  let cachedMachineToken: { token: string; expiresAt: number } | null = null;

  async function parseResponse<T>(res: Response): Promise<T> {
    if (!res.ok) {
      let code = `http_${res.status}`;
      let message = res.statusText || `HTTP ${res.status}`;
      let details: unknown;
      try {
        const body = (await res.json()) as Record<string, unknown>;
        code = String(body.code || body.error || code);
        message = String(body.message || body.error_description || message);
        details = body;
      } catch {}
      throw new FyraxbaseApiError(res.status, code, message, details);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  function basicAuthHeader(): Record<string, string> {
    if (!clientSecret) return {};
    const raw = `${clientId}:${clientSecret}`;
    const bytes = new TextEncoder().encode(raw);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return { Authorization: `Basic ${btoa(binary)}` };
  }

  async function generatePkce(): Promise<PKCEPair> {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    const codeVerifier = base64UrlEncode(bytes);
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(codeVerifier)
    );
    const codeChallenge = base64UrlEncode(new Uint8Array(digest));
    return { codeVerifier, codeChallenge, codeChallengeMethod: "S256" };
  }

  function buildAuthorizeUrl(params: {
    redirectUri?: string;
    scope?: string;
    state?: string;
    nonce?: string;
    codeChallenge?: string;
    codeChallengeMethod?: "S256";
    loginHint?: string;
    provider?: AuthProviderHint;
  }): string {
    const redirect = params.redirectUri || options.redirectUri;
    if (!redirect) {
      throw new Error("redirectUri is required");
    }
    const qs = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirect,
      response_type: "code",
      scope: params.scope || "openid profile fyraxbase.tenant fyraxbase.roles",
    });
    if (params.state) qs.set("state", params.state);
    if (params.nonce) qs.set("nonce", params.nonce);
    if (params.codeChallenge) {
      qs.set("code_challenge", params.codeChallenge);
      qs.set("code_challenge_method", params.codeChallengeMethod || "S256");
    }
    if (params.loginHint && params.loginHint.trim()) {
      qs.set("login_hint", params.loginHint.trim());
    }
    if (params.provider && params.provider.trim()) {
      qs.set("provider", params.provider.trim());
    }
    return `${baseUrl}/api/v1/oauth2/authorize?${qs.toString()}`;
  }

  async function exchangeAuthorizationCode(params: {
    code: string;
    redirectUri?: string;
    codeVerifier?: string;
  }): Promise<OAuth2TokenSet> {
    const redirect = params.redirectUri || options.redirectUri || "";
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: redirect,
    });
    if (params.codeVerifier) body.set("code_verifier", params.codeVerifier);
    if (!clientSecret) body.set("client_id", clientId);
    const res = await fetchImpl(`${baseUrl}/api/v1/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...basicAuthHeader(),
      },
      body: body.toString(),
    });
    return parseResponse<OAuth2TokenSet>(res);
  }

  async function refreshToken(token: string): Promise<OAuth2TokenSet> {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: token,
    });
    if (!clientSecret) body.set("client_id", clientId);
    const res = await fetchImpl(`${baseUrl}/api/v1/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...basicAuthHeader(),
      },
      body: body.toString(),
    });
    return parseResponse<OAuth2TokenSet>(res);
  }

  async function getUserInfo(accessToken: string): Promise<OidcUserInfo> {
    const res = await fetchImpl(`${baseUrl}/api/v1/oauth2/userinfo`, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return parseResponse<OidcUserInfo>(res);
  }

  async function verifyEmbedTicket(ticket: string): Promise<OAuth2EmbedTicketVerifyResult> {
    const res = await fetchImpl(`${baseUrl}/api/v1/oauth2/embed-tickets:verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...basicAuthHeader(),
      },
      body: JSON.stringify({ ticket }),
    });
    return parseResponse<OAuth2EmbedTicketVerifyResult>(res);
  }

  async function getClientCredentialsToken(scope = "integrations:write"): Promise<string> {
    const now = Date.now();
    if (cachedMachineToken && cachedMachineToken.expiresAt > now + 30_000) {
      return cachedMachineToken.token;
    }
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      scope,
    });
    const res = await fetchImpl(`${baseUrl}/api/v1/oauth2/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...basicAuthHeader(),
      },
      body: body.toString(),
    });
    const tok = await parseResponse<OAuth2TokenSet>(res);
    cachedMachineToken = {
      token: tok.access_token,
      expiresAt: now + (tok.expires_in || 1800) * 1000,
    };
    return tok.access_token;
  }

  async function syncModules(modules: ExternalModule[]): Promise<{
    clientId: string;
    modules: ExternalModule[];
    version: number;
  }> {
    const bearer = await getClientCredentialsToken("integrations:write");
    const res = await fetchImpl(`${baseUrl}/api/v1/integrations/modules`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${bearer}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ modules }),
    });
    return parseResponse(res);
  }

  async function pushNotification(
    input: PushExternalNotificationInput
  ): Promise<ExternalNotificationItem> {
    const bearer = await getClientCredentialsToken("integrations:write");
    const res = await fetchImpl(`${baseUrl}/api/v1/integrations/notifications`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearer}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(input),
    });
    return parseResponse<ExternalNotificationItem>(res);
  }

  return {
    generatePkce,
    buildAuthorizeUrl,
    exchangeAuthorizationCode,
    refreshToken,
    getUserInfo,
    verifyEmbedTicket,
    getClientCredentialsToken,
    syncModules,
    pushNotification,
  };
}
