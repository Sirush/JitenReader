import { MessageSender } from '@shared/extension/types';
import { BackgroundCommandHandler } from '../../../background-worker/lib/background-command-handler';
import {
  AsbplayerResult,
  FinishTranscriptionCommand,
  LookupTranscriptionCommand,
  PollTranscriptionLinesCommand,
  ProbeAsbplayerCommand,
  SendToAsbplayerCommand,
  StartTranscriptionCommand,
  TranscriptionLines,
  TranscriptionLookup,
  TranscriptionResult,
  TranscriptionStart,
  UploadMethod,
  UploadTranscriptionPartCommand,
} from '../commands';
import { AudioDescription } from '../protocol';
import { isAsbplayerInstalled, sendToAsbplayer } from './asbplayer';
import {
  finishTranscription,
  lookupTranscription,
  pollTranscriptionLines,
  startTranscription,
  uploadTranscriptionPart,
} from './transcription-api';

export class StartTranscriptionCommandHandler extends BackgroundCommandHandler<StartTranscriptionCommand> {
  public readonly command = StartTranscriptionCommand;

  public handle(
    _: MessageSender,
    audio: AudioDescription,
    method: UploadMethod,
  ): Promise<TranscriptionResult<TranscriptionStart>> {
    return startTranscription(audio, method);
  }
}

export class UploadTranscriptionPartCommandHandler extends BackgroundCommandHandler<UploadTranscriptionPartCommand> {
  public readonly command = UploadTranscriptionPartCommand;

  public handle(
    _: MessageSender,
    id: string,
    part: number,
    offset: number,
    data: ArrayBuffer,
  ): Promise<TranscriptionResult<null>> {
    return uploadTranscriptionPart(id, part, offset, data);
  }
}

export class FinishTranscriptionCommandHandler extends BackgroundCommandHandler<FinishTranscriptionCommand> {
  public readonly command = FinishTranscriptionCommand;

  public handle(
    _: MessageSender,
    id: string,
    totalBytes: number,
  ): Promise<TranscriptionResult<null>> {
    return finishTranscription(id, totalBytes);
  }
}

export class PollTranscriptionLinesCommandHandler extends BackgroundCommandHandler<PollTranscriptionLinesCommand> {
  public readonly command = PollTranscriptionLinesCommand;

  public handle(
    _: MessageSender,
    id: string,
    since: number,
  ): Promise<TranscriptionResult<TranscriptionLines>> {
    return pollTranscriptionLines(id, since);
  }
}

export class LookupTranscriptionCommandHandler extends BackgroundCommandHandler<LookupTranscriptionCommand> {
  public readonly command = LookupTranscriptionCommand;

  public handle(
    _: MessageSender,
    videoId: string,
  ): Promise<TranscriptionResult<TranscriptionLookup>> {
    return lookupTranscription(videoId);
  }
}

export class ProbeAsbplayerCommandHandler extends BackgroundCommandHandler<ProbeAsbplayerCommand> {
  public readonly command = ProbeAsbplayerCommand;

  public handle(): Promise<boolean> {
    return isAsbplayerInstalled();
  }
}

export class SendToAsbplayerCommandHandler extends BackgroundCommandHandler<SendToAsbplayerCommand> {
  public readonly command = SendToAsbplayerCommand;

  public handle(_: MessageSender, fileName: string, subtitles: string): Promise<AsbplayerResult> {
    return sendToAsbplayer(fileName, subtitles);
  }
}
