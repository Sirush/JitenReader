export type FuriganaHint = [start: number, end: number, reading: string];

export type AnnotatedText = {
  text: string;
  /** Per character of `text`: its offset in the source text, or -1 for annotation markup. Absent when nothing was annotated. */
  sourceOffsets?: number[];
};

/** No looser than the server's annotation pattern, which parses a rejected {base'reading} as literal text; only a kana reading can match a dictionary form. */
const ANNOTATABLE_BASE = /^[^\u0001-\u007F]{1,32}$/;
const ANNOTATABLE_READING = /^[ぁ-ゖァ-ヺー]{1,32}$/;
const KANA = /[ぁ-ゖァ-ヺ]/;

const trimBase = (text: string, start: number, end: number): [number, number] => {
  while (start < end && /\s/.test(text[start])) {
    start++;
  }

  while (end > start && /\s/.test(text[end - 1])) {
    end--;
  }

  return [start, end];
};

export const annotateFurigana = (text: string, hints: FuriganaHint[] = []): AnnotatedText => {
  const parts: string[] = [];
  const sourceOffsets: number[] = [];
  let position = 0;

  const copyUntil = (end: number): void => {
    parts.push(text.slice(position, end));

    for (; position < end; position++) {
      sourceOffsets.push(position);
    }
  };

  const addMarkup = (markup: string): void => {
    parts.push(markup);
    sourceOffsets.push(...new Array<number>(markup.length).fill(-1));
  };

  for (const [hintStart, hintEnd, rawReading] of [...hints].sort((a, b) => a[0] - b[0])) {
    const [start, end] = trimBase(text, hintStart, hintEnd);
    const reading = rawReading.replace(/\s+/g, '');

    if (
      start < position ||
      end > text.length ||
      !ANNOTATABLE_BASE.test(text.slice(start, end)) ||
      !ANNOTATABLE_READING.test(reading) ||
      !KANA.test(reading)
    ) {
      continue;
    }

    copyUntil(start);
    addMarkup('{');
    copyUntil(end);
    addMarkup(`'${reading}}`);
  }

  if (!parts.length) {
    return { text };
  }

  copyUntil(text.length);

  return { text: parts.join(''), sourceOffsets };
};

/** Undefined when the span starts or ends on annotation markup, which only a server unaware of annotations returns. */
export const toSourceSpan = (
  { sourceOffsets }: AnnotatedText,
  start: number,
  end: number,
): [start: number, end: number] | undefined => {
  if (!sourceOffsets) {
    return [start, end];
  }

  const sourceStart = sourceOffsets[start];
  const sourceLast = sourceOffsets[end - 1];

  if (sourceStart === undefined || sourceLast === undefined || sourceStart < 0 || sourceLast < 0) {
    return undefined;
  }

  return [sourceStart, sourceLast + 1];
};
