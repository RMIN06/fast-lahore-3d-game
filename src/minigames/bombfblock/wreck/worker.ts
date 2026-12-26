import RAPIER from '@dimforge/rapier3d-compat';
import { takeApart } from './cut';
import type { Pieces, Plan, Skin } from './cut';
import { fall } from './fall';
import type { Film } from './fall';
import { heapOf } from './heap';
import type { Heap } from './heap';
import { paintPuffs } from './puffs';

// Takes the block apart and lets it fall while the player still looks for bombs.

export interface Order {
  skins: Skin[];
  plan: Plan;
}
export type News =
  | { kind: 'pieces'; pieces: Pieces; puffs: Uint8Array }
  | { kind: 'share'; share: number }
  | { kind: 'film'; film: Film; heap: Heap };

const tell = (news: News, transfer: ArrayBufferLike[] = []) =>
  self.postMessage(news, { transfer: transfer as ArrayBuffer[] });

// Nothing runs when a test imports this file.
if (typeof document === 'undefined' && typeof self !== 'undefined')
  self.onmessage = (e: MessageEvent<Order>) => work(e.data);

function work({ skins, plan }: Order): void {
  const pieces = takeApart(skins, plan),
    puffs = paintPuffs();
  // The shapes go to the page; the fall below only needs the corners of the pieces.
  tell(
    { kind: 'pieces', pieces, puffs },
    pieces.batches.flatMap((b) =>
      [b.position, b.normal, b.uv, b.color, b.paint, b.leaf, b.index].flatMap(
        (a) => (a ? [a.buffer] : []),
      ),
    ),
  );
  void RAPIER.init().then(() => {
    const steps = fall(RAPIER, pieces, plan);
    let n = 0,
      step = steps.next();
    while (!step.done) {
      n += 1;
      if (n % 40 === 0) tell({ kind: 'share', share: step.value });
      step = steps.next();
    }
    const film = step.value,
      heap = heapOf(pieces, film, plan);
    tell({ kind: 'film', film, heap }, [
      film.track.buffer,
      heap.high.buffer,
      heap.raw.buffer,
    ]);
  });
}
