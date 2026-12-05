import type { YoutubeTranscriptionBackground } from '../youtube-transcription.types';

const background = {
  optionalBackgroundHandlers: [],
  startOptionalBackground: (): void => undefined,
} satisfies YoutubeTranscriptionBackground;

export const {
  optionalBackgroundHandlers,
  startOptionalBackground,
}: YoutubeTranscriptionBackground = background;
