import { playAudio, stopAudio } from '@shared/tts/audio';

chrome.runtime.onMessage.addListener(
  (message: { type?: string; data?: number[] }, _sender, sendResponse) => {
    if (message.type !== 'playTtsAudio') {
      return false;
    }

    if (!message.data?.length) {
      sendResponse({ ok: false, error: 'No audio data' });

      return false;
    }

    playAudio(new Uint8Array(message.data))
      .then(() => sendResponse({ ok: true }))
      .catch((e: Error) => sendResponse({ ok: false, error: e.message }));

    return true;
  },
);

chrome.runtime.onMessage.addListener((message: { type?: string }) => {
  if (message.type === 'stopTtsAudio') {
    stopAudio();
  }
});
