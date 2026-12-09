export type TtsVoiceGender = 'female' | 'male';

export type TtsVoice = {
  id: string;
  label: string;
  /** Null for an account's own voice, which has no gender. */
  gender: TtsVoiceGender | null;
  requiresPlus: boolean;
};

export type TtsVoiceAccess = {
  /** Null when the catalogue could not be loaded. */
  catalogue: TtsVoice[] | null;
  isPlus: boolean;
  /** Voices the server refused for this clip. */
  denied?: ReadonlySet<string>;
};

export const SYSTEM_VOICE_ID = 'system';

export const LEGACY_VOICES: TtsVoice[] = [
  { id: 'female', label: 'Female 1', gender: 'female', requiresPlus: false },
  { id: 'female2', label: 'Female 2', gender: 'female', requiresPlus: false },
  { id: 'asmr', label: 'ASMR', gender: 'female', requiresPlus: false },
  { id: 'male', label: 'Male 1', gender: 'male', requiresPlus: false },
  { id: 'male2', label: 'Male 2', gender: 'male', requiresPlus: false },
];

const LEGACY_VOICE_IDS = new Set(LEGACY_VOICES.map(({ id }) => id));

export const isLegacyVoiceId = (id: string): boolean => LEGACY_VOICE_IDS.has(id);

/** Mirrors UserVoiceIds on the API. */
export const isOwnVoiceId = (id: string): boolean => /^u[1-9][0-9]{0,8}$/.test(id);

export const isSystemVoice = (ticked: readonly string[]): boolean =>
  ticked.length === 1 && ticked[0] === SYSTEM_VOICE_ID;

export const createOwnVoice = (id: string, label: string): TtsVoice => ({
  id,
  label,
  gender: null,
  requiresPlus: true,
});

const isGender = (value: unknown): value is TtsVoiceGender =>
  value === 'female' || value === 'male';

/** Voices that only read sentences are left out, as the extension only reads words. */
export const parseVoiceCatalogue = (raw: unknown): TtsVoice[] => {
  if (!Array.isArray(raw)) {
    return [];
  }

  return (raw as (Record<string, unknown> | null)[]).flatMap((voice) => {
    if (typeof voice?.id !== 'string' || !isGender(voice.gender)) {
      return [];
    }

    if (voice.supportsWords === false || isLegacyVoiceId(voice.id)) {
      return [];
    }

    return [
      {
        id: voice.id,
        label: typeof voice.label === 'string' && voice.label ? voice.label : voice.id,
        gender: voice.gender,
        requiresPlus: voice.requiresPlus === true,
      },
    ];
  });
};

const findVoice = (id: string, catalogue: TtsVoice[] | null): TtsVoice | undefined =>
  [...LEGACY_VOICES, ...(catalogue ?? [])].find((voice) => voice.id === id);

const getFreeVoices = (
  genders: ReadonlySet<TtsVoiceGender>,
  catalogue: TtsVoice[] | null,
): string[] =>
  (catalogue ?? [])
    .filter(({ gender, requiresPlus }) => !requiresPlus && gender && genders.has(gender))
    .map(({ id }) => id);

/** Until voices are chosen, the single legacy voice stands for every free voice of its gender. */
const convertLegacyVoice = (legacyVoice: string, catalogue: TtsVoice[] | null): string[] => {
  const legacy = LEGACY_VOICES.find(({ id }) => id === legacyVoice) ?? LEGACY_VOICES[0];
  const free = getFreeVoices(new Set([legacy.gender!]), catalogue);

  return free.length ? free : [legacy.id];
};

export const resolveTickedVoices = (
  stored: string[],
  legacyVoice: string,
  catalogue: TtsVoice[] | null,
): string[] => {
  if (isSystemVoice(stored)) {
    return stored;
  }

  const known = catalogue ? stored.filter((id) => findVoice(id, catalogue)) : stored;

  return known.length ? known : convertLegacyVoice(legacyVoice, catalogue);
};

/** When no ticked voice may be used, free voices of the same genders stand in. */
export const getPlayableVoices = (
  ticked: string[],
  { catalogue, isPlus, denied }: TtsVoiceAccess,
): string[] => {
  const allowed = ticked.filter(
    (id) => !denied?.has(id) && (isPlus || !findVoice(id, catalogue)?.requiresPlus),
  );

  if (allowed.length) {
    return allowed;
  }

  const genders = new Set(
    ticked.map((id) => findVoice(id, catalogue)?.gender).filter((gender) => isGender(gender)),
  );

  return getFreeVoices(genders.size ? genders : new Set(['female']), catalogue).filter(
    (id) => !denied?.has(id),
  );
};

export const pickVoice = (ticked: string[], access: TtsVoiceAccess): string => {
  const playable = getPlayableVoices(ticked, access);

  if (playable.length) {
    return playable[Math.floor(Math.random() * playable.length)];
  }

  return findVoice(ticked[0], access.catalogue)?.gender === 'male' ? 'male' : 'female';
};

/** The system voice never mixes with others, and a change that leaves no usable voice is refused. */
export const toggleVoice = (
  ticked: string[],
  id: string,
  locked: ReadonlySet<string>,
): string[] => {
  if (id === SYSTEM_VOICE_ID || isSystemVoice(ticked)) {
    return [id];
  }

  const next = ticked.includes(id) ? ticked.filter((voice) => voice !== id) : [...ticked, id];

  return next.some((voice) => !locked.has(voice)) ? next : ticked;
};
