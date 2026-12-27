import type { InputState } from '../../systems/input-map';
import type { OwnField } from './fields';
import type { Ground } from './play';

// Socket: the plan on which the player sets his own field. The match stands
// still while it is open.

export class FieldEditor {
  open = false;

  constructor(readonly ground: Ground) {}

  /** Opens with this field on the plan. */
  start(field: OwnField): void {
    void field;
  }
  /** Esc: close without a change; the next `update` answers 'left'. */
  leave(): void {}
  /** 'saved': the field is kept (`saveOwn`) and stands from now on. */
  update(dt: number, input: InputState): 'open' | 'saved' | 'left' {
    void [dt, input];
    return 'left';
  }
  dispose(): void {}
}
