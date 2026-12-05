import { getConfiguration } from '../configuration/get-configuration';

export type JitenPlusTier = 'none' | 'trial' | 'full';

const TIERS: string[] = ['none', 'trial', 'full'];

/** Resolves to undefined when the tier cannot be known (no API key, key rejected, server unreachable), so callers never treat an outage as "not subscribed". */
export const getJitenPlusTier = async (): Promise<JitenPlusTier | undefined> => {
  const endpoint = (await getConfiguration('jitenApiEndpoint')).replace(/\/$/, '');
  const apiKey = await getConfiguration('jitenApiKey');

  if (!apiKey?.length) {
    return undefined;
  }

  try {
    const response = await fetch(`${endpoint}/jiten-plus/status`, {
      headers: { Authorization: `ApiKey ${apiKey}`, Accept: 'application/json' },
    });
    const { tier } = (response.ok ? await response.json() : {}) as { tier?: string };

    return tier && TIERS.includes(tier) ? (tier as JitenPlusTier) : undefined;
  } catch {
    return undefined;
  }
};
