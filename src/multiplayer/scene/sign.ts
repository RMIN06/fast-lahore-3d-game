import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

// The name over a friend's head, with the ready phrase above it. One picture
// and one draw call for each friend; painted again only when the words change.

const WIDTH = 512,
  HEIGHT = 192;
/** Width of the sign beside you (m). It grows with the distance up to `LARGEST` times. */
const METRES = 1.2,
  GROWS_FROM = 6,
  LARGEST = 2.6;
/** Fades between these distances (m). */
const FADES = 28,
  GONE = 50;
/** Close by the face says who it is: the name steps back between these (m). */
const CLOSE = 1.6,
  CLEAR = 3.2,
  FAINT = 0.45;

export interface SignWords {
  name: string;
  phrase: string | undefined;
  speaking: boolean;
  away: boolean;
  /** Of his team, round the name. */
  colour?: string | undefined;
  /** 0..100 when he is hurt: a bar under the name. */
  health?: number | undefined;
}

/** How large and how clear a sign is from this far away (m). */
export const signSize = (d: number) =>
  Math.min(Math.max(d / GROWS_FROM, 1), LARGEST);
/** `said`: words over the name are read close by, too. */
export const signShown = (d: number, said = false) => {
  const far = Math.min(Math.max((GONE - d) / (GONE - FADES), 0), 1);
  const near = Math.min(Math.max((d - CLOSE) / (CLEAR - CLOSE), 0), 1);
  return said ? far : far * (FAINT + (1 - FAINT) * near);
};

/** On a field nobody's name hides the game: pale when he is near the camera. */
export const signPale = (d: number) => Math.min(Math.max((d - 2) / 5, 0.3), 1);

export class Sign {
  private readonly canvas = document.createElement('canvas');
  private readonly texture: CanvasTexture;
  private readonly material: SpriteMaterial;
  readonly sprite: Sprite;
  readonly words: SignWords = {
    name: '',
    phrase: undefined,
    speaking: false,
    away: false,
  };

  /** `colour`: of this friend, as in the list. */
  constructor(private readonly colour = '#ffffff') {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.material = new SpriteMaterial({
      map: this.texture,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.sprite = new Sprite(this.material);
    this.sprite.name = 'friend-sign';
    // The lower edge stays over the head at any size.
    this.sprite.center.set(0.5, 0);
  }

  say(
    name: string,
    phrase: string | undefined,
    speaking: boolean,
    away: boolean,
    colour?: string,
    health?: number,
  ): void {
    const w = this.words;
    if (
      w.name === name &&
      w.phrase === phrase &&
      w.speaking === speaking &&
      w.away === away &&
      w.colour === colour &&
      w.health === health
    )
      return;
    w.name = name;
    w.phrase = phrase;
    w.speaking = speaking;
    w.away = away;
    w.colour = colour;
    w.health = health;
    this.paint();
  }

  /** `d`: how far the camera is (m). */
  place(d: number, pale = false): void {
    const size = METRES * signSize(d);
    this.sprite.scale.set(size, (size * HEIGHT) / WIDTH, 1);
    // A field has its own rule for names close by.
    const { phrase, speaking } = this.words;
    this.material.opacity =
      signShown(d, pale || Boolean(phrase) || speaking) *
      (pale ? signPale(d) : 1);
    this.sprite.visible = this.material.opacity > 0;
  }

  private paint(): void {
    const c = this.canvas.getContext('2d');
    if (!c) return;
    const { name, phrase, speaking, away, colour, health } = this.words;
    c.clearRect(0, 0, WIDTH, HEIGHT);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const line = (
      text: string,
      y: number,
      size: number,
      ink: string,
      paper: string,
      mark = false,
      dot = false,
      edge?: string,
    ) => {
      const room = mark ? 48 : dot ? 36 : 0;
      c.font = `700 ${size}px Figtree, system-ui, sans-serif`;
      const wide = Math.min(c.measureText(text).width, WIDTH - 56 - room);
      const x = WIDTH / 2 + room / 2;
      c.fillStyle = paper;
      c.beginPath();
      c.roundRect(
        (WIDTH - wide - room) / 2 - 22,
        y - 38,
        wide + room + 44,
        76,
        24,
      );
      c.fill();
      if (edge) {
        c.strokeStyle = edge;
        c.lineWidth = 10;
        c.stroke();
      }
      c.fillStyle = ink;
      c.fillText(text, x, y, wide);
      if (dot && !mark) {
        c.fillStyle = this.colour;
        c.beginPath();
        c.arc((WIDTH - wide - room) / 2 + 10, y, 11, 0, 7);
        c.fill();
      }
      if (!mark) return;
      // Three bars of sound before the name.
      c.fillStyle = '#7ed957';
      const left = (WIDTH - wide - room) / 2;
      [18, 36, 24].forEach((h, i) =>
        c.fillRect(left + i * 12, y - h / 2, 7, h),
      );
    };
    if (phrase) line(phrase, 46, 40, '#120b24', 'rgba(255, 247, 234, 0.96)');
    line(
      away ? `${name} (away)` : name,
      146,
      46,
      away ? '#d9cce0' : '#fff7ea',
      'rgba(18, 11, 36, 0.66)',
      speaking && !away,
      // In a match the edge says the team; a second colour would confuse.
      !away && !colour,
      colour,
    );
    if (health !== undefined) {
      // As the arc at the round map: red when little is left.
      const [left, top, wide, high] = [WIDTH / 2 - 80, 178, 160, 12];
      const bar = (part: number, ink: string) => {
        c.fillStyle = ink;
        c.beginPath();
        c.roundRect(left, top, Math.max(high, wide * part), high, high / 2);
        c.fill();
      };
      bar(1, 'rgba(18, 11, 36, 0.85)');
      if (health > 0) bar(health / 100, health <= 25 ? '#ff5a4f' : '#7ed957');
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.texture.dispose();
    this.material.dispose();
  }
}
