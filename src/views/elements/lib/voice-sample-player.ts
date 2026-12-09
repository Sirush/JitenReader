import { displayToast } from '@shared/dom/display-toast';
import { playAudio, stopAudio } from '@shared/tts/audio';
import { speakWithSystemVoice, stopSystemVoice } from '@shared/tts/system-voice';
import { fetchFromTtsApi } from '@shared/tts/tts-api';
import { SYSTEM_VOICE_ID } from '@shared/tts/voices';

/** Mirror TtsSamples.Words on the API. */
const SAMPLE_COUNT = 5;
const SYSTEM_SAMPLE_TEXT = '猫。桜。友達。ありがとう。携帯電話。';

const CLIP_GAP_MS = 250;
const CLIP_TIMEOUT_MS = 20_000;

export type VoiceSampleState = 'loading' | 'playing';

export class VoiceSamplePlayer {
  private _voiceId?: string;
  private _state?: VoiceSampleState;
  private _playback?: AbortController;

  constructor(private readonly _onChange: () => void) {}

  public getState(voiceId: string): VoiceSampleState | undefined {
    return this._voiceId === voiceId ? this._state : undefined;
  }

  public toggle(voiceId: string): void {
    const isActive = this._voiceId === voiceId;

    this.stop();

    if (!isActive) {
      void this.play(voiceId);
    }
  }

  public stop(): void {
    this._playback?.abort();
    this._playback = undefined;

    stopAudio();
    stopSystemVoice();
    this.setState(undefined);
  }

  private async play(voiceId: string): Promise<void> {
    const playback = new AbortController();

    this._playback = playback;

    try {
      if (voiceId === SYSTEM_VOICE_ID) {
        this.setState('playing', voiceId);

        await speakWithSystemVoice(SYSTEM_SAMPLE_TEXT);
      } else {
        this.setState('loading', voiceId);

        await this.playClips(voiceId, playback.signal);
      }
    } catch {
      if (!playback.signal.aborted) {
        displayToast(
          'error',
          voiceId === SYSTEM_VOICE_ID
            ? 'System voice is not available in this browser.'
            : 'Sample unavailable. Try again later.',
        );
      }
    }

    if (!playback.signal.aborted) {
      this.stop();
    }
  }

  private async playClips(voiceId: string, signal: AbortSignal): Promise<void> {
    const clips = Array.from({ length: SAMPLE_COUNT }, (_, index) =>
      this.fetchClip(`tts/sample/word/${index}?voice=${encodeURIComponent(voiceId)}`, signal),
    );

    clips.forEach((clip) => void clip.catch(() => undefined));

    for (const [index, clip] of clips.entries()) {
      const data = await clip;

      if (index > 0) {
        await new Promise((resolve) => setTimeout(resolve, CLIP_GAP_MS));
      }

      signal.throwIfAborted();
      this.setState('playing', voiceId);

      await this.playToEnd(data, signal);
    }
  }

  private async fetchClip(path: string, signal: AbortSignal): Promise<ArrayBuffer> {
    const response = await fetchFromTtsApi(
      path,
      AbortSignal.any([signal, AbortSignal.timeout(CLIP_TIMEOUT_MS)]),
    );

    if (!response.ok) {
      throw new Error(`Sample request failed: ${response.status}`);
    }

    return response.arrayBuffer();
  }

  private playToEnd(data: ArrayBuffer, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => resolve(), { once: true });
      playAudio(data, resolve).catch(reject);
    });
  }

  private setState(state: VoiceSampleState | undefined, voiceId?: string): void {
    this._state = state;
    this._voiceId = voiceId;
    this._onChange();
  }
}
