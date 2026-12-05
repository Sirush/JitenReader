import { VideoPlaybackAbrRequest } from 'googlevideo/protos';
import { SabrStream } from 'googlevideo/sabr-stream';
import { buildSabrFormat, EnabledTrackTypes, u8ToBase64 } from 'googlevideo/utils';
import { AudioDescription, FIRST_PART_BYTES, PART_BYTES, TapEvent, TapFailure } from '../protocol';
import { getPlayerResponse } from './player';
import { CapturedSabrRequest, latestSabrRequest, originalFetch } from './sabr-capture';
import type { SabrFormat } from 'googlevideo/shared-types';

/** Format 139 (HE-AAC) nearly doubles the miss rate on noisy audio, so it is never sent. */
const ITAG_ORDER = [250, 251, 140];

/** Filters out the player's 10-byte placeholder token. A longer token can still be refused: the server then stops after 60 s of audio with protection status 2. */
const MIN_TOKEN_BYTES = 32;
const PROTECTION_OK = 1;
const TOKEN_WAIT_MS = 60_000;
const TOKEN_POLL_MS = 500;
const PARTS_IN_FLIGHT = 2;

export class TapError extends Error {
  public constructor(
    public readonly reason: TapFailure,
    detail?: string,
  ) {
    super(detail ?? reason);
  }
}

type AudioSelection = {
  formats: SabrFormat[];
  format: SabrFormat;
  description: AudioDescription;
};

const isOtherTrack = (format: SabrFormat): boolean =>
  !!(format.isDubbed || format.isAutoDubbed || format.isDescriptive || format.isSecondary);

const pickAudioFormat = (formats: SabrFormat[]): SabrFormat | undefined => {
  const audio = formats.filter(
    (format) =>
      format.hasAudio &&
      !format.hasVideo &&
      !format.isDrc &&
      !format.isVb &&
      ITAG_ORDER.includes(format.itag),
  );
  const hasSeveralTracks = audio.some((format) => format.isOriginal || isOtherTrack(format));
  const pool = hasSeveralTracks ? audio.filter((format) => format.isOriginal) : audio;

  return [...pool].sort((a, b) => ITAG_ORDER.indexOf(a.itag) - ITAG_ORDER.indexOf(b.itag))[0];
};

export const selectAudio = (): AudioSelection => {
  const response = getPlayerResponse();
  const details = response?.videoDetails;
  const streaming = response?.streamingData;

  if (!details?.videoId || !streaming?.adaptiveFormats?.length) {
    throw new TapError('no-player');
  }

  if (details.isLive) {
    throw new TapError('live');
  }

  if (streaming.licenseInfos || streaming.drmParams) {
    throw new TapError('protected');
  }

  const formats = streaming.adaptiveFormats.map(buildSabrFormat);
  const format = pickAudioFormat(formats);

  if (!format?.contentLength || !format.mimeType) {
    throw new TapError('no-original-track');
  }

  return {
    formats,
    format,
    description: {
      videoId: details.videoId,
      title: details.title ?? '',
      channel: details.author ?? '',
      durationSeconds: format.approxDurationMs / 1000,
      itag: format.itag,
      mimeType: format.mimeType,
      totalBytes: format.contentLength,
      language: format.language ?? null,
    },
  };
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const tokenOf = (captured: CapturedSabrRequest): Uint8Array | undefined =>
  VideoPlaybackAbrRequest.decode(captured.body).streamerContext?.poToken;

class ByteQueue {
  private chunks: Uint8Array[] = [];
  private _size = 0;

  public get size(): number {
    return this._size;
  }

  public push(chunk: Uint8Array): void {
    this.chunks.push(chunk);
    this._size += chunk.byteLength;
  }

  public take(bytes: number): ArrayBuffer {
    const out = new Uint8Array(Math.min(bytes, this._size));
    let filled = 0;

    while (filled < out.byteLength) {
      const head = this.chunks[0];
      const count = Math.min(head.byteLength, out.byteLength - filled);

      out.set(head.subarray(0, count), filled);
      filled += count;

      if (count === head.byteLength) {
        this.chunks.shift();
      } else {
        this.chunks[0] = head.subarray(count);
      }
    }

    this._size -= out.byteLength;

    return out.buffer;
  }
}

export class DirectFetch {
  private stream?: SabrStream;
  private credits = PARTS_IN_FLIGHT;
  private onCredit?: () => void;
  private stopped = false;

  public constructor(private readonly emit: (event: TapEvent, transfer?: Transferable[]) => void) {}

  public addCredit(): void {
    this.credits++;
    this.onCredit?.();
  }

  public stop(): void {
    this.stopped = true;
    this.onCredit?.();
    void this.stream?.abort();
  }

  public async run(videoId: string, itag: number): Promise<void> {
    try {
      const totalBytes = await this.fetchAudio(videoId, itag);

      if (!this.stopped) {
        this.emit({ type: 'done', totalBytes });
      }
    } catch (error) {
      if (this.stopped) {
        return;
      }

      const reason = error instanceof TapError ? error.reason : 'error';

      this.emit({
        type: 'failed',
        reason,
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async fetchAudio(videoId: string, itag: number): Promise<number> {
    const { formats, format, description } = selectAudio();

    if (description.videoId !== videoId || format.itag !== itag) {
      throw new TapError('no-player', 'The player moved to another video');
    }

    const captured = await this.waitForToken(videoId);
    const request = VideoPlaybackAbrRequest.decode(captured.body);
    const clientInfo = request.streamerContext?.clientInfo;

    if (!clientInfo || !request.videoPlaybackUstreamerConfig) {
      throw new TapError('no-request', 'The player request lacks client info');
    }

    const url = new URL(captured.url);

    url.searchParams.delete('rn');

    if (url.searchParams.has('cpn')) {
      url.searchParams.set('cpn', newPlaybackNonce());
    }

    let protection: number | undefined;

    this.stream = new SabrStream({
      videoId,
      serverAbrStreamingUrl: url.toString(),
      videoPlaybackUstreamerConfig: u8ToBase64(request.videoPlaybackUstreamerConfig),
      clientInfo,
      fetchFunction: originalFetch,
      formats,
      callbacks: {
        onMintPoToken: (): Promise<Uint8Array> =>
          Promise.resolve(this.latestToken(videoId) ?? new Uint8Array()),
      },
    });
    this.stream.on('streamProtectionStatusUpdate', (status) => {
      protection = status.status;
    });

    const { audioStream } = this.stream.start({
      enabledTrackTypes: EnabledTrackTypes.AUDIO_ONLY,
      audioFormat: format,
      isPostLiveDvr: false,
    });
    const reader = audioStream.getReader();
    const queue = new ByteQueue();
    let partBytes = FIRST_PART_BYTES;
    let total = 0;

    while (!this.stopped) {
      const { done, value } = await reader.read().catch((error: unknown) => {
        const token = this.latestToken(videoId)?.byteLength;
        const reason =
          protection === undefined || protection === PROTECTION_OK ? 'error' : 'no-token';

        throw new TapError(
          reason,
          `${String(error)}; received ${total}; protection ${protection}; token ${token}`,
        );
      });

      if (done) {
        break;
      }

      queue.push(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
      total += value.byteLength;

      while (queue.size >= partBytes && !this.stopped) {
        await this.emitPart(queue.take(partBytes));
        partBytes = PART_BYTES;
      }
    }

    if (total !== description.totalBytes) {
      throw new TapError(
        'incomplete',
        `Received ${total} of ${description.totalBytes} bytes, protection ${protection}`,
      );
    }

    if (queue.size) {
      await this.emitPart(queue.take(queue.size));
    }

    return total;
  }

  private async emitPart(data: ArrayBuffer): Promise<void> {
    while (this.credits === 0 && !this.stopped) {
      await new Promise<void>((resolve) => {
        this.onCredit = resolve;
      });
    }

    this.credits--;
    this.emit({ type: 'part', data }, [data]);
  }

  private latestToken(videoId: string): Uint8Array | undefined {
    const captured = latestSabrRequest();

    return captured?.videoId === videoId ? tokenOf(captured) : undefined;
  }

  private async waitForToken(videoId: string): Promise<CapturedSabrRequest> {
    const deadline = Date.now() + TOKEN_WAIT_MS;
    let seen = false;

    while (Date.now() < deadline && !this.stopped) {
      const captured = latestSabrRequest();

      if (captured?.videoId === videoId) {
        seen = true;

        if ((tokenOf(captured)?.byteLength ?? 0) >= MIN_TOKEN_BYTES) {
          return captured;
        }
      }

      await wait(TOKEN_POLL_MS);
    }

    throw new TapError(seen ? 'no-token' : 'no-request');
  }
}

function newPlaybackNonce(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';

  return Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (value) => alphabet[value & 63],
  ).join('');
}
