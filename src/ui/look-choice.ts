import type { Avatar } from '../systems/save';
import { clothsOf } from '../systems/wardrobe';
import type { Hsv } from '../systems/wardrobe';

// Rules behind the clothes on the student card (LookPanel.tsx, ColourWheel.tsx).

/** Another body: what it does not have is taken off. */
export function changeBody(avatar: Avatar, body: Avatar['body']): Avatar {
  const cloth = avatar.wear?.cloth;
  if (!cloth || clothsOf({ ...avatar, body }).includes(cloth))
    return { ...avatar, body };
  return { ...avatar, body, wear: { ...avatar.wear, cloth: undefined } };
}
export const clamp = (x: number) => Math.min(Math.max(x, 0), 1);
/** Where a point of the wheel is: hue from the top, clockwise, and saturation from the middle. */
export function wheelAt(x: number, y: number): Pick<Hsv, 'h' | 's'> {
  const h = (Math.atan2(x, -y) * 180) / Math.PI;
  return { h: (h + 360) % 360, s: clamp(Math.hypot(x, y)) };
}
