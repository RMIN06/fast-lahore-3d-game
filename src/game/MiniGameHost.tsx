import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Group } from 'three';
import { vehicleBoxes } from '../driving/api';
import { cardOf, hasSetupScreen } from '../minigames/cards';
import { gauges } from '../minigames/free/tag';
import { LazySession } from '../minigames/lazy';
import { MINIGAMES } from '../minigames/registry';
import { MiniGameRunner } from '../minigames/runner';
import { nearestSpot } from '../minigames/spots';
import { gamesTables } from '../systems/fixtures';
import { noteFinished } from '../systems/best-results';
import { clearFx, gameSpeed } from '../fx/screen';
import { Fresh } from '../realism/fresh';
import { presetOf } from '../systems/presets';
import type { MiniGameDef } from '../minigames/types';
import { rng, hash } from '../systems/npc';
import { gameClock } from '../state/clock-store';
import { PAUSING, useAppStore } from '../state/app-store';
import {
  gameInput,
  gameSpotsHere,
  minigameData,
  physicsRef,
  sessionRef,
  useMiniGameStore,
} from '../state/minigame-store';
import { taskData, useTaskStore } from '../state/task-store';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { PROXY } from '../opening/store';
import { useTutorialStore } from '../tutorials/store';

// M11: runs the active mini-game session inside the 3D scene. Sessions draw
// under one group; the runner reports leaks (bodies, colliders, objects)
// after every exit.

/** The opening film (src/opening) is played like a game, but nobody finds it among them. */
const OPENING: MiniGameDef = {
  id: 'bombfblock',
  title: 'Proxy!',
  modes: [{ id: PROXY, label: 'Watch' }],
  start: (ctx, mode) =>
    new LazySession(
      {
        ...OPENING,
        load: async () => (await import('../opening/film')).filmGame,
      },
      ctx,
      mode,
    ),
};

export function MiniGameHost() {
  const { camera, gl, scene } = useThree();
  const root = useMemo(() => {
    const g = new Group();
    g.name = 'minigame';
    return g;
  }, []);
  const runner = useMemo(
    () =>
      new MiniGameRunner(
        () => physicsRef.current?.world,
        root,
        () => physicsRef.current?.furniture?.() ?? 0,
        vehicleBoxes,
      ),
    [root],
  );
  const hudTimer = useRef(0);
  /** Its gauges are away: a card or its menu is up. */
  const quiet = useRef(false);

  useEffect(
    () => () => {
      sessionRef.current = undefined;
      runner.stop();
      useMiniGameStore.setState({
        active: undefined,
        hud: undefined,
        request: undefined,
        card: undefined,
        menu: false,
        last: undefined, // no old result card in the next new game
      });
    },
    [runner],
  );

  useFrame((_, delta) => {
    const store = useMiniGameStore.getState();
    const request = store.request;
    if (request === 'exit') {
      const title = runner.def?.title ?? '';
      const id = store.active?.id;
      sessionRef.current = undefined;
      const leaks = runner.stop();
      clearFx();
      useMiniGameStore.setState({
        request: undefined,
        active: undefined,
        hud: undefined,
        card: undefined,
        menu: false,
        // The opening goes over into the first day, without a card.
        ...(id && store.active?.mode !== PROXY
          ? {
              last: {
                id,
                title,
                summary: 'Exited',
                finished: false,
                ...(leaks ? { leaks } : {}),
              },
            }
          : {}),
      });
      return;
    }
    if (request && physicsRef.current) {
      const story = request.mode === PROXY,
        def = story ? OPENING : MINIGAMES[request.id];
      const { R, world, player } = physicsRef.current;
      const spot = nearestSpot(
        gameSpotsHere(taskData().fixtures),
        request.id,
        player.feet(),
      );
      const shelves = taskData()
        .fixtures.filter(
          (f) =>
            f.kind === 'shelf' && f.spaceId === request.venue.spaceId && f.code,
        )
        .map((f) => f.code!);
      const session = runner.start(def, request.mode, {
        R,
        world,
        camera,
        input: gameInput,
        player,
        venue: request.venue,
        random: rng(
          hash(
            `${request.id}:${gameClock.day}:${Math.floor(gameClock.minutes)}`,
          ),
        ),
        data: minigameData(),
        focus: () => {
          const f = useTaskStore.getState().focus?.fixture;
          return f ? { kind: f.kind, code: f.code, label: f.label } : undefined;
        },
        shelves,
        // Only table games look at these; other venues have none.
        tables: request.venue.spaceId
          ? gamesTables(
              loadedCampus.campus,
              interiorLayouts(loadedCampus.campus),
            ).filter((t) => t.spaceId === request.venue.spaceId)
          : [],
        renderer: gl,
        ...(spot ? { spot } : {}),
      });
      sessionRef.current = session;

      const card =
        story || hasSetupScreen(def.id) ? undefined : cardOf(def, request.mode);
      clearFx(0);
      // A key pressed in the round before would start this one behind its card.
      gameInput.clear();
      useMiniGameStore.setState({
        request: undefined,
        card,
        // Nothing of the round before stands behind the start card.
        hud: undefined,
        menu: false,
        active: {
          id: request.id,
          venue: request.venue,
          card: Boolean(card),
          title: def.title,
          mode: request.mode,
          freeMovement: session.freeMovement,
          ownsCamera: session.ownsCamera,
          pace: session.pace,
        },
      });
    }
    const session = runner.session;
    if (!session) return;
    if (store.card || store.menu) {
      quiet.current = true;
      gauges(root, false); // each time: a game may make new ones meanwhile
    } else if (quiet.current) {
      quiet.current = false;
      gauges(root, true);
    }
    const overlay = useAppStore.getState().overlay;
    if (PAUSING.includes(overlay)) return;
    // A tutorial lies over the game: its clock stands still, its keys sleep.
    if (useTutorialStore.getState().open) {
      gameInput.clear();
      if (store.card || store.menu) session.whileCard?.(Math.min(delta, 0.25));
      return;
    }
    if (store.card || store.menu) {
      if (store.card) {
        const ways = session instanceof LazySession ? session.asks.length : 0;
        let way =
          gameInput.consume('interact') || gameInput.consume('jump') ? 0 : -1;
        for (let i = 0; i < ways; i += 1)
          if (gameInput.consume(`choice${(i + 1) as 1}`)) way = i;
        if (way >= 0) {
          // Started with E at its place: the card also asks how to play.
          if (ways) (session as LazySession).pick(way);
          store.begin();
        }
      } else if (gameInput.consume('choice1')) store.closeMenu();
      else if (gameInput.consume('choice2')) store.again();
      else if (gameInput.consume('choice3')) store.exit();
      session.whileCard?.(Math.min(delta, 0.25));
      return;
    }
    session.update(Math.min(delta, 0.25) * gameSpeed());
    if (session.quit) return store.exit();
    // A game that had to be downloaded first takes the camera only now.
    const now = useMiniGameStore.getState().active;
    if (
      now &&
      (now.ownsCamera !== session.ownsCamera ||
        now.freeMovement !== session.freeMovement ||
        now.pace?.walk !== session.pace?.walk ||
        now.pace?.sprint !== session.pace?.sprint)
    )
      useMiniGameStore.setState({
        active: {
          ...now,
          freeMovement: session.freeMovement,
          ownsCamera: session.ownsCamera,
          pace: session.pace,
        },
      });
    const result = session.result();
    if (result) {
      const { id, mode } = store.active!;
      sessionRef.current = undefined;
      const leaks = runner.stop();
      const best = noteFinished(id, mode, result);
      clearFx();
      useMiniGameStore.setState({
        active: undefined,
        hud: undefined,
        menu: false,
        last: {
          id,
          title: MINIGAMES[id].title,
          summary: result.summary,
          finished: true,
          mode,
          score: result.score,
          ...(result.details ? { details: result.details } : {}),
          ...(best ? { best } : {}),
          ...(leaks ? { leaks } : {}),
        },
      });
      return;
    }
    hudTimer.current += delta;
    // A needle one has to stop must not lag behind, nor the bar of a shot.
    const quick =
      store.hud?.world?.panel?.needle ?? store.hud?.charge !== undefined;
    if (hudTimer.current >= (quick ? 0.03 : 0.1)) {
      hudTimer.current = 0;
      useMiniGameStore.setState({ hud: session.hud() });
    }
  });

  // Its things come into the picture when the driver has their shaders. Built at first
  // sight they stopped the start card, its tutorial and the first seconds of a match.
  const fresh = useMemo(
    () => new Fresh(gl, scene, camera),
    [gl, scene, camera],
  );
  useEffect(() => () => fresh.dispose(), [fresh]);
  useFrame(() =>
    fresh.look(root, presetOf(useAppStore.getState().settings).post),
  );

  return <primitive object={root} />;
}
