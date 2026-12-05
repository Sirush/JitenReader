import { DirectFetch, selectAudio, TapError } from '../media-tap/direct-fetch';
import { getPlayingVideoId } from '../media-tap/player';
import { installSabrCapture } from '../media-tap/sabr-capture';
import { TAP_HANDSHAKE, TapEvent, TapRequest } from '../protocol';

let port: MessagePort | undefined;
let directFetch: DirectFetch | undefined;

const emit = (event: TapEvent, transfer: Transferable[] = []): void =>
  port?.postMessage(event, transfer);

const describe = (): void => {
  try {
    emit({ type: 'description', audio: selectAudio().description });
  } catch (error) {
    emit({ type: 'failed', reason: error instanceof TapError ? error.reason : 'error' });
  }
};

const onRequest = (request: TapRequest): void => {
  switch (request.type) {
    case 'describe':
      describe();

      break;
    case 'fetch':
      directFetch?.stop();
      directFetch = new DirectFetch(emit);
      void directFetch.run(request.videoId, request.itag);

      break;
    case 'credit':
      directFetch?.addCredit();

      break;
    case 'stop':
      directFetch?.stop();
      directFetch = undefined;

      break;
  }
};

installSabrCapture(getPlayingVideoId);

/** Stops propagation so page scripts never see the port; this listener is registered at document_start, before any of theirs. */
window.addEventListener('message', (event: MessageEvent<unknown>) => {
  if (event.source !== window || event.data !== TAP_HANDSHAKE || !event.ports[0]) {
    return;
  }

  event.stopImmediatePropagation();
  directFetch?.stop();
  port = event.ports[0];
  port.onmessage = (message: MessageEvent<TapRequest>): void => onRequest(message.data);
});
