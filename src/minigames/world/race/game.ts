import groundJson from '../../../../data/details/ground.json';
import { playSound } from '../../../systems/audio-events';
import { readKept, writeKept } from '../../../systems/keep';
import { walkMap } from '../../../state/npc-store';
import { useWorldStore } from '../../../state/world-store';
import { loadedCampus } from '../../../world/campus';
import { groundTypeAt, PLANTED, SOFT } from '../../../world/ground-map';
import type { GroundMap } from '../../../world/ground-map';
import type { MiniGameContext, MiniGameHud, Vec3 } from '../../types';
import { clockText, stars } from '../best';
import { placeAt, worldGames } from '../data';
import { Countdown, WorldGame } from '../flow';
import { Beacon, GroundMarks } from '../marks';
import { ground, pointAlong, progressOn, walkVia, wayLength } from '../routes';
import { Ghost } from './ghost';
import {
  BED_FREE,
  BED_S,
  deltaText,
  GATE_REACH,
  gatesOf,
  LAWN_FREE,
  LAWN_RATE,
  LONGEST_S,
  paceRun,
  Recorder,
  runnerAt,
  runSchema,
  sameWay,
  starsOf,
  threeStars,
} from './rules';
import type { Run } from './rules';

const GROUND = groundJson as GroundMap;

/** So many seconds less for a ring that a friend passes before the jogger. */
const PULL = 1;

export function start(ctx: MiniGameContext, mode: string) {
  const { campus } = loadedCampus;
  const query = walkMap.query!;
  const route =
    worldGames.race.find((r) => r.id === mode) ?? worldGames.race[0]!;
  const way = walkVia(
    query,
    route.stops.map((s) => ground(query, placeAt(campus, s))!),
  )!;
  return new GhostRace(ctx, route, way);
}

class GhostRace extends WorldGame {
  private readonly gates: { at: Vec3; yaw: number }[];
  private readonly metres: number;
  private readonly rival: Run;
  private readonly own: boolean;
  private readonly ghost: Ghost;
  private readonly beacon: Beacon;
  private readonly line: GroundMarks;
  private readonly count = new Countdown((s) => this.say(s, 'plain', 0.9));
  private readonly recorder = new Recorder();
  private readonly splits: number[] = [];
  /** Rings where you were before the jogger: that helps your friends. */
  private readonly facts: number[] = [];
  private readonly runner = { at: [0, 0, 0] as Vec3, speed: 0, yaw: 0 };
  /** The clock of the race: lawn and flower beds make it run faster. */
  private time = 0;
  /** Seconds really run, for the ghost. */
  private real = 0;
  private penalty = 0;
  private inBed = false;
  private readonly kept: { best?: string };
  private onLawn = false;
  private last: Vec3;
  private along = 0;
  private ahead = 0;

  constructor(
    ctx: MiniGameContext,
    private readonly route: (typeof worldGames.race)[number],
    private readonly way: Vec3[],
  ) {
    const metres = wayLength(way);
    const kept = readKept(`ghost-${route.id}`, runSchema.optional(), undefined);
    const own = kept && sameWay(kept, metres) ? kept : undefined;
    super(ctx, {
      goal: own
        ? `Beat your own best run: ${clockText(own.time)}.`
        : 'Set your first time. A jogger made of light shows the way.',
      steps: [
        'Pass the rings of light in order. The runner of light races you.',
        `Stay on the paths: lawns are slow, a flower bed costs ${BED_S} s.`,
      ],
      keys: [
        ['W A S D', 'go'],
        ['Hold Shift', 'run, all the way'],
        ['Mouse', 'look and steer'],
        ['Space', 'jump'],
      ],
      best: `${Math.round(metres)} metres · 3 stars under ${clockText(threeStars(metres), false)}`,
    });
    this.kept = own ? { best: `Best: ${clockText(own.time)}` } : {};
    this.metres = metres;
    this.own = Boolean(own);
    this.rival = own ?? paceRun(way);
    this.gates = gatesOf(way);
    this.last = way[0]!;
    this.beacon = new Beacon(this.root, 0xffc978, 2.4, 10);
    this.beacon.move(this.gates[0]!.at);
    this.line = new GroundMarks(this.root, 'arrow', 0x7fe3e0, 14, 1.25, 0.75);
    this.arrows();
    this.ghost = new Ghost(this.root, own ? 0x9fe8ff : 0xffd9a0, ctx.camera);
    this.undo.push(() => this.ghost.dispose());
    this.place(way[0]!, pointAlong(way, 6).at);
    this.ghost.update(this.beside(), pointAlong(way, 1).yaw, 0, 0.02);
  }
  /** The ghost waits next to the player, not inside. */
  private beside(): Vec3 {
    const { at, yaw } = pointAlong(this.way, 0.3);
    return [at[0] + Math.cos(yaw) * 0.9, at[1], at[2] - Math.sin(yaw) * 0.9];
  }
  /** Arrows on the ground for the next stretch. */
  private arrows() {
    const list = [];
    for (let i = 0; i < 14; i += 1) {
      const d = Math.ceil((this.along + 2) / 3.5) * 3.5 + i * 3.5;
      if (d > this.metres - 1.5) break;
      list.push(pointAlong(this.way, d));
    }
    this.line.set(list);
  }

  protected override wait(dt: number) {
    this.beacon.update(dt);
    this.ghost.update(this.beside(), pointAlong(this.way, 1).yaw, 0, dt);
  }

  protected play(dt: number) {
    this.beacon.update(dt);
    this.line.update(dt);
    const { player } = this.ctx;
    if (this.count.running) {
      if (this.away(this.way[0]!) > 0.5) player.teleport([...this.way[0]!]);
      this.last = player.feet();
      this.ghost.update(this.beside(), pointAlong(this.way, 1).yaw, 0, dt);
      if (!this.count.update(dt)) return;
    }
    const feet = player.feet();
    this.real += dt;
    this.time += dt;
    // Somebody was carried off (dev tools, a closing gate): that is no run.
    if (
      Math.hypot(feet[0] - this.last[0], feet[2] - this.last[2]) >
      6 + dt * 10
    ) {
      this.finish({
        summary: 'You left the way: this run does not count.',
        score: { time: 0, stars: 0 },
        details: ['Run it from the start to the end on your own feet.'],
      });
      return;
    }
    this.last = feet;
    this.recorder.note(this.real, feet);
    const { along, aside } = progressOn(this.way, feet[0], feet[2]);
    // The way may cross itself: only what is near the next checkpoint counts.
    if (Math.abs(along - this.along) < 25)
      this.along = Math.max(this.along, along);
    this.ground(feet, aside, dt);
    this.arrows();
    if (runnerAt(this.rival.track, this.real, this.runner)) {
      this.ghost.update(this.runner.at, this.runner.yaw, this.runner.speed, dt);
      const his = this.hisWay();
      this.ahead = this.along - his;
    }
    const gate = this.gates[this.splits.length]!;
    const [gx, , gz] = gate.at;
    if (Math.hypot(feet[0] - gx, feet[2] - gz) < GATE_REACH) this.pass();
    else if (this.time > LONGEST_S) {
      playSound('too-bad');
      this.finish({
        summary: 'Four minutes: the ghost has gone home.',
        score: { time: this.time, stars: 0 },
        details: ['Follow the arrows on the ground.'],
      });
    }
  }
  private hisAlong = 0;
  private hisWay(): number {
    const { along } = progressOn(
      this.way,
      this.runner.at[0],
      this.runner.at[2],
    );
    if (Math.abs(along - this.hisAlong) < 25)
      this.hisAlong = Math.max(this.hisAlong, along);
    return this.hisAlong;
  }

  /** Paths are free, lawn is slow, flower beds cost. */
  private ground(feet: Vec3, aside: number, dt: number) {
    const inside = Boolean(useWorldStore.getState().location.buildingId);
    const type = inside ? 0 : groundTypeAt(GROUND, feet[0], feet[2]);
    const bed = type === PLANTED && aside > BED_FREE;
    if (bed && !this.inBed) {
      this.time += BED_S;
      this.penalty += BED_S;
      playSound('ui-error');
      this.say(`Not through the flowers! +${BED_S} s`, 'bad');
    }
    this.inBed = bed;
    this.onLawn = type === SOFT && aside > LAWN_FREE;
    if (this.onLawn) {
      const more = dt * (LAWN_RATE - 1);
      this.time += more;
      this.penalty += more;
    }
  }

  private pass() {
    const i = this.splits.length;
    this.splits.push(this.time);
    if (this.splits.length === this.gates.length) return this.end();
    playSound('checkpoint', { strength: 0.8 });
    const d = this.time - (this.rival.splits[i] ?? this.time);
    if (d <= 0) this.facts.push(i);
    this.say(deltaText(d), d <= 0 ? 'good' : 'bad', 1.4);
    const next = this.gates[i + 1]!;
    this.beacon.move(next.at);
    if (i + 2 === this.gates.length) this.beacon.color(0x8fe08a);
  }

  forFriends() {
    return this.facts;
  }
  /** Whoever is before the jogger pulls the others along. */
  fromFriend(ring: number, name: string) {
    if (this.phase !== 'play' || this.count.running) return false;
    this.time = Math.max(this.splits.at(-1) ?? 0, this.time - PULL);
    this.say(
      `${name} leads at ring ${ring + 1}: −${PULL} s for all`,
      'good',
      1.8,
    );
    return true;
  }

  private end() {
    const won = this.time < this.rival.time;
    const better = !this.own || won;
    if (better)
      writeKept(`ghost-${this.route.id}`, {
        time: this.time,
        splits: this.splits,
        track: this.recorder.track,
        metres: this.metres,
      } satisfies Run);
    const n = starsOf(this.time, this.metres);
    playSound(won ? 'well-done' : 'checkpoint');
    const d = this.time - this.rival.time;
    this.finish({
      summary: `${stars(n)} ${clockText(this.time)}`,
      score: { time: this.time, stars: n, delta: d },
      details: [
        this.own
          ? won
            ? `New best! ${deltaText(d)} s against your old run.`
            : `Your ghost was ${Math.abs(d).toFixed(1)} s faster.`
          : `Your first time is set${won ? ' and you beat the jogger' : ''}. Now race against yourself!`,
        `${this.route.label}, ${Math.round(this.metres)} m${this.penalty >= 0.1 ? ` · ${this.penalty.toFixed(1)} s for lawn and flowers` : ' · clean run'}`,
      ],
    });
  }

  protected score() {
    return clockText(this.time);
  }
  protected status() {
    if (this.count.running) return this.route.label;
    if (this.onLawn) return 'Lawn: the clock runs faster!';
    const m = Math.round(Math.abs(this.ahead));
    const who = this.own ? 'your ghost' : 'the jogger';
    return m < 1
      ? `Side by side with ${who}`
      : this.ahead > 0
        ? `${m} m ahead of ${who}`
        : `${m} m behind ${who}`;
  }
  protected help() {
    return 'Shift: run · follow the arrows to the next ring · Esc: leave';
  }
  override hud(): MiniGameHud {
    return { ...super.hud(), keys: this.keys() };
  }
  /** Whoever walks loses against everybody: Shift comes first. */
  private keys(): NonNullable<MiniGameHud['keys']> {
    if (this.count.running)
      return [
        ['Hold Shift + W', 'run at “Go!”'],
        ['Mouse', 'look along the arrows'],
      ];
    return [
      [
        'Hold Shift',
        this.ctx.input.isHeld('sprint') ? 'run' : 'run, or you lose',
      ],
      ['W A S D', this.onLawn ? 'back to the path!' : 'follow the arrows'],
      ['Mouse', 'steer'],
      ['Space', 'jump'],
    ];
  }
  protected extra() {
    const n = this.splits.length;
    const gate = this.gates[Math.min(n, this.gates.length - 1)]!;
    return {
      ...this.kept,
      // On the lawn the clock runs away.
      ...(this.onLawn && this.phase === 'play'
        ? { urgent: 'status' as const }
        : {}),
      meters: [
        {
          label: 'Way',
          value: this.along / this.metres,
          tone: 'plain' as const,
          note: `${n} / ${this.gates.length}`,
        },
      ],
      arrow: {
        angle: this.toward(gate.at),
        text: `${n + 1 === this.gates.length ? 'Finish' : 'Ring'} ${Math.round(this.away(gate.at))} m`,
      },
      state: `${this.phase} gate ${n} of ${this.gates.length} next ${gate.at.map((v) => v.toFixed(2)).join(',')} time ${this.time.toFixed(2)} ghost ${this.runner.at.map((v) => v.toFixed(1)).join(',')} own ${this.own}`,
    };
  }
}
