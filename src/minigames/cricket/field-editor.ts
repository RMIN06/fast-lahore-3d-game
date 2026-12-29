import type { InputState } from '../../systems/input-map';
import {
  atOf,
  faults,
  FIELDS,
  fixedMen,
  inside,
  placeName,
  RULES,
  saveOwn,
  spotOf,
  spotsOf,
} from './fields';
import type { OwnField } from './fields';
import type { Ground } from './play';
import { HURRY_UP } from './time-limit';
import './field.css';

// The plan on which the player sets his own field: the ground from above, seen
// as the bowler's side sees it, with the batter at the top. The match stands
// still while it is open. Keys alone are enough, and so is the mouse alone. In
// unit tests there is no page, and only the men move.

/** Metres in a second, and with Shift. */
const WALK = 9,
  FAST = 24;
/** So near a press must be to mean a man (m). */
const GRAB = 4;
/** Fields to begin with, on the keys 6 to 9. */
const READY = FIELDS.filter((f) => f.id !== 'own');

/** The plan shows x downwards and z to the right, in metres. */
const across = (z: number) => z.toFixed(2);
const down = (x: number) => (-x).toFixed(2);

const SVG = 'http://www.w3.org/2000/svg';
function draw(
  tag: string,
  to: Element,
  attributes: Record<string, string | number> = {},
  text = '',
) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, `${v}`);
  if (text) e.textContent = text;
  to.append(e);
  return e;
}
function put(tag: string, to: Element, cls = '', text = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  to.append(e);
  return e;
}
/** The mouse does its work here and takes no key away from the game. */
function button(to: Element, id: string, cls: string, act: () => void) {
  const e = put('button', to, cls) as HTMLButtonElement;
  e.type = 'button';
  e.tabIndex = -1;
  e.dataset.testid = id;
  e.addEventListener('mousedown', (event) => event.preventDefault());
  e.addEventListener('click', act);
  return e;
}

export class FieldEditor {
  open = false;
  /** The man who is moved now. */
  chosen = 0;
  private men: [number, number][] = [];
  private before: readonly (readonly [number, number])[] = [];
  private answer: 'saved' | 'left' | undefined;
  private page: Page | undefined;
  /** The field with which it was opened. */
  private opened = '';

  constructor(readonly ground: Ground) {}

  /** Opens with this field on the plan. */
  start(field: OwnField): void {
    this.open = true;
    this.answer = undefined;
    this.chosen = 0;
    this.stand(field);
    this.opened = JSON.stringify(this.field);
    if (globalThis.document?.body) this.page ??= new Page(this);
    this.page?.show(true);
    this.draw();
  }
  /** Esc: close without a change; the next `update` answers 'left'. */
  leave(): void {
    if (this.open) this.answer = 'left';
  }
  /** The time for it is over: the field stands as it is, if it is allowed. */
  timeUp(): void {
    if (!this.open || this.answer) return;
    const as = JSON.stringify(this.field);
    if (as === this.opened || this.faults.length) this.leave();
    else this.save();
  }
  /** Seconds that are left for it. */
  time(left: number): void {
    this.page?.time(left);
  }
  /** Space: keep it, if it is allowed. */
  save(): void {
    if (!this.open) return;
    if (this.faults.length) return this.page?.refuse();
    saveOwn(this.field);
    this.answer = 'saved';
  }
  /** One of the ready-made fields, to go on from there. */
  take(i: number): void {
    const ready = READY[i];
    if (!ready) return;
    this.stand(spotsOf(ready.id, this.ground));
    this.draw();
  }
  choose(i: number): void {
    if (!this.men[i]) return;
    this.chosen = i;
    this.draw();
  }
  /** Puts the chosen man there, or as near as the boundary lets him. */
  move(x: number, z: number): void {
    this.men[this.chosen] = inside(this.ground, [x, z]);
    this.draw();
  }

  get field(): OwnField {
    return this.men.map((m) => spotOf(this.ground, m));
  }
  get faults() {
    return faults(this.field, this.ground);
  }
  /** Where the men stand now, and where this field had them at first. */
  get places() {
    return { now: this.men, before: this.before };
  }

  /** 'saved': the field is kept (`saveOwn`) and stands from now on. */
  update(dt: number, input: InputState): 'open' | 'saved' | 'left' {
    if (!this.open) return 'left';
    this.keys(Math.min(dt, 0.1), input);
    if (!this.answer) return 'open';
    this.open = false;
    this.page?.show(false);
    return this.answer;
  }
  dispose(): void {
    this.open = false;
    this.page?.dispose();
    this.page = undefined;
  }

  private stand(field: OwnField) {
    this.men = field.map((s) => inside(this.ground, atOf(this.ground, s)));
    this.before = this.men.map((m) => [...m] as const);
  }
  private keys(dt: number, input: InputState) {
    for (let i = 0; i < 9; i += 1)
      if (input.consume(`choice${(i + 1) as 1}`)) {
        if (i < this.men.length) this.choose(i);
        else this.take(i - this.men.length);
      }
    if (input.consume('interact'))
      this.choose((this.chosen + 1) % this.men.length);
    if (input.consume('jump')) this.save();
    // Clicks do their work on the page; nothing of this counts in the match.
    for (const a of ['primary', 'secondary', 'tackle'] as const)
      input.consume(a);
    const { forward, right } = input.axes();
    const side = Math.sign(right - input.turn());
    const long = Math.hypot(forward, side);
    if (!long) return;
    const way = ((input.isHeld('sprint') ? FAST : WALK) * dt) / long;
    const [x, z] = this.men[this.chosen]!;
    this.move(x + forward * way, z + side * way);
  }
  private draw() {
    this.page?.draw();
  }
}

/** What is seen: the plan at the left, the men and the buttons beside it. */
class Page {
  private readonly root = document.createElement('div');
  private readonly plan: SVGSVGElement;
  private readonly dots: { g: Element; ghost: Element; way: Element }[] = [];
  private readonly rows: { row: HTMLElement; parts: HTMLElement[] }[] = [];
  private readonly verdict: HTMLElement;
  private readonly clock: HTMLElement;
  private shown = '';
  private readonly keep: HTMLButtonElement;
  /** From the pointer to the man, while he is dragged. */
  private grip: readonly [number, number] | undefined;

  constructor(private readonly editor: FieldEditor) {
    const { root } = this;
    root.className = 'tv cricket-field';
    root.dataset.testid = 'cricket-field';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Set your field');
    this.plan = draw('svg', root, { class: 'field-plan' }) as SVGSVGElement;
    this.plan.dataset.testid = 'field-plan';
    this.ground();
    this.mouse();

    const side = put('div', root, 'field-side');
    put('h2', side, '', 'Set your field');
    put(
      'p',
      side,
      'field-lead',
      'Put your five men where you want them, not on the red. When the time is up, the field stands as it is.',
    );
    this.clock = put('p', side, 'field-time');
    this.clock.dataset.testid = 'field-time';
    const ready = put('div', side, 'field-ready');
    put('span', ready, '', 'Start from');
    const first = editor.places.now.length;
    READY.forEach((f, i) => {
      const b = button(ready, `field-ready-${f.id}`, '', () => editor.take(i));
      put('kbd', b, '', `${first + i + 1}`);
      b.append(f.name.replace(/ field$/, ''));
    });
    const list = put('div', side, 'field-men');
    editor.places.now.forEach((_, i) => {
      const row = button(list, `field-man-${i + 1}`, '', () =>
        editor.choose(i),
      );
      const kbd = put('kbd', row, '', `${i + 1}`);
      this.rows.push({
        row,
        parts: [put('b', row), put('small', row), put('em', row), kbd],
      });
    });
    this.verdict = put('p', side, 'field-verdict');
    this.verdict.dataset.testid = 'field-verdict';
    this.verdict.setAttribute('role', 'status');
    const ends = put('div', side, 'field-ends');
    this.keep = button(ends, 'field-save', 'is-save', () => editor.save());
    put('kbd', this.keep, '', 'Space');
    this.keep.append('Save');
    const back = button(ends, 'field-back', '', () => editor.leave());
    put('kbd', back, '', 'Esc');
    back.append('Back');
    const help = put('div', side, 'field-help');
    for (const [key, does] of [
      ['W A S D or arrows', 'move the man'],
      ['Shift', 'faster'],
      ['E', 'next man'],
      ['Mouse', 'drag a man'],
    ] as const) {
      put('kbd', help, '', key);
      put('span', help, '', does);
    }
    document.body.append(root);
  }

  time(left: number) {
    const text = `${Math.ceil(left)}`;
    if (text === this.shown) return;
    this.shown = text;
    this.clock.textContent = text;
    this.clock.classList.toggle('is-short', left <= HURRY_UP);
  }
  show(on: boolean) {
    this.grip = undefined;
    this.root.hidden = !on;
  }
  dispose() {
    this.root.remove();
  }
  /** Space on a field that is not allowed: look at the reason. */
  refuse() {
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      return;
    this.verdict.animate?.(
      [0, -10, 10, -6, 6, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      320,
    );
  }

  /** What never changes: grass, pitch, circle and the words. */
  private ground() {
    const { plan } = this;
    const { ground } = this.editor;
    const { edge, half, crease } = ground;
    const zs = edge.map((p) => p[1]),
      ys = edge.map((p) => -p[0]);
    const left = Math.min(...zs) - 3,
      top = Math.min(...ys) - 5;
    plan.setAttribute(
      'viewBox',
      [left, top, Math.max(...zs) + 3 - left, Math.max(...ys) + 2 - top].join(
        ' ',
      ),
    );
    const line = edge.map((p) => `${across(p[1])},${down(p[0])}`).join(' ');
    const clip = draw('clipPath', draw('defs', plan), { id: 'field-edge' });
    draw('polygon', clip, { points: line });
    draw('polygon', plan, { points: line, class: 'is-grass' });
    const grass = draw('g', plan, { 'clip-path': 'url(#field-edge)' });
    draw('polygon', plan, { points: line, class: 'is-edge' });
    const bat = { cx: 0, cy: down(crease) };
    draw('circle', grass, { ...bat, r: RULES.deep, class: 'is-near' });
    // Where nobody may stand.
    draw('rect', grass, {
      x: -RULES.lane,
      y: -half,
      width: RULES.lane * 2,
      height: half * 2 + RULES.run,
      class: 'is-shut',
    });
    draw('circle', grass, { ...bat, r: RULES.bat, class: 'is-shut' });
    draw('rect', grass, {
      x: -1.4,
      y: -half,
      width: 2.8,
      height: half * 2,
      class: 'is-pitch',
    });
    const word = (x: number, y: number, text: string, cls = 'is-word') =>
      draw('text', plan, { x, y, class: cls }, text);
    word(0, 34, 'Straight');
    word(-15, 25, 'In front');
    word(15, 25, 'In front');
    word(0, RULES.deep - crease + 2.6, 'Deep: outside this ring', 'is-ring');
    word(0, top + 3, 'Behind the bat', 'is-out');
    const corner = (z: number, name: string, what: string) => {
      word(z, top + 9, name, 'is-side');
      word(z, top + 12, what, 'is-out');
    };
    corner(left + 15, 'Off side', 'the side of his bat');
    corner(-left - 12, 'Leg side', 'the side of his legs');
    const fixed = (x: number, z: number, name: string) => {
      draw('circle', plan, {
        cx: across(z),
        cy: down(x),
        r: 0.8,
        class: 'is-fixed',
      });
      draw(
        'text',
        plan,
        {
          x: across(z + 1.6),
          y: (-x + 0.55).toFixed(2),
          class: 'is-small',
        },
        name,
      );
    };
    fixed(crease, 0, 'Batter');
    for (const { name, at } of fixedMen(ground))
      fixed(at[0]![0], at[0]![1], name[0]!.toUpperCase() + name.slice(1));
    const ways = draw('g', plan);
    const men = draw('g', plan);
    this.editor.places.now.forEach((_, i) => {
      const way = draw('line', ways, { class: 'is-way' });
      const ghost = draw('circle', ways, { r: 1.5, class: 'is-ghost' });
      const g = draw('g', men, { 'data-testid': `field-dot-${i + 1}` });
      draw('circle', g, { r: 2.5, class: 'is-halo' });
      draw('circle', g, { r: 1.65, class: 'is-man' });
      draw('text', g, { y: 0.75, class: 'is-number' }, `${i + 1}`);
      this.dots.push({ g, ghost, way });
    });
  }

  /** The place on the ground under the pointer. */
  private under(event: PointerEvent): [x: number, z: number] {
    const box = this.plan.getBoundingClientRect(),
      view = this.plan.viewBox.baseVal;
    const k = Math.min(box.width / view.width, box.height / view.height);
    const z =
      (event.clientX - box.left - box.width / 2) / k + view.x + view.width / 2;
    const y =
      (event.clientY - box.top - box.height / 2) / k + view.y + view.height / 2;
    return [-y, z];
  }
  private mouse() {
    const { plan, editor } = this;
    plan.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const [x, z] = this.under(event);
      const far = editor.places.now.map((m) => Math.hypot(m[0] - x, m[1] - z));
      const near = Math.min(...far);
      if (near > GRAB) return;
      const i = far.indexOf(near);
      const [mx, mz] = editor.places.now[i]!;
      this.grip = [mx - x, mz - z];
      plan.setPointerCapture(event.pointerId);
      editor.choose(i);
    });
    plan.addEventListener('pointermove', (event) => {
      if (!this.grip) return;
      const [x, z] = this.under(event);
      editor.move(x + this.grip[0], z + this.grip[1]);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      plan.addEventListener(end, () => (this.grip = undefined));
  }

  draw() {
    const { editor } = this;
    const { field, faults: wrong, chosen, places } = editor;
    // Of several who share a fault the one in the hand is the one to move.
    const why = (i: number) =>
      wrong.find(
        (f) => f.men.includes(i) && (i === chosen || !f.men.includes(chosen)),
      )?.why;
    places.now.forEach(([x, z], i) => {
      const { g, ghost, way } = this.dots[i]!;
      const { row, parts } = this.rows[i]!;
      const bad = why(i);
      const look = `${i === chosen ? 'is-on' : ''} ${bad ? 'is-bad' : ''}`;
      g.setAttribute('transform', `translate(${across(z)} ${down(x)})`);
      g.setAttribute('class', look);
      const [bx, bz] = places.before[i]!;
      const moved = Math.hypot(bx - x, bz - z) > 3.2;
      for (const e of [ghost, way])
        e.setAttribute('visibility', moved ? 'visible' : 'hidden');
      ghost.setAttribute('cx', across(bz));
      ghost.setAttribute('cy', down(bx));
      way.setAttribute('x1', across(bz));
      way.setAttribute('y1', down(bx));
      way.setAttribute('x2', across(z));
      way.setAttribute('y2', down(x));
      const spot = field[i]!;
      const { plain, name } = placeName(spot);
      row.className = look;
      row.setAttribute('aria-pressed', String(i === chosen));
      parts[0]!.textContent = plain;
      parts[1]!.textContent = bad ?? name;
      parts[2]!.textContent = `${Math.round(spot[1])} m`;
    });
    const first = why(chosen) ?? wrong[0]?.why;
    this.verdict.textContent = first ?? 'This field is allowed';
    this.verdict.classList.toggle('is-bad', first !== undefined);
    this.keep.setAttribute('aria-disabled', String(first !== undefined));
  }
}
