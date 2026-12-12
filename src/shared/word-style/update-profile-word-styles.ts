import { getProfileKey } from '../configuration/profile.constants';
import { getProfilesState } from '../configuration/profiles-state';
import { WordStyleConfig } from './types';

const parseConfig = (stored: unknown): WordStyleConfig | null => {
  try {
    const config = JSON.parse(stored as string) as WordStyleConfig | null;

    return config?.states ? config : null;
  } catch {
    return null;
  }
};

/** `update` edits the config in place and returns whether it changed. */
export const updateProfileWordStyles = async (
  update: (config: WordStyleConfig) => boolean,
): Promise<void> => {
  const { profiles } = await getProfilesState();
  const keys = profiles.map(({ id }) => getProfileKey(id, 'wordStyleConfig'));
  const storage = await chrome.storage.local.get(keys);
  const changes: Record<string, string> = {};

  for (const [key, stored] of Object.entries(storage)) {
    const config = parseConfig(stored);

    if (config && update(config)) {
      changes[key] = JSON.stringify(config);
    }
  }

  if (Object.keys(changes).length > 0) {
    await chrome.storage.local.set(changes);
  }
};
