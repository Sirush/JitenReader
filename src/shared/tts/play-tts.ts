import { runtime } from '../extension/runtime';
import { speakWithSystemVoice, stopSystemVoice } from './system-voice';

const PLAY_TIMEOUT_MS = 30_000;

export function stopTts(): void {
  stopSystemVoice();

  runtime.sendMessage({ type: 'stopTts' }, () => {
    void runtime.lastError;
  });
}

/** Given a text, the browser speaks it instead of playing a Jiten voice. */
export async function playTts(
  wordId: number,
  readingIndex: number,
  systemVoiceText?: string,
): Promise<void> {
  stopSystemVoice();

  if (systemVoiceText) {
    return speakWithSystemVoice(systemVoiceText);
  }

  const response = await new Promise<{ ok: boolean; error?: string }>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('TTS timeout')), PLAY_TIMEOUT_MS);

    runtime.sendMessage({ type: 'playTts', wordId, readingIndex }, (res) => {
      clearTimeout(timeout);

      if (runtime.lastError) {
        return reject(new Error(runtime.lastError.message));
      }

      resolve(res as { ok: boolean; error?: string });
    });
  });

  if (!response?.ok) {
    throw new Error(response?.error ?? 'TTS playback failed');
  }
}
