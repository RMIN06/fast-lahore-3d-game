import { Vector3 } from 'three';
import type { Camera } from 'three';
import { DuelScreen } from '../sports/duel';
import type { Key } from '../sports/tv';
import './futsal.css';

// The futsal match on the screen: the strip of duel.ts, names over the people
// who matter now, and the word "Replay" while a goal is shown again.

export type Tag = 'you' | 'mate' | 'foe';
const TAGS: readonly Tag[] = ['you', 'mate', 'foe'];
const seen = new Vector3();

/** The bar of the shot over your head: everything in shares, 0..1. */
export interface PowerBar {
  green: readonly [number, number];
  over: number;
  needle: number;
}
/** Which keys of the keyboard a cap stands for, so that it can be lit. */
const CODES: Readonly<Record<string, readonly string[]>> = {
  W: ['KeyW', 'ArrowUp'],
  A: ['KeyA', 'ArrowLeft'],
  S: ['KeyS', 'ArrowDown'],
  D: ['KeyD', 'ArrowRight'],
  J: ['KeyJ', 'Mouse2'],
  K: ['KeyK', 'Mouse0'],
  L: ['KeyL', 'KeyE'],
  Space: ['Space'],
  Shift: ['ShiftLeft', 'ShiftRight'],
};

export class FutsalScreen extends DuelScreen {
  constructor() {
    super('futsal');
    if (!this.root) return;
    for (const t of TAGS)
      this.add(`tag-${t}`, 'div', `tv-tag is-${t}`, this.root);
    this.add('arrow', 'i', 'futsal-arrow', this.root);
    const power = this.add('power', 'div', 'futsal-power', this.root);
    for (const n of ['green', 'over', 'fill', 'needle'])
      this.add(`power-${n}`, 'i', `is-${n}`, power);
    this.add('again', 'div', 'tv-again', this.root).textContent = 'Replay';
    this.untag();
    this.show('again', false);
    addEventListener('keydown', this.press);
    addEventListener('keyup', this.press);
    addEventListener('mousedown', this.press);
    addEventListener('mouseup', this.press);
  }
  /** A cap goes down with the key. */
  private readonly press = (e: KeyboardEvent | MouseEvent) => {
    const code = 'code' in e ? e.code : `Mouse${e.button}`;
    const down = e.type.endsWith('down');
    for (const cap of this.parts
      .get('keys')!
      .querySelectorAll<HTMLElement>('kbd'))
      if (CODES[cap.textContent ?? '']?.includes(code))
        cap.classList.toggle('is-down', down);
  };
  override dispose() {
    if (!this.root) return;
    removeEventListener('keydown', this.press);
    removeEventListener('keyup', this.press);
    removeEventListener('mousedown', this.press);
    removeEventListener('mouseup', this.press);
    super.dispose();
  }

  /** From the side the strip is small and the keys stand in the corner. */
  side(on: boolean) {
    if (!this.root || !this.is('side', String(on))) return;
    this.root.classList.toggle('is-side', on);
    // Down in the corner, not in the middle of the court.
    const keys = this.parts.get('keys')!;
    if (on) this.root.append(keys);
    else this.parts.get('word')!.after(keys);
  }
  override keys(list: readonly Key[]) {
    if (!this.root) return;
    super.keys(list);
    // Four keys are drawn as they lie on the keyboard.
    for (const cap of this.parts.get('keys')!.querySelectorAll('kbd'))
      if (cap.textContent === 'WASD') {
        cap.className = 'is-cross';
        cap.replaceChildren(
          ...['W', 'A', 'S', 'D'].map((k) => {
            const e = document.createElement('kbd');
            e.textContent = k;
            return e;
          }),
        );
      }
  }

  /** For tests in the browser. */
  state(text: string) {
    if (this.root && this.is('state', text)) this.root.dataset.state = text;
  }
  again(on: boolean) {
    if (this.root) this.show('again', on);
  }
  untag() {
    if (!this.root) return;
    for (const t of TAGS) this.show(`tag-${t}`, false);
    this.show('arrow', false);
    this.show('power', false);
  }
  /** Puts a part over a place in the world; at the edge it stays in the picture. */
  private pin(name: string, x: number, y: number, z: number, camera: Camera) {
    seen.set(x, y, z).project(camera);
    const { style } = this.parts.get(name)!;
    const cx = Math.max(-0.97, Math.min(0.97, seen.x)),
      cy = Math.max(-0.7, Math.min(0.92, seen.y));
    style.left = `${(50 + cx * 50).toFixed(2)}%`;
    style.top = `${(50 - cy * 50).toFixed(2)}%`;
    return seen.x - cx;
  }
  /** The arrow over the one you are; outside the picture it points to him. */
  arrow(
    on: boolean,
    ball: boolean,
    x: number,
    y: number,
    z: number,
    camera: Camera,
  ) {
    if (!this.root) return;
    this.show('arrow', on);
    if (!on) return;
    const out = this.pin('arrow', x, y, z, camera);
    this.kind(
      'arrow',
      'futsal-arrow',
      `${ball ? 'has-ball' : ''} ${out > 0 ? 'is-right' : out < 0 ? 'is-left' : ''}`.trim(),
    );
  }
  /** The bar beside your head: let go in the green. */
  power(
    b: PowerBar | undefined,
    x: number,
    y: number,
    z: number,
    camera: Camera,
  ) {
    if (!this.root) return;
    this.show('power', b !== undefined);
    if (!b) return;
    this.pin('power', x, y, z, camera);
    const part = (n: string, from: number, to: number) => {
      const { style } = this.parts.get(`power-${n}`)!;
      style.left = `${(from * 100).toFixed(1)}%`;
      style.width = `${((to - from) * 100).toFixed(1)}%`;
    };
    const { green, over, needle } = b;
    part('green', green[0], green[1]);
    part('over', over, 1);
    part('fill', 0, Math.min(1, needle));
    this.parts.get('power-needle')!.style.left =
      `${(Math.min(1, needle) * 100).toFixed(1)}%`;
    this.kind(
      'power',
      'futsal-power',
      needle >= over
        ? 'is-high'
        : needle >= green[0] && needle <= green[1]
          ? 'is-good'
          : '',
    );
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
