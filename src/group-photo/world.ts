import { skinOf } from '../systems/wardrobe';
import { Color, PerspectiveCamera } from 'three';
import type { Camera, Object3D } from 'three';
import { JUMP_APEX } from '../realism/acts/photo';
import { eyes, isBuilt, personInfo } from '../realism/people';
import type { ActName } from '../realism/acts';
import type { PersonId } from '../realism/people';
import { HeldThings } from '../realism/held';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { gameClock } from '../state/clock-store';
import { extras } from '../state/extras-store';
import { gameInput, physicsRef } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { Cast } from '../stories/kit/cast';
import type { Actor } from '../stories/kit/cast';
import { clearNear, groundAt, isClear } from '../stories/kit/ground';
import type { Interactable } from '../systems/interaction';
import { choicesOf } from '../systems/photo-choices';
import type { PhotoChoices, Pose } from '../systems/photo-choices';
import { onPhoto } from '../systems/photos';
import { DEFAULT_AVATAR, SKIN_TONES } from '../systems/save';
import type { Avatar } from '../systems/save';
import { personFor } from '../world/character-mesh';
import { groupPhoto } from './data';
import type { Friend, LineKind } from './data';
import { COUNT, PhotoFlow } from './flow';
import type { Choice, FlowEvent, Phase, Way } from './flow';
import {
  asideSpots,
  CAMERA_AWAY,
  formation,
  inWorld,
  lookSpots,
  mirrored,
  selfieFormation,
} from './formation';
import type { Member, PhotoAct, Plan } from './formation';
import type { PhotoPlace, Vec3 } from './place';
import { laugh, tick } from './sounds';
import { company, deeds, QUIET, useGroupPhotoStore } from './store';
import type { Guest } from './store';
import { atPrayer, photoTime } from './times';

// The friends themselves: where each one stands, what each one does and says in
// every part of the photo (flow.ts). Everything here goes when they are gone.

/** They call from here on, and stop when the player is there (m). */
const CALL_FROM = 17,
  CALL_TO = 2.4;
/** After a goodbye they do not ask again for this long (s). */
const REST = 240;
const RUN = 3.5,
  WALK = 1.35;
/** The view is dark for this long while people change places (s). */
const DARK = 0.3;
/** A friend holds the phone this high, at arm's length (m), with this lens. */
const PHONE = { height: 1.5, before: 0.5, fov: 42 };

interface Cue {
  act: ActName;
  from: number;
  until: number;
  /** Runs on the clock of the photo, not on its own. */
  timed: boolean;
}
interface Person {
  member: Member;
  actor: Actor;
  friend?: Friend;
  slot: Vec3;
  pose: PhotoAct;
  cues: Cue[];
  /** Has fixed hair or scarf already. */
  ready: boolean;
  chance: number;
  /** Not in the picture: watches from behind the camera. */
  out: boolean;
}

/** Before the id of a friend of the room. */
const GUEST = 'room:';

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function bodyOf(friend: Friend): PersonId {
  const built = friend.person.find((p) => isBuilt(p as PersonId));
  return (
    (built as PersonId | undefined) ??
    personFor(friend.body, {
      skinTone: SKIN_TONES[1],
      hair: 'short',
      outfitColor: friend.color,
    })
  );
}

export class GroupPhotoWorld {
  readonly cast = new Cast(true);
  readonly flow = new PhotoFlow();
  private readonly held: HeldThings;
  private readonly people: Person[] = [];
  private me: Person | undefined;
  private clock = 0;
  private calledAt = -Infinity;
  private restUntil = 0;
  /** Everybody has what they fix fixed by then. */
  private busyUntil = 0;
  /** Later on: a remark, a laugh. */
  private readonly later: { at: number; run: () => void }[] = [];
  private dark: { left: number; run: () => void } | undefined;
  private lateCame = false;
  private readonly said = new Map<LineKind, number>();
  private readonly target: Interactable;
  private readonly avatar: Avatar;
  private readonly offs: (() => void)[] = [];
  private readonly shoot = useCameraStore.getState().shoot;
  private body: Object3D | undefined;
  private choices: PhotoChoices = choicesOf(
    useAppStore.getState().settings.groupPhoto,
  );
  private planning = false;
  /** Who holds the phone while the player is in the picture. */
  private taker: Person | undefined;
  /** 1: the women stand on the right (+x); -1: on the left for once. */
  private women: 1 | -1 = 1;
  /** Take the picture of the frame that is being drawn. */
  wanted = false;

  constructor(
    private readonly place: PhotoPlace,
    few: boolean,
    /** Less movement was asked for. */
    private readonly still: boolean,
  ) {
    this.held = new HeldThings(this.cast.group);
    this.avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    const { friends } = groupPhoto();
    for (const friend of few
      ? friends.filter((f) => !['rohail', 'minahil'].includes(f.id))
      : friends)
      this.add(friend);
    this.gatherToTalk(true);
    this.cast.meets = 8;
    const caller = this.person('caller');
    this.target = {
      id: 'group-photo',
      type: 'actor',
      position: caller.actor.position,
      height: 1.5,
      label: caller.friend!.name,
      verb: 'Take their photo',
      use: () => this.accept(),
    };
    deeds.press = () => this.flow.press();
    deeds.finish = () => this.flow.finish();
    deeds.choose = (choice) => this.choose(choice);
    deeds.plan = (on) => this.plan(on);
    useGroupPhotoStore.setState({
      friends: this.people.map((p) => ({
        id: p.member.id,
        body: p.member.body,
        name: p.friend!.name,
      })),
    });
    this.offs.push(
      onPhoto((photo) => {
        if (this.flow.phase === 'waiting') return;
        useGroupPhotoStore.setState((s) => ({
          photos: [...s.photos, photo].slice(-12),
        }));
      }),
      useCameraStore.subscribe((s, old) => {
        // The phone was put away: Esc, the map, a menu.
        if (old.up && !s.up && this.flow.way !== 'swap' && !this.planning)
          this.flow.finish(true);
      }),
      useAppStore.subscribe((s, old) => {
        if (s.settings.groupPhoto !== old.settings.groupPhoto)
          this.chosen(choicesOf(s.settings.groupPhoto));
      }),
    );
  }

  private add(friend: Friend) {
    const person = bodyOf(friend);
    const own = personInfo(person).height;
    const { outfitColor, skinTone, hair } = {
      outfitColor: friend.color,
      skinTone: SKIN_TONES[(friend.name.length + this.people.length) % 3]!,
      hair: 'short' as const,
    };
    const actor = this.cast.add(
      { id: friend.id, name: friend.name, body: friend.body },
      {
        body: friend.body,
        look: { skinTone, hair, outfitColor, person },
        key: `photo:${friend.id}`,
      },
    );
    actor.rig!.group.scale.setScalar((friend.height ?? own) / own);
    this.people.push({
      member: {
        id: friend.id,
        body: friend.body,
        part: friend.part,
        height: friend.height ?? own,
      },
      actor,
      friend,
      slot: [...actor.position],
      pose: 'photo.smile',
      cues: [],
      ready: false,
      out: false,
      chance: (this.people.length * 0.618 + 0.21) % 1,
    });
  }
  /** Friends of the room who stand near come into the row, on this page only. */
  private bring() {
    this.sendOff();
    const guests = company.near?.(this.place.at) ?? [];
    guests.forEach((guest, i) => this.addGuest(guest, i));
    company.hide?.(guests.map((g) => g.id));
  }
  private addGuest({ id, name, look }: Guest, i: number) {
    const { body } = look;
    const person = personFor(body, look);
    const friend: Friend = {
      id: GUEST + id,
      name,
      body,
      person: [person],
      color: look.outfitColor,
      part: 'lively',
    };
    const actor = this.cast.add(
      { id: friend.id, name, body },
      { body, look: { ...look, person }, key: `photo:${friend.id}` },
    );
    actor.rig!.tint(new Color(look.outfitColor), new Color(skinOf(look)));
    // It is dark while they come: from the end of their own side.
    const side = body === 'male' ? -this.women : this.women;
    actor.put(this.at(side * 2.6, 0.6 + i * 0.5), this.place.yaw);
    this.people.push({
      member: {
        id: friend.id,
        body,
        part: 'lively',
        height: personInfo(person).height,
      },
      actor,
      friend,
      slot: [...actor.position],
      pose: 'photo.smile',
      cues: [],
      ready: true,
      out: false,
      chance: (this.people.length * 0.618 + 0.21) % 1,
    });
  }
  /** Their own bodies are seen again, where they are now. */
  private sendOff() {
    for (let i = this.people.length - 1; i >= 0; i -= 1) {
      const { id } = this.people[i]!.member;
      if (!id.startsWith(GUEST)) continue;
      this.cast.remove(id);
      this.people.splice(i, 1);
    }
    company.hide?.([]);
  }
  private person(part: Friend['part']): Person {
    return this.people.find((p) => p.member.part === part) ?? this.people[0]!;
  }
  private everybody(): Person[] {
    return this.me ? [...this.people, this.me] : this.people;
  }

  /** Metres from the player to the friends. */
  get far(): number {
    return flat(this.eyeFeet(), this.place.at);
  }
  /** May they go home now, unseen or at least unnoticed? */
  get idle(): boolean {
    return this.flow.phase === 'waiting' && !this.dark;
  }
  /** Tests: the player stands in front of the one who asks. */
  visit(away = 1.6): void {
    const { position } = this.person('caller').actor;
    const { yaw } = this.place;
    const at: Vec3 = [
      position[0] - Math.sin(yaw) * away,
      position[1],
      position[2] - Math.cos(yaw) * away,
    ];
    usePlayerStore
      .getState()
      .requestTeleport({ position: at, yaw: yaw + Math.PI });
  }
  /** Tests: everybody by name, with what they do now. */
  report(): { name: string; act: string | undefined; ready: boolean }[] {
    return this.everybody().map((p) => ({
      name: p.actor.info.name,
      act: p.actor.rig?.motion?.act,
      ready: p.actor.rig?.ready ?? false,
    }));
  }
  private eyeFeet(): Vec3 {
    return (physicsRef.current?.player.feet() ??
      usePlayerStore.getState().position) as Vec3;
  }

  // ---- what they say ----

  private say(kind: LineKind, by?: Person, seconds = 3.4) {
    const names = new Set(this.people.map((p) => p.friend!.name));
    const absent = groupPhoto().friends.filter((f) => !names.has(f.name));
    const late = this.person('late');
    let lines = groupPhoto().lines[kind].filter(
      (l) => !absent.some((f) => l.includes(f.name)),
    );
    // Nobody waits for somebody who is there.
    if (kind === 'wait' && !late.actor.walking)
      lines = lines.filter((l) => !l.includes(late.friend!.name));
    const n = this.said.get(kind) ?? Math.floor(this.clock) % lines.length;
    this.said.set(kind, n + 1);
    const text = lines[n % lines.length];
    if (text) (by ?? this.speaker(kind)).actor.remark(text, seconds);
  }
  private speaker(kind: LineKind): Person {
    const part: Partial<Record<LineKind, Friend['part']>> = {
      gather: 'strong',
      hair: 'joker',
      late: 'late',
      wait: 'strong',
      again: 'lively',
      look: 'lively',
      selfie: 'lively',
    };
    if (kind === 'like')
      return this.people[Math.floor(this.clock) % this.people.length]!;
    return this.person(part[kind] ?? 'caller');
  }
  private get her() {
    return this.avatar.body === 'female';
  }

  // ---- what they do ----

  private cue(
    p: Person,
    act: ActName,
    wait = 0,
    long = Infinity,
    timed = false,
  ) {
    const from = this.clock + wait;
    // What was going on ends where the new thing begins.
    for (const c of p.cues) c.until = Math.min(c.until, from);
    p.cues = p.cues.filter((c) => c.until > this.clock);
    p.cues.push({ act, from, until: from + long, timed });
  }
  private rest(p: Person) {
    p.cues.length = 0;
  }
  private after(seconds: number, run: () => void) {
    this.later.push({ at: this.clock + seconds, run });
  }

  private at(x: number, z: number): Vec3 {
    const p = inWorld(this.place.at, this.place.yaw, x, z);
    p[1] = groundAt(p[0], p[2], this.place.at[1]);
    return p;
  }

  /** Two rounds of talk, men and women each by themselves. */
  private gatherToTalk(now = false) {
    for (const body of ['male', 'female'] as const) {
      const round = this.people.filter((p) => p.member.body === body);
      const side = body === 'male' ? -this.women : this.women;
      const middle = this.at(side * 1.4, 0.1);
      round.forEach((p, i) => {
        // The one who calls stands on the open side.
        const a =
          Math.PI +
          (i * 2 * Math.PI) / round.length +
          (body === 'male' ? 0.3 : 0);
        const spot = this.at(
          side * 1.4 + Math.sin(a) * 0.72,
          0.1 + Math.cos(a) * 0.72,
        );
        const { actor } = p;
        this.rest(p);
        actor.pace = WALK;
        actor.face = undefined;
        if (now) {
          actor.put(
            spot,
            Math.atan2(-(middle[0] - spot[0]), -(middle[2] - spot[2])),
          );
          if (
            p.member.part === 'late' &&
            flat(this.place.far, this.place.at) > 6
          ) {
            actor.put(this.place.far, 0);
            actor.hidden = true;
          }
        } else actor.walk(spot);
        p.slot = middle;
        actor.face = middle;
      });
    }
  }

  private accept() {
    // They are still there when the time is up, as long as the player is near.
    if (!photoTime(gameClock.day, gameClock.minutes)) {
      if (this.flow.phase === 'waiting') this.notNow();
      return;
    }
    if (!this.flow.accept()) return;
    this.ours = true;
    useGroupPhotoStore.setState({ photos: [] });
    this.move(() => this.hold('camera'));
  }

  private notNow() {
    useTaskStore
      .getState()
      .notify(
        atPrayer(gameClock.day, gameClock.minutes)
          ? 'It is time for the prayer. The photo can wait.'
          : 'Not now: your friends have to go.',
      );
  }

  private choose(wish: Choice) {
    if (this.flow.phase !== 'look' || this.dark) return;
    // No other picture when the prayer has begun.
    const late = wish !== 'bye' && atPrayer(gameClock.day, gameClock.minutes);
    if (late) this.notNow();
    const choice = late ? 'bye' : wish;
    this.plan(false);
    this.later.length = 0; // no more words about the last picture
    this.flow.choose(choice);
    if (choice === 'bye') return;
    this.ours = true;
    this.move(() => this.hold(choice));
  }

  /** Does something while the view is dark. */
  private move(run: () => void) {
    this.dark = { left: this.still ? 0 : DARK, run };
    if (!this.still) useGroupPhotoStore.setState({ dark: true });
  }

  /** The player goes where the picture is taken from, or into the group. */
  private hold(way: Way) {
    const player = physicsRef.current?.player;
    const camera = useCameraStore.getState();
    if (!player) return;
    this.bring();
    const { place } = this;
    if (way === 'camera') {
      player.teleport(place.camera);
      player.setYaw(place.yaw + Math.PI);
    } else {
      this.addMe();
      const at = way === 'selfie' ? this.at(0, -0.7) : this.me!.slot;
      player.teleport(at);
      player.setYaw(place.yaw);
      this.me!.actor.put(at, place.yaw);
    }
    if (way === 'swap') {
      // The one who asked takes the phone and is there at once.
      this.arrange();
      return;
    } else {
      useCameraStore.setState({ shoot: () => this.flow.press() });
      camera.raise();
      if (way === 'selfie') usePlayerStore.getState().setMode('third');
      // The phone begins wide; the group fills more of the picture.
      else this.after(0.2, () => useCameraStore.getState().zoomBy(1.3));
    }
    this.takePlaces(true);
  }

  /** In the dark: everybody is at their place at once, one of them has the phone. */
  private arrange() {
    const { place } = this;
    this.setSlots(place.at, place.yaw);
    for (const p of this.everybody()) {
      this.rest(p);
      if (p === this.taker) continue;
      p.actor.hidden = false;
      p.ready = true;
      p.actor.put(p.slot, p.out ? place.yaw + Math.PI : place.yaw);
      p.actor.face = p.out ? [...place.at] : this.ahead(p.slot, place.yaw);
    }
    this.lateCame = true;
    // The player's own eyes and feet are where their body stands.
    if (this.me) physicsRef.current?.player.teleport(this.me.slot);
    this.taker!.actor.put(place.camera, place.yaw + Math.PI);
    this.cue(this.taker!, 'photo.shoot');
  }

  // ---- what the player chooses ----

  /** The choices are opened: time stands still for the photo, not for the campus. */
  private plan(on: boolean) {
    const { phase, way } = this.flow;
    const may =
      phase === 'look' ||
      (way !== 'selfie' && (phase === 'gather' || phase === 'ready'));
    if (on === this.planning || (on && (!may || this.dark))) return;
    this.planning = on;
    useGroupPhotoStore.setState({ planning: on });
    if (phase === 'look' || !this.flow.shooting) return;
    if (on) {
      if (way === 'camera') this.lowerPhone();
      this.lateHere();
      this.preview();
      return;
    }
    this.flow.rearrange();
    if (way !== 'camera') return;
    useCameraStore.getState().raise();
    this.after(0.2, () => useCameraStore.getState().zoomBy(1.3));
  }

  private chosen(choices: PhotoChoices) {
    const old = this.choices;
    this.choices = choices;
    if (!this.planning || !this.flow.shooting) return;
    const moved =
      old.spot !== choices.spot || old.away.join() !== choices.away.join();
    if (this.flow.way === 'swap' && moved)
      this.move(() => {
        this.arrange();
        this.preview();
      });
    else if (moved || this.changes(old)) this.preview();
  }
  private changes(old: PhotoChoices): boolean {
    const { pose, poses } = this.choices;
    return (
      old.pose !== pose || JSON.stringify(old.poses) !== JSON.stringify(poses)
    );
  }

  /** They show at once what was chosen. */
  private preview() {
    this.takePlaces(false);
    useGroupPhotoStore.setState({ pose: this.pose });
    for (const p of this.everybody()) {
      if (p === this.taker || p.out) continue;
      const wait = 0.15 + p.chance * 0.35;
      if (!p.pose.startsWith('photo.jump')) this.cue(p, p.pose, wait);
      else if (this.still) this.cue(p, 'photo.victory', wait);
      else this.cue(p, p.pose, wait, 1.6, true);
    }
  }

  /** Nobody comes running into the choices. */
  private lateHere() {
    this.later.length = 0;
    this.lateCame = true;
    for (const p of this.people) {
      p.ready = true;
      if (!p.actor.hidden) continue;
      p.actor.hidden = false;
      p.actor.put(p.slot, this.place.yaw);
    }
  }

  private get pose(): Pose | 'own' {
    const { pose } = this.choices;
    return pose === 'turn' ? this.flow.pose : pose;
  }
  private get plans(): Plan {
    return { own: this.choices.poses, spot: this.choices.spot };
  }

  private addMe() {
    if (this.me) return;
    const { avatar } = this;
    const person = personFor(avatar.body, avatar);
    const actor = this.cast.add(
      { id: 'player', name: 'You', body: avatar.body },
      { body: avatar.body, look: { ...avatar, person }, key: 'photo:player' },
    );
    actor.nameless = true;
    actor.rig!.tint(new Color(avatar.outfitColor), new Color(skinOf(avatar)));
    const { yaw } = this.place;
    this.me = {
      member: {
        id: 'player',
        body: avatar.body,
        part: 'player',
        height: personInfo(person).height,
      },
      actor,
      slot: this.at(0, 0),
      pose: 'photo.smile',
      cues: [],
      ready: true,
      out: false,
      chance: 0.5,
    };
    actor.put(this.me.slot, yaw);
  }
  private removeMe() {
    if (!this.me) return;
    this.cast.remove('player');
    this.me = undefined;
    if (this.body)
      this.body.visible = usePlayerStore.getState().mode !== 'first';
  }

  /** Who is in the picture and who takes it. Somebody always is, and somebody does. */
  private pick() {
    const { away } = this.choices;
    const all = this.people.every((p) => away.includes(p.member.id));
    for (const p of this.people) p.out = !all && away.includes(p.member.id);
    this.taker =
      this.flow.way === 'swap'
        ? (this.people.find((p) => p.out) ?? this.person('caller'))
        : undefined;
  }

  /** Works out where everybody belongs for the pose of the moment. */
  private setSlots(at: Vec3, yaw: number) {
    this.pick();
    const { way } = this.flow;
    const { pose, plans } = this;
    const people = this.everybody().filter((p) => p !== this.taker);
    const members = people.filter((p) => !p.out).map((p) => p.member);
    const slots =
      way === 'selfie'
        ? selfieFormation(
            members.filter((m) => m.part !== 'player'),
            this.avatar.body,
            pose,
            plans,
          )
        : formation(members, pose, plans);
    this.women = way === 'swap' && mirrored(members, plans) ? -1 : 1;
    const spot = (x: number, z: number): Vec3 => {
      const to = inWorld(at, yaw, x, z);
      to[1] = groundAt(to[0], to[2], at[1]);
      return to;
    };
    for (const s of slots) {
      const p = people.find((o) => o.member.id === s.id)!;
      p.slot = spot(s.x, s.z);
      p.pose = s.act;
    }
    const watching = people.filter((p) => p.out);
    for (const s of asideSpots(watching.map((p) => p.member))) {
      const p = watching.find((o) => o.member.id === s.id)!;
      const to = spot(s.x * this.women, s.z);
      p.slot = isClear(to, 0.3) ? to : (clearNear(to) ?? p.actor.position);
      p.pose = 'photo.smile';
    }
  }

  /** They go to their places; `from` nowhere special the first time. */
  private takePlaces(fresh: boolean) {
    const { way } = this.flow;
    const selfie = way === 'selfie';
    const { place } = this;
    const yaw = selfie ? this.playerYaw() : place.yaw;
    this.setSlots(selfie ? this.eyeFeet() : place.at, yaw);
    const first = fresh && way === 'camera' && this.flow.pictures === 0;
    for (const p of this.everybody()) {
      const { actor, member } = p;
      if (p === this.taker) continue;
      actor.face = p.out ? [...place.at] : this.ahead(p.slot, yaw);
      if (member.part === 'player') {
        this.rest(p);
        // The phone is the camera here: neither it nor the arm is in the picture.
        if (selfie) this.cue(p, 'photo.smile');
        else if (!fresh) actor.walk(p.slot);
        continue;
      }
      this.rest(p);
      if (p.out) actor.hidden = false;
      if (member.part === 'late' && actor.hidden) {
        // Somebody always comes too late.
        this.after(1.3, () => {
          actor.hidden = false;
          actor.pace = RUN;
          actor.walk(p.slot);
          this.say('late', p, 3);
          this.lateCame = true;
        });
        continue;
      }
      actor.pace = WALK;
      if (flat(actor.position, p.slot) > 0.07) actor.walk(p.slot);
      p.ready = !first;
    }
    if (!first || this.people.some((p) => p.out && p.member.part === 'late'))
      this.lateCame = true;
  }
  private ahead([x, y, z]: Vec3, yaw: number): Vec3 {
    return [x - Math.sin(yaw) * 9, y, z - Math.cos(yaw) * 9];
  }
  private playerYaw(): number {
    return physicsRef.current?.player.yaw() ?? this.place.yaw;
  }

  private settled(): boolean {
    if (!this.lateCame || this.dark) return false;
    const selfie = this.flow.way === 'selfie';
    const yaw = selfie ? this.playerYaw() : this.place.yaw;
    let all = this.clock > this.busyUntil;
    for (const p of this.people) {
      if (p === this.taker || p.out) continue;
      if (p.actor.walking || p.actor.hidden) {
        all = false;
        continue;
      }
      if (Math.abs(wrap(p.actor.yaw - yaw)) > 0.12) all = false;
      if (p.ready) continue;
      // Hair, scarf: once, when they have come to their place.
      p.ready = true;
      const scarf = p.friend!.id === 'eman' || p.friend!.id === 'hania';
      const { part } = p.member;
      if (scarf || part === 'joker' || part === 'calm' || part === 'late') {
        this.cue(
          p,
          scarf ? 'photo.scarf' : 'photo.hair',
          0.35 + p.chance * 0.5,
          3.2,
        );
        if (part !== 'late') this.busyUntil = this.clock + 2.6;
        if (part === 'joker') this.say('hair', p, 2.4);
        all = false;
      }
    }
    return all;
  }

  // ---- parts of the photo ----

  private on(e: FlowEvent) {
    if (e.kind === 'say') {
      if (e.line === 'thanks' && this.her) this.say('thanksHer');
      else this.say(e.line);
    } else if (e.kind === 'tick') {
      tick(e.left);
      useGroupPhotoStore.setState({ number: e.left });
    } else if (e.kind === 'shot') {
      if (e.way === 'swap') this.wanted = true;
      else this.shoot();
    } else this.begin(e.phase);
  }

  private begin(phase: Phase) {
    const { flow } = this;
    const show = useGroupPhotoStore.setState;
    show({ phase, way: flow.way, pose: this.pose, number: 0 });
    this.cast.names =
      phase === 'waiting' || phase === 'look' || phase === 'bye';
    switch (phase) {
      case 'gather':
        // The first time the move in the dark does it.
        if (!this.dark && flow.pictures > 0 && flow.t === 0) this.nextPose();
        return;
      case 'count':
        this.strike();
        return;
      case 'after':
        this.laughAll();
        return;
      case 'look':
        this.sendOff();
        this.comeAndLook();
        return;
      case 'bye':
        this.sendOff();
        this.plan(false);
        this.putAway();
        this.turnToThem();
        this.people.forEach((p, i) => {
          p.actor.walk(p.actor.position);
          p.actor.face = this.eyeFeet();
          this.cue(p, 'photo.thanks', 0.3 + i * 0.22, 3);
        });
        this.restUntil = this.clock + REST;
        return;
      case 'waiting':
        this.sendOff();
        this.dark = undefined;
        this.later.length = 0;
        this.planning = false;
        show({ dark: false, planning: false });
        this.putAway();
        this.gatherToTalk();
        return;
      default:
    }
  }

  /** Same people, next pose. Not when a choice has just begun a new way. */
  private nextPose() {
    if (this.changing) return;
    this.takePlaces(false);
  }
  private get changing(): boolean {
    return (
      (this.flow.way === 'camera' || this.flow.way === 'selfie') &&
      !useCameraStore.getState().up
    );
  }

  /** The poses, each a moment after the other; the jump on the last number. */
  private strike() {
    for (const p of this.everybody()) p.actor.says = undefined;
    this.later.length = 0;
    for (const p of this.everybody()) {
      if (p === this.taker || p.out) continue;
      if (this.flow.way === 'selfie' && p.member.part === 'player') continue;
      if (p.pose.startsWith('photo.jump')) {
        const apart = (p.chance - 0.5) * 0.09;
        if (this.still) this.cue(p, 'photo.victory', p.chance * 0.6);
        else this.cue(p, p.pose, COUNT - JUMP_APEX + apart, 1.6, true);
      } else this.cue(p, p.pose, 0.1 + p.chance * 0.8);
    }
  }

  private laughAll() {
    const eye = this.eyeFeet();
    const jumped = this.everybody().some((p) =>
      p.pose.startsWith('photo.jump'),
    );
    this.people.forEach((p, i) => {
      if (p === this.taker) return;
      const wait = (jumped ? 0.95 : 0.45) + p.chance * 0.7;
      const calm = p.member.part === 'calm';
      if (calm) this.cue(p, 'photo.smile', wait);
      else
        this.cue(p, i % 2 ? 'photo.laugh' : 'photo.laughBack', wait, 2.7, true);
      if (calm && i % 2) return;
      const [x, , z] = p.actor.position;
      const yaw = this.playerYaw();
      const dx = x - eye[0],
        dz = z - eye[2];
      const side =
        (dx * Math.cos(yaw) - dz * Math.sin(yaw)) /
        Math.max(1, Math.hypot(dx, dz));
      laugh(p.member.body, side, p.chance, wait);
    });
  }

  /** Round the player, to see the screen. */
  private comeAndLook() {
    this.putAway(true);
    const feet = this.eyeFeet();
    // From the player to the open side: the middle of the group, or the camera.
    const goal =
      this.flow.way === 'camera' ? this.place.at : this.at(0, -CAMERA_AWAY);
    const dx = goal[0] - feet[0],
      dz = goal[2] - feet[2];
    const long = Math.hypot(dx, dz) || 1;
    const ahead = [dx / long, dz / long] as const;
    // To the side on which the women stood, so that nobody has to cross.
    const right = this.at(this.women, 0);
    let side = [-ahead[1], ahead[0]] as [number, number];
    const { at } = this.place;
    if (side[0] * (right[0] - at[0]) + side[1] * (right[2] - at[2]) < 0)
      side = [ahead[1], -ahead[0]];
    this.screen = [feet[0] + ahead[0] * 0.4, feet[1], feet[2] + ahead[1] * 0.4];
    const taken: Vec3[] = [];
    for (const s of lookSpots(this.people.map((p) => p.member))) {
      const p = this.people.find((o) => o.member.id === s.id)!;
      const x = feet[0] + ahead[0] * s.z + side[0] * s.x,
        z = feet[2] + ahead[1] * s.z + side[1] * s.x;
      let to: Vec3 = [x, groundAt(x, z, feet[1]), z];
      if (!isClear(to, 0.3))
        to = clearNear(to, { avoid: [...taken, feet] }) ?? p.actor.position;
      taken.push(to);
      this.rest(p);
      p.actor.hidden = false;
      p.actor.pace = 1.7;
      p.actor.walk(to);
      p.slot = to;
      p.actor.face = this.screen;
      p.ready = true;
      this.cue(p, 'photo.peek', 0.2 + p.chance * 0.5);
    }
    const player = physicsRef.current?.player;
    player?.setYaw(Math.atan2(-ahead[0], -ahead[1]));
    this.after(3, () => this.say('like'));
    this.after(7, () => this.say('like'));
  }

  /** Who says goodbye at once, before they have come round, still sees them. */
  private turnToThem() {
    const player = physicsRef.current?.player;
    const [x, , z] = this.eyeFeet();
    const yaw = this.playerYaw();
    let before = 0,
      dx = 0,
      dz = 0;
    for (const { actor } of this.people) {
      const a = actor.position[0] - x,
        b = actor.position[2] - z;
      const d = Math.hypot(a, b) || 1;
      dx += a / d;
      dz += b / d;
      if ((-Math.sin(yaw) * a - Math.cos(yaw) * b) / d > 0.6) before += 1;
    }
    if (before * 2 < this.people.length) player?.setYaw(Math.atan2(-dx, -dz));
  }

  /** Is the phone up for the group photo? If not, the player holds it for themselves. */
  private ours = false;
  /** The phone and the camera are the player's own again. */
  private putAway(free = false) {
    useCameraStore.setState({ shoot: this.shoot });
    if (this.ours) {
      if (free) this.lowerPhone();
      else useCameraStore.getState().lower();
    }
    this.ours = false;
    this.removeMe();
  }
  /**
   * The mouse is needed for the buttons. Letting go of it while the phone is up
   * puts the phone away and does not open the menu.
   */
  private lowerPhone() {
    if (!useCameraStore.getState().up) return;
    if (document.pointerLockElement) void document.exitPointerLock();
    else useCameraStore.getState().lower();
  }

  /** Keys that walk do nothing while one looks at the picture or stands in it. */
  private hands() {
    const { phase, way, shooting } = this.flow;
    const still =
      phase === 'look' || this.planning || (way === 'swap' && shooting);
    const overlay = useAppStore.getState().overlay;
    if (overlay) return;
    if (still && gameInput.context === 'explore') gameInput.setContext('menu');
    // A game that has begun in between has its own keys.
    else if (!still && this.stopped && gameInput.context === 'menu')
      gameInput.setContext('explore');
    this.stopped = still;
  }
  private stopped = false;
  /** Where the player holds the phone while they look at it. */
  private screen: Vec3 = [0, 0, 0];

  // ---- every frame ----

  update(dt: number, camera: Camera): void {
    this.clock += dt;
    const { flow } = this;
    if (this.dark && (this.dark.left -= dt) <= 0) {
      const { run } = this.dark;
      this.dark = undefined;
      run();
      useGroupPhotoStore.setState({ dark: false });
    }
    for (let i = this.later.length - 1; i >= 0; i -= 1)
      if (this.later[i]!.at <= this.clock) this.later.splice(i, 1)[0]!.run();
    // A friend who takes the picture waits while a menu or the phone is open.
    const busy =
      flow.way === 'swap' &&
      flow.shooting &&
      useAppStore.getState().overlay !== null;
    if (!this.dark && !busy && !(this.planning && flow.shooting))
      flow.step(dt, flow.phase === 'gather' && this.settled());
    for (const e of flow.take()) this.on(e);
    eyes.open = flow.eyesOpen;
    if (
      flow.way === 'swap' &&
      flow.phase === 'ready' &&
      flow.t > 1.4 &&
      !busy &&
      !this.planning
    )
      flow.press();
    if (flow.phase !== 'waiting' && flow.phase !== 'bye' && this.far > 24)
      flow.leave();
    this.hands();
    if (flow.phase === 'waiting') this.wait();
    if (flow.way === 'selfie' && flow.phase === 'ready') this.followSelfie();

    for (const p of this.everybody()) this.act(p);
    if (this.me && flow.way === 'selfie') {
      const at = this.eyeFeet();
      this.me.actor.position = [...at];
      this.me.actor.yaw = this.playerYaw();
    }
    // They look at whoever takes the picture: the lens, or the player's eyes.
    if (flow.way === 'swap' && flow.shooting) this.film(camera);
    const { x, y, z } = camera.position;
    if (flow.phase === 'look') {
      // The screen in the player's hands.
      const [a, b, c] = this.screen;
      this.cast.update(dt, [a, b, c], 1.2);
    } else this.cast.update(dt, [x, y - 1.6, z], 1.6);
    this.held.begin();
    for (const p of this.everybody()) this.held.add(p.actor.rig!);
    this.held.end();
  }

  private act(p: Person) {
    const { motion } = p.actor;
    motion.act = undefined;
    motion.actTime = undefined;
    for (const c of p.cues) {
      if (this.clock < c.from || this.clock >= c.until) continue;
      motion.act = c.act;
      if (c.timed) motion.actTime = this.clock - c.from;
    }
  }

  /** Talk among themselves; one of them calls when the player comes by. */
  private wait() {
    const caller = this.person('caller');
    const feet = this.eyeFeet();
    const d = flat(feet, caller.actor.position);
    const asks =
      d < CALL_FROM &&
      this.clock > this.restUntil &&
      useAppStore.getState().overlay === null &&
      photoTime(gameClock.day, gameClock.minutes);
    caller.actor.calls = asks;
    for (const body of ['male', 'female'] as const) {
      const round = this.people.filter(
        (p) => p.member.body === body && !p.actor.hidden,
      );
      const turn = Math.floor(this.clock / 4.3 + (body === 'male' ? 0 : 0.4));
      round.forEach((p, i) => {
        const free = !(asks && p === caller);
        p.actor.activity =
          free && !p.actor.walking && turn % round.length === i
            ? 'talk'
            : 'none';
        p.actor.face = free ? p.slot : feet;
      });
    }
    if (asks && d > CALL_TO && !caller.actor.walking) {
      if (!caller.cues.length) this.cue(caller, 'photo.call');
    } else this.rest(caller);
    if (asks && this.clock - this.calledAt > 9) {
      this.calledAt = this.clock;
      this.say(this.her ? 'callHer' : 'call', caller, 5);
    }
    if (!extras.targets.includes(this.target))
      extras.targets = [...extras.targets, this.target];
    this.target.position = caller.actor.position;
  }

  /** In a selfie the friends stay behind the player who turns. */
  private followSelfie() {
    const yaw = this.playerYaw();
    const feet = this.eyeFeet();
    const [x, z, turned] = this.followed;
    if (
      Math.hypot(feet[0] - x, feet[2] - z) < 0.02 &&
      Math.abs(wrap(yaw - turned)) < 0.01
    )
      return;
    this.followed = [feet[0], feet[2], yaw];
    this.setSlots(feet, yaw);
    for (const p of this.people) {
      if (p.out) continue;
      p.actor.face = this.ahead(p.slot, yaw);
      if (flat(p.actor.position, p.slot) > 0.45) p.actor.walk(p.slot);
    }
  }

  private followed: [x: number, z: number, yaw: number] = [0, 0, 0];

  /** The view through the phone in the friend's hands. */
  private film(camera: Camera) {
    const { place } = this;
    const [x, y, z] = inWorld(
      place.at,
      place.yaw,
      0,
      -CAMERA_AWAY + PHONE.before,
    );
    camera.position.set(x, y + PHONE.height, z);
    camera.up.set(0, 1, 0);
    camera.lookAt(place.at[0], place.at[1] + 1.02, place.at[2]);
    this.lens(camera, PHONE.fov);
    this.filming = true;
  }
  private filming = false;
  private lensBefore = 0;
  private lens(camera: Camera, fov: number) {
    if (!(camera instanceof PerspectiveCamera) || camera.fov === fov) return;
    if (!this.filming) this.lensBefore = camera.fov;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  /** After everybody else has moved the camera and the player's body. */
  finishFrame(camera: Camera, body: Object3D | undefined): void {
    this.body = body;
    // My own body stands in the group instead.
    if (this.me && body) body.visible = false;
    if (this.filming && !(this.flow.way === 'swap' && this.flow.shooting)) {
      this.filming = false;
      if (this.lensBefore) {
        const back = this.lensBefore;
        this.lensBefore = 0;
        this.filming = true; // the lens is not remembered again
        this.lens(camera, back);
        this.filming = false;
      }
    }
  }

  dispose(camera?: Camera): void {
    eyes.open = false;
    this.flow.leave();
    this.flow.take();
    this.sendOff();
    this.putAway();
    if (camera) this.finishFrame(camera, this.body);
    if (
      this.stopped &&
      gameInput.context === 'menu' &&
      !useAppStore.getState().overlay
    )
      gameInput.setContext('explore');
    for (const off of this.offs) off();
    extras.targets = extras.targets.filter((t) => t !== this.target);
    deeds.press = deeds.finish = deeds.choose = deeds.plan = undefined;
    useGroupPhotoStore.setState(QUIET);
    this.held.dispose();
    this.cast.dispose();
  }
}
