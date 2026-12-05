import { BackgroundCommand } from '@shared/messages/lib/background-command';
import { AudioDescription } from './protocol';

export type TranscriptLine = {
  id: string;
  start: number;
  end: number;
  text: string;
  provisional?: boolean;
};

export type TranscriptionRefusal = {
  ok: false;
  /** The server's refusal code, or 'network', 'api-key' or 'not-subscribed' when the request never reached the transcription service. */
  code: string;
  message: string;
};

export type TranscriptionResult<T> = { ok: true; value: T } | TranscriptionRefusal;

export type TranscriptionStart = {
  id: string;
  status: string;
  methods: string[];
  complete: boolean;
  revision: number;
  coveredRanges: [number, number][];
};

export type TranscriptionLookup = {
  id: string;
  status: string;
  method: string;
  complete: boolean;
  revision: number;
  lineCount: number;
  coveredRanges: [number, number][];
};

export type TranscriptionLines = {
  revision: number;
  status: string;
  lineCount: number;
  coveredRanges: [number, number][];
  from?: number;
  to?: number;
  lines?: TranscriptLine[];
};

/** `stream` is transcribed while it uploads; `whole` only after the last part. Both send the same bytes. */
export type UploadMethod = 'stream' | 'whole';

export class StartTranscriptionCommand extends BackgroundCommand<
  [audio: AudioDescription, method: UploadMethod],
  TranscriptionResult<TranscriptionStart>
> {
  public readonly key = 'startTranscription';
}

export class UploadTranscriptionPartCommand extends BackgroundCommand<
  [id: string, part: number, offset: number, data: ArrayBuffer],
  TranscriptionResult<null>
> {
  public readonly key = 'uploadTranscriptionPart';
}

export class FinishTranscriptionCommand extends BackgroundCommand<
  [id: string, totalBytes: number],
  TranscriptionResult<null>
> {
  public readonly key = 'finishTranscription';
}

export class PollTranscriptionLinesCommand extends BackgroundCommand<
  [id: string, since: number],
  TranscriptionResult<TranscriptionLines>
> {
  public readonly key = 'pollTranscriptionLines';
}

export class LookupTranscriptionCommand extends BackgroundCommand<
  [videoId: string],
  TranscriptionResult<TranscriptionLookup>
> {
  public readonly key = 'lookupTranscription';
}

export type AsbplayerResult = 'loaded' | 'not-installed' | 'waiting-approval' | 'denied' | 'failed';

export class ProbeAsbplayerCommand extends BackgroundCommand<[], boolean> {
  public readonly key = 'probeAsbplayer';
}

export class SendToAsbplayerCommand extends BackgroundCommand<
  [fileName: string, subtitles: string],
  AsbplayerResult
> {
  public readonly key = 'sendToAsbplayer';
}
