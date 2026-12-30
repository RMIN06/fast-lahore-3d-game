import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Group } from 'three';
import type { Camera, WebGLRenderer } from 'three';
import { z } from 'zod';
import { MINIGAMES } from '../../minigames/registry';
import { MiniGameRunner } from '../../minigames/runner';
import type { MiniGameId } from '../../minigames/schema';
import { nearestSpot } from '../../minigames/spots';
import type { MiniGameContext, PlayerHandle } from '../../minigames/types';
import type { Venue } from '../../minigames/venue';
import { useAppStore } from '../../state/app-store';
import { vehicleBoxes } from '../../driving/api';
import { driver } from '../../driving/hook';
import { clearFx, gameSpeed } from '../../fx/screen';
import { Fresh } from '../../realism/fresh';
import { useGuideStore } from '../../state/guide-store';
import {
  gameInput,
  gameSpotsHere,
  minigameData,
  physicsRef,
  sessionRef,
  useMiniGameStore,
  venueHere,
} from '../../state/minigame-store';
import { npcFeet } from '../../state/npc-store';
import { usePlayerStore } from '../../state/player-store';
import { taskData, useTaskStore } from '../../state/task-store';
import { useWorldStore } from '../../state/world-store';
import { gamesTables } from '../../systems/fixtures';
import { keepAside } from '../../systems/keep';
import { rng } from '../../systems/npc';
import { presetOf } from '../../systems/presets';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import type {
  RoomState,
  SharedContext,
  SharedGame,
  SharedSession,
} from '../contract';
import {
  NEXT,
  NO_BREAK,
  ended,
  expect,
  keptFor,
  regroup,
  useAgainStore,
} from '../again';
import type { Kept } from '../again';
import type { Match, Peer } from '../protocol';
import {
  choiceOf,
  firstSettings,
  namesOf,
  tidy,
  useSideStore,
  watchedMatch,
} from '../side';
import type { Note, Settings } from '../net/notes';
import { settingsSchema } from '../net/notes';
import { useRoomStore, wire } from '../store';
import { hiddenFriends } from '../scene/hidden';
import { placeAside } from './aside';
import type { Ground } from './beside';
import { courtOf, isIn, ownScore } from './court';
import { SHARED_GAMES, titleOf } from './index';
import { hideTurn, notesOf, showNote, showTurn } from './order';

// Runs the game that friends play together, like src/game/MiniGameHost.tsx
// runs the games for one: the same HUD, camera and Esc. It never pauses, the
// others play on.

/** Before the player is brought to the place once more (ms), and how often. */
const BRING_MS = 4000;
const BRINGS = 4;
/** The host ends the match for all when the others have seen the end, too. */
const HOST_ENDS_MS = 3000;
const LEAVE_MS = 10_000;
/** Friends are drawn again when the news has come that they stepped aside. */
const ASIDE_MS = 1000;
/** Without the settings of the host the game begins with the usual ones. */
const SETTINGS_MS = 5000;
const ASK_MS = 1000;
/** How often it is asked whether you stand on the ground of a match of others (ms). */
const LOOK_MS = 400;
/** Nearer than this one stands at his place beside a ground (m). */
const THERE = 1.5;
/** The picture goes dark before somebody is put to another place, and comes back (ms). */
const FADE_MS = 280;

/**
 * Events of the host component itself, before a game hears anything: the
 * settings of the leader for this match, and the question for them.
 */
const SET = '~set',
  ASK = '~ask';

const keptSchema = z.object({
  seed: z.number().int().min(0),
  state: z.unknown(),
});
/** What came over the line; the game itself looks at its own part. */
const keptOf = (raw: unknown): Kept | undefined => {
  const k = keptSchema.safeParse(raw).data;
  return k && { seed: k.seed, state: k.state };
};

/** 'in' the match of the room, 'solo' against the computer, or you only 'watch'. */
type Part = 'in' | 'solo' | 'watch';

/** What runs on this computer now. The match with friends comes first. */
function current(): { match: Match; part: Part } | undefined {
  const { match, you } = useRoomStore.getState();
  if (!you) return undefined;
  if (match && isIn(match, you)) return { match, part: 'in' };
  const { solo } = useSideStore.getState();
  if (solo) return { match: solo.match, part: 'solo' };
  const watched = watchedMatch();
  return watched && !isIn(watched, you)
    ? { match: watched, part: 'watch' }
    : undefined;
}

/** Your number among those of the room who do not play. */
const waitingIn = (match: Match, { you, peers }: RoomState) =>
  [you!, ...peers.map((p) => p.id)]
    .filter((id) => !isIn(match, id))
    .sort()
    .indexOf(you!);
/** Your number at this game: first those who play, then all the others of the room. */
function placeIn(match: Match, room: RoomState): number {
  const all = [...match.teams, ...(match.second ?? [])].flat();
  const at = all.findIndex((m) => 'id' in m && m.id === room.you);
  return at >= 0 ? at : all.length + waitingIn(match, room);
}

/**
 * For whoever looks on: a game may put "the player" where it wants, but his feet
 * stay beside the ground, where all the others see him.
 */
function standsStill(player: PlayerHandle): PlayerHandle {
  let at: ReturnType<PlayerHandle['feet']> | undefined,
    turned = 0;
  return {
    feet: () => at ?? player.feet(),
    teleport: (feet) => void (at = feet),
    yaw: () => player.yaw() + turned,
    pitch: () => player.pitch(),
    setYaw: (yaw) => void (turned = yaw - player.yaw()),
    action: () => undefined,
    collider: player.collider,
  };
}

export class Host {
  readonly root = new Group();
  private readonly runner = new MiniGameRunner(
    () => physicsRef.current?.world,
    this.root,
    () => physicsRef.current?.furniture?.() ?? 0,
    vehicleBoxes,
  );
  /** The match on this computer; the others it has heard of are over. */
  private id: number | undefined;
  /** How this computer has it: whoever has left a match may watch it. */
  private as: Part | undefined;
  private over = false;
  private finished = 0;
  /** You are out of the match, and the others play on. */
  private left = false;
  private place = 0;
  /** You look on from beside the ground. */
  private stays = false;
  private shy: ReturnType<typeof setTimeout> | undefined;
  private brought = 0;
  private bestsBack: (() => void) | undefined;
  private broughtAt = -Infinity;
  private queue: [from: string, event: unknown][] = [];
  private listener: ((from: string, event: unknown) => void) | undefined;
  private hudTimer = 0;
  /** Names and looks stay when somebody has left. */
  private readonly known = new Map<string, Peer>();
  private seen: { peers?: readonly Peer[]; match?: Match | undefined } = {};
  private there: ReadonlySet<string> = new Set();
  /** The match of the own court, of this moment. */
  private court: Match | undefined;
  private part: Part = 'in';
  private settings: Settings | undefined;
  /** From the match before, which this one goes on. */
  private kept: Kept | undefined;
  /** Since when a friend waits to come in. */
  private comes = 0;
  /** The grounds and the places beside them; `null` when they could not be fetched. */
  private sides: typeof import('./beside') | null | undefined;
  private looked = 0;
  /** Since when this computer waits for the settings, and when it asked last. */
  private waits = 0;
  private asked = 0;

  constructor(
    private readonly camera: Camera,
    private readonly gl: WebGLRenderer,
  ) {
    this.root.name = 'shared-game';
    import('./beside').then(
      (m) => (this.sides = m),
      () => (this.sides = null),
    );
  }

  hear = (from: string, event: unknown) => {
    const { match, you } = useRoomStore.getState();
    if (!match || !isIn(match, you)) return;
    this.take(match, 'in');
    if (this.about(match, from, event)) return;
    this.receive(from, event);
    this.relay(from, event);
  };

  /**
   * An event of a match that you only watch. `from` is the sender as the server
   * names him: only the host of the match, or whoever plays alone, tells of it.
   */
  hearNote = (from: string, note: Note) => {
    if (note.k !== 'play') return;
    const now = current();
    if (now?.part !== 'watch' || now.match.id !== note.m) return;
    this.look();
    const { watching } = useSideStore.getState();
    if (from !== (watching === 'room' ? this.court?.host : watching)) return;
    this.take(now.match, now.part);
    this.receive(note.from, note.e);
  };

  /** The settings of the match, which the game itself never hears of. */
  private about(match: Match, from: string, event: unknown): boolean {
    if (!(event instanceof Object) || !('k' in event)) return false;
    if (event.k === ASK) {
      if (match.host === useRoomStore.getState().you) this.tellSettings(match);
      return true;
    }
    if (event.k === NEXT) {
      if (from === useRoomStore.getState().leader) expect(match.id);
      return true;
    }
    if (event.k !== SET) return false;
    const s = 's' in event && settingsSchema.safeParse(event.s).data;
    if (s && from === match.host && !this.settings) {
      this.settings = tidy(from, s);
      this.kept = 'kept' in event ? keptOf(event.kept) : undefined;
    }
    return true;
  }
  private tellSettings(match: Match) {
    this.settings ??= this.chosen(match);
    this.kept ??= keptFor(match.id);
    wire.sendPlay({
      k: SET,
      s: this.settings,
      ...(this.kept && { kept: this.kept }),
    });
  }
  private chosen(match: Match): Settings {
    const { settings } = useSideStore.getState();
    return settings?.id === match.id ? settings.s : firstSettings(match.game);
  }

  /** The host of a match and whoever plays alone hand on what happens to those who watch. */
  private relay(from: string, event: unknown) {
    const { viewers } = useSideStore.getState();
    const { court, part } = this;
    if (!viewers.length || !court || part === 'watch') return;
    if (part === 'in' && court.host !== useRoomStore.getState().you) return;
    if (!isIn(court, from)) return;
    const kind = event instanceof Object && 'k' in event ? String(event.k) : '';
    const live = SHARED_GAMES.find((g) => g.id === court.game)?.live;
    wire.sendNote(
      { k: 'play', m: court.id, from, e: event },
      live?.includes(kind) ? `${from} ${kind}` : undefined,
    );
  }

  private receive(from: string, event: unknown) {
    this.look();
    if (this.over || !this.court || !isIn(this.court, from)) return;
    if (this.listener) this.listener(from, event);
    else if (this.queue.length < 500) this.queue.push([from, event]);
  }

  private take(match: Match, part: Part) {
    if (match.id === this.id && part === this.as) return;
    this.id = match.id;
    this.as = part;
    this.over = this.left = false;
    this.brought = this.finished = 0;
    this.broughtAt = -Infinity;
    this.queue = [];
    this.listener = undefined;
    this.settings = this.kept = undefined;
    this.comes = 0;
    this.waits = this.asked = 0;
  }

  private look() {
    const { peers, you } = useRoomStore.getState();
    const now = current();
    const match = now?.match;
    if (now) this.part = now.part;
    if (peers === this.seen.peers && match === this.seen.match) return;
    this.seen = { peers, match };
    const here = [you!, ...peers.filter((p) => !p.away).map((p) => p.id)];
    const court = match && courtOf(match, you!, (id) => here.includes(id));
    this.court = court;
    this.there = new Set(here.filter((id) => court && isIn(court, id)));
  }
  private present = (): ReadonlySet<string> => {
    this.look();
    return this.there;
  };

  /** Also while this tab is hidden and draws nothing. */
  watch = ({ match, you }: RoomState) => {
    if (match && you && match.id === this.id && this.part === 'in')
      this.left = !isIn(match, you);
  };

  /** Out of what runs here, whatever it is. */
  private leave() {
    const side = useSideStore.getState();
    if (this.part === 'solo') side.endSolo();
    else if (this.part === 'watch') side.stopWatching();
    else useRoomStore.getState().quitMatch();
  }

  private stop(aside = true) {
    this.listener = undefined;
    this.queue = [];
    if (this.runner.session === sessionRef.current)
      sessionRef.current = undefined;
    const { session } = this.runner;
    const hidden = [...hiddenFriends];
    this.runner.stop();
    if (session) clearFx();
    this.bestsBack?.();
    this.bestsBack = undefined;
    hideTurn();
    hiddenFriends.clear();
    if (!aside || !hidden.length || !session || session.freeMovement) return;
    this.stepAside(hidden);
  }

  /** The ground of a match of two teams; everybody else plays all over the place. */
  private groundOf(match: Match): Ground | undefined {
    return match.sides === 'two'
      ? this.sides?.ground(match.game as MiniGameId)
      : undefined;
  }

  /** To the bench of those who look on or wait. */
  private goBeside(match: Match, ground: Ground): boolean {
    const guide = useGuideStore;
    const { you } = useRoomStore.getState();
    const me = physicsRef.current?.player.feet();
    const place = this.sides!.placeBeside(
      ground,
      waitingIn(match, useRoomStore.getState()),
      npcFeet,
    );
    if (!place || !you || !me || guide.getState().dark) return false;
    guide.setState({ dark: true });
    setTimeout(() => {
      const task = useTaskStore.getState();
      if (task.seated) task.setSeated(undefined);
      usePlayerStore.getState().requestTeleport(place);
      setTimeout(() => guide.setState({ dark: false }), FADE_MS);
    }, FADE_MS);
    return true;
  }

  /**
   * Whoever does not play does not stand on the ground of those who do: also when
   * he was there before the match began, or walks onto it later.
   */
  private makeRoom() {
    const time = performance.now();
    if (time < this.looked) return;
    this.looked = time + LOOK_MS;
    const { match, you } = useRoomStore.getState();
    const { solos } = useSideStore.getState();
    const at = physicsRef.current?.player.feet();
    if (!at || !this.sides || current()?.part === 'solo') return;
    if (driver.seat || useGuideStore.getState().dark) return;
    // His own game for one.
    if (useMiniGameStore.getState().active && !this.runner.session) return;
    if (match && isIn(match, you)) return;
    for (const m of [match, ...Object.values(solos).map((s) => s.match)]) {
      const ground = m && !isIn(m, you) && this.groundOf(m);
      if (!ground || !ground.on(at)) continue;
      if (this.goBeside(m, ground))
        useTaskStore
          .getState()
          .notify('Your friends play here. You stand beside the ground.');
      return;
    }
  }

  /** The game had put everybody on one spot: they would stand in one another. */
  private stepAside(hidden: string[]) {
    const { player } = physicsRef.current ?? {};
    if (!player) return;
    hidden.forEach((id) => hiddenFriends.add(id));
    this.shy = setTimeout(this.show, ASIDE_MS);
    // Who looked on stands beside the ground already.
    if (useTaskStore.getState().seated || this.stays) return;
    usePlayerStore.getState().requestTeleport({
      position: placeAside(loadedCampus.campus, player.feet(), this.place),
      yaw: player.yaw(),
    });
  }
  private show = () => {
    clearTimeout(this.shy);
    hiddenFriends.clear();
  };

  /** Out of a match that does not work here. */
  private giveUp(why: string) {
    this.over = true;
    this.leave();
    useTaskStore.getState().notify(why);
  }

  frame(delta: number) {
    const room = useRoomStore.getState();
    const { you } = room;
    const now = current();
    const match = now?.match;
    const games = useMiniGameStore.getState();
    const { session } = this.runner;
    if (room.status !== 'off') this.makeRoom();
    if (session) {
      if (!games.active) {
        // Esc: MiniGameHost has taken the game off the screen.
        const title = this.runner.def!.title;
        this.stop();
        this.over = true;
        if (games.last && !games.last.title)
          useMiniGameStore.setState({ last: { ...games.last, title } });
        if (match?.id === this.id) this.leave();
        return;
      }
      if (match?.id !== this.id) {
        const { id, title } = games.active;
        this.stop();
        // The next match follows at once.
        const goesOn = useAgainStore.getState().on && !this.left;
        useMiniGameStore.setState({
          active: undefined,
          hud: undefined,
          last: goesOn
            ? undefined
            : {
                id,
                title,
                summary:
                  this.part === 'watch'
                    ? 'The game you watched is over.'
                    : you
                      ? 'The game is over for everybody.'
                      : 'You are no longer in the room, so the game ended.',
                finished: !this.left,
              },
        });
        return;
      }
      this.play(delta);
      return;
    }
    if (!now || !match) {
      // The next room counts from 1 again, and one may watch the same game twice.
      this.id = undefined;
      return;
    }
    this.take(match, now.part);
    this.part = now.part;
    if (!this.over) this.begin(match);
    else if (this.finished) {
      const waited = performance.now() - this.finished;
      // With a second court nobody ends it for the others.
      const ends = this.part === 'in' && match.host === you && !match.second;
      if (waited > (ends || match.second ? HOST_ENDS_MS : LEAVE_MS)) {
        this.finished = 0;
        if (ends) room.endMatch();
        else this.leave();
      }
    }
  }

  private begin(match: Match) {
    const game = SHARED_GAMES.find(
      (g) =>
        g.id === match.game &&
        g.sides === match.sides &&
        g.modes.includes(match.mode),
    );
    if (!game) return this.giveUp('Your game does not know this game yet.');
    if (!this.agree(match)) return;
    const games = useMiniGameStore.getState();
    if (games.active || games.request) return games.exit();
    if (!physicsRef.current || useGuideStore.getState().dark) return;
    const looksOn = this.part === 'watch' && match.sides === 'two';
    // A moment, until the places beside the grounds are known.
    if (looksOn && this.sides === undefined) return;
    const ground = looksOn ? this.groundOf(match) : undefined;
    const venue = ground ? this.beside(ground) : venueHere(game.id).venue;
    if (venue) return this.start(game, match, venue, Boolean(ground));
    const now = performance.now();
    if (now - this.broughtAt < BRING_MS) return;
    this.broughtAt = now;
    this.brought += 1;
    const goes =
      this.brought <= BRINGS &&
      (ground
        ? this.goBeside(match, ground)
        : useGuideStore.getState().goNow(game.id));
    if (!goes) this.giveUp('You could not be brought to the game.');
  }
  /** The venue, once this player stands beside it. */
  private beside({ venue, places }: Ground): Venue | undefined {
    const [x, , z] = physicsRef.current!.player.feet();
    const { location } = useWorldStore.getState();
    const inside = venue.spaceId
      ? location.spaceId === venue.spaceId
      : !location.buildingId;
    const there = places.some(
      ({ position: p }) => Math.hypot(p[0] - x, p[2] - z) < THERE,
    );
    return inside && there ? venue : undefined;
  }

  /** Everybody plays with the settings of the host; false while they are on their way. */
  private agree(match: Match): boolean {
    if (this.settings) return true;
    const side = useSideStore.getState();
    if (this.part === 'solo') this.settings = side.solo!.settings;
    else if (this.part === 'watch')
      this.settings =
        side.watching === 'room'
          ? side.settings?.id === match.id
            ? side.settings.s
            : undefined
          : side.solos[side.watching!]?.settings;
    else if (match.host === useRoomStore.getState().you)
      this.tellSettings(match);
    if (this.settings) return true;
    const now = performance.now();
    this.waits ||= now;
    if (now - this.waits > SETTINGS_MS) {
      this.settings = this.chosen(match);
      return true;
    }
    if (this.part === 'in' && now - this.asked > ASK_MS) {
      this.asked = now;
      wire.sendPlay({ k: ASK });
    }
    return false;
  }

  private start(game: SharedGame, match: Match, venue: Venue, stays: boolean) {
    const { R, world, player: own } = physicsRef.current!;
    const player = stays ? standsStill(own) : own;
    this.stays = stays;
    const def = MINIGAMES[game.id];
    const title = titleOf(game.id);
    if (this.brought)
      useTaskStore.getState().notify(`You are there: ${title}.`);
    const { fixtures } = taskData();
    const spot = nearestSpot(gameSpotsHere(fixtures), game.id, player.feet());
    const inside = venue.spaceId;
    const base = {
      R,
      world,
      camera: this.camera,
      input: gameInput,
      player,
      venue,
      random: rng(match.seed),
      data: minigameData(),
      focus: () => {
        const f = useTaskStore.getState().focus?.fixture;
        return f ? { kind: f.kind, code: f.code, label: f.label } : undefined;
      },
      shelves: fixtures.flatMap((f) =>
        f.kind === 'shelf' && f.spaceId === inside && f.code ? [f.code] : [],
      ),
      tables: inside
        ? gamesTables(
            loadedCampus.campus,
            interiorLayouts(loadedCampus.campus),
          ).filter((t) => t.spaceId === inside)
        : [],
      renderer: this.gl,
      ...(spot ? { spot } : {}),
    };
    this.show();
    this.look();
    const court = this.court!;
    this.place = placeIn(match, useRoomStore.getState());
    // What is played with friends does not count among the own best results.
    this.bestsBack = keepAside();
    let session;
    try {
      session = this.runner.start(
        { ...def, title, start: (ctx) => game.start(this.shared(ctx, court)) },
        match.mode,
        base,
      );
    } catch (error) {
      console.error(error);
      this.stop();
      this.root.clear();
      return this.giveUp('The game could not be started.');
    }
    sessionRef.current = session;
    clearFx(0);
    // A key pressed on the start screen means nothing in the game.
    gameInput.clear();
    // Those of the other court play at the same place, unseen from here.
    for (const p of useRoomStore.getState().peers)
      if (match.second && isIn(match, p.id)) hiddenFriends.add(p.id);
    useMiniGameStore.setState({
      request: undefined,
      last: undefined,
      hud: undefined,
      active: {
        id: game.id,
        title,
        mode: match.mode,
        freeMovement: session.freeMovement,
        ownsCamera: session.ownsCamera,
        pace: session.pace,
        venue: base.venue,
        card: false,
      },
      card: undefined,
      menu: false,
    });
  }

  private shared(ctx: MiniGameContext, first: Match): SharedContext {
    const { known, present } = this;
    const you = useRoomStore.getState().you!;
    const remember = () => {
      for (const p of useRoomStore.getState().peers) known.set(p.id, p);
    };
    const look = () => this.look();
    const now = () => this.court;
    const settings = this.settings!;
    const { kept } = this;
    const watching = this.part === 'watch';
    known.clear();
    remember();
    let source: Match | undefined;
    let match = first;
    return {
      ...ctx,
      /** With the host and the teams of this moment. */
      get match() {
        look();
        const next = now();
        if (next?.id === first.id && next !== source) {
          source = next;
          // The toss of the match before still counts.
          match = kept ? { ...next, seed: kept.seed } : next;
        }
        return match;
      },
      you,
      isHost: () => {
        look();
        return now()?.host === you;
      },
      present,
      nameOf: (m) => {
        if (!('id' in m)) return 'Computer player';
        if (m.id === you) return 'You';
        if (!known.has(m.id)) remember();
        return known.get(m.id)?.name ?? 'A friend';
      },
      lookOf: (m) => {
        if (!('id' in m)) return undefined;
        if (m.id === you)
          return useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
        if (!known.has(m.id)) remember();
        return known.get(m.id)?.look;
      },
      send: (event) => {
        if (watching) return false;
        this.relay(you, event);
        // Alone nobody has to hear it.
        return this.part === 'solo' || wire.sendPlay(event);
      },
      choice: (row) => choiceOf(first.game, settings, row),
      /** The plain ones as long as their writer is muted. */
      get teamNames() {
        return namesOf(first.host, settings.names);
      },
      watching,
      ...(kept && { kept: kept.state }),
      onEvent: (fn) => {
        this.listener = fn;
        const waiting = this.queue;
        this.queue = [];
        for (const [from, event] of waiting) fn(from, event);
      },
    };
  }

  private play(delta: number) {
    const session = this.runner.session!;
    // Slow motion only where nobody waits for the clock of another one.
    const speed = this.court?.sides === 'each' ? gameSpeed() : 1;
    session.update(Math.min(delta, 0.25) * speed);
    if (session.quit) return useMiniGameStore.getState().exit();
    const now = useMiniGameStore.getState().active!;
    // The code of the game came only now.
    if (
      now.ownsCamera !== session.ownsCamera ||
      now.freeMovement !== session.freeMovement ||
      now.pace !== session.pace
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
      const { match } = useRoomStore.getState();
      if (this.part === 'in' && match) ended(match);
      this.stop();
      this.over = true;
      this.finished = performance.now();
      useMiniGameStore.setState({
        active: undefined,
        hud: undefined,
        last: {
          id: now.id as MiniGameId,
          title: now.title,
          // "Play again" offers it to everybody once more.
          mode: now.mode,
          summary: result.summary,
          score: ownScore(
            result.score,
            this.court,
            useRoomStore.getState().you,
          ),
          finished: true,
          details: result.details ?? [],
        },
      });
      return;
    }
    this.letIn(session);
    this.hudTimer += delta;
    // A bar one has to stop must not lag behind.
    const { hud: seen } = useMiniGameStore.getState();
    const quick =
      (seen?.world?.panel?.needle ?? seen?.charge) !== undefined ? 0.03 : 0.1;
    if (this.hudTimer < quick) return;
    this.hudTimer = 0;
    const hud = session.hud();
    useMiniGameStore.setState({ hud });
    // Games for one, and those that name their keys, have words of their own.
    showNote(this.court?.sides === 'two' && !hud.keys ? notesOf(hud.help) : '');
    const { you, pick } = useRoomStore.getState();
    if (this.court && you)
      showTurn((session as SharedSession).turnSign?.(), this.court, you, pick);
  }

  /** The leader's page: friends who wait come in at the next break. */
  private letIn(session: SharedSession) {
    const { comers, on } = useAgainStore.getState();
    const { match, you, leader } = useRoomStore.getState();
    if (!comers.length || on || this.part !== 'in' || !match) {
      this.comes = 0;
      return;
    }
    if (you !== leader) return;
    const now = performance.now();
    this.comes ||= now;
    const state = session.carriesOn?.(now - this.comes > NO_BREAK);
    if (state === undefined) return;
    const seed = this.kept?.seed ?? match.seed;
    regroup(match, comers, { seed, state });
  }

  /** The world goes, or the player leaves everything. */
  dispose() {
    if (this.runner.session) this.stop(false);
    else return this.show();
    useMiniGameStore.setState({ active: undefined, hud: undefined });
  }
}

export function SharedGameHost() {
  const { camera, gl, scene } = useThree();
  const host = useMemo(() => new Host(camera, gl), [camera, gl]);
  useEffect(() => {
    const stops = [
      wire.onPlay(host.hear),
      wire.onNote(host.hearNote),
      useRoomStore.subscribe(host.watch),
    ];
    return () => {
      stops.forEach((stop) => stop());
      host.dispose();
    };
  }, [host]);
  const fresh = useMemo(
    () => new Fresh(gl, scene, camera),
    [gl, scene, camera],
  );
  useEffect(() => () => fresh.dispose(), [fresh]);
  useFrame((_, delta) => {
    host.frame(delta);
    // The kits and goals of a match stopped its first seconds.
    fresh.look(host.root, presetOf(useAppStore.getState().settings).post);
  });
  return <primitive object={host.root} />;
}
