import './ending.css';

/**
 * The big words over a table: how a game ended, or "Check!" for a moment. It
 * only shows; the choices stay in the panel and on their keys.
 */
export type Mood = 'win' | 'lose' | 'even' | 'warn';

export interface Words {
  mood: Mood;
  title: string;
  line?: string;
  /** Key and what it does, shown as caps under the words. */
  keys?: readonly (readonly [key: string, does: string])[];
  /** Goes away by itself after so long; else it stays until `hide`. */
  seconds?: number;
}

export class Banner {
  private el?: HTMLElement;
  private left = Infinity;

  /** What is on screen now ('' when nothing is). */
  title = '';

  show(words: Words) {
    this.hide();
    this.title = words.title;
    this.left = words.seconds ?? Infinity;
    // Tests play without a page.
    if (typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.className = `table-end is-${words.mood}`;
    el.dataset.testid = 'table-end';
    el.setAttribute('aria-hidden', 'true');
    const add = (tag: string, text: string, to: HTMLElement = el) => {
      const child = document.createElement(tag);
      child.textContent = text;
      to.append(child);
      return child;
    };
    add('strong', words.title);
    if (words.line) add('p', words.line);
    if (words.keys?.length) {
      const list = add('ul', '');
      for (const [key, does] of words.keys) {
        const item = add('li', '', list);
        add('kbd', key, item);
        add('span', does, item);
      }
    }
    document.body.append(el);
    this.el = el;
  }

  update(dt: number) {
    if (this.left === Infinity) return;
    this.left -= dt;
    if (this.left <= 0) this.hide();
  }

  hide() {
    this.title = '';
    this.left = Infinity;
    this.el?.remove();
    this.el = undefined;
  }
}
