# Acts: what people do while they stand or sit

An **act** is one clip performed on the spot: a handshake, a sip of tea, taking notes. Each branch has a **pack** (`social`, `cafe`, `study`, `photo`) and works only in its own files; the shared ones need no edit.

| Part               | Your file                                                    |
| ------------------ | ------------------------------------------------------------ |
| Clips              | `art/acts_<pack>.py` → `public/world/people/acts-<pack>.glb` |
| Acts               | `src/realism/acts/<pack>.ts`                                 |
| Who, when          | `src/systems/acts/<pack>.ts`                                 |
| Things in the hand | `src/realism/held/<pack>.ts`                                 |

Names are `<pack>.<name>`. `src/realism/people-acts.test.ts` checks every act by itself: file, clip, skeleton, loop, held thing. Log the new `.glb` in `docs/ASSET_LICENSES.md`.

## 1. A clip

Copy `art/acts_example.py`. The tools are in `art/clip_kit.py`: `stand`, `sitting`, `take`, `keyed`, `blend`, `turn`, `arm_ik`, `hand_frame`, `finger_pose`, `plant_feet`, `talk`, `waves`.

```python
from clip_kit import *
base = stand(2.6, lambda t: 0 * t, seed=5); base.loop = False
t = np.linspace(0, 1, len(base)); up = base.copy()
wrist = up.joints()[:, I["upperarm_r"]] + np.array([-0.17, -0.22, 0.13])
arm_ik(up, "r", wrist, (-0.7, 0.2, -0.7), hand_frame("r", (0, 0, 1), (0, -1, 0)))  # fingers, palm
finish("social", {"Wave": blend(base, up, smooth(t, 0, 0.25) - smooth(t, 0.75, 1))})
```

`blender -b --factory-startup -P art/acts_social.py -- sheet.png [Wave,Nod] [10]` (through the queue) writes the pack and a contact sheet, front and side.

- **Axes in Blender:** metres, z up, people face **-y**, their left is **+x**. The game gets y up, facing **-z**; `finish` converts.
- A one-shot begins and ends near the quiet pose. A loop ends exactly as it begins. Sitting clips start from `sitting()` (seat 0.45 m). Long quiet loops go into `finish(slow={...})`: 12 frames a second.
- **Pairs:** two clips of the same length (or one for both), each made at the origin with the partner's hips at `(0, -d, 0)`, facing back. Both right hands meet at about `x = 0, y = -d / 2`. `finish(pairs={"ShakeA": ("ShakeB", 0.95)})` shows both on `<sheet>-pairs.png` (or on the sheet itself when only pairs are shown). `d` is the distance the picker must check: nobody is moved, and arms do not stretch.

On the real bodies: `/src/dev/people/index.html?ids=student_m1,student_f4&act=social.wave&t=0.2,0.5` (`with=social.shakeB&apart=0.95&turn=90` for a pair).

## 2. An act

```ts
'cafe.sip': {
  clip: 'Sip', posture: 'sit', loop: false, fade: 0.4,
  held: { thing: 'cafe.cup', hand: 'r', at: [0, -0.02, 0], from: 0.8, until: 3 },
},
```

`from`/`until` are seconds of the clip; without them the thing is there all the time. `held` may be a list. `talk: true` moves the mouth. The pack is fetched when one of its acts is first wanted; until then, or if it fails, people go on as before.

`hand: 'seat'` puts a thing on the table before the person instead (x right, y up from the floor, -z ahead); together with `from`/`until` it is taken up and put back. What lies there between the acts comes from `spreadOf` (`src/systems/acts/cafe.ts`). `touches: 'table'` or `'mouth'` bends the arms once per body, so that tall and short people meet the same table and their own mouth (`src/realism/people-fit.ts`). `sounds: [{ id: 'sip', at: 2.5 }]` is heard within 6 m (`noises.ts`).

`meet` leads a hand to somebody else: to the point half way between the two (`to: 'middle'`, a handshake) or to the shoulder of the other one, between two seconds of the clip. The palms then meet whatever the two bodies measure and however far apart they stand (0.8 to 1.15 m is tested), and the taller one bends. The picker names the other one: `{ act: 'social.shake', with: friend.id, ... }`. With `to: 'belly'` a hand on one's own belly moves out as far as that belly is bigger; no partner is needed. See `src/realism/people-meet.ts`.

## 3. A picker

Asked four times a second for every drawn person who stands or sits still, in the order photo, social, cafe, study. The first answer counts; `undefined` leaves talk, phone or idling.

```ts
export const social: Picker = (ctx) => {
  const friend = ctx.neighbours.find((n) => n.free);
  if (!friend || friend.nearest !== ctx.id || friend.body !== ctx.body)
    return undefined;
  if (ctx.seated || friend.seated || Math.abs(friend.distance - 0.95) > 0.12)
    return undefined;
  const m = momentOf(ctx.id, friend.id, ctx.clock, 60); // from './moment', the same for both
  if (ctx.clock > m.start + 4) return undefined;
  return { act: 'social.shake', start: m.start + 1, yaw: friend.bearing };
};
```

- **Keep giving the same answer** for as long as the act should go on. A one-shot ends by itself (`ctx.ended`); a new `start` plays it again.
- `start` is on `ctx.clock`. Give people who turn first (`yaw`) about a second. Without `start` each one runs on their own time, not in step with others.
- `yaw` turns only people who stand; `yaw` alone, without an act, is fine. `eyes: null` leaves the head to the clip (reading, writing); `eyes: [x, y, z]` looks there.
- Pickers are plain functions: no state, no `Math.random`; vary with `ctx.habit`, `ctx.clock`, `momentOf(...).chance`.
- `ctx.sinceTalk` is set by `playerTalkedTo(id)` of `src/state/acts-store.ts`; every dialogue calls it for whoever stands nearest in front of the player (`playerTalksAt`).

## 4. A thing in the hand

```ts
'cafe.cup': () => paint(new CylinderGeometry(0.035, 0.03, 0.09, 12), '#e8e2d6'), // your own helper
```

One geometry, metres, **y up**, with a `color` attribute (linear), under 800 triangles, the place where the hand closes at 0, 0, 0. In the hand: **y** to the side of the thumb (up, when holding a glass), **x** along the fingers, **z** out of the back of the right hand and out of the palm of the left. `at` (metres) and `turn` (degrees) correct it. Drawn up to 15 m from the player, 24 of a kind, each a small mesh of its own (instances cost a third of the frames: see the comment in `src/realism/held/index.ts`).

## 5. Look and test

In development `__acts` is in the browser's console: `names()`, `people()`, `nearest('sit')`, `force(id, { act, yaw, in: 1 })`, `release()`. In a browser test: `await forceAct(page, { act: 'cafe.sip' }, 'sit')` from `tests/helpers.ts`.

For the movement itself: `PersonMotion` has `act` (seen now), `actEnded` and `style` (`src/realism/people-style.ts`: tempo, step, sway, arms, lean, stance, pace of sitting and praying; the feet are placed again, so they do not slide). `PersonRig.style` is the same object and may be changed at any time; `restyle(seed)` gives a body its own way of moving. During an act nobody leans on their own account, so hands still meet.

For the movement itself: `PersonMotion` has `act` (seen now), `actEnded` and `style` (`tempo`, `stride`, `sway`; 1 is as recorded, `sway` is not used yet). `PersonRig.style` is the same object and may be changed at any time.

**Known fault in the kit, kept on purpose:** positive curls in `finger_pose` of `art/clip_kit.py` bend the fingers backwards, away from the palm. Give it negative curls, as `art/acts_cafe.py` does. The kit itself stays as it is, because other packs are already built with it.
