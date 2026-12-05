import type { FormatStream } from 'googlevideo/shared-types';

export type PlayerResponse = {
  videoDetails?: {
    videoId?: string;
    title?: string;
    author?: string;
    lengthSeconds?: string;
    isLive?: boolean;
  };
  streamingData?: {
    adaptiveFormats?: FormatStream[];
    licenseInfos?: unknown;
    drmParams?: unknown;
  };
};

type PlayerElement = HTMLElement & {
  getPlayerResponse?: () => PlayerResponse | undefined;
  getVideoData?: () => { video_id?: string } | undefined;
};

const getPlayer = (): PlayerElement | null =>
  document.querySelector<PlayerElement>('#movie_player');

export const getPlayerResponse = (): PlayerResponse | undefined => {
  try {
    return getPlayer()?.getPlayerResponse?.();
  } catch {
    return undefined;
  }
};

/** During an ad this is the ad's video ID, which keeps ad requests from being taken for the content's. */
export const getPlayingVideoId = (): string | undefined => {
  try {
    return getPlayer()?.getVideoData?.()?.video_id;
  } catch {
    return undefined;
  }
};
