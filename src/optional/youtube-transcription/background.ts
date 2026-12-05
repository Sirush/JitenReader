import {
  FinishTranscriptionCommandHandler,
  LookupTranscriptionCommandHandler,
  PollTranscriptionLinesCommandHandler,
  ProbeAsbplayerCommandHandler,
  SendToAsbplayerCommandHandler,
  StartTranscriptionCommandHandler,
  UploadTranscriptionPartCommandHandler,
} from './background/handlers';
import { watchMediaTapRegistration } from './background/media-tap-registration';
import type { YoutubeTranscriptionBackground } from '../youtube-transcription.types';

const background = {
  optionalBackgroundHandlers: [
    new StartTranscriptionCommandHandler(),
    new UploadTranscriptionPartCommandHandler(),
    new FinishTranscriptionCommandHandler(),
    new PollTranscriptionLinesCommandHandler(),
    new LookupTranscriptionCommandHandler(),
    new ProbeAsbplayerCommandHandler(),
    new SendToAsbplayerCommandHandler(),
  ],
  startOptionalBackground: watchMediaTapRegistration,
} satisfies YoutubeTranscriptionBackground;

export const {
  optionalBackgroundHandlers,
  startOptionalBackground,
}: YoutubeTranscriptionBackground = background;
