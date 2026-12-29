import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

// The name over a friend's head, with the ready phrase above it. One picture
// and one draw call for each friend; painted again only when the words change.

const WIDTH = 512,
  HEIGHT = 192;
/** Width of the sign beside you (m). It grows with the distance up to `LARGEST` times. */
const METRES = 1.5,
  GROWS_FROM = 6,
  LARGEST = 3;
/** Fades between these distances (m). */
const FADES = 45,
  GONE = 60;

export interface SignWords {
  name: string;
  phrase: string | undefined;
  speaking: boolean;
  away: boolean;
  /** Of his team, round the name. */
  colour?: string | undefined;
}

/** How large and how clear a sign is from this far away (m). */
export const signSize = (d: number) =>
  Math.min(Math.max(d / GROWS_FROM, 1), LARGEST);
export const signShown = (d: number) =>
  Math.min(Math.max((GONE - d) / (GONE - FADES), 0), 1);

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

  constructor() {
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
  ): void {
    const w = this.words;
    if (
      w.name === name &&
      w.phrase === phrase &&
      w.speaking === speaking &&
      w.away === away &&
      w.colour === colour
    )
      return;
    w.name = name;
    w.phrase = phrase;
    w.speaking = speaking;
    w.away = away;
    w.colour = colour;
    this.paint();
  }

  /** `d`: how far the camera is (m). */
  place(d: number, pale = false): void {
    const size = METRES * signSize(d);
    this.sprite.scale.set(size, (size * HEIGHT) / WIDTH, 1);
    this.material.opacity = signShown(d) * (pale ? signPale(d) : 1);
    this.sprite.visible = this.material.opacity > 0;
  }

  private paint(): void {
    const c = this.canvas.getContext('2d');
    if (!c) return;
    const { name, phrase, speaking, away, colour } = this.words;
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
      edge?: string,
    ) => {
      const room = mark ? 48 : 0;
      c.font = `600 ${size}px system-ui, sans-serif`;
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
      if (!mark) return;
      // Three bars of sound before the name.
      c.fillStyle = '#7be495';
      const left = (WIDTH - wide - room) / 2;
      [18, 36, 24].forEach((h, i) =>
        c.fillRect(left + i * 12, y - h / 2, 7, h),
      );
    };
    if (phrase) line(phrase, 46, 40, '#14202b', 'rgba(255, 255, 255, 0.95)');
    line(
      away ? `${name} (away)` : name,
      146,
      46,
      away ? '#b9c2ca' : '#ffffff',
      'rgba(14, 24, 34, 0.72)',
      speaking && !away,
      colour,
    );
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.texture.dispose();
    this.material.dispose();
  }
}
