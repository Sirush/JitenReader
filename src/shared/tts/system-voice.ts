let currentUtterance: SpeechSynthesisUtterance | undefined;

const scoreVoice = ({ name, localService }: SpeechSynthesisVoice): number => {
  if (/neural|online/i.test(name)) {
    return 3;
  }

  if (/natural/i.test(name)) {
    return 2;
  }

  return localService ? 0 : 1;
};

const findJapaneseVoice = (): SpeechSynthesisVoice | undefined =>
  speechSynthesis
    .getVoices()
    .filter(({ lang }) => lang.startsWith('ja'))
    .sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];

/** The speech queue is shared with the page, so it is only cleared while the extension is speaking. */
export const stopSystemVoice = (): void => {
  if (currentUtterance) {
    currentUtterance = undefined;
    speechSynthesis.cancel();
  }
};

/** Resolves once the text was spoken or stopped. */
export const speakWithSystemVoice = (text: string): Promise<void> => {
  stopSystemVoice();

  return new Promise((resolve, reject) => {
    if (!('speechSynthesis' in window)) {
      return reject(new Error('System voice is not available'));
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const finish = (): void => {
      if (currentUtterance === utterance) {
        currentUtterance = undefined;
      }

      resolve();
    };

    utterance.lang = 'ja-JP';
    utterance.voice = findJapaneseVoice() ?? null;
    utterance.onend = finish;
    utterance.onerror = finish;

    currentUtterance = utterance;
    speechSynthesis.speak(utterance);
  });
};
