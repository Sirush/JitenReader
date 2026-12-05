import { getConfiguration } from '@shared/configuration/get-configuration';
import { getActiveProfileId } from '@shared/configuration/profiles-state';
import { setConfiguration } from '@shared/configuration/set-configuration';
import { readStorage } from '@shared/extension/read-storage';
import { writeStorage } from '@shared/extension/write-storage';
import { getJitenPlusTier } from '@shared/jiten/get-jiten-plus-tier';
import { YOUTUBE_TRANSCRIPTION } from '../feature';

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** Turns the feature on once per profile for a Jiten+ account; the marker keeps a later manual opt-out from being undone. */
export const enableForJitenPlus = async (): Promise<void> => {
  const profileId = await getActiveProfileId();
  const appliedKey = `youtubeTranscriptionDefaultApplied:${profileId}`;
  const checkedKey = `youtubeTranscriptionTierCheckedAt:${profileId}`;

  if ((await readStorage(appliedKey, '')) === 'true') {
    return;
  }

  if (Date.now() - Number(await readStorage(checkedKey, '0')) < CHECK_INTERVAL_MS) {
    return;
  }

  const tier = await getJitenPlusTier();

  if (tier === undefined) {
    return;
  }

  await writeStorage(checkedKey, String(Date.now()));

  if (tier === 'none') {
    return;
  }

  const enabled = await getConfiguration('enabledFeatures');

  await writeStorage(appliedKey, 'true');

  if (!enabled.includes(YOUTUBE_TRANSCRIPTION.id)) {
    await setConfiguration('enabledFeatures', [...enabled, YOUTUBE_TRANSCRIPTION.id]);
  }
};
