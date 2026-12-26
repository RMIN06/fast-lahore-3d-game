import './tv.css';

// What a match shows over the picture: a strip along the lower edge (each sport
// fills its own), and on it the commentators, big words, hints, keys and the bar.
// Written straight to the page, because a bar that has to be hit cannot wait for
// the slower HUD. In unit tests there is no page and nothing happens.

export interface Bar {
  /** The big one of the batter, with its words. */
  bat?: boolean;
  /** Everything in shares of the width, 0..1. */
  fair: readonly [number, number];
  green: readonly [number, number];
  /** From here on it is over the line. */
  over?: number | undefined;
  needle?: number | undefined;
}
export type Tone = 'plain' | 'good' | 'bad';
export interface Key {
  /** `left` and `right` are drawn as the buttons of a mouse. */
  key: string;
  text: string;
  on?: boolean;
  /** The one that would be clever now. */
  tip?: boolean;
}
const MOUSE = (side: 'left' | 'right') =>
  `<svg viewBox="0 0 18 24" width="18" height="24" aria-hidden="true"><path d="${side === 'left' ? 'M9 1.5A7.5 7.5 0 0 0 1.5 9v1.5H9z' : 'M9 1.5A7.5 7.5 0 0 1 16.5 9v1.5H9z'}" class="is-pressed"/><rect x="1.5" y="1.5" width="15" height="21" rx="7.5"/><path d="M9 1.5v9M1.5 10.5h15"/></svg>`;

/** Comes in from somewhere else; not for people who want no movement. */
export const jump = (e: HTMLElement, from: string, ms = 260) => {
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    return;
  e.animate?.([{ transform: from, opacity: 0 }, {}], {
    duration: ms,
    easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)',
  });
};

export class Tv {
  protected readonly root: HTMLElement | undefined;
  protected readonly parts = new Map<string, HTMLElement>();
  private readonly said = new Map<string, string>();

  /** `name` begins every test id: cricket-score, futsal-score. */
  constructor(private readonly name: string) {
    const page = globalThis.document;
    if (!page?.body) return;
    const root = (this.root = page.createElement('div'));
    root.className = `tv ${name}-screen`;
    root.dataset.testid = `${name}-screen`;
    const add = this.add.bind(this);
    const talk = add('talk', 'p', 'tv-talk', root);
    add('talk-who', 'b', '', talk);
    add('talk-text', 'span', '', talk);
    add('board', 'div', 'tv-board', root);
    const big = add('big', 'div', 'tv-big', root);
    add('big-word', 'strong', '', big);
    add('big-sub', 'span', '', big);
    add('call', 'div', 'tv-call', root);
    const low = add('low', 'div', 'tv-low', root);
    add('word', 'div', 'tv-word', low);
    add('keys', 'div', 'tv-keys', low);
    const bar = add('bar', 'div', 'tv-bar', low);
    for (const n of ['fair', 'green', 'over', 'needle'])
      add(`bar-${n}`, 'i', `is-${n}`, bar);
    for (const n of ['Early', 'Late'])
      add(`bar-${n}`, 'b', `is-${n.toLowerCase()}`, bar).textContent = n;
    add('balls', 'div', 'tv-balls', low);
    page.body.append(root);
    for (const n of ['big', 'call', 'bar', 'keys', 'balls', 'board', 'talk'])
      this.show(n, false);
  }

  protected add(name: string, tag: string, cls: string, to: HTMLElement) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.dataset.testid = `${this.name}-${name}`;
    to.append(e);
    this.parts.set(name, e);
    return e;
  }
  /** Writes only what is new. */
  protected is(key: string, value: string) {
    if (this.said.get(key) === value) return false;
    this.said.set(key, value);
    return true;
  }
  protected write(name: string, text: string) {
    if (this.is(name, text)) this.parts.get(name)!.textContent = text;
  }
  protected show(name: string, on: boolean) {
    if (this.is(`${name}?`, String(on))) this.parts.get(name)!.hidden = !on;
  }
  protected kind(name: string, base: string, extra: string) {
    if (this.is(`${name}!`, extra))
      this.parts.get(name)!.className = extra ? `${base} ${extra}` : base;
  }

  /** What a commentator says. */
  talk(who: string, text: string) {
    if (!this.root) return;
    this.show('talk', text !== '');
    if (!text) return;
    this.write('talk-who', who);
    this.write('talk-text', text);
  }
  /** The one big word; `sort` gives it the look of a great moment (is-four, is-six, is-out, is-us, is-them). */
  big(word: string, sub = '', tone: Tone = 'plain', sort = '') {
    if (!this.root) return;
    this.show('big', word !== '');
    this.write('big-sub', sub);
    this.kind(
      'big',
      'tv-big',
      [tone === 'plain' ? '' : `is-${tone}`, sort].join(' ').trim(),
    );
    if (!this.is('big-word', word)) return;
    const e = this.parts.get('big-word')!;
    e.textContent = word;
    if (word && sort) jump(e, 'translateX(-40vw) skewX(-24deg)', 320);
  }
  /** Something somebody shouts on the field. */
  call(text: string, sort: '' | 'yes' | 'no' = '') {
    if (!this.root) return;
    this.show('call', text !== '');
    this.write('call', text);
    this.kind('call', 'tv-call', sort && `is-${sort}`);
  }
  word(text: string) {
    if (this.root) this.write('word', text);
  }
  bar(b: Bar | undefined) {
    if (!this.root) return;
    this.show('bar', b !== undefined);
    if (!b) return;
    this.kind('bar', 'tv-bar', b.bat ? 'is-bat' : '');
    const part = (name: string, from: number, to: number) => {
      const k = `${(from * 100).toFixed(1)}%`,
        w = `${((to - from) * 100).toFixed(1)}%`;
      if (!this.is(`bar-${name}`, k + w)) return;
      const { style } = this.parts.get(`bar-${name}`)!;
      style.left = k;
      style.width = w;
    };
    part('fair', ...b.fair);
    part('green', ...b.green);
    part('over', b.over ?? 1, 1);
    this.show('bar-needle', b.needle !== undefined);
    if (b.needle !== undefined)
      this.parts.get('bar-needle')!.style.left =
        `${Math.max(0, Math.min(1, b.needle)) * 100}%`;
  }
  /** What the mouse and the keys do now. */
  keys(list: readonly Key[]) {
    this.list('keys', list);
  }
  /** The balls to choose from. */
  balls(list: readonly Key[]) {
    this.list('balls', list);
  }
  private list(name: 'keys' | 'balls', list: readonly Key[]) {
    if (!this.root) return;
    this.show(name, list.length > 0);
    if (!list.length) return;
    if (
      !this.is(
        name,
        list.map((k) => `${k.key}${k.text}${k.on}${k.tip}`).join('|'),
      )
    )
      return;
    this.parts.get(name)!.replaceChildren(
      ...list.map((k) => {
        const e = document.createElement('span');
        const b = document.createElement('kbd');
        if (k.key === 'left' || k.key === 'right') {
          b.className = 'is-mouse';
          b.innerHTML = MOUSE(k.key);
        } else b.textContent = k.key;
        e.append(b, k.text);
        e.className = `${k.on ? 'is-on' : ''}${k.tip ? ' is-tip' : ''}`.trim();
        return e;
      }),
    );
  }

  dispose() {
    this.root?.remove();
  }
}
