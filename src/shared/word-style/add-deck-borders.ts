import { getSavedThemes, setSavedThemes } from './saved-themes-state';
import { PRESET_THEMES } from './themes';
import { StateStyle, WordStyleConfig } from './types';
import { updateProfileWordStyles } from './update-profile-word-styles';

const DECK_BORDERS_ADDED_KEY = '__deckBordersAdded__';

const deckBorder = (colour: string): StateStyle => ({
  effects: [{ type: 'border', colour, width: 2, style: 'dotted', radius: 0, side: 'bottom' }],
});

/** A word in several decks takes the last matching border. */
const DECK_BORDERS: Record<string, StateStyle> = {
  'in-word-list': deckBorder('#50c878e6'),
  'in-media-deck': deckBorder('#5aa0ffe6'),
  'in-frequency-deck': deckBorder('#be82ffe6'),
};

const hasBorder = (style: StateStyle | undefined): boolean =>
  !!style?.effects?.some(({ type }) => type === 'border');

const addToConfig = ({ states }: WordStyleConfig): boolean => {
  if (hasBorder(states['in-any-deck'])) {
    return false;
  }

  const missing = Object.entries(DECK_BORDERS).filter(([state]) => !hasBorder(states[state]));

  for (const [state, { effects }] of missing) {
    states[state] = { effects: [...(states[state]?.effects ?? []), ...structuredClone(effects)] };
  }

  return missing.length > 0;
};

/** Custom and saved themes keep the border word.css used to draw; runs once, or removed borders would return. */
export const addDeckBorders = async (): Promise<void> => {
  const storage = await chrome.storage.local.get(DECK_BORDERS_ADDED_KEY);

  if (storage[DECK_BORDERS_ADDED_KEY]) {
    return;
  }

  await updateProfileWordStyles(
    (config) => !PRESET_THEMES.has(config.theme) && addToConfig(config),
  );

  const savedThemes = await getSavedThemes();

  for (const { config } of savedThemes) {
    if (config?.states) {
      addToConfig(config);
    }
  }

  if (savedThemes.length > 0) {
    await setSavedThemes(savedThemes);
  }

  await chrome.storage.local.set({ [DECK_BORDERS_ADDED_KEY]: 'true' });
};
