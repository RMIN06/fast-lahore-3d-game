import { ready } from './audio-cut';
import type { CutDone, CutOrder } from './audio-cutter';

// Cuts recordings beside the page: seconds of work that the loading and the
// pictures of the game do not wait for.

self.onmessage = ({ data }: MessageEvent<CutOrder>) => {
  const { id, take } = data;
  const channels = ready(...take);
  const done: CutDone = { id, channels };
  self.postMessage(done, {
    transfer: channels.map((x) => x.buffer),
  });
};
