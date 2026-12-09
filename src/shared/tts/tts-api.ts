import { getConfiguration } from '../configuration/get-configuration';
import { isApiTokenRejected } from '../jiten/request-by-url';
import { createOwnVoice, parseVoiceCatalogue, TtsVoice } from './voices';

const LIST_TIMEOUT_MS = 4_000;

/** Resolves to undefined without a key the server accepts. */
export const getTtsApiKey = async (): Promise<string | undefined> => {
  const apiKey = await getConfiguration('jitenApiKey');

  return apiKey?.length && !(await isApiTokenRejected()) ? apiKey : undefined;
};

export const fetchFromTtsApi = async (path: string, signal: AbortSignal): Promise<Response> => {
  const endpoint = (await getConfiguration('jitenApiEndpoint')).replace(/\/api\/?$/, '');
  const apiKey = await getTtsApiKey();

  return fetch(`${endpoint}/api/${path}`, {
    headers: apiKey ? { Authorization: `ApiKey ${apiKey}` } : {},
    signal,
  });
};

const fetchList = async (path: string): Promise<unknown> => {
  const response = await fetchFromTtsApi(path, AbortSignal.timeout(LIST_TIMEOUT_MS));

  if (!response.ok) {
    throw new Error(`Voice request failed: ${response.status}`);
  }

  return response.json();
};

/** Resolves to null when the list cannot be loaded. */
export const fetchVoiceCatalogue = async (): Promise<TtsVoice[] | null> => {
  try {
    return parseVoiceCatalogue(await fetchList('tts/voices'));
  } catch {
    return null;
  }
};

/** Resolves to null when the list cannot be loaded. */
export const fetchOwnVoices = async (): Promise<TtsVoice[] | null> => {
  if (!(await getTtsApiKey())) {
    return [];
  }

  try {
    const { voices } = (await fetchList('user/voices')) as {
      voices: { id: string; name: string; status: string }[];
    };

    return voices
      .filter(({ status }) => status === 'active')
      .map(({ id, name }) => createOwnVoice(id, name));
  } catch {
    return null;
  }
};
