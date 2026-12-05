import { Feature } from '@shared/features/types';

export const YOUTUBE_TRANSCRIPTION: Feature = {
  id: 'youtube-transcription',
  name: 'YouTube transcription',
  description:
    'Sends the audio of a YouTube video to Jiten and shows Japanese subtitles under the player',
  host: ['*://www.youtube.com/*', '*://m.youtube.com/*'],
  allFrames: false,
  requiresJitenPlus: true,
};
