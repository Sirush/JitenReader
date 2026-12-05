import { YOUTUBE_TRANSCRIPTION } from './feature';
import { TRANSCRIPT_LINE_CLASS } from './transcript-line';
import type { YoutubeTranscriptionDefinitions } from '../youtube-transcription.types';

const definitions = {
  optionalFeatures: [YOUTUBE_TRANSCRIPTION],
  optionalHosts: [
    {
      id: 'youtube-transcription-parser',
      name: 'YouTube transcription',
      description: 'Parses the subtitles shown under a YouTube video',
      host: YOUTUBE_TRANSCRIPTION.host,
      auto: true,
      allFrames: false,
      parserClass: 'youtube-transcription-parser',
      addedObserver: {
        notifyFor: `.${TRANSCRIPT_LINE_CLASS}`,
        lazy: true,
      },
    },
  ],
} satisfies YoutubeTranscriptionDefinitions;

export const { optionalFeatures, optionalHosts }: YoutubeTranscriptionDefinitions = definitions;
