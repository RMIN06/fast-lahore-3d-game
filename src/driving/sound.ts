import { fxLoop, fxPlay, fxWant } from '../fx/sound';
import type { FxLoop } from '../fx/sound';
import type { VehicleKind } from '../realism/manifest';
import { wears } from './burn';
import type { Motion } from './motion';

// The sound of one vehicle: an engine that follows speed and gas, tyres, the
// road, the horn. Every kind has its own (src/fx/sounds/drive.ts).

/** Speed of the loop when idling and at the top of a gear. */
const REVS: Record<VehicleKind, readonly [number, number]> = {
  hatch: [0.72, 3.1],
  sedan: [0.68, 2.9],
  van: [0.74, 2.7],
  suv: [0.62, 2.5],
  bike: [0.95, 3.9],
};
/**
 * How much is heard of the engine that only turns over and of the one that pulls,
 * for a speed of the loop: one gives way to the other as the revs rise.
 */
export function layers(rate: number, idle: number): readonly [number, number] {
  const k = Math.min(1, Math.max(0, (rate / idle - 1.05) / 0.85));
  // Some of the valves and belts stays under the exhaust.
  return [0.3 + 0.7 * Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
}
const HORN: Record<VehicleKind, string> = {
  hatch: 'fx-drive-horn-car',
  sedan: 'fx-drive-horn-car',
  suv: 'fx-drive-horn-van',
  van: 'fx-drive-horn-van',
  bike: 'fx-drive-horn-bike',
};

/** What the tyres do, for the ears: 0..1 each. */
export function tyreSound(m: {
  speed: number;
  airborne: boolean;
  slideFront: number;
  slideBack: number;
  scrub: number;
  locked: number;
  spinning: number;
}): { slip: number; roar: number } {
  if (m.airborne) {
    heard.slip = heard.roar = 0;
    return heard;
  }
  const moves = Math.min(1, m.speed / 3);
  heard.slip = Math.min(
    1,
    Math.max(m.slideBack, 0.75 * m.slideFront) * moves + 0.75 * m.spinning,
  );
  heard.roar = Math.min(1, Math.max(m.locked, m.scrub - m.spinning)) * moves;
  return heard;
}
const heard = { slip: 0, roar: 0 };

interface Place {
  x: number;
  y: number;
  z: number;
}

export const wantDriveSounds = () => fxWant('drive');

export class VehicleSound {
  private engine: FxLoop | undefined;
  /** The same engine at rest; the motorbike has one sound for both. */
  private idle: FxLoop | undefined;
  private road: FxLoop | undefined;
  private grass: FxLoop | undefined;
  /** Rubber that squeals when it slides sideways, and roars when a wheel is held. */
  private squeal: FxLoop | undefined;
  private skid: FxLoop | undefined;
  /** Stones and soil thrown about by a wheel that slides on them. */
  private gravel: FxLoop | undefined;
  private wind: FxLoop | undefined;
  private heard = 0;
  /** Loose tin under a battered bonnet. */
  private rattle: FxLoop | undefined;
  private slowing = 0;
  private last = 0;
  private horn: FxLoop | undefined;
  private alarm: FxLoop | undefined;
  private readonly at: [number, number, number] = [0, 0, 0];
  private gear = 0;
  private rate = 0.7;
  private catching = 0;

  constructor(private readonly kind: VehicleKind) {}

  private place(m: Place): readonly [number, number, number] {
    this.at[0] = m.x;
    this.at[1] = m.y + 0.6;
    this.at[2] = m.z;
    return this.at;
  }

  start(m: Place): void {
    const at = this.place(m);
    fxPlay(this.kind === 'bike' ? 'fx-drive-kick' : 'fx-drive-starter', { at });
  }

  /** The engine has caught. */
  runs(m: Place): void {
    const at = this.place(m);
    this.catching = 1;
    this.engine ??= fxLoop(`fx-drive-${this.kind}`, {
      gain: 0,
      rate: 0.7,
      at,
      ref: 4,
    });
    if (this.kind !== 'bike')
      this.idle ??= fxLoop(`fx-drive-idle-${this.kind}`, {
        gain: 0,
        rate: 0.7,
        at,
        ref: 4,
      });
    this.road ??= fxLoop('fx-drive-road', { gain: 0, at, ref: 5 });
    this.grass ??= fxLoop('fx-drive-grass', { gain: 0, at, ref: 5 });
    this.squeal ??= fxLoop('fx-drive-squeal', { gain: 0, at, ref: 5 });
    this.skid ??= fxLoop('fx-drive-skid', { gain: 0, at, ref: 5 });
    this.gravel ??= fxLoop('fx-drive-gravel', { gain: 0, at, ref: 5 });
    this.wind ??= fxLoop('fx-drive-wind', { gain: 0, at, ref: 6 });
  }

  update(m: Motion, dt: number, inside: boolean, gas: number): void {
    const at = this.place(m);
    const wear = wears.get(m);
    if (wear?.dead && this.engine) {
      this.engine.stop(0.7);
      this.idle?.stop(0.7);
      this.rattle?.stop(0.2);
      this.engine = this.idle = this.rattle = undefined;
    }
    if (this.engine && wear && wear.damage >= 30) {
      this.rattle ??= fxLoop('fx-drive-rattle', { gain: 0, at, ref: 3.5 });
      this.rattle.set({
        at,
        gain:
          (0.25 + 0.75 * m.revs) *
          Math.min(1, wear.damage / 80) *
          (inside ? 0.8 : 1),
        rate: 0.75 + 0.7 * m.revs,
      });
    }
    if (this.engine) {
      this.catching = Math.max(0, this.catching - dt * 1.8);
      const [low, high] = REVS[this.kind];
      const want =
        low + (high - low) * m.revs * (0.86 + 0.14 * gas) + 0.5 * this.catching;
      this.rate += (want - this.rate) * Math.min(1, dt * 14);
      // Under load it is louder and brighter than when it only rolls.
      const rate = this.rate * (1 + 0.006 * Math.sin(performance.now() / 90)),
        gain = (0.5 + 0.35 * m.revs + 0.4 * gas) * (inside ? 0.62 : 1);
      const [rests, pulls] = this.idle ? layers(this.rate, low) : ALONE;
      this.idle?.set({
        at,
        rate,
        gain: gain * rests,
        cutoff: inside ? 1400 : 6000,
      });
      this.engine.set({
        at,
        rate,
        gain: gain * pulls,
        cutoff: inside ? 900 + 1500 * gas : 3000 + 5000 * gas + 3000 * m.revs,
      });
      if (m.gear !== this.gear) {
        this.gear = m.gear;
        fxPlay('fx-drive-gear', { at, gain: 0.8 });
      }
    }
    const v = m.speed,
      soft = m.surface === 'grass' || m.surface === 'dirt';
    const touch = m.airborne ? 0 : 1;
    // The pads squeal for a moment where a firm stop ends.
    const drop = dt > 0 ? (this.last - v) / dt : 0;
    this.last = v;
    this.slowing = drop > 3 && drop < 25 ? this.slowing + dt : 0;
    if (this.slowing > 0.4 && v < 1.5) {
      this.slowing = -9;
      fxPlay('fx-drive-brakes', { at, gain: 0.8 });
    }
    this.road?.set({
      at,
      gain: touch * Math.min(1.1, (v / 17) ** 1.5),
      rate: 0.7 + v / 30,
    });
    this.grass?.set({
      at,
      gain: soft ? touch * Math.min(1, v / 7) : 0,
      rate: 0.7 + v / 22,
    });
    const { slip, roar } = tyreSound(m);
    // It comes softly and dies away: no switch.
    this.heard += (slip - this.heard) * Math.min(1, dt * 14);
    // Behind glass the high tones are gone.
    const cutoff = inside ? 2600 : 20000;
    this.squeal?.set({
      at,
      gain: soft ? 0 : this.heard * (inside ? 0.7 : 0.95),
      // The harder it slides the higher the squeal; lower for a heavy car.
      rate: 0.78 + 0.011 * v + 0.22 * this.heard - 0.05 * (m.spec.mass - 1),
      cutoff,
    });
    this.skid?.set({
      at,
      gain: soft ? 0 : roar * (inside ? 0.75 : 1),
      rate: 0.72 + v / 32,
      cutoff,
    });
    this.gravel?.set({
      at,
      gain: soft ? Math.max(slip, roar) * 0.95 : 0,
      rate: 0.8 + v / 26,
      cutoff,
    });
    const air = Math.max(0, (v - 6) / 17);
    this.wind?.set({
      at,
      gain: Math.min(1, air ** 1.6) * (this.kind === 'bike' ? 1.25 : 0.8),
      rate: 0.8 + 0.4 * air,
      cutoff: inside ? 1500 : 9000,
    });
  }

  blow(on: boolean, m: Place): void {
    if (on) {
      const at = this.place(m);
      if (this.horn) this.horn.set({ at });
      else this.horn = fxLoop(HORN[this.kind], { at, gain: 1, ref: 6 });
    } else if (this.horn) {
      this.horn.stop(0.05);
      this.horn = undefined;
    }
  }

  ring(on: boolean, m: Place): void {
    if (on) {
      const at = this.place(m);
      if (this.alarm) this.alarm.set({ at });
      else this.alarm = fxLoop('fx-drive-alarm', { at, gain: 0.9, ref: 5 });
    } else if (this.alarm) {
      this.alarm.stop(0.05);
      this.alarm = undefined;
    }
  }

  /** The key is turned back. */
  off(): void {
    this.blow(false, noWhere);
    for (const l of [
      this.engine,
      this.idle,
      this.road,
      this.grass,
      this.squeal,
      this.skid,
      this.gravel,
      this.wind,
      this.rattle,
    ])
      l?.stop(0.35);
    this.engine =
      this.idle =
      this.road =
      this.grass =
      this.squeal =
      this.skid =
      this.gravel =
      this.wind =
      this.rattle =
        undefined;
  }
  dispose(): void {
    this.off();
    this.alarm?.stop(0.05);
    this.alarm = undefined;
  }
}
const ALONE: readonly [number, number] = [0, 1];
const noWhere: Place = { x: 0, y: 0, z: 0 };
