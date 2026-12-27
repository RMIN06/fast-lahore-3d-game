import { useAppStore } from '../state/app-store';
import type { Overlay } from '../state/app-store';
import { gameClock } from '../state/clock-store';
import { skyMinutes } from '../state/pretend';
import {
  gameInput,
  physicsRef,
  useMiniGameStore,
} from '../state/minigame-store';
import { CLASSROOM_GAMES } from '../minigames/classroom/games';
import { drawnPeople } from '../state/acts-store';
import { npcFeet } from '../state/npc-store';
import { walkers } from '../state/steps-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { weatherLook } from '../state/weather-store';
import { busyness, daylight } from '../systems/audio';
import type { Surface } from '../systems/audio';
import type { BallKind, SoundId } from '../systems/audio-events';
import {
  AirWatch,
  BIRDS,
  birdCalls,
  crosses,
  due,
  echoOf,
  muffle,
  trafficRate,
} from '../systems/audio-scene';
import type { Bird, Muffle } from '../systems/audio-scene';
import { nearestFew, OTHERS_FROM, OTHERS_TO } from '../systems/footsteps';
import { cellStyleOf, ROOM_STYLES } from '../realism/rooms-style';
import type { Manifest } from '../realism/manifest';
import { WORLD_GAMES } from '../minigames/schema';
import { hasDoorLeaf } from '../systems/interior';
import type { RoomLayout } from '../systems/interior';
import { BirdTurns, NearCricket, SHARE } from './audio-birds';
import type { Group } from './audio-library';
import { loadedCampus } from './campus';
import { fileUrl } from './packed';
import { interiorLayouts } from './interiors';
import {
  buildPlaces,
  groundOf,
  lineDistance,
  watersOf,
  whereIs,
} from './audio-places';
import type {
  Court,
  Crowd,
  Hum,
  Places,
  Spot,
  Water,
  Where,
} from './audio-places';
import type {
  AudioEngine,
  Director,
  Loop,
  OneShot,
  SoundPath,
  Vec3,
} from './audio-engine';

// Decides what is heard on the campus: reads the game's stores and the places
// of src/world/audio-places.ts, and tells the engine which loops run where and
// which single sounds happen. Rules with numbers worth testing live in
// src/systems/audio-scene.ts. Nothing here changes the game.

/** Outdoor parts that have pools in their manifest. */
const WATER_PARTS = ['north', 'courtyard'];
const WATER_KINDS = ['fountain', 'jets'] as const;
const OTHERS_RANGE = [OTHERS_FROM, OTHERS_TO] as const;
/** Rooms where a class can be heard through the door. */
const TEACHING = new Set(['classroom', 'lab', 'seminar_hall', 'auditorium']);

/** Whose pages and keys are heard: acts of the pack `study`. */
const READS = /^study\.(read|page|finger|write)/,
  WRITES = /^study\.write/,
  TYPES = /^study\.type/;

const near = (a: Spot, x: number, y: number, z: number) =>
  Math.hypot(a.x - x, (a.y - y) * 2, a.z - z);
const any = <T>(list: readonly T[]): T | undefined =>
  list[Math.floor(Math.random() * list.length)];
const between = (a: number, b: number) => a + Math.random() * (b - a);

/** Buttons: what a click on this element should sound like. */
const KINDS: Record<string, SoundId | undefined> = {
  click: 'ui-click',
  toggle: 'ui-toggle',
  confirm: 'ui-confirm',
  back: 'ui-back',
  error: 'ui-error',
};
/** When several arrive together (a click that also opens the map) the most telling one plays. */
const RANK: Partial<Record<SoundId, number>> = {
  'ui-click': 1,
  'ui-toggle': 2,
  'ui-back': 3,
  'ui-confirm': 4,
  'ui-error': 5,
};

/** Sounds a game needs at once; every other game is a sport. */
const GAME_SOUNDS: Record<string, readonly Group[]> = {
  chess: ['board'],
  carrom: ['carrom', 'board', 'sports'],
  chairush: ['counter', 'cafe'],
  parkingpuzzle: ['moto'],
  bikerepair: ['moto'],
  streetcricket: ['sports', 'moto'],
  armwrestling: ['sports', 'classroom'],
};

export function createDirector(engine: AudioEngine): Director {
  const { campus } = loadedCampus;
  const layouts = interiorLayouts(campus);
  const places: Places = buildPlaces(campus, layouts);
  return new CampusDirector(engine, layouts, places);
}

class CampusDirector implements Director {
  private readonly loops: Record<
    | 'air'
    | 'leaves'
    | 'crickets'
    | 'rain'
    | 'roof'
    | 'room'
    | 'corridor'
    | 'hush'
    | 'fans'
    | 'ceiling',
    Loop
  >;
  private readonly road: Loop[];
  private readonly water: Record<'fountain' | 'jets', Loop[]>;
  private readonly talk: Loop[];
  private readonly fry: Loop;
  private readonly hum: Loop;
  private readonly chirp: Loop;
  private readonly cricket = new NearCricket();
  private readonly turns = new BirdTurns();
  /** Own steps already heard, for the water under them. */
  private stepped = 0;
  private readonly off: (() => void)[] = [];

  private asleep = false;
  private last = -1;
  private nextPlace = 0;
  private nextEvents = 0;
  private nextLoops = 0;
  private lastEvents = 0;
  private startedAt = -1;

  /** Where the player is (feet) and what is around. */
  private readonly feet = { x: 0, y: 0, z: 0 };
  private readonly here: Where = { level: 0 };
  private readonly there: Where = { level: 0 };
  private doorDistance = 99;
  private leafy = 0;
  private readonly walls: Muffle = { cutoff: 20000, gain: 1 };
  private readonly rates = Object.fromEntries(
    BIRDS.map((b) => [b, 0]),
  ) as Record<Bird, number>;
  private trees: Spot[] = [];
  private crowds: Crowd[] = [];
  private readonly pools: Record<Water['kind'], Water[]> = {
    fountain: [],
    jets: [],
  };
  private edges: Spot[] = [];
  private hums: Hum[] = [];
  private day = 0;
  private minutes = 0;
  private light = 1;
  private busy = 0;
  /** Slow wind, 0..1. */
  private gust = 0.4;
  private gustTo = 0.5;

  private readonly air = new AirWatch();
  /** The people whose steps are heard now: indexes into `walkers`. */
  private readonly close = [0, 0, 0];
  private readonly held = new Map<string, boolean>();
  private wanted: SoundId | undefined;
  private lastSlide = 0;
  private lastCue = -9;
  private lastFlash = weatherLook.flashAt;

  constructor(
    private readonly engine: AudioEngine,
    private readonly layouts: ReturnType<typeof interiorLayouts>,
    private readonly places: Places,
  ) {
    const bed = (name: string) => engine.loop(name);
    this.loops = {
      air: bed('air'),
      leaves: bed('leaves'),
      crickets: bed('crickets'),
      rain: bed('rain'),
      roof: bed('room-rain'),
      room: bed('room'),
      corridor: bed('corridor'),
      hush: bed('hush'),
      fans: bed('fans'),
      ceiling: bed('ceiling-fan'),
    };
    this.road = [engine.loop('traffic', 0), engine.loop('traffic', 1)];
    this.water = {
      fountain: [engine.loop('fountain')],
      jets: [engine.loop('jets'), engine.loop('jets')],
    };
    this.talk = [engine.loop('murmur', 0), engine.loop('murmur', 1)];
    this.fry = engine.loop('sizzle');
    this.hum = engine.loop('ac');
    this.chirp = engine.loop('cricket-near');
    this.listen();
    void this.loadWaters();
  }

  dispose() {
    for (const off of this.off) off();
  }

  sleep(asleep: boolean) {
    this.asleep = asleep;
    this.air.reset();
    this.engine.setDuck(1);
  }

  /** The pools of the outdoor models: the very files the picture loads. */
  private async loadWaters() {
    const manifests = await Promise.all(
      WATER_PARTS.map(async (part) => {
        try {
          const res = await fetch(fileUrl(`world/${part}.json`));
          if (!res.headers.get('content-type')?.includes('json')) return;
          return (await res.json()) as Manifest;
        } catch {
          return undefined; // no model, no water sound
        }
      }),
    );
    this.places.waters = watersOf(
      manifests.filter((m): m is Manifest => Boolean(m)),
    );
  }

  // ---- every frame ----

  tick(now: number) {
    if (this.asleep) return;
    if (this.startedAt < 0) this.startedAt = now;
    const dt = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (dt <= 0) {
      if (this.nextPlace === 0) this.look(now);
      return;
    }
    const player = physicsRef.current?.player;
    if (player) {
      const p = player.feet();
      this.feet.x = p[0];
      this.feet.y = p[1];
      this.feet.z = p[2];
      const move = useTaskStore.getState().seated
        ? undefined
        : this.air.update(p[1], dt, gameInput.isHeld('jump'));
      if (move === 'jump')
        this.engine.play('jump', {
          bus: 'steps',
          gain: between(0.4, 0.6),
          vital: true,
        });
      else if (move === 'land') this.landed(this.air.drop);
    } else {
      const p = usePlayerStore.getState().position;
      this.feet.x = p[0];
      this.feet.y = p[1];
      this.feet.z = p[2];
    }
    this.steps();
    this.splashes();
    if (now >= this.nextPlace) this.look(now);
    if (now >= this.nextLoops) {
      this.nextLoops = now + 0.1;
      this.blend();
    }
    if (now >= this.nextEvents) {
      const since = Math.min(0.5, now - this.lastEvents);
      this.nextEvents = now + 0.1;
      this.lastEvents = now;
      this.happen(since);
    }
  }

  private landed(drop: number) {
    this.engine.landing(
      (this.engine.stats.lastSurface as Surface) || 'paving',
      Math.min(1, drop / 1.4),
    );
  }

  // ---- four times a second: where are we? ----

  private look(now: number) {
    this.nextPlace = now + 0.25;
    const { x, y, z } = this.feet;
    this.day = gameClock.day;
    this.minutes = skyMinutes();
    this.light = daylight(this.minutes);
    this.busy = busyness(this.day, this.minutes);
    birdCalls(this.minutes, this.rates);
    // In the rain birds sit still.
    for (const bird of BIRDS)
      this.rates[bird] *= SHARE[bird] * (1 - 0.85 * weatherLook.rain);

    const here = whereIs(this.places, this.layouts, x, y + 0.2, z, this.here);
    const inside = Boolean(here.layout);
    this.doorDistance = 99;
    if (here.layout)
      for (const d of here.layout.doors)
        this.doorDistance = Math.min(
          this.doorDistance,
          Math.hypot(d.position[0] - x, d.position[1] - z),
        );
    this.engine.indoors = inside;
    muffle(inside, this.doorDistance, here.level, this.walls);
    // Rooms have a wall more between them and the entrance.
    if (here.room) {
      this.walls.cutoff = Math.max(420, this.walls.cutoff * 0.6);
      this.walls.gain *= 0.75;
    }
    this.engine.setWalls(this.walls.cutoff, this.walls.gain);
    this.engine.setSpace(
      echoOf({ indoors: inside, roomKind: here.room?.kind, part: here.part }),
    );

    let count = 0;
    this.trees = this.places.trees.filter((t) => {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < 16) count += 1 - d / 16;
      return d < 60;
    });
    this.leafy += (Math.min(1, count / 4) - this.leafy) * 0.4;
    const far = (s: Spot, d: number) =>
      Math.abs(s.x - x) < d && Math.abs(s.z - z) < d;
    this.crowds = this.places.crowds
      .filter((c) => far(c, 75))
      .sort((a, b) => near(a, x, y, z) - near(b, x, y, z));
    this.hums = this.places.hums.filter(
      (h) => far(h, 14) && (!h.spaceId || h.spaceId === here.room?.spaceId),
    );
    this.edges = this.places.edges
      .filter((e) => {
        const d = Math.hypot(e.x - x, e.z - z);
        return d < 26;
      })
      .sort((a, b) => near(a, x, y, z) - near(b, x, y, z));
    for (const kind of WATER_KINDS)
      this.pools[kind] = this.places.waters
        .filter((w) => w.kind === kind && far(w, 70))
        .sort((a, b) => near(a, x, y, z) - near(b, x, y, z));
    this.order(now, inside);
  }

  /** Ask for the sounds this neighbourhood needs, the nearest needs first. */
  private order(now: number, inside: boolean) {
    const bank = this.engine.bank;
    if (!bank) return;
    const game = useMiniGameStore.getState();
    const id = game.active?.id ?? (game.request as { id?: string })?.id;
    if (id)
      for (const group of GAME_SOUNDS[id] ??
        (CLASSROOM_GAMES.includes(id)
          ? (['classroom'] as const)
          : WORLD_GAMES.has(id)
            ? (['world'] as const)
            : (['sports'] as const)))
        bank.want(group, true);
    if (inside) bank.want('indoor');
    if (
      this.crowds.some(
        (c) => near(c, this.feet.x, this.feet.y, this.feet.z) < 60,
      )
    )
      bank.want('cafe');
    if (this.light > 0) bank.want('birds');
    if (this.light < 0.6) bank.want('night');
    if (weatherLook.rain > 0) bank.want('rain');
    bank.want('street');
    const { x, z } = this.feet;
    if (this.places.waters.some((w) => Math.hypot(w.x - x, w.z - z) < 90))
      bank.want('water');
    if (this.places.courts.some((c) => Math.hypot(c.x - x, c.z - z) < 110))
      bank.want('sports');
    // The rest follows quietly, so that nothing is late the first time.
    if (now - this.startedAt > 25) {
      bank.want('indoor');
      bank.want('board');
      bank.want('sports');
    }
  }

  // ---- ten times a second: loops ----

  private blend() {
    const { x, y, z } = this.feet;
    const { here, loops } = this;
    const inside = Boolean(here.layout);
    const night = 1 - this.light;

    // Wind comes and goes over tens of seconds, never on a fixed beat.
    this.gust += (this.gustTo - this.gust) * 0.02;
    if (Math.random() < 0.012) this.gustTo = Math.pow(Math.random(), 1.4);
    const { rain, wind } = weatherLook;
    const blow = Math.min(1.8, 0.55 + Math.hypot(...wind) / 7);
    loops.air.bed((0.75 + 0.5 * this.gust) * blow);
    loops.leaves.bed(
      (0.25 + 0.75 * this.leafy) * (0.22 + 0.95 * this.gust) * blow,
    );
    const wet = Math.pow(rain, 0.6);
    loops.rain.bed(here.level < 0 ? 0 : wet);
    // Only the top floor hears the roof itself.
    loops.roof.bed(inside && here.level >= 0 ? 0.6 * wet : 0);

    // The street is a line: the two nearest stretches of it, left and right.
    const { from, to } = this.places.road;
    const s = lineDistance([x, z], from, to);
    const traffic = trafficRate(this.day, this.minutes);
    const flow = Math.min(1.25, 0.3 + traffic / 4.5);
    this.road.forEach((loop, i) => {
      const k = Math.max(0, Math.min(1, (s.along + (i ? 34 : -34)) / s.length));
      loop.point(
        from[0] + (to[0] - from[0]) * k,
        1,
        from[1] + (to[1] - from[1]) * k,
        flow,
        16,
        420,
        { line: true },
      );
    });

    // Water: the nearest tall fountain and the two nearest rows of jets.
    for (const kind of WATER_KINDS) {
      this.water[kind].forEach((loop, i) => {
        const w = this.pools[kind][i];
        if (w) loop.point(w.x, w.y, w.z, w.level, 3.2, 60);
        else loop.point(0, 0, 0, 0, 1, 1);
      });
    }

    // People talking: the two halves of the nearest crowd.
    const crowd = this.talkers();
    const people = crowd ? this.crowdLevel(crowd) : 0;
    const within = crowd?.spaceId
      ? crowd.spaceId === here.room?.spaceId
      : Boolean(crowd && !inside && near(crowd, x, y, z) < 6);
    this.talk.forEach((loop, i) => {
      if (!crowd || !people) return loop.point(0, 0, 0, 0, 1, 1);
      const a = crowd.tables[i === 0 ? 0 : crowd.tables.length - 1] ?? crowd;
      loop.point(
        (crowd.x + a.x) / 2,
        crowd.y,
        (crowd.z + a.z) / 2,
        // In the middle of it the talk is all around, not at one table, and
        // a room with hard walls gives all of it back.
        people * (within && inside ? 1.35 : 0.85),
        within ? 11 : 4.5,
        70,
        { around: within ? (i ? 0.7 : -0.7) : 0 },
      );
    });
    const pan = crowd?.kind === 'cafe' ? crowd.counters[0] : undefined;
    if (pan && people)
      this.fry.point(pan.x, pan.y, pan.z, 0.35 + 0.75 * people, 2.2, 34);
    else this.fry.point(0, 0, 0, 0, 1, 1);

    // Night insects.
    loops.crickets.bed((inside ? 0.75 : 1) * night * (1 - 0.8 * wet));
    const chirps =
      night > 0.05 &&
      wet < 0.3 &&
      this.cricket.update(this.feet, this.edges, this.last);
    const e = this.cricket.place;
    if (e && chirps) this.chirp.point(e.x, e.y, e.z, night * 0.9, 3.5, 40);
    else this.chirp.point(0, 0, 0, 0, 1, 1);

    // Rooms.
    const kind = here.room?.kind;
    const lab = kind === 'lab';
    const work = 0.25 + 0.75 * this.busy;
    loops.room.bed(inside && here.room && kind !== 'library' ? 1 : 0);
    loops.corridor.bed(inside && !here.room ? 1 : kind === 'parking' ? 1.3 : 0);
    loops.hush.bed(kind === 'library' ? 1.2 : 0);
    loops.fans.bed(lab ? 0.55 + 0.45 * work : 0);
    loops.ceiling.bed(
      kind === 'classroom' || kind === 'common_room' ? 0.5 + 0.4 * work : 0,
    );
    let best: Hum | undefined;
    let d = 14;
    for (const h of this.hums) {
      const e = near(h, x, y, z) - (this.humming === h ? 1.5 : 0);
      if (e < d) {
        d = e;
        best = h;
      }
    }
    this.humming = best;
    if (best) this.hum.point(best.x, best.y, best.z, best.level, 1.8, 13);
    else this.hum.point(0, 0, 0, 0, 1, 1);
  }
  private humming: Hum | undefined;
  /** People within 12 m. */
  private company = 0;

  /**
   * Who is heard talking: the nearest cafe or sitting area; in a corridor the
   * classes behind the doors, and in a class the people who are really there.
   */
  private talkers(): Crowd | undefined {
    const { here, feet } = this;
    const nearest = this.crowds[0];
    if (!here.layout || nearest?.spaceId === here.room?.spaceId) return nearest;
    if (nearest && near(nearest, feet.x, feet.y, feet.z) < 24) return nearest;
    if (here.room) {
      if (this.company < 3 || here.room.kind === 'library') return undefined;
      return this.behind(here.room);
    }
    const floor = here.layout.floors.find((f) => f.floorId === here.floorId);
    let best: RoomLayout | undefined,
      d = 30;
    for (const r of floor?.rooms ?? []) {
      if (!TEACHING.has(r.kind)) continue;
      const e = Math.hypot(r.anchor[0] - feet.x, r.anchor[2] - feet.z);
      if (e < d) {
        d = e;
        best = r;
      }
    }
    return best && this.behind(best);
  }
  private readonly classes = new Map<string, Crowd>();
  private behind(r: RoomLayout): Crowd {
    let c = this.classes.get(r.spaceId);
    if (!c) {
      const [x, y, z] = r.anchor;
      const spot = { x, y: y + 1.2, z };
      c = {
        ...spot,
        id: r.spaceId,
        spaceId: r.spaceId,
        kind: 'class',
        tables: [spot],
        counters: [],
      };
      this.classes.set(r.spaceId, c);
    }
    return c;
  }

  /** 0..1: how full a place is now. Meal times fill the cafes. */
  private crowdLevel(c: Crowd): number {
    if (c.kind === 'class')
      return c.spaceId === this.here.room?.spaceId
        ? Math.min(0.3, this.company * 0.03)
        : 0.55 * this.busy;
    const h = this.minutes / 60;
    const meal = Math.max(
      0,
      1 - Math.abs(h - 13) / 1.4,
      0.6 * (1 - Math.abs(h - 10.6) / 0.8),
      0.7 * (1 - Math.abs(h - 16.8) / 1.6),
    );
    const open = h > 7.5 && h < 21.5 ? 1 : 0;
    if (c.kind === 'cafe') {
      const base = 0.12 + 0.5 * this.busy + 0.4 * meal;
      return open * Math.min(1, base) * (this.day === 6 ? 0.35 : 1);
    }
    return this.busy > 0.1 ? 0.14 + 0.36 * this.busy : 0;
  }

  // ---- ten times a second: things that happen ----

  private happen(dt: number) {
    const { here } = this;
    const inside = Boolean(here.layout);
    const cellar = here.level < 0;
    if (!cellar) this.birds(dt, inside);
    if (!cellar) this.street(dt);
    this.storm();
    const crowd = this.crowds[0];
    if (crowd?.kind === 'cafe') this.crockery(crowd, dt);
    if (inside) this.indoors(dt);
    else this.games(dt);
    this.count();
    this.doors();
  }

  /** Every flash of lightning is followed by its thunder, later when it is far. */
  private storm() {
    const { flashAt, flashFar } = weatherLook;
    if (flashAt === this.lastFlash) return;
    this.lastFlash = flashAt;
    const angle = Math.random() * Math.PI * 2;
    this.engine.play('thunder', {
      bus: 'ambience',
      at: [
        this.feet.x + Math.cos(angle) * flashFar,
        300,
        this.feet.z + Math.sin(angle) * flashFar,
      ],
      gain: between(0.8, 1.15),
      rate: between(0.88, 1.08),
      delay: flashFar / 340,
    });
  }

  private birds(dt: number, inside: boolean) {
    // Fewer indoors: what comes through a window.
    const share = inside ? 0.45 : 1;
    for (const bird of BIRDS) {
      if (!due(this.rates[bird] * share, dt, Math.random())) continue;
      const high = bird === 'kite';
      const far = high || bird === 'crow' || bird === 'parakeet';
      const spot = far ? undefined : this.perch(7, 48);
      const angle = Math.random() * Math.PI * 2;
      // A crow is only pleasant from far away.
      const r = high
        ? between(25, 90)
        : bird === 'crow'
          ? between(55, 110)
          : between(24, 85);
      const at: Vec3 = spot
        ? [spot.x, spot.y, spot.z]
        : [
            this.feet.x + Math.cos(angle) * r,
            high ? between(35, 60) : between(8, 16),
            this.feet.z + Math.sin(angle) * r,
          ];
      if (!spot && !far) continue; // no tree near enough to sit in
      const name = this.turns.next(bird, this.last);
      if (!name) continue;
      const flies =
        bird === 'parakeet' || (bird === 'crow' && Math.random() < 0.3);
      const speed = flies ? between(5, 9) : 0;
      this.engine.play(name, {
        bus: 'ambience',
        at,
        gain: between(0.55, 1.15),
        rate: between(0.94, 1.07),
        ...(flies
          ? {
              move: [
                Math.sin(angle) * speed,
                -Math.cos(angle) * speed,
              ] as const,
            }
          : {}),
      });
      // A neighbour answers.
      const answer =
        !high && Math.random() < 0.4 && this.turns.next(bird, this.last);
      if (answer)
        this.engine.play(answer, {
          bus: 'ambience',
          at: [at[0] + between(-9, 9), at[1], at[2] + between(-9, 9)],
          gain: between(0.4, 0.9),
          rate: between(0.92, 1.09),
          delay: between(0.35, 1.6),
        });
    }
    // Walking close to a tree by day sometimes startles one off.
    if (
      !inside &&
      this.light > 0.4 &&
      due(1.1 * this.leafy, dt, Math.random())
    ) {
      const t = this.perch(2, 9);
      if (t)
        this.engine.play('flutter', {
          bus: 'ambience',
          at: [t.x, t.y * 0.6, t.z],
          gain: between(0.6, 1.1),
        });
    }
  }

  private perch(from: number, to: number): Spot | undefined {
    for (let i = 0; i < 8; i += 1) {
      const t = any(this.trees);
      if (!t) return undefined;
      const d = Math.hypot(t.x - this.feet.x, t.z - this.feet.z);
      if (d > from && d < to) return t;
    }
    return undefined;
  }

  private street(dt: number) {
    const rate = trafficRate(this.day, this.minutes);
    const { from, to, lanes } = this.places.road;
    const s = lineDistance([this.feet.x, this.feet.z], from, to);
    // Single vehicles stand out of the hum only near the wall.
    if (s.distance < 140 && due(rate, dt, Math.random())) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      const speed = dir * between(8, 14);
      const length = 5.5;
      const middle = s.along + between(-12, 12);
      const u = [
        (to[0] - from[0]) / s.length,
        (to[1] - from[1]) / s.length,
      ] as const;
      const start = middle - (speed * length) / 2;
      const side = dir * lanes;
      const kind = Math.random();
      this.engine.play(kind < 0.4 ? 'bike' : kind < 0.8 ? 'car' : 'rickshaw', {
        bus: 'ambience',
        at: [
          from[0] + u[0] * start - u[1] * side,
          0.8,
          from[1] + u[1] * start + u[0] * side,
        ],
        move: [u[0] * speed, u[1] * speed],
        gain: between(0.6, 1.1),
        rate: between(0.93, 1.08),
      });
    }
    if (due(rate * 0.32, dt, Math.random())) {
      const k = Math.max(
        0,
        Math.min(1, (s.along + between(-90, 90)) / s.length),
      );
      this.engine.play('horn', {
        bus: 'ambience',
        at: [
          from[0] + (to[0] - from[0]) * k,
          1,
          from[1] + (to[1] - from[1]) * k,
        ],
        gain: between(0.35, 0.9),
      });
    }
  }

  private crockery(c: Crowd, dt: number) {
    const people = this.crowdLevel(c);
    if (!people) return;
    const play = (name: string, perMinute: number, list: readonly Spot[]) => {
      if (!due(perMinute * people, dt, Math.random())) return;
      const t = any(list);
      if (t)
        this.engine.play(name, {
          bus: 'ambience',
          at: [t.x + between(-0.6, 0.6), t.y, t.z + between(-0.6, 0.6)],
          gain: between(0.45, 1.05),
          rate: between(0.93, 1.08),
        });
    };
    play('cup', 13, c.tables);
    play('spoon', 10, c.tables);
    play('chair', 4.5, c.tables);
    play('plates', 7, c.counters);
    play('tray', 3.5, c.counters);
  }

  private indoors(dt: number) {
    const { room, layout } = this.here;
    const around = (r1: number, r2: number, y: number): Vec3 => {
      const a = Math.random() * Math.PI * 2,
        r = between(r1, r2);
      return [
        this.feet.x + Math.cos(a) * r,
        this.feet.y + y,
        this.feet.z + Math.sin(a) * r,
      ];
    };
    const play = (
      name: string,
      perMinute: number,
      gain: number,
      at: () => Vec3,
      cutoff = 20000,
    ) => {
      if (due(perMinute, dt, Math.random()))
        this.engine.play(name, {
          bus: 'ambience',
          at: at(),
          gain: gain * between(0.6, 1.1),
          rate: between(0.94, 1.07),
          cutoff,
        });
    };
    const work = this.busy;
    /** Where somebody near really does this; a place nearby if nobody is seen at it. */
    const from = (acts: RegExp, r1: number, r2: number) => (): Vec3 => {
      const who = any(
        drawnPeople
          .list()
          .filter((p) => p.distance < r2 && p.act && acts.test(p.act)),
      );
      return who
        ? [who.position[0], who.position[1] + 0.8, who.position[2]]
        : around(r1, r2, 0.8);
    };
    if (room?.kind === 'library') {
      const seat = from(READS, 3, 11);
      play('page', 1 + 5 * work, 1, seat);
      play('book', 0.4 + 1.1 * work, 0.8, seat);
      play('keys', 1.6 * work, 0.7, seat);
      play('creak', 0.4 + 0.8 * work, 0.8, seat);
      play('chair', 0.5 * work, 0.45, seat);
    } else if (room?.kind === 'lab') {
      play('keys', 2 + 12 * work, 1, from(TYPES, 2, 7));
      play('creak', 1.5 * work, 0.9, () => around(2, 7, 0.5));
    } else if (
      room &&
      ['classroom', 'seminar_hall', 'office'].includes(room.kind)
    ) {
      play('page', 2.5 * work, 0.8, from(WRITES, 2, 6));
      play('creak', 1.6 * work, 0.9, () => around(2, 6, 0.5));
      if (room.kind === 'office')
        play('keys', 5 * work, 0.8, () => around(2, 5, 0.8));
    } else if (!room && layout) {
      // Doors somewhere down the building.
      const floor = layout.floors.find((f) => f.floorId === this.here.floorId);
      const rooms = floor?.rooms.filter(hasDoorLeaf) ?? [];
      const away = (): Vec3 => {
        const r = any(rooms);
        if (!r) return around(12, 25, 1);
        return [r.anchor[0], r.anchor[1] + 1, r.anchor[2]];
      };
      play(
        Math.random() < 0.5 ? 'door-close' : 'door-open',
        2.2 * work,
        0.45,
        away,
        1800,
      );
      play('chair', 2.4 * work, 0.4, away, 1500);
    }
  }

  /**
   * Games heard from afar when the campus is busy: only from courts the player
   * is not close to (nobody is drawn playing there) and never over a real one.
   */
  private games(dt: number) {
    if (this.light < 0.5 || this.busy < 0.15) return;
    if (useMiniGameStore.getState().active) return;
    for (const c of this.places.courts) {
      const d = Math.hypot(c.x - this.feet.x, c.z - this.feet.z);
      if (d < c.half + 14 || d > 150) continue;
      if (due(9 * this.busy, dt, Math.random())) this.rally(c);
    }
  }

  private rally(c: Court) {
    const spot = (k: number): Vec3 => [
      c.x + c.u[0] * c.half * k * between(0.2, 0.7),
      c.y,
      c.z + c.u[1] * c.half * k * between(0.2, 0.7),
    ];
    const side = Math.random() < 0.5 ? -1 : 1;
    const play = (name: string, at: Vec3, gain: number, delay = 0) =>
      this.engine.play(name, {
        bus: 'ambience',
        at,
        gain: gain * between(0.6, 1),
        rate: between(0.95, 1.05),
        delay,
      });
    const ball = (kind: BallKind, floor: string) => `bounce-${kind}-${floor}`;
    switch (c.sport) {
      case 'basketball': {
        // A dribble, sometimes a shot at the end of it.
        const at = spot(side);
        const beat = between(0.4, 0.55);
        const n = 2 + Math.floor(Math.random() * 5);
        for (let i = 0; i < n; i += 1)
          play(
            ball('basketball', 'concrete'),
            at,
            0.7,
            i * beat * between(0.97, 1.03),
          );
        if (Math.random() < 0.3)
          play(
            any(['basket-rim', 'basket-board', 'basket-net'])!,
            spot(side),
            0.6,
            n * beat + 0.7,
          );
        break;
      }
      case 'futsal':
        play('ball-kick', spot(side), 0.55);
        if (Math.random() < 0.5)
          play('ball-kick', spot(-side), 0.5, between(0.7, 1.3));
        if (Math.random() < 0.05) play('whistle', spot(0.3), 0.5, 1.6);
        break;
      case 'cricket':
        play('cricket-bat', spot(side), 0.6);
        if (Math.random() < 0.12) play('applause', spot(-side), 0.4, 1.2);
        break;
      case 'badminton': {
        const n = 2 + Math.floor(Math.random() * 5);
        let t = 0;
        for (let i = 0; i < n; i += 1) {
          play('racket-hit', spot(i % 2 ? 1 : -1), 0.6, t);
          t += between(0.75, 1.25);
        }
        break;
      }
    }
  }

  /** People close by, for how full a room sounds. */
  private count() {
    const { x, y, z } = this.feet;
    this.company = 0;
    for (const [nx, ny, nz] of npcFeet)
      if (Math.abs(ny - y) <= 2 && Math.hypot(nx - x, nz - z) <= 12)
        this.company += 1;
  }

  /** Every frame: footsteps of the nearest few people who walk past. */
  private steps() {
    const { close } = this;
    const n = nearestFew(walkers.length, this.away, close);
    for (let i = 0; i < n; i += 1) {
      const w = walkers[close[i]!]!;
      if (!w.fell) continue;
      const [x, y, z] = w.at;
      this.engine.otherStep(this.under(x, y, z), w.gait, w.at, OTHERS_RANGE);
    }
  }
  /** On wet paving a little water moves under every own step. */
  private splashes() {
    const { footsteps, lastSurface } = this.engine.stats;
    if (footsteps === this.stepped) return;
    this.stepped = footsteps;
    const { wet } = weatherLook;
    if (wet < 0.25 || this.here.layout) return;
    if (this.surface(lastSurface as Surface) === 'grass') return;
    this.engine.play('step-wet', {
      bus: 'steps',
      gain: Math.min(1, 0.4 + 0.7 * wet) * between(0.75, 1.1),
      rate: between(0.92, 1.1),
    });
  }
  private readonly away = (i: number) => {
    const [x, y, z] = walkers[i]!.at;
    if (Math.abs(y - this.feet.y) > 2) return Infinity;
    return Math.hypot(x - this.feet.x, z - this.feet.z);
  };

  /** Doors that open for others and swing shut behind them. */
  private doors() {
    const { doors } = useTaskStore.getState();
    for (const [id, d] of doors.doors) {
      if (!d.closed) {
        if (this.held.size) this.held.delete(id);
        continue;
      }
      const open = d.held > 0;
      const was = this.held.get(id);
      this.held.set(id, open);
      if (was === undefined || was === open) continue;
      const p = doors.positions.get(id);
      if (p) this.door(p, open);
    }
  }
  private door(at: readonly number[], opens: boolean) {
    this.engine.play(opens ? 'door-open' : 'door-close', {
      at: [at[0]!, at[1]! + 1, at[2]!],
      gain: between(0.85, 1.1),
      rate: between(0.96, 1.04),
      vital: true,
    });
  }

  // ---- questions from the engine ----

  /** The surface the picture shows, where the data knows better than the area. */
  surface(told: Surface): Surface {
    if (told === 'stairs') return told;
    const { x, y, z } = this.feet;
    return this.under(x, y, z, told);
  }

  private under(
    x: number,
    y: number,
    z: number,
    told: Surface = 'paving',
  ): Surface {
    const w = whereIs(this.places, this.layouts, x, y + 0.2, z, this.there);
    if (w.layout) {
      if (w.part === 'stairs') return 'stairs';
      const kind = w.room?.kind ?? (w.part === 'hall' ? 'hall' : 'corridor');
      const type =
        ROOM_STYLES.floors[cellStyleOf(w.layout.buildingId, kind).floor]?.type;
      return type === 'carpet'
        ? 'carpet'
        : type === 'concrete'
          ? 'asphalt'
          : 'tile';
    }
    const ground = groundOf(this.places, x, z);
    if (ground === 'terrace') return 'paving';
    if (ground === 'lawn') return 'grass';
    // A traced lawn also covers the paths drawn between its beds.
    return told === 'grass' && !this.onTurf(x, z) ? 'paving' : told;
  }
  private onTurf(x: number, z: number) {
    return this.places.courts.some(
      (c) =>
        (c.sport === 'futsal' || c.sport === 'cricket') &&
        Math.hypot(c.x - x, c.z - z) < c.half,
    );
  }

  /** What stands between the ear and a source. */
  path(x: number, y: number, z: number, out: SoundPath) {
    const { here } = this;
    const w = whereIs(this.places, this.layouts, x, y, z, this.there);
    out.outside = !w.layout;
    out.gain = 1;
    out.cutoff = 20000;
    if (w.layout && here.layout === w.layout) {
      if (w.floorId !== here.floorId) {
        const open =
          w.part === 'atrium' ||
          here.part === 'atrium' ||
          here.part === 'stairs';
        out.gain = open ? 0.6 : 0.16;
        out.cutoff = open ? 4500 : 420;
      } else if (w.room !== here.room) {
        // Through a doorway. Most doors stand open; two walls are worse.
        const both = Boolean(w.room && here.room);
        out.gain = both ? 0.22 : 0.5;
        out.cutoff = both ? 650 : 2200;
      }
      return;
    }
    if (w.layout) {
      // Something inside a building we are not in: out through its doors.
      let d = 40;
      for (const door of w.layout.doors)
        d = Math.min(d, Math.hypot(door.position[0] - x, door.position[1] - z));
      const open = w.level === 0 ? Math.exp(-d / 14) : 0;
      out.gain = (here.layout ? 0.06 : 0.22) + 0.3 * open;
      out.cutoff = 500 + 2200 * open;
      return;
    }
    if (here.layout) return; // outside from inside: setWalls does it
    const e = this.engine.ear;
    for (const b of this.places.buildings) {
      // Over the roofs there is a clear line.
      if (Math.max(y, e.y) > b.top) continue;
      if (!crosses(e.x, e.z, x, z, b.polygon)) continue;
      out.gain *= 0.55;
      out.cutoff = Math.min(out.cutoff, 1300);
    }
  }

  oneShot(kind: OneShot, at?: Vec3): boolean {
    switch (kind) {
      case 'click':
        this.ask('ui-click');
        return true;
      case 'door': {
        if (!at) return false;
        // The player just used it: its new state says which sound.
        const { doors } = useTaskStore.getState();
        let best: string | undefined,
          d = 2;
        for (const [id, p] of doors.positions) {
          const e = Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]);
          if (e < d) {
            d = e;
            best = id;
          }
        }
        const state = best === undefined ? undefined : doors.doors.get(best);
        if (state && best) this.held.set(best, false);
        this.door(at, !state?.closed);
        return true;
      }
      case 'bell': {
        this.lastCue = this.last;
        this.bell();
        return true;
      }
      default:
        return false;
    }
  }

  /** The notice of this moment is only seen, not heard. */
  silentNotice() {
    this.lastCue = this.last;
  }

  /** The class bell hangs in every block's hall: the nearest ones ring. */
  private bell() {
    const { x, z } = this.feet;
    const bells = this.layouts
      .map((l) => {
        const floor =
          l === this.here.layout
            ? l.floors.find((f) => f.floorId === this.here.floorId)
            : l.floors.find((f) => f.level === 0);
        const door = l.doors[0]!.position;
        const inside = l === this.here.layout;
        return {
          at: [door[0], (floor?.base ?? l.ground) + 2.6, door[1]] as Vec3,
          d: inside ? -1 : Math.hypot(door[0] - x, door[1] - z),
        };
      })
      .sort((a, b) => a.d - b.d);
    // Clocks are never quite together.
    bells.slice(0, 2).forEach((b, i) =>
      this.engine.play('bell', {
        at: b.at,
        gain: i ? 0.7 : 1,
        rate: i ? 0.985 : 1,
        delay: i * 0.22 + 0.01,
        vital: true,
      }),
    );
  }

  // ---- menus, phone, conversations ----

  private listen() {
    let app = useAppStore.getState();
    this.off.push(
      useAppStore.subscribe((s) => {
        const from = app.overlay,
          to = s.overlay;
        const playing = s.screen === 'game' && app.screen === 'game';
        app = s;
        if (from === to || !playing) return;
        this.engine.setDuck(to === 'pause' || to === 'controls' ? 0.45 : 1);
        this.ask(overlaySound(from, to));
      }),
    );
    let task = useTaskStore.getState();
    this.off.push(
      useTaskStore.subscribe((s) => {
        const was = task;
        task = s;
        if (s.engine !== was.engine) return this.held.clear(); // a new game
        if (s.dialogue && !was.dialogue) this.ask('talk-open');
        else if (!s.dialogue && was.dialogue) this.ask('talk-close');
        else if (s.dialogue && s.dialogue.step !== was.dialogue?.step)
          this.ask('talk-next');
        if (s.seated !== was.seated)
          this.engine.play(s.seated ? 'sit' : 'stand', { vital: true });
        if (
          s.notice &&
          s.notice.id !== was.notice?.id &&
          this.last - this.lastCue > 0.5
        )
          this.engine.play('notice', { bus: 'ui', delay: 0.06, vital: true });
      }),
    );

    const click = (e: Event) => {
      const el = e.target instanceof Element ? e.target : undefined;
      const hit = el?.closest(
        '[data-sound], button, [role="button"], [role="tab"], summary, a[href], input[type="checkbox"], input[type="radio"], select',
      );
      if (hit) this.ask(clickSound(hit));
    };
    const change = (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLSelectElement) return this.ask('ui-toggle');
      if (!(el instanceof HTMLInputElement) || el.type !== 'range') return;
      const t = performance.now();
      if (t - this.lastSlide < 80) return;
      this.lastSlide = t;
      this.ask('ui-toggle');
    };
    document.addEventListener('click', click, true);
    document.addEventListener('input', change, true);
    this.off.push(() => {
      document.removeEventListener('click', click, true);
      document.removeEventListener('input', change, true);
    });
  }

  /** Interface sounds of the same moment become one: the most telling. */
  private ask(id: SoundId | undefined) {
    if (!id) return;
    const first = this.wanted === undefined;
    if (first || (RANK[id] ?? 9) > (RANK[this.wanted!] ?? 9)) this.wanted = id;
    if (!first) return;
    setTimeout(() => {
      const play = this.wanted;
      this.wanted = undefined;
      if (play) this.engine.play(play, { bus: 'ui', vital: true });
    }, 0);
  }
}

export function overlaySound(from: Overlay, to: Overlay): SoundId | undefined {
  if (from === 'dialogue' || to === 'dialogue') return undefined; // talk-*
  if (to === 'phone') return 'phone-open';
  if (to === 'map') return 'map-open';
  if (from === 'phone') return 'phone-close';
  if (from === 'map') return 'map-close';
  return to ? 'ui-click' : 'ui-back';
}

/** `data-sound` decides; without it the kind of control does. */
export function clickSound(el: Element): SoundId | undefined {
  const said = el.closest<HTMLElement>('[data-sound]')?.dataset.sound;
  if (said !== undefined) return KINDS[said];
  if (el instanceof HTMLSelectElement) return undefined; // its change sounds
  if (el instanceof HTMLInputElement) return 'ui-toggle';
  if (
    el.getAttribute('role') === 'tab' ||
    el.hasAttribute('aria-pressed') ||
    el.hasAttribute('aria-checked')
  )
    return 'ui-toggle';
  const label = `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''}`;
  if (/^\s*(close|back|cancel|leave|resume)\b/i.test(label)) return 'ui-back';
  return el.classList.contains('primary') ? 'ui-confirm' : 'ui-click';
}
