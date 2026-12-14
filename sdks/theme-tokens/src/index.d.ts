export type FyraThemeMode = "light" | "dark";

export type FyraColorPaletteId =
  | "indigo"
  | "ocean"
  | "emerald"
  | "violet"
  | "amber";

export interface FyraColorPalette {
  readonly id: FyraColorPaletteId;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly light: string;
  readonly dark: string;
  readonly lightHover: string;
  readonly darkHover: string;
  readonly lightSoft: string;
  readonly darkSoft: string;
}

export interface FyraThemeTargetElement {
  dataset?: Record<string, string>;
  setAttribute?: (name: string, value: string) => void;
  style?: { setProperty: (name: string, value: string) => void };
}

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

export interface ApplyFyraPaletteResult extends ApplyFyraThemeTokensResult {
  paletteId: FyraColorPaletteId;
  palette: FyraColorPalette;
}

export declare const DEFAULT_FYRA_PALETTE_ID: FyraColorPaletteId;

export declare const FYRA_COLOR_PALETTES: readonly FyraColorPalette[];

export declare const FYRA_THEME_DEFAULTS: Readonly<{
  light: Readonly<Record<string, string>>;
  dark: Readonly<Record<string, string>>;
}>;

export declare const FYRA_DOCUMENT_TIER_TOKENS: Readonly<{
  light: Readonly<Record<string, string>>;
  dark: Readonly<Record<string, string>>;
}>;

export declare function getFyraPalette(id?: string | null): FyraColorPalette;

export declare function sanitizeFyraThemeTokens(
  rawTokens: unknown
): Record<string, string>;

export declare function applyFyraThemeTokens(
  options?: ApplyFyraThemeTokensOptions,
  targetElement?: FyraThemeTargetElement | null
): ApplyFyraThemeTokensResult;

export declare function applyFyraPalette(
  paletteId?: string | null,
  theme?: FyraThemeMode,
  targetElement?: FyraThemeTargetElement | null
): ApplyFyraPaletteResult;
