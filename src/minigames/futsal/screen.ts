import { Vector3 } from 'three';
import type { Camera } from 'three';
import { DuelScreen } from '../sports/duel';
import './futsal.css';

// The futsal match on the screen: the strip of duel.ts, names over the people
// who matter now, and the word "Replay" while a goal is shown again.

export type Tag = 'you' | 'mate' | 'foe';
const TAGS: readonly Tag[] = ['you', 'mate', 'foe'];
const seen = new Vector3();

export class FutsalScreen extends DuelScreen {
  constructor() {
    super('futsal');
    if (!this.root) return;
    for (const t of TAGS)
      this.add(`tag-${t}`, 'div', `tv-tag is-${t}`, this.root);
    this.add('again', 'div', 'tv-again', this.root).textContent = 'Replay';
    this.untag();
    this.show('again', false);
  }

  /** For tests in the browser. */
  state(text: string) {
    if (this.root && this.is('state', text)) this.root.dataset.state = text;
  }
  again(on: boolean) {
    if (this.root) this.show('again', on);
  }
  untag() {
    if (this.root) for (const t of TAGS) this.show(`tag-${t}`, false);
  }
  /** A name over a place in the world; without a name it goes away. */
  tag(t: Tag, name: string, x: number, y: number, z: number, camera: Camera) {
    if (!this.root) return;
    const on = name !== '';
    seen.set(x, y, z).project(camera);
    const inside =
      on && seen.z < 1 && Math.abs(seen.x) < 0.98 && Math.abs(seen.y) < 0.96;
    this.show(`tag-${t}`, inside);
    if (!inside) return;
    this.write(`tag-${t}`, name);
    const { style } = this.parts.get(`tag-${t}`)!;
    style.left = `${(50 + seen.x * 50).toFixed(2)}%`;
    style.top = `${(50 - seen.y * 50).toFixed(2)}%`;
  }
}
