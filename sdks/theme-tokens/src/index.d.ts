export type FyraThemeMode = "light" | "dark";

export interface ApplyFyraThemeTokensOptions {
  theme?: FyraThemeMode;
  accentColor?: string;
  tokens?: Readonly<Record<string, string>>;
}

export interface ApplyFyraThemeTokensResult {
  theme: FyraThemeMode;
  accentColor?: string;
  appliedTokens: Record<string, string>;
}

export declare const FYRA_THEME_DEFAULTS: Readonly<{
  light: Readonly<Record<string, string>>;
  dark: Readonly<Record<string, string>>;
}>;

export declare const FYRA_DOCUMENT_TIER_TOKENS: Readonly<{
  light: Readonly<Record<string, string>>;
  dark: Readonly<Record<string, string>>;
}>;

export declare function sanitizeFyraThemeTokens(
  rawTokens: unknown
): Record<string, string>;

export declare function applyFyraThemeTokens(
  options?: ApplyFyraThemeTokensOptions,
  targetElement?: {
    dataset?: Record<string, string>;
    setAttribute?: (name: string, value: string) => void;
    style?: { setProperty: (name: string, value: string) => void };
  } | null
): ApplyFyraThemeTokensResult;
