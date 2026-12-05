import { getConfiguration } from '@shared/configuration/get-configuration';
import {
  TranscriptionLines,
  TranscriptionLookup,
  TranscriptionRefusal,
  TranscriptionResult,
  TranscriptionStart,
  UploadMethod,
} from '../commands';
import { AudioDescription } from '../protocol';

const UPLOAD_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2_000;
const MAX_RETRY_AFTER_MS = 30_000;

type RefusalBody = { error?: string; message?: string; retryAfterSeconds?: number };

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const refusal = (code: string, message: string): TranscriptionRefusal => ({
  ok: false,
  code,
  message,
});

const toRefusal = async (response: Response): Promise<TranscriptionRefusal> => {
  const body = (await response.json().catch(() => ({}))) as RefusalBody;

  if (body.error && body.message) {
    return refusal(body.error, body.message);
  }

  if (response.status === 401) {
    return refusal('api-key', 'Jiten API key was rejected. Update it in the extension settings.');
  }

  if (response.status === 403) {
    return refusal('not-subscribed', 'Transcription needs a Jiten+ subscription.');
  }

  return refusal(`http-${response.status}`, 'Transcription failed. Try again later.');
};

const send = async (
  path: string,
  init: RequestInit = {},
): Promise<Response | TranscriptionRefusal> => {
  const endpoint = (await getConfiguration('jitenApiEndpoint')).replace(/\/$/, '');
  const apiKey = await getConfiguration('jitenApiKey');

  if (!apiKey?.length) {
    return refusal('api-key', 'Jiten API key is not set. Add it in the extension settings.');
  }

  try {
    return await fetch(`${endpoint}/transcriptions${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `ApiKey ${apiKey}`, Accept: 'application/json' },
    });
  } catch {
    return refusal('network', 'Jiten could not be reached. Check the connection and try again.');
  }
};

const request = async <T>(
  path: string,
  init: RequestInit,
  hasBody: boolean,
): Promise<TranscriptionResult<T>> => {
  const response = await send(path, init);

  if (!(response instanceof Response)) {
    return response;
  }

  if (!response.ok) {
    return toRefusal(response);
  }

  return { ok: true, value: (hasBody ? await response.json() : null) as T };
};

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const startTranscription = (
  audio: AudioDescription,
  method: UploadMethod,
): Promise<TranscriptionResult<TranscriptionStart>> =>
  request(
    '',
    json('POST', {
      source: 'youtube',
      externalId: audio.videoId,
      durationSeconds: audio.durationSeconds,
      method,
      mimeType: audio.mimeType,
      totalBytes: audio.totalBytes,
      language: audio.language,
      title: audio.title,
      channel: audio.channel,
    }),
    true,
  );

const isTransient = (result: TranscriptionResult<null>, response?: Response): boolean =>
  !result.ok &&
  (result.code === 'network' || (response?.status ?? 0) >= 500 || response?.status === 429);

/** Safe to retry: the server accepts the last stored part again when its number and offset match. */
export const uploadTranscriptionPart = async (
  id: string,
  part: number,
  offset: number,
  data: ArrayBuffer,
): Promise<TranscriptionResult<null>> => {
  let result: TranscriptionResult<null> = refusal('network', '');

  for (let attempt = 0; attempt < UPLOAD_ATTEMPTS; attempt++) {
    const response = await send(`/${id}/parts/${part}?offset=${offset}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: data,
    });

    if (!(response instanceof Response)) {
      result = response;
    } else if (response.ok) {
      return { ok: true, value: null };
    } else {
      result = await toRefusal(response);
    }

    const answered = response instanceof Response ? response : undefined;

    if (!isTransient(result, answered)) {
      return result;
    }

    const retryAfter = Number(answered?.headers.get('Retry-After')) * 1000;

    await wait(
      Math.min(retryAfter > 0 ? retryAfter : RETRY_DELAY_MS * (attempt + 1), MAX_RETRY_AFTER_MS),
    );
  }

  return result;
};

export const finishTranscription = (
  id: string,
  totalBytes: number,
): Promise<TranscriptionResult<null>> =>
  request(`/${id}/finish`, json('POST', { totalBytes }), false);

export const pollTranscriptionLines = (
  id: string,
  since: number,
): Promise<TranscriptionResult<TranscriptionLines>> =>
  request(`/${id}/lines?since=${since}`, { method: 'GET' }, true);

export const lookupTranscription = (
  videoId: string,
): Promise<TranscriptionResult<TranscriptionLookup>> =>
  request(
    `/lookup?source=youtube&externalId=${encodeURIComponent(videoId)}`,
    { method: 'GET' },
    true,
  );
