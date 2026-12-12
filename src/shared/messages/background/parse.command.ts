import { FuriganaHint } from '../../jiten/furigana';
import { BackgroundCommand } from '../lib/background-command';

export type ParseSequenceData = [sequenceId: number, text: string, furigana?: FuriganaHint[]];

export class ParseCommand extends BackgroundCommand<[data: ParseSequenceData[]]> {
  public readonly key = 'parse';
}
