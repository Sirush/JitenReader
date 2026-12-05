import { readStorage } from '@shared/extension/read-storage';
import { writeStorage } from '@shared/extension/write-storage';
import { FeatureImplementation } from '@shared/features/types';
import {
  AsbplayerResult,
  FinishTranscriptionCommand,
  LookupTranscriptionCommand,
  PollTranscriptionLinesCommand,
  ProbeAsbplayerCommand,
  SendToAsbplayerCommand,
  StartTranscriptionCommand,
  TranscriptionResult,
  UploadMethod,
  UploadTranscriptionPartCommand,
} from '../commands';
import { AudioDescription, TapEvent, TapFailure } from '../protocol';
import { MediaTapClient } from './media-tap-client';
import { Transcript } from './transcript';
import { TranscriptView } from './transcript-view';

const WATCH_INTERVAL_MS = 1_000;
const LINE_INTERVAL_MS = 200;
const POLL_INTERVAL_MS = 3_000;
const DESCRIBE_TIMEOUT_MS = 3_000;

const TAP_FAILURE_MESSAGES: Record<TapFailure, string> = {
  'no-player': 'No video found on this page.',
  live: 'Live streams cannot be transcribed.',
  protected: 'This video is protected and cannot be transcribed.',
  'no-original-track': 'No original audio track found for this video.',
  'no-request': 'Audio is not ready yet. Play the video for a few seconds, then try again.',
  'no-token': 'Audio is not ready yet. Play the video for a few seconds, then try again.',
  incomplete: 'Fetching the audio failed. Try again.',
  error: 'Fetching the audio failed. Try again.',
};

const ASBPLAYER_MESSAGES: Record<AsbplayerResult, string> = {
  loaded: 'Subtitles sent to asbplayer.',
  'not-installed': 'asbplayer is not installed.',
  'waiting-approval': 'Approval timed out. Approve reader@jiten.moe in asbplayer, then send again.',
  denied: 'asbplayer denied the connection. It can be requested again in 24 hours.',
  failed: 'Sending to asbplayer failed.',
};

/** asbplayer names the requester by add-on ID in its prompt, so the hint uses the same ID. */
const ASBPLAYER_APPROVAL_HINT =
  'Approval needed: open asbplayer from the toolbar and approve reader@jiten.moe.';
const APPROVAL_HINT_DELAY_MS = 1_500;
const AUTO_SEND_ATTEMPTS = 4;
const AUTO_SEND_RETRY_MS = 3_000;
const CONSENT_KEY = 'youtubeTranscriptionConsent';

const UPLOAD_METHODS: UploadMethod[] = ['stream', 'whole'];
const METHOD_UNAVAILABLE = ['method-unavailable', 'method'];
const UNREADABLE_HEAD = 'unreadable-head';

/** In these states the server finishes the transcript without more audio from this page. */
const SERVER_SIDE_STATUSES = ['queued', 'running', 'finishing'];

class TranscriptionFailure extends Error {
  public constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

/** `upload` stays undefined when no audio has to be sent, so progress then follows the transcribed share alone. */
type Run = { cancelled: boolean; upload: number | undefined; covered: number };
type Attempt = { active: boolean };

const getVideo = (): HTMLVideoElement | null =>
  document.querySelector<HTMLVideoElement>('video.html5-main-video');

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const unwrap = <T>(result: TranscriptionResult<T>): T => {
  if (!result.ok) {
    throw new TranscriptionFailure(result.message, result.code);
  }

  return result.value;
};

export class YoutubeTranscriptionFeature implements FeatureImplementation {
  private readonly view = new TranscriptView();
  private readonly tap = new MediaTapClient();
  private transcript = new Transcript();
  private videoId?: string;
  private run?: Run;
  private autoSentVideoId?: string;

  public apply(): void {
    this.view.onTool = (tool): void => {
      if (tool === 'download') {
        this.downloadSubtitles();
      } else {
        void this.sendToAsbplayer();
      }
    };
    void new ProbeAsbplayerCommand().call().then((installed) => {
      this.view.setAsbplayerAvailable(installed);
      void this.autoSendToAsbplayer();
    });
    document.addEventListener('visibilitychange', () => void this.autoSendToAsbplayer());
    setInterval(() => this.watchPage(), WATCH_INTERVAL_MS);
    setInterval(() => this.showCurrentLine(), LINE_INTERVAL_MS);
  }

  private watchPage(): void {
    const videoId =
      location.pathname === '/watch'
        ? (new URLSearchParams(location.search).get('v') ?? undefined)
        : undefined;

    if (videoId !== this.videoId) {
      this.videoId = videoId;
      this.reset();
    }

    if (videoId) {
      this.view.mount();
    }
  }

  private reset(): void {
    if (this.run) {
      this.run.cancelled = true;
      this.run = undefined;
    }

    this.tap.disconnect();
    this.transcript = new Transcript();
    this.view.setLine(undefined);
    this.view.setHasLines(false);
    this.view.setAsbplayerActive(false);
    this.view.answerConsent(false);
    this.showIdle('');

    if (this.videoId) {
      void this.loadStored(this.videoId);
    } else {
      this.view.unmount();
    }
  }

  private showIdle(status: string, action = 'Transcribe'): void {
    this.view.setProgress(undefined);
    this.view.setStatus(status);
    this.view.setAction(action, () => void this.start());
  }

  private subtitleFileName(): string {
    const title = document.title
      .replace(/ - YouTube$/, '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim();

    return `${title || this.videoId || 'transcript'}.srt`;
  }

  private downloadSubtitles(): void {
    const link = document.createElement('a');

    link.href = URL.createObjectURL(
      new Blob([this.transcript.toSrt()], { type: 'application/x-subrip' }),
    );
    link.download = this.subtitleFileName();
    link.click();
    URL.revokeObjectURL(link.href);
  }

  private async sendToAsbplayer(): Promise<AsbplayerResult> {
    const approvalHint = setTimeout(
      () => this.view.setStatus(ASBPLAYER_APPROVAL_HINT),
      APPROVAL_HINT_DELAY_MS,
    );

    this.view.setStatus('Sending to asbplayer');

    const result = await new SendToAsbplayerCommand(
      this.subtitleFileName(),
      this.transcript.toSrt(),
    ).call();

    clearTimeout(approvalHint);
    this.view.setStatus(ASBPLAYER_MESSAGES[result]);
    this.view.setAsbplayerActive(result === 'loaded');

    return result;
  }

  /** asbplayer loads into the active tab's video, so a background tab waits until it is looked at; early failures are retried because asbplayer binds a video only once it can play. */
  private async autoSendToAsbplayer(): Promise<void> {
    const videoId = this.videoId;
    const ready =
      this.view.autoSendToAsbplayer &&
      this.transcript.hasLines &&
      document.visibilityState === 'visible';

    if (!ready || !videoId || this.autoSentVideoId === videoId) {
      return;
    }

    this.autoSentVideoId = videoId;

    for (let attempt = 0; attempt < AUTO_SEND_ATTEMPTS && this.videoId === videoId; attempt++) {
      if ((await this.sendToAsbplayer()) !== 'failed') {
        return;
      }

      await wait(AUTO_SEND_RETRY_MS);
    }
  }

  private showCurrentLine(): void {
    const video = getVideo();

    this.view.setLine(video ? this.transcript.lineAt(video.currentTime) : undefined);
  }

  private launch(
    status: string,
    work: (run: Run) => Promise<void>,
    onFailure: (error: unknown) => void,
  ): void {
    const run: Run = { cancelled: false, upload: undefined, covered: 0 };

    this.run = run;
    this.view.setAction(undefined);
    this.view.setStatus(status);

    work(run).catch((error: unknown) => {
      const superseded = run.cancelled;

      run.cancelled = true;

      if (superseded) {
        return;
      }

      this.run = undefined;
      this.tap.disconnect();
      onFailure(error);
    });
  }

  /** Asked once per browser, before the first audio leaves the device; later clicks start at once. */
  private async start(): Promise<void> {
    const videoId = this.videoId;

    if ((await readStorage(CONSENT_KEY, '')) !== 'true') {
      if (!(await this.view.askConsent()) || this.videoId !== videoId) {
        this.showIdle('');

        return;
      }

      await writeStorage(CONSENT_KEY, 'true');
    }

    this.launch(
      'Preparing audio',
      (run) => this.transcribe(run),
      (error) =>
        this.showIdle(
          error instanceof TranscriptionFailure ? error.message : 'Transcription failed.',
          'Try Again',
        ),
    );
  }

  /** A video this account already has lines for shows them without a click and without fetching audio. */
  private async loadStored(videoId: string): Promise<void> {
    const lookup = await new LookupTranscriptionCommand(videoId).call();

    if (!lookup.ok || !lookup.value.lineCount || this.videoId !== videoId || this.run) {
      return;
    }

    const { id, complete, status } = lookup.value;

    this.launch(
      'Loading transcript',
      async (run) => {
        if (complete || SERVER_SIDE_STATUSES.includes(status)) {
          return this.follow(run, { active: true }, id, getVideo()?.duration ?? 0);
        }

        const update = unwrap(await new PollTranscriptionLinesCommand(id, 0).call());

        if (!run.cancelled) {
          this.run = undefined;
          this.transcript.apply(update);
          this.view.setHasLines(this.transcript.hasLines);
          this.showIdle('');
          void this.autoSendToAsbplayer();
        }
      },
      () => this.showIdle(''),
    );
  }

  private openTap(): TapEvents {
    const events = new TapEvents();

    this.tap.connect((event) => events.push(event));

    return events;
  }

  private showProgress(run: Run): void {
    if (run.cancelled || (run.upload === undefined && run.covered === 0)) {
      return;
    }

    const fraction = run.upload === undefined ? run.covered : (run.upload + run.covered) / 2;

    this.view.setProgress(fraction);
    this.view.setStatus(`Transcribing: ${Math.floor(fraction * 100)}%`);
  }

  private async transcribe(run: Run): Promise<void> {
    const describing = this.openTap();

    this.tap.send({ type: 'describe' });

    const audio = await describing.description();

    if (audio.videoId !== this.videoId) {
      throw new TranscriptionFailure(TAP_FAILURE_MESSAGES['no-player']);
    }

    for (const method of UPLOAD_METHODS) {
      const result = await new StartTranscriptionCommand(audio, method).call();

      if (!result.ok && METHOD_UNAVAILABLE.includes(result.code)) {
        continue;
      }

      const started = unwrap(result);

      if (run.cancelled) {
        return;
      }

      const attempt: Attempt = { active: true };

      try {
        await Promise.all([
          started.complete ? undefined : this.upload(run, started.id, audio),
          this.follow(run, attempt, started.id, audio.durationSeconds),
        ]);

        return;
      } catch (error) {
        if (!(error instanceof TranscriptionFailure && error.code === UNREADABLE_HEAD)) {
          throw error;
        }
      } finally {
        attempt.active = false;
      }
    }

    throw new TranscriptionFailure('Transcription is turned off at the moment.');
  }

  private async upload(run: Run, id: string, audio: AudioDescription): Promise<void> {
    const events = this.openTap();
    let part = 0;
    let offset = 0;

    run.upload = 0;
    this.tap.send({ type: 'fetch', videoId: audio.videoId, itag: audio.itag });

    try {
      while (!run.cancelled) {
        const event = await events.next();

        if (event.type === 'failed') {
          throw new TranscriptionFailure(TAP_FAILURE_MESSAGES[event.reason]);
        }

        if (event.type === 'done') {
          unwrap(await new FinishTranscriptionCommand(id, event.totalBytes).call());

          return;
        }

        if (event.type === 'part') {
          unwrap(await new UploadTranscriptionPartCommand(id, part++, offset, event.data).call());
          offset += event.data.byteLength;
          this.tap.send({ type: 'credit' });
          run.upload = offset / audio.totalBytes;
          this.showProgress(run);
        }
      }
    } finally {
      this.tap.disconnect();
    }
  }

  /** Runs beside the upload: a stream gets its first lines while later parts are still being sent. */
  private async follow(
    run: Run,
    attempt: Attempt,
    id: string,
    durationSeconds: number,
  ): Promise<void> {
    while (!run.cancelled && attempt.active) {
      const update = unwrap(
        await new PollTranscriptionLinesCommand(id, this.transcript.revision).call(),
      );

      if (run.cancelled || !attempt.active) {
        return;
      }

      this.transcript.apply(update);
      this.view.setHasLines(this.transcript.hasLines);

      if (update.status === 'failed') {
        throw new TranscriptionFailure('Transcription failed. Try again.');
      }

      if (update.status === 'done') {
        this.view.setProgress(undefined);
        this.view.setStatus(update.lineCount ? '' : 'No speech found in this video.');
        void this.autoSendToAsbplayer();

        return;
      }

      const covered = update.coveredRanges.reduce((sum, [start, end]) => sum + end - start, 0);

      run.covered = durationSeconds > 0 ? Math.min(covered / durationSeconds, 1) : 0;
      this.showProgress(run);
      await wait(POLL_INTERVAL_MS);
    }
  }
}

class TapEvents {
  private readonly queue: TapEvent[] = [];
  private waiting?: (event: TapEvent) => void;

  public push(event: TapEvent): void {
    if (this.waiting) {
      this.waiting(event);
      this.waiting = undefined;
    } else {
      this.queue.push(event);
    }
  }

  public next(): Promise<TapEvent> {
    const queued = this.queue.shift();

    return queued
      ? Promise.resolve(queued)
      : new Promise((resolve) => {
          this.waiting = resolve;
        });
  }

  /** No answer means the main-world script is absent: it is only injected into pages loaded after the feature was turned on. */
  public async description(): Promise<AudioDescription> {
    const event = await Promise.race([this.next(), wait(DESCRIBE_TIMEOUT_MS)]);

    if (!event) {
      throw new TranscriptionFailure('Reload the page to start transcribing.');
    }

    if (event.type === 'failed') {
      throw new TranscriptionFailure(TAP_FAILURE_MESSAGES[event.reason]);
    }

    if (event.type !== 'description') {
      throw new TranscriptionFailure(TAP_FAILURE_MESSAGES.error);
    }

    return event.audio;
  }
}
