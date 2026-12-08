import { optionalBackgroundHandlers, startOptionalBackground } from '@optional/background';
import { getConfiguration, invalidateProfileCache } from '@shared/configuration/get-configuration';
import { migrateToProfiles } from '@shared/configuration/migrate-to-profiles';
import {
  invalidateSetConfigurationCache,
  setConfiguration,
} from '@shared/configuration/set-configuration';
import { addContextMenu } from '@shared/extension/add-context-menu';
import { addInstallListener } from '@shared/extension/add-install-listener';
import { CLIPBOARD_READER_COMMAND } from '@shared/extension/clipboard-reader-tab';
import { openOptionsPage } from '@shared/extension/open-options-page';
import { openView } from '@shared/extension/open-view';
import { runtime } from '@shared/extension/runtime';
import { clearRejectedApiToken, isApiTokenRejected } from '@shared/jiten/request-by-url';
import { OpenReaderModeCommand } from '@shared/messages/foreground/open-reader-mode.command';
import { ParsePageCommand } from '@shared/messages/foreground/parse-page.command';
import { ParseSelectionCommand } from '@shared/messages/foreground/parse-selection.command';
import { onBroadcastMessage } from '@shared/messages/receiving/on-broadcast-message';
import { playAudio, stopAudio } from '@shared/tts/audio';
import { DEFAULT_WORD_STYLE_CONFIG } from '@shared/word-style/themes';
import { AddToStudyDeckCommandHandler } from './jiten-card-actions/add-to-study-deck-command.handler';
import { BatchReviewCommandHandler } from './jiten-card-actions/batch-review-command.handler';
import {
  FetchStudyDecksCommandHandler,
  invalidateStudyDecksCache,
} from './jiten-card-actions/fetch-study-decks-command.handler';
import { ForgetCardCommandHandler } from './jiten-card-actions/forget-card-command.handler';
import { GradeCardCommandHandler } from './jiten-card-actions/grade-card-command.handler';
import { RunDeckActionCommandHandler } from './jiten-card-actions/run-deck-action-command.handler';
import { UpdateCardStateCommandHandler } from './jiten-card-actions/update-card-state-command.handler';
import { BackgroundCommandHandlerCollection } from './lib/background-command-handler-collection';
import { openClipboardReader } from './lib/open-clipboard-reader';
import { OpenClipboardReaderCommandHandler } from './lib/open-clipboard-reader-command.handler';
import { OpenSettingsCommandHandler } from './lib/open-settings-command.handler';
import { initParsingPausedIcon } from './lib/parsing-paused-icon';
import { UpdateBadgeCommandHandler } from './lib/update-badge-command.handler';
import { LookupController } from './lookup/lookup-controller';
import { LookupTextCommandHandler } from './lookup/lookup-text-command.handler';
import { AbortRequestCommandHandler } from './parser/abort-request-command.handler';
import { ParseCommandHandler } from './parser/parse-command.handler';
import { ParseController } from './parser/parse.controller';
import { FetchPdfCommandHandler } from './pdf/fetch-pdf-command.handler';

const isMobile =
  navigator.userAgent.toLowerCase().includes('android') ??
  (
    navigator as {
      userAgentData?: {
        mobile: boolean;
      };
    }
  ).userAgentData?.mobile ??
  false;

const parsePageCommand = new ParsePageCommand();
const parseSelectionCommand = new ParseSelectionCommand();

const lookupController = new LookupController();
const lookupTextCommandHandler = new LookupTextCommandHandler(lookupController);

const parseController = new ParseController();
const parseCommandHandler = new ParseCommandHandler(parseController);
const abortRequestCommandHandler = new AbortRequestCommandHandler(parseController);

const updateCardStateCommandHandler = new UpdateCardStateCommandHandler();
const gradeCardCommandHandler = new GradeCardCommandHandler();
const batchReviewCommandHandler = new BatchReviewCommandHandler();
const runDeckActionCommandHandler = new RunDeckActionCommandHandler();
const fetchStudyDecksCommandHandler = new FetchStudyDecksCommandHandler();
const addToStudyDeckCommandHandler = new AddToStudyDeckCommandHandler();
const forgetCardCommandHandler = new ForgetCardCommandHandler();
const openSettingsCommandHandler = new OpenSettingsCommandHandler();
const openClipboardReaderCommandHandler = new OpenClipboardReaderCommandHandler();
const updateBadgeCommandHandler = new UpdateBadgeCommandHandler();
const fetchPdfCommandHandler = new FetchPdfCommandHandler();

const handlerCollection = new BackgroundCommandHandlerCollection(
  lookupTextCommandHandler,
  parseCommandHandler,
  abortRequestCommandHandler,
  updateCardStateCommandHandler,
  gradeCardCommandHandler,
  batchReviewCommandHandler,
  runDeckActionCommandHandler,
  fetchStudyDecksCommandHandler,
  addToStudyDeckCommandHandler,
  forgetCardCommandHandler,
  openSettingsCommandHandler,
  openClipboardReaderCommandHandler,
  updateBadgeCommandHandler,
  fetchPdfCommandHandler,
  ...optionalBackgroundHandlers,
);

handlerCollection.listen();

chrome.commands?.onCommand.addListener((command) => {
  if (command === CLIPBOARD_READER_COMMAND) {
    void openClipboardReader();
  }
});

initParsingPausedIcon();

async function ensureOffscreenDocument(): Promise<void> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });

  if (contexts.length > 0) {
    return;
  }

  await chrome.offscreen.createDocument({
    url: 'views/offscreen.html',
    reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
    justification: 'TTS audio playback',
  });
}

runtime.onMessage.addListener(
  (
    message: { type?: string; wordId?: number; readingIndex?: number; voice?: string },
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ) => {
    if (message.type === 'stopTts') {
      if (chrome.runtime.ContextType.OFFSCREEN_DOCUMENT !== undefined) {
        void runtime.sendMessage({ type: 'stopTtsAudio' });

        return false;
      } else {
        stopAudio();
      }
    }

    if (message.type !== 'playTts') {
      return false;
    }

    (async (): Promise<{ ok: boolean; error?: string }> => {
      const apiEndpoint = await getConfiguration('jitenApiEndpoint');
      const baseUrl = apiEndpoint.replace(/\/api\/?$/, '');
      const url =
        `${baseUrl}/api/tts/word/${message.wordId}/${message.readingIndex}` +
        `?voice=${encodeURIComponent(message.voice ?? 'female')}`;

      const apiKey = await getConfiguration('jitenApiKey');
      const headers: Record<string, string> =
        apiKey?.length && !(await isApiTokenRejected())
          ? { Authorization: `ApiKey ${apiKey}` }
          : {};
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });

      if (!response.ok) {
        throw new Error(`TTS request failed: ${response.status}`);
      }

      const buffer = await response.arrayBuffer();

      if (chrome.runtime.ContextType.OFFSCREEN_DOCUMENT !== undefined) {
        await ensureOffscreenDocument();
        const data = Array.from(new Uint8Array(buffer));

        return runtime.sendMessage({ type: 'playTtsAudio', data });
      } else {
        // Offscreen document is not supported, try playing audio directly in background script.
        await playAudio(buffer);

        return { ok: true };
      }
    })()
      .then((result) => sendResponse(result))
      .catch((err: Error) => sendResponse({ ok: false, error: err.message }));

    return true;
  },
);

onBroadcastMessage('profileSwitched', () => {
  invalidateProfileCache();
  invalidateSetConfigurationCache();
  clearRejectedApiToken();
  invalidateStudyDecksCache();
});

onBroadcastMessage('configurationUpdated', () => clearRejectedApiToken());

async function migrateWordStyleConfig(): Promise<void> {
  const existing = await getConfiguration('wordStyleConfig');

  if (existing?.v) {
    return;
  }

  await setConfiguration('wordStyleConfig', structuredClone(DEFAULT_WORD_STYLE_CONFIG));
}

addInstallListener(async ({ reason }) => {
  if (reason === 'install') {
    await migrateToProfiles();
    await openOptionsPage();
  }

  if (reason === 'update') {
    await migrateToProfiles();
    await migrateWordStyleConfig();

    const skipReleaseNotes = await getConfiguration('skipReleaseNotes');

    if (skipReleaseNotes) {
      return;
    }

    await openView('changelog');
  }
});

if (!isMobile) {
  addContextMenu(
    {
      id: 'parse-page',
      title: 'Parse Page',
      contexts: ['page'],
    },
    (_, { id }) => parsePageCommand.send(id!),
  );

  addContextMenu(
    {
      id: 'parse-selection',
      title: 'Parse Selection',
      contexts: ['selection'],
    },
    (_, { id }) => parseSelectionCommand.send(id!),
  );

  addContextMenu(
    {
      id: 'open-reader-mode',
      title: 'Open in Reader Mode',
      contexts: ['page'],
    },
    (_, { id }) => new OpenReaderModeCommand().send(id!),
  );

  addContextMenu(
    {
      id: 'open-selection-reader-mode',
      title: 'Open Selection in Reader Mode',
      contexts: ['selection'],
    },
    (info, { id }) => new OpenReaderModeCommand(info.selectionText).send(id!),
  );
}

startOptionalBackground();
