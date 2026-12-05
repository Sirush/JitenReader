import { YOUTUBE_TRANSCRIPTION } from './feature';
import { YoutubeTranscriptionFeature } from './foreground/youtube-transcription.feature';
import type { YoutubeTranscriptionForeground } from '../youtube-transcription.types';

const foreground = {
  optionalFeatureImplementations: {
    [YOUTUBE_TRANSCRIPTION.id]: [YOUTUBE_TRANSCRIPTION, YoutubeTranscriptionFeature],
  },
} satisfies YoutubeTranscriptionForeground;

export const { optionalFeatureImplementations }: YoutubeTranscriptionForeground = foreground;
