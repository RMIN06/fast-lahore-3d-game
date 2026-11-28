import type { Settings } from './save';

// M14 graphics presets (ARCHITECTURE §7): one table drives resolution,
// shadows, how many NPCs are drawn and how far the camera sees. Low aims for
// 30 FPS on modest laptops, Medium for 60 FPS on the reference laptop.

export interface Preset {
  /** Maximum device-pixel ratio (1 = native CSS pixels). */
  dprMax: number;
  shadows: boolean;
  shadowMapSize: number;
  /** NPCs drawn at once (the simulation still runs up to 60 agents). */
  npcCap: number;
  /** Camera far plane while walking (m). */
  viewDistance: number;
}

export const PRESETS: Record<Settings['graphics'], Preset> = {
  low: {
    dprMax: 1,
    shadows: false,
    shadowMapSize: 512,
    npcCap: 30,
    viewDistance: 350,
  },
  medium: {
    dprMax: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    npcCap: 45,
    viewDistance: 600,
  },
  high: {
    dprMax: 2,
    shadows: true,
    shadowMapSize: 2048,
    npcCap: 60,
    viewDistance: 900,
  },
};

export const presetOf = (graphics: Settings['graphics']): Preset =>
  PRESETS[graphics];
