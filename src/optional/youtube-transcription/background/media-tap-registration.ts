import { getConfiguration } from '@shared/configuration/get-configuration';
import { runtime } from '@shared/extension/runtime';
import { YOUTUBE_TRANSCRIPTION } from '../feature';
import { enableForJitenPlus } from './jiten-plus-default';

const SCRIPT_ID = 'youtube-media-tap';
const CONFIGURATION_EVENTS = ['configurationUpdated', 'profileSwitched'];

/** Registered only while the feature is on, so users who never enable it get no script in YouTube's main world. */
const syncMediaTap = async (): Promise<void> => {
  await enableForJitenPlus().catch(() => undefined);

  const enabled = (await getConfiguration('enabledFeatures')).includes(YOUTUBE_TRANSCRIPTION.id);
  const registered =
    (await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] })).length > 0;

  if (enabled && !registered) {
    await chrome.scripting.registerContentScripts([
      {
        id: SCRIPT_ID,
        js: ['js/youtube-media-tap.js'],
        matches: Array.isArray(YOUTUBE_TRANSCRIPTION.host)
          ? YOUTUBE_TRANSCRIPTION.host
          : [YOUTUBE_TRANSCRIPTION.host],
        runAt: 'document_start',
        world: 'MAIN',
        allFrames: false,
        persistAcrossSessions: true,
      },
    ]);
  }

  if (!enabled && registered) {
    await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  }
};

export const watchMediaTapRegistration = (): void => {
  runtime.onMessage.addListener((message: { event?: string }) => {
    if (message.event && CONFIGURATION_EVENTS.includes(message.event)) {
      void syncMediaTap();
    }

    return false;
  });

  void syncMediaTap();
};
