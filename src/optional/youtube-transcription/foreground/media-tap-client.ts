import { TAP_HANDSHAKE, TapEvent, TapRequest } from '../protocol';

export class MediaTapClient {
  private port?: MessagePort;

  /** Hands the main-world script a fresh private port, which also makes it drop whatever the previous port had started. */
  public connect(onEvent: (event: TapEvent) => void): void {
    const channel = new MessageChannel();

    this.port?.close();
    this.port = channel.port1;
    this.port.onmessage = (message: MessageEvent<TapEvent>): void => onEvent(message.data);
    window.postMessage(TAP_HANDSHAKE, location.origin, [channel.port2]);
  }

  public send(request: TapRequest): void {
    this.port?.postMessage(request);
  }

  public disconnect(): void {
    this.send({ type: 'stop' });
    this.port?.close();
    this.port = undefined;
  }
}
