import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { taskData, useTaskStore } from '../../state/task-store';
import type { DoorState } from '../../systems/doors';
import type { ClassStage } from './stage';

// The door of the room, moved by a game, and the light of the corridor that
// stands in it. At the end the door is again as the player left it.

export class Doorway {
  /** Middle of the opening, room frame. */
  readonly x: number;
  readonly z: number;
  /** 0 shut … 1 open; undefined: the door is left alone. */
  open: number | undefined;
  private readonly state: DoorState | undefined;
  private readonly before: DoorState | undefined;
  private readonly wall: Mesh<PlaneGeometry, MeshBasicMaterial> | undefined;
  private readonly floor: Mesh<PlaneGeometry, MeshBasicMaterial> | undefined;

  constructor(stage: ClassStage) {
    const { room } = stage;
    const id = `door:${room.spaceId}`;
    const door = taskData().fixtures.find((f) => f.id === id);
    const dx = (door?.position[0] ?? 0) - room.origin[0],
      dz = (door?.position[2] ?? 0) - room.origin[2];
    const c = Math.cos(room.yaw),
      s = Math.sin(room.yaw);
    this.x = door ? c * dx - s * dz : 0;
    this.z = door ? s * dx + c * dz : room.depth;
    this.state = useTaskStore.getState().doors.doors.get(id);
    if (this.state) {
      const { state } = this;
      this.before = { ...state };
      stage.onEnd(() => Object.assign(state, this.before));
    }
    if (typeof document === 'undefined') return;
    const plane = (w: number, h: number, draw: (g: Ctx) => void) => {
      const m = new Mesh(
        stage.own(new PlaneGeometry(w, h)),
        stage.own(
          new MeshBasicMaterial({
            map: picture(stage, draw),
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false,
          }),
        ),
      );
      m.name = 'door-light';
      m.visible = false;
      stage.frame.add(m);
      return m;
    };
    // Cold light of the corridor, brightest at the height of a head.
    this.wall = plane(3.4, 2.9, (g) => {
      const r = g.createRadialGradient(64, 46, 4, 64, 60, 78);
      r.addColorStop(0, '#f3f8f7');
      r.addColorStop(0.45, '#a9bfc2');
      r.addColorStop(1, '#33464c');
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
    });
    this.wall.position.set(this.x, 1.45, this.z + 1.5);
    this.wall.rotation.y = Math.PI;
    // And what falls through the door onto the floor.
    this.floor = plane(2.3, 4.2, (g) => {
      for (let y = 0; y < 128; y += 1) {
        const k = y / 127, // 1 at the door
          half = 22 + 40 * (1 - k);
        const r = g.createLinearGradient(64 - half, 0, 64 + half, 0);
        r.addColorStop(0, 'rgba(190,212,214,0)');
        r.addColorStop(0.3, `rgba(190,212,214,${0.75 * k ** 1.5})`);
        r.addColorStop(0.7, `rgba(190,212,214,${0.75 * k ** 1.5})`);
        r.addColorStop(1, 'rgba(190,212,214,0)');
        g.fillStyle = r;
        g.fillRect(0, y, 128, 1);
      }
    });
    this.floor.position.set(this.x, 0.012, this.z - 2.1);
    this.floor.rotation.x = -Math.PI / 2;
  }

  /** Light behind the door, 0..1. */
  glow(k: number) {
    if (!this.wall || !this.floor) return;
    this.wall.visible = this.floor.visible = k > 0.003;
    this.wall.material.opacity = k;
    this.floor.material.opacity = k * 0.5;
  }

  update() {
    if (this.open === undefined || !this.state) return;
    this.state.openness = this.open;
    this.state.closed = this.open < 0.5;
    this.state.held = 0;
  }
  /** Leaves it as the player had it. */
  release() {
    this.open = undefined;
    this.glow(0);
    if (this.state && this.before) Object.assign(this.state, this.before);
  }
}

type Ctx = CanvasRenderingContext2D;
function picture(stage: ClassStage, draw: (g: Ctx) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  draw(c.getContext('2d')!);
  const t = stage.own(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  return t;
}
