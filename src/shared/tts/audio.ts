let currentAudio: HTMLAudioElement | undefined;

/** Resolves once playback starts; `onEnded` is not called for audio stopped early. */
export async function playAudio(data: BufferSource, onEnded?: () => void): Promise<void> {
  stopAudio();

  const audio = new Audio(URL.createObjectURL(new Blob([data])));

  currentAudio = audio;

  audio.addEventListener(
    'ended',
    () => {
      if (currentAudio === audio) {
        stopAudio();
      }

      onEnded?.();
    },
    { once: true },
  );

  await audio.play();
}

export function stopAudio(): void {
  if (currentAudio) {
    currentAudio.pause();
    URL.revokeObjectURL(currentAudio.src);
    currentAudio = undefined;
  }
}
