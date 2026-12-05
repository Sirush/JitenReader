export const TAP_HANDSHAKE = 'jiten-reader-media-tap';

/** Small enough for progress to move in steps, large enough that a 300 MB file stays under the server's 240 parts a minute. */
export const PART_BYTES = 2 * 1024 * 1024;
export const FIRST_PART_BYTES = 256 * 1024;

export type AudioDescription = {
  videoId: string;
  title: string;
  channel: string;
  durationSeconds: number;
  itag: number;
  mimeType: string;
  totalBytes: number;
  language: string | null;
};

export type TapFailure =
  | 'no-player'
  | 'live'
  | 'protected'
  | 'no-original-track'
  | 'no-request'
  | 'no-token'
  | 'incomplete'
  | 'error';

export type TapRequest =
  | { type: 'describe' }
  | { type: 'fetch'; videoId: string; itag: number }
  | { type: 'credit' }
  | { type: 'stop' };

export type TapEvent =
  | { type: 'description'; audio: AudioDescription }
  | { type: 'part'; data: ArrayBuffer }
  | { type: 'done'; totalBytes: number }
  | { type: 'failed'; reason: TapFailure; detail?: string };
