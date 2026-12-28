import type { Page } from '@playwright/test';
import { Group, PerspectiveCamera } from 'three';
import campusJson from '../data/campus.json';
import { SharedFutsal } from '../src/multiplayer/games/futsal';
import type { SharedContext } from '../src/multiplayer/contract';
import { NoteSender } from '../src/multiplayer/net/notes';
import { PROTOCOL, serverMessage } from '../src/multiplayer/protocol';
import type { ClientMessage, Match, Peer } from '../src/multiplayer/protocol';
import { Robot } from '../src/minigames/sports/robot';
import { venueOf } from '../src/minigames/venue';
import { rng } from '../src/systems/npc';
import { DEFAULT_AVATAR, OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import { loadCampus } from '../src/world/campus-loader';

export interface Moment {
  t: number;
  men: [number, number][];
  phase?: string;
  /** Made so much later than it should have been (ms): the news before it was not read yet. */
  behind?: number;
  /** What is drawn of the leader: the moment of his clock, the newest news, and how far behind it wants to be (s). */
  line?: string;
}

/** Of a guest; the leader has no line that counts. */
export const lineOf = (g: SharedFutsal): string => {
  const track = g['ballTrack'];
  const { line, newest } = track;
  return line && newest && !g['leading']
    ? `drawn ${line.at.toFixed(2)} news ${newest.at.toFixed(2)} behind ${line.behind.toFixed(2)} kick-offs ${g['c']}`
    : '';
};

/** What the test needs of a friend; a page has all of it. */
export type Side = Pick<Page, 'evaluate' | 'waitForTimeout'> & {
  keyboard: Pick<Page['keyboard'], 'down' | 'up' | 'press'>;
  mouse: Pick<Page['mouse'], 'down' | 'up' | 'click'>;
};

/** A friend without a picture: the real game, on the real line. */
export class Plain implements Side {
  readonly past: Moment[] = [];
  readonly sent = { count: 0, bytes: 0, most: 0 };
  game: SharedFutsal | undefined;
  you = '';
  leader = '';
  private readonly robot = new Robot({ fps: 60 });
  private readonly peers = new Map<string, Peer>();
  private match: Match | undefined;
  private ears: ((from: string, e: unknown) => void) | undefined;
  private readonly early: [string, unknown][] = [];
  private readonly socket: WebSocket;
  private readonly timer: NodeJS.Timeout;
  private readonly since = performance.now();
  /** For those who watch. */
  private readonly notes = new NoteSender(
    (packet) => this.socket.send(packet),
    () => false,
  );
  private relays = false;

  constructor(rooms: string, code: string) {
    this.socket = new WebSocket(`${rooms}/room/${code}`);
    this.socket.onopen = () =>
      this.send({
        t: 'join',
        v: PROTOCOL,
        code,
        name: 'Friend 2',
        look: {
          body: 'male',
          skinTone: SKIN_TONES[1],
          hair: 'short',
          outfitColor: OUTFIT_COLORS[1],
        },
      });
    this.socket.onmessage = (e: MessageEvent<unknown>) => {
      if (typeof e.data === 'string')
        this.hear(serverMessage.parse(JSON.parse(e.data)));
    };
    this.timer = setInterval(() => this.tick(), 8);
  }
  close() {
    clearInterval(this.timer);
    this.socket.close();
  }
  send(m: ClientMessage) {
    const text = JSON.stringify(m);
    if (m.t === 'play') {
      this.sent.count += 1;
      this.sent.bytes += text.length;
      this.sent.most = Math.max(this.sent.most, text.length);
    }
    this.socket.send(text);
  }

  private hear(m: ReturnType<typeof serverMessage.parse>) {
    if (m.t === 'welcome') {
      this.you = m.you;
      this.leader = m.leader;
      m.peers.forEach((p) => this.peers.set(p.id, p));
    } else if (m.t === 'peer') this.peers.set(m.peer.id, m.peer);
    else if (m.t === 'leader') this.leader = m.id;
    else if (m.t === 'offer' && m.offer && !m.offer.joined.includes(this.you))
      this.send({ t: 'answer', offer: m.offer.id, yes: true });
    else if (
      m.t === 'offer' &&
      this.leader === this.you &&
      (m.offer?.joined.length ?? 0) > 1
    )
      this.send({ t: 'begin', offer: m.offer!.id });
    else if (m.t === 'match') {
      this.match = m.match;
      if (m.match && !this.game) this.start();
    } else if (m.t === 'play') {
      if (this.ears) this.ears(m.from, m.e);
      else this.early.push([m.from, m.e]);
    }
  }

  /** He plays alone against the computer, and the others may watch. */
  solo() {
    this.relays = true;
    this.match = {
      id: -77,
      game: 'futsal',
      mode: '3v3',
      sides: 'two',
      seed: 5,
      teams: [[{ id: this.you }], [{ bot: 1 }]],
      captains: [this.you, null],
      host: this.you,
    };
    this.start();
    this.watched();
  }
  watched() {
    this.notes.send(
      {
        k: 'solo',
        match: this.match,
        s: { rows: { time: 1, level: 1 }, names: ['Lions', 'Eagles'] },
      },
      'solo',
    );
  }

  private start() {
    const { campus } = loadCampus(campusJson, { mode: 'site-plan' });
    const desc = { setTranslation: () => desc, setRotation: () => desc };
    const world = { createCollider: () => ({}), removeCollider: () => {} };
    const ctx = this.robot.context(venueOf(campus, [], { area: 'futsal' })!, {
      R: { ColliderDesc: { cuboid: () => desc } } as never,
      world: world as never,
      scene: new Group(),
      camera: new PerspectiveCamera(),
      random: rng(this.match!.seed),
    });
    const inIt = (id: string) =>
      this.match!.teams.some((t) => t.some((m) => 'id' in m && m.id === id));
    const now = () => this.match!;
    const shared: Omit<SharedContext, 'match'> = {
      ...ctx,
      you: this.you,
      isHost: () => now().host === this.you,
      present: () =>
        new Set([this.you, ...this.peers.keys()].filter((id) => inIt(id))),
      nameOf: (m) =>
        'id' in m ? (this.peers.get(m.id)?.name ?? 'Friend 2') : 'Computer',
      lookOf: (m) =>
        'id' in m ? (this.peers.get(m.id)?.look ?? DEFAULT_AVATAR) : undefined,
      send: (e) => {
        if (this.relays)
          this.notes.send(
            { k: 'play', m: now().id, from: this.you, e },
            `${(e as { k: string }).k}`,
          );
        else this.send({ t: 'play', match: now().id, e });
        return true;
      },
      onEvent: (fn) => {
        this.ears = fn;
        this.early.splice(0).forEach((e) => fn(...e));
      },
    };
    this.game = new SharedFutsal(
      Object.defineProperty(shared, 'match', { get: now }) as SharedContext,
    );
  }
  private tick() {
    const { game, robot, past } = this;
    const now = (performance.now() - this.since) / 1000;
    if (!game || !this.match) robot.now = now;
    else
      while (robot.now < now) {
        robot.frame(game);
        if (!/play|restart/.test(game.match.phase)) continue;
        past.push({
          // Several pictures at once after a pause: each has its own time.
          t: Date.now() - Math.max(0, now - robot.now) * 1000,
          behind: Math.max(0, now - robot.now) * 1000,
          men: game.men.map((m) => [m.who.at.x, m.who.at.z]),
          phase: game.match.phase,
          line: lineOf(game),
        });
      }
  }

  // The same words as a page.
  evaluate = (async (look: (arg: unknown) => unknown, arg: unknown) => {
    const all = globalThis as unknown as Record<string, unknown>;
    const { past, sent } = this;
    all.window = { __futsal: { game: () => this.game, past, sent } };
    all.requestAnimationFrame ??= (fn: () => void) => setTimeout(fn, 16);
    try {
      return await look(arg);
    } finally {
      delete all.window;
    }
  }) as Page['evaluate'];
  waitForTimeout = (ms: number) =>
    new Promise<void>((done) => setTimeout(done, ms));
  keyboard: Side['keyboard'] = {
    down: async (code) => void this.robot.input.down(code),
    up: async (code) => this.robot.input.up(code),
    // Esc: out of the match, and the game on this computer ends.
    press: async () => {
      this.send({ t: 'quit', match: this.match!.id });
      this.game?.dispose();
      this.game = this.ears = undefined;
    },
  };
  mouse: Side['mouse'] = {
    down: async () => void this.robot.input.down('Mouse0'),
    up: async () => this.robot.input.up('Mouse0'),
    click: async () => {
      this.robot.input.down('Mouse2');
      this.robot.input.up('Mouse2');
    },
  };
}
