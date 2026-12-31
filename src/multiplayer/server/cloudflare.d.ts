// The few words of Cloudflare that worker.ts uses.

declare module 'cloudflare:workers' {
  export interface RoomSocket {
    send: (data: string | Uint8Array) => void;
    close: (code?: number, reason?: string) => void;
    serializeAttachment: (value: unknown) => void;
    deserializeAttachment: () => unknown;
  }
  export interface ObjectState {
    storage: {
      list: <T>(options: { prefix: string }) => Promise<Map<string, T>>;
      put: (key: string, value: unknown) => Promise<void>;
      delete: (key: string) => Promise<boolean>;
      setAlarm: (at: number) => Promise<void>;
    };
    acceptWebSocket: (socket: RoomSocket) => void;
    getWebSockets: () => RoomSocket[];
    waitUntil: (work: Promise<unknown>) => void;
    blockConcurrencyWhile: <T>(work: () => Promise<T>) => Promise<T>;
  }
  export interface ObjectNamespace {
    idFromName: (name: string) => unknown;
    get: (
      id: unknown,
      options?: { locationHint?: 'apac' },
    ) => { fetch: (request: Request) => Promise<Response> };
  }
  /** What another program of the same account can call. */
  export class WorkerEntrypoint<Env> {
    protected readonly env: Env;
  }
  export class DurableObject<Env> {
    constructor(ctx: ObjectState, env: Env);
    protected ctx: ObjectState;
    protected env: Env;
  }
}

declare const WebSocketPair: new () => {
  0: import('cloudflare:workers').RoomSocket;
  1: import('cloudflare:workers').RoomSocket;
};
