import type { PublicRelease, UpdateQuery } from "@fyraopen/software-delivery";

export type DownloadQuery = Omit<UpdateQuery, "fetch"> & {
  directory: string;
  /** Exact object storage origins allowed for a single signed download redirect. */
  allowedDownloadOrigins?: readonly string[];
};
export type DownloadResult =
  | { updateAvailable: false }
  | { updateAvailable: true; release: PublicRelease; path: string };

/** Verify and save an installer without overwriting an existing file or running it. */
export function downloadUpdate(input: DownloadQuery): Promise<DownloadResult>;
