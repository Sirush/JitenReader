import { TranscriptionLines, TranscriptLine } from '../commands';

const LINGER_SECONDS = 1;

const stamp = (seconds: number): string => {
  const milliseconds = Math.round(Math.max(seconds, 0) * 1000);
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0');

  return (
    `${pad(Math.floor(milliseconds / 3_600_000))}:${pad(Math.floor(milliseconds / 60_000) % 60)}:` +
    `${pad(Math.floor(milliseconds / 1000) % 60)},${pad(milliseconds % 1000, 3)}`
  );
};

export class Transcript {
  private lines: TranscriptLine[] = [];
  private _revision = 0;

  public get revision(): number {
    return this._revision;
  }

  public get hasLines(): boolean {
    return this.lines.length > 0;
  }

  /** The server sends only the span that changed; lines outside [from, to) are kept as they are. */
  public apply(update: TranscriptionLines): void {
    this._revision = update.revision;

    if (!update.lines) {
      return;
    }

    const from = update.from ?? 0;
    const to = update.to ?? Infinity;
    const kept = this.lines.filter((line) => line.end <= from || line.start >= to);

    this.lines = [...kept, ...update.lines].sort((a, b) => a.start - b.start);
  }

  public toSrt(): string {
    return this.lines
      .map(
        (line, index) =>
          `${index + 1}\n${stamp(line.start)} --> ${stamp(line.end)}\n${line.text}\n`,
      )
      .join('\n');
  }

  public lineAt(seconds: number): TranscriptLine | undefined {
    let low = 0;
    let high = this.lines.length - 1;
    let found: TranscriptLine | undefined;

    while (low <= high) {
      const middle = (low + high) >> 1;

      if (this.lines[middle].start <= seconds) {
        found = this.lines[middle];
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }

    return found && seconds < found.end + LINGER_SECONDS ? found : undefined;
  }
}
