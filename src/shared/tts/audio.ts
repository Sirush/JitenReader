let currentAudio: HTMLAudioElement | undefined;

export async function playAudio(data: BufferSource): Promise<void> {
  stopAudio(); // Stop any existing audio before playing new audio

  const blob = new Blob([data]);
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);

  currentAudio = audio;

  audio.addEventListener(
    'ended',
    () => {
      URL.revokeObjectURL(url);
      currentAudio = undefined;
    },
    { once: true },
  );

  await audio.play();
}

export function stopAudio(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = undefined;
  }
}
