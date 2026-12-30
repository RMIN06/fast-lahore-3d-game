import { ready } from './audio-cut';
import type { Buf } from './audio-dsp';

export type Take = Parameters<typeof ready>;
export interface CutOrder {
  id: number;
  take: Take;
}
export interface CutDone {
  id: number;
  channels: Buf[];
}

/** Orders on their way; `take` stays here in case the worker fails. */
const open = new Map<number, { take: Take; give: (channels: Buf[]) => void }>();
let worker: Worker | undefined;
let broken = false;
let last = 0;

/** No worker, or it stopped: the page does it, now and from here on. */
function withoutWorker(): void {
  broken = true;
  worker?.terminate();
  worker = undefined;
  for (const { take, give } of open.values()) give(ready(...take));
  open.clear();
}

/** `ready` of audio-cut.ts, beside the page where the browser can do that. */
export function cut(...take: Take): Promise<Buf[]> {
  if (broken || typeof Worker === 'undefined')
    return Promise.resolve(ready(...take));
  return new Promise((give) => {
    const id = (last += 1);
    open.set(id, { take, give });
    try {
      if (!worker) {
        worker = new Worker(new URL('./audio-cut-worker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = ({ data }: MessageEvent<CutDone>) => {
          open.get(data.id)?.give(data.channels);
          open.delete(data.id);
        };
        worker.onerror = withoutWorker;
      }
      const order: CutOrder = { id, take };
      worker.postMessage(order);
    } catch {
      withoutWorker();
    }
  });
}
