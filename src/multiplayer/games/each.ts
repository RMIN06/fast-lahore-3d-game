import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../../minigames/types';
import type { SharedContext } from '../contract';
import { hiddenFriends } from '../scene/hidden';
import {
  eachEvent,
  finalLines,
  pointsIn,
  tableOf,
  waitsFor,
} from './each-table';
import type { EachEvent, Row } from './each-table';

// Everybody plays the game for one, unchanged, at the same time and with the
// same luck, and all see one table of scores beside it.

export interface EachGame {
  open: (ctx: MiniGameContext, mode: string) => Promise<Session>;
  /** When the score on the sign is not the one that counts. */
  points?: (session: Session) => number;
  /** The game puts all players on one spot: the others are not drawn there. */
  hides?: boolean;
  /** Gives everybody a place of his own, in the room of the host if there is one. */
  place?: (ctx: SharedContext, index: number, room?: string) => void;
}

/** Nobody waits longer than this for the others to arrive (s). */
export const GATHER = 12;
/** The game ends for everybody after this time (s), and the table comes a little later at the latest. */
export const LIMIT = 300,
  GRACE = 10;
/** Own scores: at most this often, and again now and then in case one got lost (s). */
const SEND = 0.5,
  REPEAT = 2;

/** Who leaves is drawn again when the news has come that he stepped aside (s). */
export const ASIDE = 1;
/** The scores and the table are looked at so often (s). */
const LOOK = 0.1;

export class SharedEach implements Session {
  private inner: Session | undefined;
  private opened = false;
  private failed = false;
  private gone = false;
  private readonly ids: string[];
  private readonly others: string[];
  private readonly lastHere = new Map<string, number>();
  private readonly said = new Map<string, EachEvent>();
  private readonly mine: EachEvent;
  private rows: Row[] = [];
  private t = 0;
  private sinceLook = LOOK;
  /** Seconds since your own score went out, and whether it is the newest. */
  private since = Infinity;
  private told = false;
  private own: MiniGameResult | undefined;
  private done: MiniGameResult | undefined;
  private readonly sign: HTMLElement | undefined;
  private written = '';

  constructor(
    private readonly ctx: SharedContext,
    private readonly game: EachGame,
  ) {
    this.ids = ctx.match.teams[0].flatMap((m) => ('id' in m ? [m.id] : []));
    this.others = this.ids.filter((id) => id !== ctx.you);
    const room = ctx.venue.spaceId;
    this.mine = { n: 0, over: false, ...(room ? { room } : {}) };
    this.said.set(ctx.you, this.mine);
    // No page in unit tests.
    this.sign = globalThis.document?.createElement('section');
    if (this.sign) {
      this.sign.className = 'friends-card';
      this.sign.dataset.testid = 'shared-table';
      this.sign.setAttribute('aria-label', 'Scores of everybody');
    }
    ctx.onEvent((from, event) => {
      const e = eachEvent.safeParse(event);
      if (e.success && this.others.includes(from)) this.said.set(from, e.data);
    });
  }

  get freeMovement() {
    return this.inner?.freeMovement ?? false;
  }
  get ownsCamera() {
    return this.inner?.ownsCamera ?? false;
  }

  update(dt: number) {
    if (this.done) return;
    this.t += dt;
    if (!this.mine.over) this.inner?.update(dt);
    this.sinceLook += dt;
    if (this.sinceLook < LOOK) return;
    this.look(this.sinceLook);
    this.sinceLook = 0;
  }

  private look(dt: number) {
    const { ctx, mine } = this;
    const here = ctx.present();
    if (this.game.hides)
      for (const id of this.others)
        if (here.has(id)) {
          hiddenFriends.add(id);
          this.lastHere.set(id, this.t);
        } else if (this.t > (this.lastHere.get(id) ?? 0) + ASIDE)
          hiddenFriends.delete(id);
    if (!this.opened) {
      const all = this.others.every((id) => !here.has(id) || this.said.has(id));
      if (all || this.t > GATHER) this.open();
    }
    if (!mine.over) this.count();
    this.tell(dt);
    this.rows = tableOf(this.ids, this.said, here);
    this.write();
    const late = this.t > LIMIT + GRACE;
    if (
      this.own &&
      (late || (this.told && !waitsFor(this.rows, ctx.you).length))
    )
      this.finish(this.own);
  }

  private index() {
    return this.ids.indexOf(this.ctx.you);
  }

  private open() {
    this.opened = true;
    const { ctx, game } = this;
    if (!game.hides)
      game.place?.(ctx, this.index(), this.said.get(ctx.match.host)?.room);
    game.open(ctx, ctx.match.mode).then(
      (session) => {
        if (this.gone) session.dispose();
        else this.inner = session;
      },
      (error: unknown) => {
        console.error(error);
        this.failed = true;
      },
    );
  }

  private count() {
    const { inner, mine } = this;
    const n = inner
      ? (this.game.points?.(inner) ?? pointsIn(inner.hud().score))
      : mine.n;
    this.own =
      inner?.result() ??
      (this.failed
        ? { summary: 'The game could not be loaded.', score: {} }
        : this.t > LIMIT
          ? { summary: 'The time is over.', score: {} }
          : undefined);
    const over = this.own !== undefined;
    if (n === mine.n && over === mine.over) return;
    mine.n = n;
    mine.over = over;
    this.told = false;
  }

  private tell(dt: number) {
    this.since += dt;
    if (this.since < (this.told ? REPEAT : SEND)) return;
    this.told = this.ctx.send({ ...this.mine });
    this.since = 0;
  }

  private nameOf = (id: string) => this.ctx.nameOf({ id });

  private finish(own: MiniGameResult) {
    this.done = {
      ...own,
      details: ['Everybody:', ...finalLines(this.rows, this.nameOf)],
    };
  }

  /** The table beside the sign of the game. */
  private write() {
    const { sign, rows } = this;
    if (!sign) return;
    if (!sign.isConnected)
      (
        document.querySelector('[data-testid="friends-side"]') ?? document.body
      ).append(sign);
    const lines = rows.map(
      (r) =>
        [
          r.state === 'plays'
            ? this.nameOf(r.id)
            : `${this.nameOf(r.id)} (${r.state})`,
          String(r.n),
        ] as const,
    );
    const text = JSON.stringify(lines);
    if (text === this.written) return;
    this.written = text;
    const title = document.createElement('h3');
    title.textContent = 'Everybody';
    const table = document.createElement('table');
    table.style.width = '100%';
    for (const [name, n] of lines) {
      const row = table.insertRow();
      row.insertCell().textContent = name;
      const score = row.insertCell();
      score.textContent = n;
      score.style.textAlign = 'right';
    }
    sign.replaceChildren(title, table);
  }

  hud(): MiniGameHud {
    const { inner, mine } = this;
    if (mine.over)
      return {
        score: inner?.hud().score ?? '',
        status: `You are done. Waiting for ${waitsFor(this.rows, this.ctx.you).map(this.nameOf).join(', ') || 'the table'}…`,
        help: 'Esc leaves',
      };
    return (
      inner?.hud() ?? {
        score: 'One moment…',
        status: 'Waiting until everybody is there',
        help: 'Esc leaves',
      }
    );
  }

  act(id: string) {
    this.inner?.act?.(id);
  }

  result() {
    return this.done;
  }

  dispose() {
    this.gone = true;
    this.inner?.dispose();
    this.sign?.remove();
    if (this.game.hides) this.others.forEach((id) => hiddenFriends.delete(id));
  }
}
