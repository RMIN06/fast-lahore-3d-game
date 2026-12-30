import { useEffect, useMemo, useRef, useState } from 'react';
import { presetOf } from '../systems/presets';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import type { MotionInput } from '../realism/people-motion';
import { OPEN_END } from '../realism/people-prayer';
import { CharacterRig } from '../world/character-mesh';
import { wearOwnFace } from '../world/own-figure';
import { skinOf } from '../systems/wardrobe';
import { soleAt } from '../world/footing';
import { CharacterAnimator, proportions } from '../systems/character';
import type RAPIER from '@dimforge/rapier3d-compat';
import { loadedCampus } from '../world/campus';
import {
  backInside,
  campusBounds,
  campusCamera,
  gateSpawn,
} from '../systems/campus-geometry';
import { campusPhysics, interiorLayouts } from '../world/interiors';
import { createPhysicsWorld, initRapier } from '../systems/physics';
import type { Rapier, World } from '../systems/physics';
import {
  cameraArmLength,
  Facing,
  FixedStepper,
  PlayerController,
  playerConfigFor,
} from '../systems/player-controller';
import { CAMERA_FEEL, FollowCamera } from '../systems/follow-camera';
import type { Vec3 } from '../systems/player-controller';
import { MAX_FRAME } from '../systems/input-map';
import { ArrowTurn } from '../systems/arrow-turn';
import { ViewKeeper } from './view-keeper';
import { keepsKey } from '../ui/arrow-focus';
import {
  freeFeet,
  FurnitureSwitch,
  PAST_FURNITURE,
} from '../systems/furniture-colliders';
import { DEFAULT_AVATAR } from '../systems/save';
import { useOpeningStore } from '../opening/store';
import { toggledMode, usePlayerStore } from '../state/player-store';
import { zoomStep } from '../state/zoom';
import { useClockStore, gameClock } from '../state/clock-store';
import { PAUSING, useAppStore } from '../state/app-store';
import type { Overlay } from '../state/app-store';
import { seatAt } from '../state/seats';
import { actorPoses, taskData, useTaskStore } from '../state/task-store';
import {
  ambientLine,
  FOCUS_HEIGHT,
  pickFocus,
  sitsHere,
  VERB,
} from '../systems/interaction';
import type { Interactable } from '../systems/interaction';
import { SEATING } from '../systems/fixtures';
import type { Fixture } from '../systems/fixtures';
import { feetOnMat } from '../systems/npc-prayer';
import { prayerNotice } from '../systems/prayer-notice';
import { npcFeet } from '../state/npc-store';
import { playerMove } from '../state/steps-store';
import { extras } from '../state/extras-store';
import {
  gameInput,
  gameSpotsHere,
  physicsRef,
  sessionRef,
  useMiniGameStore,
} from '../state/minigame-store';
import { ASK } from '../minigames/lazy';
import type { MiniGameId } from '../minigames/schema';
import { sfx } from '../state/audio-store';
import { FOV, lens as phoneLens, useCameraStore } from '../state/camera-store';
import { playHere } from '../state/guide-store';
import { driver } from '../driving/hook';
import { fighting } from '../fight/hook';
import { useDriveStore } from '../driving/store';
import {
  freedOnPurpose,
  freeMouse,
  OneEsc,
  takeMouse,
} from '../state/mouse-lock';
import { lookSpeed } from '../state/look-speed';

// Player: Rapier kinematic capsule, pointer-lock mouse look, first/third
// person (V), overlays (Esc pause, T time, P phone, M map). Logic lives in
// src/systems; this component only wires it up.

const MAX_PITCH = 1.45;
/** The ray of the arm stops so far before a wall (m). */
const ARM_MARGIN = 0.25;
/** Scratch of the camera: where it looks, the way back, to the right, the head and the shoulder. */
const lookWay: Vec3 = [0, 0, 0],
  armWay: Vec3 = [0, 0, 0],
  aside: Vec3 = [0, 0, 0],
  head: Vec3 = [0, 0, 0],
  pivot: Vec3 = [0, 0, 0];
/** Overlays that pause game time while open. */

interface Sim {
  R: Rapier;
  world: World;
  player: PlayerController;
  colliders: Map<string, RAPIER.Collider>;
  furniture: FurnitureSwitch;
}

/** Turns the body the short way round to a heading: in a game with a pace of its own, and on the spot. */
const towards = (from: number, to: number, dt: number) =>
  from +
  Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, dt * 12);

const applyGates = (
  colliders: Map<string, RAPIER.Collider>,
  open: Record<string, boolean>,
) => {
  for (const [id, isOpen] of Object.entries(open))
    colliders.get(`gate:${id}`)?.setEnabled(!isOpen);
};

/** Furniture blocks walking: step out of the sofa, seat row or desk the player is in. */
function standClear(
  { R, world, player }: Pick<Sim, 'R' | 'world' | 'player'>,
  yaw: number,
) {
  const feet = player.feet();
  const free = freeFeet(R, world, feet, yaw, player.config, player.collider);
  if (free !== feet) player.teleport(free);
}

/** Interactables near the feet: fixtures and task actors (M10). */
function findFocus(s: Sim, feet: Vec3, yaw: number): Interactable | undefined {
  const { fixtures } = taskData();
  // A desk or bench someone is using belongs to them: talk to the person.
  let taken: Set<string> | undefined;
  const near: Interactable[] = [];
  for (const f of fixtures) {
    // The distance first: it leaves a few of some thousand for the rest.
    if (
      Math.abs(f.position[0] - feet[0]) > 3 ||
      Math.abs(f.position[2] - feet[2]) > 3
    )
      continue;
    taken ??= useTaskStore.getState().engine.occupied();
    if (taken.has(f.id) || sitsHere(f, npcFeet)) continue;
    near.push({
      id: f.id,
      type: 'fixture',
      position: f.position,
      height: FOCUS_HEIGHT[f.kind],
      label: f.label,
      verb: VERB[f.kind],
      fixture: f,
    });
  }
  // Games that start where they are played (E).
  if (!useMiniGameStore.getState().active)
    for (const g of gameSpotsHere(fixtures))
      near.push({
        id: `game:${g.id}`,
        type: 'game',
        position: g.position,
        height: g.height,
        label: g.label,
        verb: g.verb,
      });
  for (const a of actorPoses(useTaskStore.getState().engine))
    near.push({
      id: a.id,
      type: 'actor',
      // Slightly closer than the bench or lectern they are at, so they win.
      position: a.position,
      height: a.sitting ? 1 : 1.5,
      label: a.name,
      verb: 'Talk',
    });
  for (const t of extras.targets)
    if (
      Math.abs(t.position[0] - feet[0]) < 3 &&
      Math.abs(t.position[2] - feet[2]) < 3
    )
      near.push(t);
  // Parked cars and motorbikes.
  if (driver.near) near.push(...driver.near(feet));
  if (driver.friends) near.push(...driver.friends.near(feet));
  const eye = { x: feet[0], y: feet[1] + 1.5, z: feet[2] };
  return pickFocus(feet, yaw, near, (c) => {
    const to = {
      x: c.position[0] - eye.x,
      y: c.position[1] + c.height - eye.y,
      z: c.position[2] - eye.z,
    };
    const d = Math.hypot(to.x, to.y, to.z);
    if (d < 0.3) return false;
    const ray = new s.R.Ray(eye, { x: to.x / d, y: to.y / d, z: to.z / d });
    const hit = s.world.castRay(
      ray,
      d,
      true,
      undefined,
      PAST_FURNITURE,
      s.player.collider,
    );
    // A wall in between (a shut door being looked at is the target itself).
    return Boolean(hit && hit.timeOfImpact < d - 0.35);
  });
}

export function PlayerRig() {
  const { camera, gl } = useThree();
  const sim = useRef<Sim>();
  // Shared with mini-games (M11): one keyboard/mouse state.
  const input = gameInput;
  // Up to 10 catch-up steps keeps the simulation real-time down to ~6 FPS.
  const stepper = useMemo(() => new FixedStepper(1 / 60, 10), []);
  const look = useRef({ yaw: 0, pitch: 0 });
  const bodyYaw = useRef(0);
  const facing = useRef(new Facing());
  const arrowTurn = useMemo(() => new ArrowTurn(), []);
  const keeper = useMemo(() => new ViewKeeper(), []);
  const lastFeet = useRef<Vec3>();
  /** Feet as they are drawn: between two steps of the physics. */
  const drawn = useMemo<Vec3>(() => [0, 0, 0], []);
  const was = useMemo<Vec3>(() => [0, 0, 0], []);
  const eye = useMemo(() => new FollowCamera(), []);
  /** The lens this component set last, to know that nobody else changed it. */
  const lensSet = useRef(0);
  const publishTimer = useRef(0);
  const focusTimer = useRef(0);
  const played = useRef<{ last?: object | undefined; until: number }>({
    until: 0,
  });
  const pausedBefore = useRef<boolean>();
  /** A game placed the player in the last frame. */
  const placed = useRef(false);
  const mode = usePlayerStore((s) => s.mode);
  const overlay = useAppStore((s) => s.overlay);
  const avatar = useAppStore((s) => s.profile?.avatar ?? DEFAULT_AVATAR);
  // The avatar as a realistic person, and the state machine that drives it.
  const character = useMemo(
    () => new CharacterRig(avatar.body, avatar),
    [avatar],
  );
  useEffect(
    () => wearOwnFace(character, character.person, skinOf(avatar)),
    [character, avatar],
  );
  // A room with friends throws the own body, too (src/multiplayer/scene/toss.ts).
  character.group.userData['rig'] = character;
  const animator = useMemo(
    () => new CharacterAnimator(proportions(avatar.body)),
    [avatar.body],
  );
  const motion = useMemo<MotionInput>(
    () => ({ state: 'idle', distance: 0, dt: 0 }),
    [],
  );
  character.ground = soleAt;
  useEffect(() => () => character.dispose(), [character]);
  const config = useMemo(() => playerConfigFor(avatar.body), [avatar.body]);
  const settings = useAppStore((s) => s.settings);
  const gatesOpen = useClockStore((s) => s.gatesOpen);

  // Scheduled gates (e.g. Masjid-side at Jummah) stop blocking while open.
  useEffect(() => {
    if (!sim.current) return;
    applyGates(sim.current.colliders, gatesOpen);
    // Nobody is locked out when the last gate shuts after the prayer.
    if (Object.values(gatesOpen).includes(true)) return;
    const [x, , z] = sim.current.player.feet();
    const back = backInside(loadedCampus.campus, [x, z]);
    if (!back) return;
    usePlayerStore.getState().requestTeleport(back);
    useTaskStore
      .getState()
      .notify('The guard is closing the gate. You are back on the campus.');
  }, [gatesOpen]);

  // Overlays take the mouse and switch input to the menu layer; the pause
  // menu and settings also pause game time, restoring it afterwards.
  const minigameActive = useMiniGameStore((s) => Boolean(s.active));
  // Games that place the player use the arrows themselves (aim, dive, board).
  const walking = useMiniGameStore((s) => s.active?.freeMovement ?? true);
  useEffect(() => {
    input.arrowsTurn = walking && (settings.arrowKeysTurn ?? false);
  }, [input, walking, settings.arrowKeysTurn]);
  const riding = useDriveStore((s) => s.on);
  const minigameLast = useMiniGameStore((s) => s.last);
  useEffect(() => {
    // Only a result has buttons; the line about a game that was left goes by itself.
    if (minigameLast?.finished) freeMouse();
  }, [minigameLast]);
  useEffect(() => {
    input.setContext(
      overlay === 'dialogue'
        ? 'dialogue'
        : overlay
          ? 'menu'
          : riding
            ? 'drive'
            : minigameActive
              ? 'minigame'
              : 'explore',
    );
    if (overlay) freeMouse();
    const clock = useClockStore.getState();
    if (PAUSING.includes(overlay)) {
      pausedBefore.current ??= gameClock.paused;
      clock.setPaused(true);
    } else if (pausedBefore.current !== undefined) {
      // The menu may have changed to Lahore time, which never stands still.
      clock.setPaused(pausedBefore.current && !gameClock.live);
      pausedBefore.current = undefined;
    }
    // Another clock chosen in the settings would let the time run behind the menu.
  }, [input, overlay, minigameActive, riding, settings.clock]);

  const [failure, setFailure] = useState<unknown>();
  if (failure) throw failure; // shown by GameErrorBoundary

  // Build the physics world from campus data once Rapier's WASM is loaded.
  useEffect(() => {
    let disposed = false;
    const { campus } = loadedCampus;
    void initRapier()
      .then((R) => {
        if (disposed) return;
        const bounds = campusBounds(campus);
        const colliders = new Map<string, RAPIER.Collider>();
        // Buildings, walls, gates and walkable interiors (M7) with basement holes.
        const physics = campusPhysics(campus);
        const world = createPhysicsWorld(
          R,
          physics.colliders,
          {
            groundCenter: bounds.center,
            groundHalfSize: bounds.size,
            groundHoles: physics.groundHoles,
          },
          colliders,
        );
        // Department spawn or saved position from the app; Gate-5 as a fallback.
        const fallback = gateSpawn(campus);
        const spawn = useAppStore.getState().spawn ?? {
          position: [fallback.position[0], 0, fallback.position[1]] as Vec3,
          yaw: fallback.yaw,
        };
        const furniture = new FurnitureSwitch(
          R,
          world,
          physics.colliders,
          interiorLayouts(campus),
        );
        furniture.update(spawn.position);
        const player = new PlayerController(R, world, spawn.position, config);
        standClear({ R, world, player }, spawn.yaw);
        look.current = { yaw: spawn.yaw, pitch: 0 };
        sim.current = { R, world, player, colliders, furniture };
        physicsRef.current = {
          R,
          world,
          furniture: () => furniture.count,
          player: {
            feet: () => player.feet(),
            teleport: (feet) => {
              // On the way to the title the world is gone before the game that
              // still wants to put the player back.
              if (!sim.current) return;
              driver.drop?.();
              driver.friends?.drop();
              player.teleport(feet);
              lastFeet.current = undefined;
            },
            yaw: () => look.current.yaw,
            pitch: () => look.current.pitch,
            setYaw: (yaw) => {
              look.current = { yaw, pitch: 0 };
              bodyYaw.current = yaw;
            },
            action: (a) => {
              usePlayerStore.getState().requestAction(a);
              sfx(a, player.feet());
            },
            collider: player.collider,
          },
        };
        driver.rig = {
          colliders,
          look: () => look.current,
          setBody: (yaw) => {
            bodyYaw.current = yaw;
          },
          body: () => bodyYaw.current,
          clearFurniture: (model, x, z) => furniture.remove(model, x, z),
        };
        applyGates(colliders, useClockStore.getState().gatesOpen);
        usePlayerStore.getState().setReady(true);
      })
      .catch((error: unknown) => {
        if (!disposed) setFailure(error);
      });
    return () => {
      disposed = true;
      physicsRef.current = undefined;
      driver.rig = undefined;
      sim.current?.world.free();
      sim.current = undefined;
      usePlayerStore.getState().setReady(false);
    };
  }, [config]);

  // Keyboard through the layered input map; mouse look under pointer lock.
  useEffect(() => {
    const canvas = gl.domElement;
    const down = (event: KeyboardEvent) => {
      // An arrow that has moved the focus between answers does not walk too.
      if (event.defaultPrevented && event.code.startsWith('Arrow')) return;
      // Esc closes the panel even from a list or a text field in it.
      if (keepsKey(event) && event.code !== 'Escape') return;
      if (event.code === 'Escape' && !esc.first('key', event.timeStamp)) return;
      const action = input.down(event.code, event.timeStamp, look.current);
      if (action && action !== 'pause') event.preventDefault();
    };
    const up = (event: KeyboardEvent) =>
      input.up(event.code, event.timeStamp, look.current);
    const blur = () => input.clear();
    // The click that ends a game must not catch the mouse again: the result card has buttons.
    let pressedInGame = false;
    // A menu, the start card of a game or its Esc menu: their buttons need the mouse.
    const signs = () => {
      const { card, menu } = useMiniGameStore.getState();
      return Boolean(useAppStore.getState().overlay || card || menu);
    };
    const click = () => {
      if (pressedInGame && !useMiniGameStore.getState().active) return;
      if (usePlayerStore.getState().mode !== 'free' && !signs())
        takeMouse(canvas);
    };
    // Start and "Go on" take the mouse as a click on the picture would. Not where
    // one points with a free mouse, nor where the answers are buttons.
    let asked = false;
    const unwatch = useMiniGameStore.subscribe((now, before) => {
      if (!(before.card || before.menu) || !now.active || now.request) return;
      if (
        !gives ||
        usePlayerStore.getState().mode === 'free' ||
        signs() ||
        now.active.id === 'presentation' ||
        document.documentElement.classList.contains('free-mouse')
      )
        return;
      asked = true;
      takeMouse(canvas);
    });
    // While the browser holds the mouse for us it keeps Esc to itself: all we see is the
    // mouse coming back. That does what the key would have done, with one press.
    const esc = new OneEsc();
    let had = Boolean(document.pointerLockElement);
    const lockChange = (event: Event) => {
      const app = useAppStore.getState();
      // P just after Start: taken and given back before the first report comes. Then
      // two reports find no mouse, and only the first is known to be on purpose.
      const never = !had;
      had = Boolean(document.pointerLockElement);
      if (had) {
        gives = true;
        asked = false;
        if (signs()) freeMouse(); // a click from just before the menu opened
        return;
      }
      if (freedOnPurpose() || never) return;
      if (!esc.first('mouse', event.timeStamp)) return;
      // Another window came in front: the game waits.
      if (!document.hasFocus()) {
        if (!app.overlay && usePlayerStore.getState().mode !== 'free')
          app.setOverlay('pause');
        return;
      }
      input.down('Escape');
      input.up('Escape');
    };
    const move = (event: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      const l = look.current;
      const speed = lookSpeed() * phoneLens.look;
      l.yaw -= event.movementX * speed;
      l.pitch = Math.max(
        -MAX_PITCH,
        Math.min(MAX_PITCH, l.pitch - event.movementY * speed),
      );
    };
    // The first click after a menu only takes the mouse again: it was no kick.
    // Where the browser refuses the mouse, every click counts.
    let gives = false;
    const refused = () => {
      // Just after Esc no browser gives it: the first click asks again.
      if (!asked) gives = false;
      asked = false;
    };
    const onlyCatches = (event: MouseEvent) =>
      gives &&
      event.button === 0 &&
      event.target === canvas &&
      !document.pointerLockElement &&
      usePlayerStore.getState().mode !== 'free' &&
      !useAppStore.getState().overlay &&
      Boolean(useMiniGameStore.getState().active?.ownsCamera);
    const press = (event: MouseEvent) => {
      pressedInGame = Boolean(useMiniGameStore.getState().active);
      // A button on the screen does its own work when the click is complete.
      if (event.target instanceof Element && event.target.closest('button'))
        return;
      if (onlyCatches(event)) return;
      // With the moment and the view: the next frame may come much later.
      if (event.button === 0)
        input.down('Mouse0', event.timeStamp, look.current);
      if (event.button === 2)
        input.down('Mouse2', event.timeStamp, look.current);
    };
    const release = (event: MouseEvent) => {
      if (event.button === 0) input.up('Mouse0', event.timeStamp, look.current);
      if (event.button === 2) input.up('Mouse2', event.timeStamp, look.current);
    };
    const menu = (event: MouseEvent) => {
      if (input.context === 'minigame') event.preventDefault();
    };
    window.addEventListener('mousedown', press);
    window.addEventListener('mouseup', release);
    window.addEventListener('contextmenu', menu);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    canvas.addEventListener('click', click);
    document.addEventListener('pointerlockchange', lockChange);
    document.addEventListener('pointerlockerror', refused);
    document.addEventListener('mousemove', move);
    return () => {
      unwatch();
      window.removeEventListener('mousedown', press);
      window.removeEventListener('mouseup', release);
      window.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      canvas.removeEventListener('click', click);
      document.removeEventListener('pointerlockchange', lockChange);
      document.removeEventListener('pointerlockerror', refused);
      document.removeEventListener('mousemove', move);
      input.clear();
      freeMouse();
    };
  }, [gl, input]);

  // Camera lens per mode: close near plane for walking, wider for the free view.
  useEffect(() => {
    const lens = camera as PerspectiveCamera;
    if (mode === 'free') {
      const overview = campusCamera(loadedCampus.campus);
      lens.near = overview.near;
      lens.fov = overview.fov;
      lens.position.set(...overview.position);
      freeMouse();
    } else {
      lens.near = 0.1;
      lens.fov = FOV[mode];
      lens.far = presetOf(settings).viewDistance;
    }
    lens.updateProjectionMatrix();
  }, [camera, mode, settings]);

  useFrame(({ clock }, delta) => {
    // Before everything that reads the input: this component comes before the
    // host of the games. The clock's time is the one `delta` was measured at.
    input.frame(clock.oldTime, Math.min(delta, MAX_FRAME), look.current);
    const s = sim.current;
    if (!s) return;
    keeper.step(
      Boolean(useMiniGameStore.getState().active?.ownsCamera),
      look.current,
    );
    const state = usePlayerStore.getState();
    const app = useAppStore.getState();
    const toggle = (o: Overlay) => {
      sfx('click');
      app.setOverlay(app.overlay === o ? null : o);
    };
    const tasks = useTaskStore.getState();
    // One Esc does one thing: in a conversation it walks away, and only here, so that
    // the pause menu does not open behind it.
    const game = useMiniGameStore.getState().active,
      opening = useOpeningStore.getState();
    if (input.consume('pause')) {
      if (useCameraStore.getState().up) {
        freeMouse();
        useCameraStore.getState().lower();
      } else if (!app.overlay && opening.on && opening.stage === 'load') {
        // Before the film Esc only ends the messages of the phone.
        useOpeningStore.setState({ read: true });
      } else if (!app.overlay && game) {
        // Some games have a pause menu of their own.
        const games = useMiniGameStore.getState();
        if (games.menu) games.closeMenu();
        else if (games.card) games.exit();
        else if (sessionRef.current?.escape?.()) {
          /* taken */
        } else if (game.card) games.openMenu();
        else games.exit();
      } else if (app.overlay === 'dialogue') tasks.leaveDialogue();
      else app.setOverlay(app.overlay ? null : 'pause');
    } else if (opening.on) {
      // Nothing opens over a film.
      for (const key of ['timePanel', 'phone', 'map', 'toggleCamera'] as const)
        input.consume(key);
    } else if (input.consume('timePanel')) toggle('time');
    else if (input.consume('phone')) toggle('phone');
    else if (input.consume('map')) toggle('map');
    if (input.consume('toggleCamera')) state.setMode(toggledMode(state.mode));
    if (state.teleport) {
      driver.drop?.();
      driver.friends?.drop();
      if (tasks.seated) tasks.setSeated(undefined);
      s.furniture.update(state.teleport.position);
      s.player.teleport(state.teleport.position);
      standClear(s, state.teleport.yaw);
      look.current = { yaw: state.teleport.yaw, pitch: 0 };
      state.requestTeleport(undefined);
    }
    const current = state.mode;
    // At the wheel (src/driving) the vehicle takes the player along.
    const ride = driver.seat;

    const steps = stepper.advance(Math.min(delta, 0.25));
    // In a game that places the player the same keys aim or move a piece, and
    // the press of Space is left for the game.
    const still = Boolean(ride || (game && !game.freeMovement));
    // One it did not want is no jump when the player walks again.
    if (placed.current && !still) input.consume('jump');
    placed.current = still;
    // Keep a jump press pending until a physics step actually runs.
    let jump = !still && steps > 0 && input.consume('jump');
    // A blow or a jump aside: the feet belong to it (src/fight).
    const own = still || tasks.seated ? undefined : fighting.own;
    if (own?.still) jump = false;
    const axes = own?.still
      ? { forward: own.move?.forward ?? 0, right: own.move?.right ?? 0 }
      : input.axes();
    const forward = still ? 0 : axes.forward,
      right = still ? 0 : axes.right;
    const sprint = !still && input.isHeld('sprint');
    if (app.overlay || current === 'free' || ride) arrowTurn.stop();
    else
      look.current.yaw += arrowTurn.step(
        input.turn(),
        Math.min(delta, MAX_FRAME),
      );
    // Seated: any movement key (or jump) stands up; otherwise stay put.
    if (tasks.seated && (forward !== 0 || right !== 0 || jump)) {
      standClear(s, tasks.seated.yaw);
      lastFeet.current = undefined;
      tasks.setSeated(undefined);
      jump = false;
    }
    // For the footsteps: the way the steps of this picture wanted, and what came of it.
    let wanted = 0,
      made = 0;
    // A game with a pace of its own, or a blow: all of the speed at once, as ever.
    const pace = own?.move
      ? { walk: own.move.speed, sprint: own.move.speed }
      : game?.pace;
    if (ride) {
      s.player.teleport(ride.at);
      bodyYaw.current = ride.yaw;
    } else if (current !== 'free' && !useTaskStore.getState().seated)
      for (let i = 0; i < steps; i += 1) {
        s.player.step(stepper.dt, {
          forward,
          right,
          sprint,
          jump,
          yaw: look.current.yaw,
          pace,
        });
        jump = false;
        wanted += s.player.asked;
        made += s.player.made;
      }
    else s.player.rest();

    // Where physics has the feet, and where this picture shows them: the steps
    // of the physics have their own beat, the pictures lie between two of them.
    const at = s.player.feet();
    const feet = ride ? at : s.player.feetAt(stepper.share, drawn);
    // Animate from the distance actually moved (feet stay planted at any
    // speed); turn the body toward its movement. Teleports are not motion.
    const prev = lastFeet.current ?? feet;
    const dx = feet[0] - prev[0],
      dz = feet[2] - prev[2];
    let moved = Math.hypot(dx, dz);
    if (moved > 2 || (ride && !ride.walks)) moved = 0;
    // From the seat to the ground beside the door is no step either.
    if (ride && !ride.walks) lastFeet.current = undefined;
    else {
      was[0] = feet[0];
      was[1] = feet[1];
      was[2] = feet[2];
      lastFeet.current = was;
    }
    // Turning back on a planted foot one stands for a moment; the turn goes on.
    const planted = !ride && !pace && s.player.walk.planting;
    const going = moved / Math.max(delta, 1e-3) > 0.3 || planted;
    if (ride || pace || !going) facing.current.spin = 0;
    if (ride) {
      // The way to the door turns the body as well.
    } else if (going) {
      const way = Math.atan2(-dx, -dz);
      // On a planted foot the body already comes round to where the keys want to go.
      const sin = Math.sin(look.current.yaw),
        cos = Math.cos(look.current.yaw);
      const to = planted
        ? Math.atan2(sin * forward - cos * right, cos * forward + sin * right)
        : way;
      bodyYaw.current = pace
        ? towards(bodyYaw.current, way, delta)
        : facing.current.step(bodyYaw.current, to, delta, planted);
    } else if (current === 'first') bodyYaw.current = look.current.yaw;
    else if (arrowTurn.turning)
      bodyYaw.current = towards(bodyYaw.current, look.current.yaw, delta);
    const seat = useTaskStore.getState().seated;
    if (seat) bodyYaw.current = seat.yaw;
    if (own && (own.still || moved < 0.002)) bodyYaw.current = own.yaw;
    const praying = seat?.kind === 'prayer';
    const action = praying ? undefined : seat ? 'sit' : state.animAction;
    if (action === 'kick' || action === 'swing') state.requestAction(undefined);
    const dt = Math.min(delta, 0.1);
    animator.update({
      distance: moved,
      dt,
      // Carried along, the feet are put down in every picture and never "land".
      grounded: Boolean(ride) || s.player.grounded,
      ...(action ? { action } : {}),
    });
    motion.state = animator.state;
    motion.distance = moved;
    motion.dt = dt;
    motion.activity = praying ? 'pray' : 'none';
    if (seat && !praying) motion.seat = seatAt(seat.position)?.height;
    motion.prayed = praying ? (motion.prayed ?? 0) + dt : 0;
    motion.prayer = OPEN_END;
    motion.act = own?.act;
    motion.actTime = own?.time;
    if (own?.still) {
      motion.state = 'idle';
      motion.distance = 0;
    }
    character.shoesOff = praying;
    // First the place, then the pose: the feet are put on the ground there.
    character.group.position.set(feet[0], feet[1], feet[2]);
    character.group.rotation.y = bodyYaw.current;
    character.move(motion);
    playerMove.moved = moved;
    playerMove.asked = wanted;
    playerMove.made = made;
    playerMove.grounded = s.player.grounded;
    playerMove.phase =
      current === 'first' ? undefined : character.motion?.phase;
    // First person: hidden-body policy.
    character.group.visible = current !== 'first' && (!ride || ride.walks);

    const lens = camera as PerspectiveCamera;
    if (current !== 'free' && !game?.ownsCamera && !ride) {
      const { yaw, pitch } = look.current;
      const first = current === 'first';
      eye.follow(
        feet,
        yaw,
        Math.min(delta, 0.1),
        config.walkSpeed,
        config.sprintSpeed,
        first,
        s.player.grounded,
      );
      const [ex, ey, ez] = eye.at;
      camera.rotation.set(0, 0, 0);
      if (first) {
        camera.position.set(ex, ey + config.eyeHeight, ez);
        camera.rotation.order = 'YXZ';
        camera.rotation.set(pitch, yaw, 0);
      } else {
        // Shoulder-follow spring arm that shortens before hitting walls.
        lookWay[0] = -Math.sin(yaw) * Math.cos(pitch);
        lookWay[1] = Math.sin(pitch);
        lookWay[2] = -Math.cos(yaw) * Math.cos(pitch);
        armWay[0] = -lookWay[0];
        armWay[1] = -lookWay[1];
        armWay[2] = -lookWay[2];
        const rx = (aside[0] = Math.cos(yaw)),
          rz = (aside[2] = -Math.sin(yaw));
        head[0] = ex;
        head[1] = ey + config.eyeHeight - 0.05;
        head[2] = ez;
        // Beside a wall the shoulder comes in, so that the eye is never in it.
        const room = CAMERA_FEEL.shoulder + ARM_MARGIN;
        const side = eye.beside(
          cameraArmLength(
            s.R,
            s.world,
            head,
            aside,
            room,
            s.player.collider,
            ARM_MARGIN,
          ) -
            (room - CAMERA_FEEL.shoulder),
          delta,
        );
        const out = side + eye.ahead;
        pivot[0] = head[0] + rx * out;
        pivot[1] = head[1];
        pivot[2] = head[2] + rz * out;
        const zoom = zoomStep('walk', Math.min(delta, 0.1));
        const arm = eye.reach(
          cameraArmLength(
            s.R,
            s.world,
            pivot,
            armWay,
            (CAMERA_FEEL.arm + CAMERA_FEEL.armRun) * zoom,
            s.player.collider,
            ARM_MARGIN,
          ),
          delta,
          zoom,
        );
        camera.position.set(
          pivot[0] + armWay[0] * arm,
          pivot[1] + armWay[1] * arm,
          pivot[2] + armWay[2] * arm,
        );
        camera.lookAt(
          pivot[0] + lookWay[0],
          pivot[1] + lookWay[1],
          pivot[2] + lookWay[2],
        );
      }
      // At a run the lens is a little wider. The phone has a lens of its own.
      if (!useCameraStore.getState().up) {
        const want = FOV[current] + eye.widen * (first ? 0.5 : 1);
        if (Math.abs(lens.fov - want) > 0.02) {
          lens.fov = want;
          lens.updateProjectionMatrix();
        }
        lensSet.current = want;
      }
    } else {
      eye.forget();
      // Whoever takes the camera gets the plain lens, unless they set their own already.
      if (current !== 'free' && lens.fov === lensSet.current) {
        lens.fov = FOV[current];
        lens.updateProjectionMatrix();
      }
      lensSet.current = 0;
    }

    // M10 interaction: what is in front of the player, and E to use it.
    focusTimer.current += delta;
    if (focusTimer.current >= 0.1 && current !== 'free') {
      focusTimer.current = 0;
      tasks.setFocus(
        tasks.seated || app.overlay || ride
          ? undefined
          : findFocus(s, at, look.current.yaw),
      );
    }
    // Many games are played with E. The presses that still come when one ends
    // must not start something else on top of its result.
    const { last } = useMiniGameStore.getState();
    if (last !== played.current.last)
      played.current = {
        last,
        until: last?.finished ? performance.now() + 1500 : 0,
      };
    if (!game && !ride && performance.now() < played.current.until)
      input.consume('interact');
    if (!game && !ride && current !== 'free' && input.consume('interact')) {
      const t = useTaskStore.getState();
      if (t.seated) {
        standClear(s, t.seated.yaw);
        lastFeet.current = undefined;
        t.setSeated(undefined);
      } else if (t.focus) {
        const f = t.focus;
        const elsewhere =
          f.fixture && prayerNotice(t.engine.world, f.fixture, avatar.body);
        if (f.use) f.use();
        else if (f.type === 'actor') {
          if (!t.engine.talk(f.id)) t.notify(`${f.label}: Not now, please.`);
          t.bump();
        } else if (f.type === 'game') {
          // The game asks how to play; choosing needs the mouse or a number.
          freeMouse();
          const why = useMiniGameStore
            .getState()
            .start(f.id.slice('game:'.length) as MiniGameId, ASK);
          if (why) t.notify(why);
        } else if (f.fixture!.kind === 'door') {
          t.doors.toggle(f.id);
          sfx('door', f.fixture!.position);
        } else if (t.engine.use(f.fixture!)) t.bump();
        else if (elsewhere) t.notify(elsewhere);
        else if (SEATING.includes(f.fixture!.kind)) {
          const seatAt: Fixture = f.fixture!;
          s.player.teleport(
            seatAt.kind === 'prayer' ? feetOnMat(seatAt) : seatAt.position,
          );
          look.current = { yaw: seatAt.yaw, pitch: look.current.pitch };
          bodyYaw.current = seatAt.yaw;
          lastFeet.current = undefined;
          t.setSeated(seatAt);
        } else {
          const line = ambientLine(f.fixture!, loadedCampus.campus);
          if (line.dialogue) t.openDialogue(line.dialogue, f.label, {}, false);
          else t.notify(line.text);
        }
      } else if (!useCameraStore.getState().up) playHere();
    }
    // Doors: NPCs open them; shut doors enable their colliders.
    for (const id of tasks.doors.update(Math.min(delta, 0.1), npcFeet).changed)
      s.colliders.get(id)?.setEnabled(tasks.doors.blocking(id));

    // Publish to React ~10 Hz; never per frame.
    publishTimer.current += delta;
    if (publishTimer.current >= 0.1) {
      publishTimer.current = 0;
      s.furniture.update(at);
      state.publish({
        position: at,
        yaw: look.current.yaw,
        grounded: s.player.grounded,
        sprinting: sprint && (forward !== 0 || right !== 0),
        animation: animator.state,
      });
    }
  });

  return <primitive object={character.group} name="player-body" />;
}
