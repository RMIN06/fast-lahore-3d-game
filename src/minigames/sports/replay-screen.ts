import type { Camera, PerspectiveCamera } from 'three';
import { useCameraStore } from '../../state/camera-store';
import './replay.css';

// What lies over the picture during a replay: the sign, the keys, the band that
// slides across, the last picture that fades away, and the flash of the photo.
// Without a page (unit tests) nothing happens.

export type Pressed = 'photo' | 'off' | 'skip';

/** Frees the keyboard of what belongs to the browser or only holds something. */
const NOT_A_KEY = /^(Escape|F\d+|Meta|Alt|Control|Tab|CapsLock|PrintScreen|OS)/;
/** Keys count only while the replay is really running (ms since its last picture). */
const AWAKE = 250;
/** Width of the picture that fades (px). */
const WIDE = 1280;

const calm = () =>
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export class ReplayScreen {
  private readonly root: HTMLElement | undefined;
  private readonly part = new Map<string, HTMLElement>();
  private readonly old: HTMLCanvasElement | undefined;
  private pressed: Pressed | undefined;
  private asked = 0;
  private after: ((run: () => void) => () => void) | undefined;
  private readonly waiting = new Set<() => void>();
  private timer = 0;

  constructor(private readonly view: HTMLCanvasElement | undefined) {
    const page = globalThis.document;
    if (!page?.body || !view) return;
    const root = (this.root = page.createElement('div'));
    root.className = 'replay';
    root.dataset.testid = 'replay';
    root.hidden = true;
    const add = (name: string, tag: string, to: HTMLElement, text = '') => {
      const e = page.createElement(tag);
      e.className = `replay__${name}`;
      e.textContent = text;
      to.append(e);
      this.part.set(name, e);
      return e;
    };
    this.old = add('old', 'canvas', root) as HTMLCanvasElement;
    add('flash', 'i', root);
    add('dark', 'i', root);
    const sign = add('sign', 'div', root);
    add('word', 'b', sign, 'Replay');
    add('title', 'span', sign);
    add('line', 'i', sign);
    add('said', 'p', root).setAttribute('role', 'status');
    add('keys', 'p', root);
    add('band', 'i', root);
    page.body.append(root);
  }

  open(title: string, shared: boolean) {
    const { root } = this;
    if (!root) return;
    window.clearTimeout(this.timer);
    this.part.get('title')!.textContent = title;
    const keys: [string, string][] = [['F', 'Keep a picture']];
    if (shared) keys.push(['Any key', 'Go on, when all press one']);
    else keys.push(['O', 'No more replays'], ['Any key', 'Go on']);
    this.part.get('keys')!.replaceChildren(
      ...keys.map(([key, does]) => {
        const e = document.createElement('span');
        const cap = document.createElement('kbd');
        cap.textContent = key;
        e.append(cap, does);
        return e;
      }),
    );
    this.say('');
    this.share(0);
    this.pressed = undefined;
    root.hidden = false;
    root.dataset.state = 'covers';
    // Fetched once; in the unit tests of the matches nobody needs it.
    if (!this.after)
      void import('@react-three/fiber').then(({ addAfterEffect }) => {
        this.after = addAfterEffect;
      });
    addEventListener('keydown', this.press, true);
    addEventListener('mousedown', this.press, true);
  }
  /** You want to go on, the others still look. */
  waits() {
    this.say('Waiting for your friends');
  }
  /** The first picture is there: the words of the match make room. */
  ready() {
    if (!this.root) return;
    this.root.dataset.state = 'shows';
    this.pressed = undefined;
    document.documentElement.classList.add('has-replay');
  }
  close(quick: boolean) {
    const { root } = this;
    if (!root) return;
    removeEventListener('keydown', this.press, true);
    removeEventListener('mousedown', this.press, true);
    document.documentElement.classList.remove('has-replay');
    root.dataset.state = 'off';
    if (quick) {
      // Ended by a key: no band, only a blink into the match.
      for (const e of [this.part.get('band')!, this.old!])
        e.getAnimations?.().forEach((a) => a.cancel());
      this.part
        .get('dark')!
        .animate?.([{ opacity: 0.9 }, { opacity: 0 }], { duration: 240 });
    }
    this.timer = window.setTimeout(() => (root.hidden = true), 420);
  }

  private readonly press = (e: KeyboardEvent | MouseEvent) => {
    if (performance.now() - this.asked > AWAKE) return;
    if ('code' in e) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (NOT_A_KEY.test(e.code)) return;
      this.pressed =
        e.code === 'KeyF' ? 'photo' : e.code === 'KeyO' ? 'off' : 'skip';
    } else this.pressed = 'skip';
    // The match must not hear it as a shot.
    e.stopPropagation();
  };
  /** The key since the last picture. */
  key(): Pressed | undefined {
    if (this.root) this.asked = performance.now();
    const { pressed } = this;
    this.pressed = undefined;
    return pressed;
  }

  share(k: number) {
    const line = this.part.get('line');
    if (line) line.style.transform = `scaleX(${Math.min(1, k).toFixed(3)})`;
  }

  /** A band slides across and covers everything for a moment. */
  band() {
    const band = this.part.get('band');
    if (!band?.animate) return;
    if (calm())
      band.animate(
        [
          { transform: 'none', opacity: 0 },
          { transform: 'none', opacity: 1, offset: 0.5 },
          { transform: 'none', opacity: 0 },
        ],
        { duration: 480 },
      );
    else
      band.animate(
        [
          { transform: 'translateX(-125%) skewX(-10deg)', opacity: 1 },
          {
            transform: 'translateX(0) skewX(-10deg)',
            opacity: 1,
            offset: 0.44,
          },
          {
            transform: 'translateX(0) skewX(-10deg)',
            opacity: 1,
            offset: 0.56,
          },
          { transform: 'translateX(125%) skewX(-10deg)', opacity: 1 },
        ],
        { duration: 520, easing: 'linear' },
      );
  }

  /** Runs once when the picture that is being made has been drawn. */
  private drawn(run: () => void) {
    if (!this.after) return;
    const once = () => {
      off();
      this.waiting.delete(off);
      run();
    };
    const off = this.after(once);
    this.waiting.add(off);
  }

  /** The picture of now stays and fades over what comes next. */
  melt() {
    const { old, view } = this;
    if (!old || !view) return;
    this.drawn(() => {
      const w = Math.min(WIDE, view.width),
        h = Math.round((w * view.height) / Math.max(1, view.width));
      if (old.width !== w || old.height !== h) {
        old.width = w;
        old.height = h;
      }
      old.getContext('2d')?.drawImage(view, 0, 0, w, h);
      old.animate?.([{ opacity: 1 }, { opacity: 0 }], {
        duration: 320,
        easing: 'ease-in-out',
      });
    });
  }

  /** Keeps the finished picture in the album of the phone. */
  photo(camera: Camera) {
    const { view } = this;
    if (!view) return;
    void import('../../game/take-picture').then(({ takePicture }) =>
      this.drawn(() => {
        const off = useCameraStore.subscribe(({ last }) => {
          off();
          this.say(
            last?.kept
              ? 'Saved in Photos on your phone'
              : 'Your album is full. Delete a picture first',
          );
        });
        takePicture(view, camera as PerspectiveCamera, false);
        this.part
          .get('flash')!
          .animate?.([{ opacity: 0.75 }, { opacity: 0 }], { duration: 420 });
      }),
    );
  }
  private say(text: string) {
    const said = this.part.get('said');
    if (!said) return;
    said.textContent = text;
    said.hidden = !text;
  }

  dispose() {
    this.close(false);
    window.clearTimeout(this.timer);
    for (const off of this.waiting) off();
    this.root?.remove();
  }
}
