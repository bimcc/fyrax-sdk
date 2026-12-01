export interface HarnessPluginManifest {
  name: string;
  version: string;
  type: "module";
  engines: {
    dsh: string;
  };
  exports: {
    ".": string;
    "./client"?: string;
    "./icon"?: string;
    [subpath: string]: string | undefined;
  };
  dsh: {
    manifestVersion: 1;
    bundle?: {
      patch: string;
    };
    client?: {
      platform: "web";
      immediately?: boolean;
      inject?: string[];
    };
  };
}

export interface PluginVerificationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  manifest?: HarnessPluginManifest;
}

export interface EnterpriseMcpConnectorConfig {
  id: string;
  title: string;
  description: string;
  authMode: "mcp-oauth";
  transport: "streamable-http";
  mcpEndpoint: string;
  credentialKey: string;
  toolLoading: "on-demand";
  enabledByDefault: false;
}

export function verifyHarnessPluginBundle(pluginDir: string): PluginVerificationResult;

export function createEnterpriseMcpConnectorConfig(input: {
  id: string;
  title: string;
  mcpEndpoint: string;
  description: string;
  credentialKey?: string;
}): EnterpriseMcpConnectorConfig;
