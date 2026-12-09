import { getConfiguration } from '@shared/configuration/get-configuration';
import { runtime } from '@shared/extension/runtime';
import { playAudio, stopAudio } from '@shared/tts/audio';
import { fetchFromTtsApi, fetchVoiceCatalogue, getTtsApiKey } from '@shared/tts/tts-api';
import {
  createOwnVoice,
  isLegacyVoiceId,
  isOwnVoiceId,
  pickVoice,
  resolveTickedVoices,
  TtsVoice,
} from '@shared/tts/voices';

/** The server can take 15 seconds to generate a clip before it falls back to a legacy voice. */
const CLIP_TIMEOUT_MS = 20_000;
const MAX_VOICE_ATTEMPTS = 3;

export class TtsController {
  private _catalogue: TtsVoice[] | null = null;
  private _plusDenied = false;
  private _playback?: AbortController;

  public async play(wordId: number, readingIndex: number): Promise<void> {
    this._playback?.abort();
    this._playback = new AbortController();

    const { signal } = this._playback;
    const clip = await this.fetchClip(`tts/word/${wordId}/${readingIndex}`, signal);

    if (!chrome.offscreen) {
      signal.throwIfAborted();

      return playAudio(clip);
    }

    await this.ensureOffscreenDocument();
    signal.throwIfAborted();

    const data = Array.from(new Uint8Array(clip));
    const { ok, error } = await runtime.sendMessage<unknown, { ok: boolean; error?: string }>({
      type: 'playTtsAudio',
      data,
    });

    if (!ok) {
      throw new Error(error);
    }
  }

  public stop(): void {
    this._playback?.abort();

    if (!chrome.offscreen) {
      return stopAudio();
    }

    runtime.sendMessage({ type: 'stopTtsAudio' }).catch(() => undefined);
  }

  /** Forgets what depends on the account and the API endpoint. */
  public reset(): void {
    this._catalogue = null;
    this._plusDenied = false;
  }

  /** A refused voice is replaced by another one, as Jiten+ may have lapsed or the voice may be gone. */
  private async fetchClip(path: string, signal: AbortSignal): Promise<ArrayBuffer> {
    const stored = await getConfiguration('ttsVoices');
    const legacyVoice = await getConfiguration('ttsVoice');
    const hasApiKey = !!(await getTtsApiKey());
    const catalogue = await this.getCatalogue(stored);
    const ticked = resolveTickedVoices(stored, legacyVoice, catalogue);
    const denied = new Set<string>();

    for (let attempt = 1; ; attempt++) {
      const voice = pickVoice(ticked, {
        catalogue,
        isPlus: hasApiKey && !this._plusDenied,
        denied,
      });
      const response = await fetchFromTtsApi(
        `${path}?voice=${encodeURIComponent(voice)}`,
        AbortSignal.any([signal, AbortSignal.timeout(CLIP_TIMEOUT_MS)]),
      );

      if (response.ok) {
        return response.arrayBuffer();
      }

      const { status } = response;
      const needsPlus = !isLegacyVoiceId(voice) && (status === 401 || status === 403);
      const isDeleted = isOwnVoiceId(voice) && status === 404;

      if ((!needsPlus && !isDeleted) || attempt === MAX_VOICE_ATTEMPTS) {
        throw new Error(`TTS request failed: ${status}`);
      }

      this._plusDenied ||= needsPlus;
      denied.add(voice);
    }
  }

  private async getCatalogue(stored: string[]): Promise<TtsVoice[] | null> {
    const isSelfContained =
      stored.length > 0 && stored.every((id) => isLegacyVoiceId(id) || isOwnVoiceId(id));

    if (!isSelfContained) {
      this._catalogue ??= await fetchVoiceCatalogue();
    }

    if (!this._catalogue && !isSelfContained) {
      return null;
    }

    const own = stored.filter(isOwnVoiceId).map((id) => createOwnVoice(id, id));

    return [...(this._catalogue ?? []), ...own];
  }

  private async ensureOffscreenDocument(): Promise<void> {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    });

    if (contexts.length > 0) {
      return;
    }

    await chrome.offscreen.createDocument({
      url: 'views/offscreen.html',
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
      justification: 'TTS audio playback',
    });
  }
}
