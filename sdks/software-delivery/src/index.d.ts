export class DeliveryError extends Error {
  readonly status: number;
  constructor(status: number, message: string);
}

export const DELIVERY_TARGETS: Readonly<{
  "fyraxconvert-desktop": Readonly<{appKey: "fyraconvert"; websiteId: "fyraxconvert"; licenseId: "fyrax3d-convert"}>;
  "fyraspan-desktop": Readonly<{appKey: "fyraspan"; websiteId: "fyraspan"; licenseId: "fyraspan"}>;
  "fyrax-desktop": Readonly<{appKey: "fyrax"; websiteId: "fyrax"; licenseId: null}>;
  "fyrax-android": Readonly<{appKey: "fyrax"; websiteId: "fyrax"; licenseId: null}>;
}>;

interface Transport {
  origin: string;
  fetch?: typeof fetch;
}
interface Track {
  package: keyof typeof DELIVERY_TARGETS;
  platform: "windows" | "linux" | "macos" | "android";
  arch: "x64" | "arm64" | "universal";
  version: string;
  channel: "stable" | "beta";
}
export interface PublicRelease extends Track {
  id: string;
  appKey: string;
  filename: string;
  size: number;
  sha256: string;
  sha512: string;
  notes: { zh: string; en: string };
  publishedAt: string;
  downloadUrl: string;
}
export type UpdateQuery = Transport & Omit<Track, "channel"> & {channel?: Track["channel"]; signal?: AbortSignal};
export type UpdateResult = { updateAvailable: false } | { updateAvailable: true; release: PublicRelease };
export function checkForUpdate(input: UpdateQuery): Promise<UpdateResult>;

export interface ModuleTarget { appKey: string; moduleKey: string }
interface Subject { tenantId: string; userId: string }
export type ModuleDecision = ModuleTarget & Subject & {
  onlineOnly: true;
  inviteCode: string;
  dailyPoints: number;
  referralPoints: number;
  pointsCost: number;
  durationSeconds: number;
  balance: number;
} & (
  | { allowed: false; source: "none" }
  | { allowed: true; source: "login_free" }
  | { allowed: true; source: "points"; validUntil: string }
);
export type Redemption = ModuleTarget & { requestId: string };
export interface ModuleRewardsClient {
  get(target: ModuleTarget, signal?: AbortSignal): Promise<ModuleDecision>;
  checkIn(signal?: AbortSignal): Promise<{credited: number; balance: number}>;
  bindReferral(inviteCode: string, signal?: AbortSignal): Promise<{bound: true}>;
  redeem(input: Redemption, signal?: AbortSignal): Promise<Redemption & {spent: number; balance: number; validUntil: string}>;
}
export function createModuleRewardsClient(options: Transport & Subject & {
  getAccessToken: () => string | Promise<string>;
}): ModuleRewardsClient;
