import type { SharedContext } from '../contract';
import type { SharedDuel } from './basketball-duel';

// Somebody at the keys of one against one, for unit tests.

const KEYS = {
  primary: 'Mouse0',
  jump: 'Space',
  tackle: 'KeyF',
  sprint: 'ShiftLeft',
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
} as const;
type Key = keyof typeof KEYS;
const VIEW = { yaw: 0, pitch: 0 };

interface Player {
  id: string;
  ctx: SharedContext;
  game: SharedDuel;
}

/** `clock`: the time of the test (s). */
export function duelPlayer(clock: () => number) {
  const hands = new Map<
    string,
    { held: Set<Key>; wait: number; aim: number; last: number }
  >();
  /** To the ring with the ball, in front of the other one without it. */
  const play = (f: Player) => {
    const { game: g } = f;
    const { input, random } = f.ctx;
    const now = clock();
    let hand = hands.get(f.id);
    if (!hand)
      hands.set(f.id, (hand = { held: new Set(), wait: 0, aim: 0.7, last: 0 }));
    const hold = (k: Key, on: boolean) => {
      if (on === hand.held.has(k)) return;
      hand.held[on ? 'add' : 'delete'](k);
      input[on ? 'down' : 'up'](KEYS[k], now * 1000, VIEW);
    };
    const tap = (k: Key) => {
      input.down(KEYS[k], now * 1000, VIEW);
      input.up(KEYS[k], now * 1000 + 1, VIEW);
    };
    const frame = () => {
      input.frame(now * 1000, now - hand.last, VIEW);
      hand.last = now;
    };
    const { you, them, f: ball, hoop, stage } = g;
    if (g.phase !== 'live' || !g.active) {
      for (const k of [...hand.held]) hold(k, false);
      return frame();
    }
    const a = stage.a(you.at.x, you.at.z),
      b = stage.b(you.at.x, you.at.z);
    const go = (ta: number, tb: number) => {
      hold('moveForward', ta - a > 0.25);
      hold('moveBack', ta - a < -0.25);
      hold('moveRight', tb - b > 0.25);
      hold('moveLeft', tb - b < -0.25);
    };
    const near = Math.hypot(them.at.x - you.at.x, them.at.z - you.at.z);
    if (g.owner === you) {
      if (you.shot) {
        if (you.shot.t / you.bar >= hand.aim) hold('primary', false);
        return frame();
      }
      hold('primary', false);
      const d = Math.hypot(hoop.a - a, b);
      if (!g.cleared) go(hoop.a - 7.6, b);
      else {
        go(hoop.a - 0.5, Math.sin(now) * 2);
        hold('sprint', true);
        if (near < 1.3 && now > hand.wait) {
          tap('jump');
          hand.wait = now + 0.8;
        }
        if (d < 2.6 || (near > 2 && d < 6)) {
          hand.aim = 0.7 + (random() - 0.5) * 0.25;
          hold('primary', true);
        }
      }
    } else if (g.owner === them) {
      const ta = stage.a(them.at.x, them.at.z),
        tb = stage.b(them.at.x, them.at.z);
      go(ta + (hoop.a - ta) * 0.2, tb * 0.8);
      const { shot } = them;
      if (now > hand.wait && near < 1.6) {
        if (shot && shot.motion.contact - them.who.t < 0.36) {
          tap('jump');
          hand.wait = now + 1;
        } else if (!shot && !them.h.inHand && random() < 0.3) {
          tap('tackle');
          hand.wait = now + 1.2;
        }
      }
    } else go(stage.a(ball.x, ball.z), stage.b(ball.x, ball.z));
    frame();
  };
  return play;
}
