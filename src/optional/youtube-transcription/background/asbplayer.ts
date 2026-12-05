import { AsbplayerResult } from '../commands';

/** asbplayer's published add-on IDs for Firefox desktop and Firefox for Android; its external API accepts connections only under this exact port name. */
const ASBPLAYER_IDS = [
  '{e4b27483-2e73-4762-b2ec-8d988a143a40}',
  '{49de9206-c73e-4829-be4d-bda770d7f4b5}',
];
const PORT_NAME = 'asbplayer-external-v1';
const CONNECT_SETTLE_MS = 300;
const APPROVAL_POLL_MS = 1_000;
const APPROVAL_WAIT_MS = 60_000;
const BASE64_CHUNK = 0x8000;

type RpcResponse = { id?: string; result?: unknown; error?: { code: number; message: string } };
type ApprovalState = { state: 'approved' | 'pending' | 'denied' };

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const toBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';

  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK));
  }

  return btoa(binary);
};

class AsbplayerConnection {
  private readonly pending = new Map<
    string,
    { resolve: (result: unknown) => void; reject: (error: Error) => void }
  >();
  private disconnected = false;

  private constructor(private readonly port: chrome.runtime.Port) {
    port.onMessage.addListener((response: RpcResponse) => {
      const request = response.id ? this.pending.get(response.id) : undefined;

      if (!request || !response.id) {
        return;
      }

      this.pending.delete(response.id);

      if (response.error) {
        request.reject(new Error(response.error.message));
      } else {
        request.resolve(response.result);
      }
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      this.disconnected = true;
      this.pending.forEach(({ reject }) => reject(new Error('asbplayer closed the connection')));
      this.pending.clear();
    });
  }

  /** Connecting to an add-on that is not installed disconnects the port at once, which is the only installed check available without asking for approval. */
  public static async open(): Promise<AsbplayerConnection | undefined> {
    for (const id of ASBPLAYER_IDS) {
      try {
        const connection = new AsbplayerConnection(chrome.runtime.connect(id, { name: PORT_NAME }));

        await wait(CONNECT_SETTLE_MS);

        if (!connection.disconnected) {
          return connection;
        }
      } catch {
        continue;
      }
    }

    return undefined;
  }

  public call<T>(method: string, params: object = {}): Promise<T> {
    if (this.disconnected) {
      return Promise.reject(new Error('asbplayer closed the connection'));
    }

    const id = crypto.randomUUID();

    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (result: unknown) => void, reject });
      this.port.postMessage({ jsonrpc: '2.0', id, method, params });
    });
  }

  public close(): void {
    this.port.disconnect();
  }
}

const waitForApproval = async (
  connection: AsbplayerConnection,
): Promise<ApprovalState['state']> => {
  const { name, version } = chrome.runtime.getManifest();
  let { state } = await connection.call<ApprovalState>('initialize', { name, version });
  const deadline = Date.now() + APPROVAL_WAIT_MS;

  while (state === 'pending' && Date.now() < deadline) {
    await wait(APPROVAL_POLL_MS);
    ({ state } = await connection.call<ApprovalState>('approval-state'));
  }

  return state;
};

export const isAsbplayerInstalled = async (): Promise<boolean> => {
  const connection = await AsbplayerConnection.open();

  connection?.close();

  return !!connection;
};

export const sendToAsbplayer = async (
  fileName: string,
  subtitles: string,
): Promise<AsbplayerResult> => {
  const connection = await AsbplayerConnection.open();

  if (!connection) {
    return 'not-installed';
  }

  try {
    const state = await waitForApproval(connection);

    if (state !== 'approved') {
      return state === 'denied' ? 'denied' : 'waiting-approval';
    }

    await connection.call('load-subtitles', {
      files: [{ name: fileName, base64: toBase64(subtitles) }],
    });

    return 'loaded';
  } catch {
    return 'failed';
  } finally {
    connection.close();
  }
};
