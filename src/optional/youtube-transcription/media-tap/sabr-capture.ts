export type CapturedSabrRequest = {
  url: string;
  body: Uint8Array;
  videoId: string | undefined;
};

const pageFetch = window.fetch as typeof fetch;
let latest: CapturedSabrRequest | undefined;
let playingVideoId: () => string | undefined = () => undefined;

export const latestSabrRequest = (): CapturedSabrRequest | undefined => latest;

export const originalFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
  pageFetch.call(window, input, init) as Promise<Response>;

const toBytes = (body: unknown): Uint8Array | undefined => {
  if (body instanceof ArrayBuffer) {
    return new Uint8Array(body.slice(0));
  }

  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(
      body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
    );
  }

  return undefined;
};

const onRequest = (url: string, body: Uint8Array | undefined): void => {
  if (!body?.length) {
    return;
  }

  let parsed: URL;

  try {
    parsed = new URL(url, location.href);
  } catch {
    return;
  }

  const isPlayback =
    parsed.hostname.endsWith('.googlevideo.com') && parsed.pathname.startsWith('/videoplayback');

  if (isPlayback && parsed.searchParams.get('sabr') === '1') {
    latest = { url: parsed.toString(), body, videoId: playingVideoId() };
  }
};

const observeFetch = (...[input, init]: Parameters<typeof fetch>): void => {
  if (input instanceof Request) {
    const request = input.clone();

    request
      .arrayBuffer()
      .then((buffer) => onRequest(request.url, new Uint8Array(buffer)))
      .catch(() => undefined);
  } else {
    onRequest(String(input), toBytes(init?.body));
  }
};

/** Must run at document_start: the player keeps its own reference to fetch and XMLHttpRequest once it loads. */
export const installSabrCapture = (getPlayingVideoId: () => string | undefined): void => {
  playingVideoId = getPlayingVideoId;

  // eslint-disable-next-line @typescript-eslint/unbound-method
  const { open: originalOpen, send: originalSend } = XMLHttpRequest.prototype;
  const urls = new WeakMap<XMLHttpRequest, string>();

  window.fetch = function (this: unknown, ...args: Parameters<typeof fetch>): Promise<Response> {
    try {
      observeFetch(...args);
    } catch {
      return originalFetch(...args);
    }

    return originalFetch(...args);
  };

  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    ...args: Parameters<XMLHttpRequest['open']>
  ): void {
    urls.set(this, String(args[1]));

    originalOpen.apply(this, args);
  } as XMLHttpRequest['open'];

  XMLHttpRequest.prototype.send = function (
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ): void {
    const url = urls.get(this);

    if (url) {
      onRequest(url, toBytes(body));
    }

    originalSend.call(this, body);
  };
};
