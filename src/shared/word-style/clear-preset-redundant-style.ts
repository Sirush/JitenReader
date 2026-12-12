import { PRESET_THEMES } from './themes';
import { updateProfileWordStyles } from './update-profile-word-styles';

/** Profiles store a full copy of their preset; a preset key means it is unedited, as any edit renames it to custom. */
export const clearPresetRedundantStyle = (): Promise<void> =>
  updateProfileWordStyles(({ theme, states }) => {
    if (!PRESET_THEMES.has(theme) || !states.redundant?.effects?.length) {
      return false;
    }

    states.redundant = { effects: [] };

    return true;
  });
