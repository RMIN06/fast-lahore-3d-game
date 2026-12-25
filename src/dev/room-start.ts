import { create } from 'zustand';
import { toWorld } from '../systems/interior';
import { findCell } from '../realism/rooms-view';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { gameClock } from '../state/clock-store';
import { useAppStore } from '../state/app-store';
import { usePlayerStore } from '../state/player-store';
import { DEFAULT_AVATAR } from '../systems/save';

/**
 * Dev only: start the game inside a room with a fixed camera, for screenshots.
 *   /?dev=room&id=C-1-CS2&pos=0.1,0.1,1.6&look=0.9,0.6,1.2&hour=12&fov=70&solo=1
 * id   = space id, or building/floor/part such as F/G/hall, C/1/corridor1, A/G/entrance:main
 * pos  = place in the room, 0..1 along each side, then eye height (m); look = same for the target
 * solo = hide the outdoor world, to count the calls and triangles of the block alone
 * ui=1 keeps the HUD. `#stats` holds the numbers and the title turns to "ready".
 */
export interface RoomShot {
  eye: [number, number, number];
  look: [number, number, number];
  fov: number;
  solo: boolean;
}
export const useRoomShot = create<{ shot?: RoomShot }>(() => ({}));

const q = new URLSearchParams(window.location.search);
if (q.get('dev') === 'room') {
  const found = findCell(
    interiorLayouts(loadedCampus.campus),
    q.get('id') ?? 'F/G/hall',
  );
  if (!found) document.title = 'ready: unknown room';
  else {
    const { layout, cell } = found;
    const r = cell.rect;
    const point = (text: string): [number, number, number] => {
      const [a = 0.5, b = 0.5, h = 1.6] = text.split(',').map(Number);
      const [x, z] = toWorld(
        layout.frame,
        r.u0 + (r.u1 - r.u0) * a,
        r.v0 + (r.v1 - r.v0) * b,
      );
      return [x, cell.y0 + h, z];
    };
    const eye = point(q.get('pos') ?? '0.1,0.1,1.6'),
      look = point(q.get('look') ?? '0.9,0.9,1.2');
    useRoomShot.setState({
      shot: {
        eye,
        look,
        fov: Number(q.get('fov') ?? 68),
        solo: q.has('solo'),
      },
    });
    if (!q.has('ui')) {
      const style = document.createElement('style');
      style.textContent =
        'main > :not(:first-child):not(canvas), .hud, .dev-overlay { visibility: hidden !important }';
      document.head.append(style);
    }
    const department = loadedCampus.campus.departments[0]!.id;
    // A profile only for this page; the save of the player is left alone.
    useAppStore.setState({ saveNow: () => false });
    useAppStore.getState().startNewGame({
      rollNumber: '00L-0000',
      departmentId: department,
      avatar: DEFAULT_AVATAR,
    });
    gameClock.setTime(Number(q.get('hour') ?? 12) * 60);
    gameClock.paused = true;
    const place = {
      position: [eye[0], cell.y0 + 0.05, eye[2]] as [number, number, number],
      yaw: Math.atan2(eye[0] - look[0], eye[2] - look[2]),
    };
    usePlayerStore.getState().publish({
      ...place,
      grounded: true,
      sprinting: false,
    });
    useAppStore.setState({ spawn: place });
  }
}
