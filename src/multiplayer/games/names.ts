import type { Camera, Object3D } from 'three';
import { Vector3 } from 'three';
import { Sign } from '../scene/sign';

const OVER_HEAD = 1.92;
const eye = new Vector3();

/** Names over the players of a game: who is who, and which one is you. */
export class Names {
  private readonly signs = new Map<Object3D, Sign>();

  constructor(
    private readonly parent: Object3D,
    /** Pale when somebody is near the camera. */
    private readonly pale = false,
  ) {}

  show(on: boolean) {
    if (!on)
      for (const { sprite } of this.signs.values()) sprite.visible = false;
  }

  /** `undefined` takes the name away. */
  put(
    man: Object3D,
    name: string | undefined,
    phrase?: string,
    colour?: string,
  ) {
    // Unit tests have no page to paint on.
    if (typeof document === 'undefined') return;
    let sign = this.signs.get(man);
    if (!name) {
      sign?.dispose();
      this.signs.delete(man);
      return;
    }
    if (!sign) {
      sign = new Sign();
      this.signs.set(man, sign);
      this.parent.add(sign.sprite);
    }
    sign.say(name, phrase, false, false, colour);
  }
  /** Takes away the names of all who are not in `men`. */
  keep(men: ReadonlySet<Object3D>) {
    for (const man of this.signs.keys())
      if (!men.has(man)) this.put(man, undefined);
  }
  update(camera: Camera) {
    camera.getWorldPosition(eye);
    for (const [man, { sprite }] of this.signs) {
      const { x, y, z } = man.position;
      sprite.position.set(x, y + OVER_HEAD, z);
      this.signs.get(man)!.place(eye.distanceTo(sprite.position), this.pale);
      sprite.visible &&= man.visible;
    }
  }
  dispose() {
    for (const s of this.signs.values()) s.dispose();
    this.signs.clear();
  }
}
