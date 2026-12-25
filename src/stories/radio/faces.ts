import { SIGN } from '../kit/props';

// The callers as the studio's monitor draws them: cartoon heads that open their
// mouths while they speak. Invented people, drawn here with a few strokes.

type G = CanvasRenderingContext2D;
/** The picture is drawn in these units and scaled to the canvas. */
export const WIDE = 448,
  HIGH = 304;

interface Face {
  /** Colours behind the head. */
  sky: readonly [string, string];
  skin: string;
  /** Drawn behind and over the head; `t` in seconds, `m` = mouth 0..1. */
  behind?(g: G, t: number, m: number): void;
  over?(g: G, t: number, m: number): void;
  brows: string;
  /** Eyebrow tilt: angry (1) … worried (-1). */
  mood: number;
  wide?: number;
  tall?: number;
  /** Not a human being. */
  machine?: boolean;
}

const oval = (g: G, x: number, y: number, rx: number, ry: number, turn = 0) => {
  g.beginPath();
  g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), turn, 0, 7);
};
const fill = (g: G, color: string) => {
  g.fillStyle = color;
  g.fill();
};
const stroke = (g: G, color: string, width: number) => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.stroke();
};
const path = (g: G, points: readonly number[], close = false) => {
  g.beginPath();
  g.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2)
    g.lineTo(points[i]!, points[i + 1]!);
  if (close) g.closePath();
};
const curve = (g: G, p: readonly number[]) => {
  g.beginPath();
  g.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 4)
    g.quadraticCurveTo(p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!);
};
const shoulders = (g: G, color: string, collar?: string) => {
  g.beginPath();
  g.moveTo(78, 310);
  g.quadraticCurveTo(96, 238, 180, 228);
  g.lineTo(268, 228);
  g.quadraticCurveTo(352, 238, 370, 310);
  g.closePath();
  fill(g, color);
  if (!collar) return;
  path(g, [186, 226, 224, 268, 262, 226], false);
  stroke(g, collar, 9);
};
/** A dupatta round the head. */
const dupatta = (g: G, color: string, dark: string) => {
  g.beginPath();
  g.moveTo(92, 312);
  g.quadraticCurveTo(110, 60, 224, 40);
  g.quadraticCurveTo(338, 60, 356, 312);
  g.closePath();
  fill(g, color);
  curve(g, [128, 300, 132, 120, 200, 66]);
  stroke(g, dark, 4);
  curve(g, [322, 300, 318, 130, 262, 70]);
  stroke(g, dark, 4);
};
/** The cloth over the forehead, before the face. */
const hem = (g: G, color: string, dark: string) => {
  g.beginPath();
  g.moveTo(140, 150);
  g.quadraticCurveTo(152, 56, 224, 54);
  g.quadraticCurveTo(296, 56, 308, 150);
  g.quadraticCurveTo(284, 92, 224, 90);
  g.quadraticCurveTo(164, 92, 140, 150);
  fill(g, color);
  curve(g, [146, 142, 166, 94, 224, 92, 282, 94, 302, 142]);
  stroke(g, dark, 3.5);
};
const moustache = (
  g: G,
  color: string,
  wide: number,
  curl: number,
  m: number,
) => {
  const y = 186 - m * 3;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(224, y - 5);
    g.quadraticCurveTo(224 + s * wide * 0.5, y - 14, 224 + s * wide, y - curl);
    g.quadraticCurveTo(224 + s * wide * 0.6, y + 13, 224, y + 7);
    fill(g, color);
  }
};
const glasses = (g: G, r: number, color: string, tint?: string) => {
  for (const x of [190, 258]) {
    oval(g, x, 142, r, r * 0.92);
    if (tint) fill(g, tint);
    stroke(g, color, 5);
  }
  curve(g, [190 + r, 138, 224, 130, 258 - r, 138]);
  stroke(g, color, 5);
};
const headset = (g: G, color: string) => {
  curve(g, [140, 140, 150, 44, 224, 44, 298, 44, 308, 140]);
  stroke(g, color, 11);
  oval(g, 138, 152, 15, 23);
  fill(g, color);
  curve(g, [140, 170, 150, 214, 190, 208]);
  stroke(g, color, 5);
  oval(g, 194, 207, 8, 6);
  fill(g, '#22252e');
};

const FACES: Record<string, Face> = {
  pigeon: {
    sky: ['#e9b44c', '#b9572f'],
    skin: '#b9835a',
    brows: '#3a2a20',
    mood: -0.4,
    behind: (g) => {
      shoulders(g, '#f2ede0', '#cfc4ad');
      // The measuring tape round the neck.
      curve(g, [160, 310, 168, 240, 196, 232]);
      stroke(g, '#ffe14d', 13);
      curve(g, [288, 310, 280, 240, 252, 232]);
      stroke(g, '#ffe14d', 13);
      g.fillStyle = '#5b4a10';
      for (let i = 0; i < 6; i += 1)
        g.fillRect(160 + i * 4, 300 - i * 12, 9, 2);
    },
    over: (g, _t, m) => {
      // Grey hair at the sides, glasses on the tip of the nose, a pencil.
      oval(g, 142, 130, 13, 30);
      fill(g, '#8c867c');
      oval(g, 306, 130, 13, 30);
      fill(g, '#8c867c');
      for (const x of [198, 250]) {
        oval(g, x, 160, 19, 13);
        stroke(g, '#2d2a28', 3.5);
      }
      path(g, [292, 96, 334, 82]);
      stroke(g, '#e8622c', 8);
      moustache(g, '#6e675e', 46, -4, m);
    },
  },
  khala: {
    sky: ['#e96a8d', '#7b2d5b'],
    skin: '#c99068',
    brows: '#38241c',
    mood: 0.9,
    wide: 1.08,
    behind: (g) => dupatta(g, '#2f9e77', '#1d6d52'),
    over: (g, t) => {
      hem(g, '#2f9e77', '#f2c14e');
      glasses(g, 27, '#7a1f2c');
      for (const x of [146, 302]) {
        const swing = Math.sin(t * 5) * 3;
        oval(g, x + swing, 196, 7, 10);
        fill(g, '#f2c14e');
      }
    },
  },
  interview: {
    sky: ['#7fc8e8', '#2b6aa3'],
    skin: '#c08c63',
    brows: '#1f1713',
    mood: -1,
    behind: (g, t) => {
      shoulders(g, '#d64545', '#f4d6d6');
      // The cat looks over the shoulder.
      const y = 236 + Math.sin(t * 1.4) * 9;
      oval(g, 352, y, 44, 38);
      fill(g, '#e8963c');
      path(g, [318, y - 22, 322, y - 58, 346, y - 34], true);
      fill(g, '#e8963c');
      path(g, [386, y - 22, 382, y - 58, 358, y - 34], true);
      fill(g, '#e8963c');
      const shut = t % 3.7 < 0.18;
      for (const x of [337, 367]) {
        oval(g, x, y - 4, 7, shut ? 1 : 9);
        fill(g, '#2a3b1a');
      }
      path(g, [346, y + 10, 352, y + 15, 358, y + 10]);
      stroke(g, '#7a3f16', 3);
      for (const s of [-1, 1])
        for (const k of [-4, 4]) {
          path(g, [352 + s * 14, y + 12, 352 + s * 46, y + 10 + k]);
          stroke(g, '#fff3df', 2);
        }
      // A tie: it is an interview.
      path(
        g,
        [346, y + 34, 358, y + 34, 362, y + 66, 352, y + 74, 342, y + 66],
        true,
      );
      fill(g, '#24407c');
    },
    over: (g) => {
      g.beginPath();
      g.moveTo(140, 140);
      g.quadraticCurveTo(132, 44, 220, 48);
      g.quadraticCurveTo(320, 34, 308, 138);
      g.lineTo(290, 98);
      g.lineTo(262, 108);
      g.lineTo(240, 88);
      g.lineTo(206, 108);
      g.lineTo(180, 90);
      g.lineTo(158, 116);
      g.closePath();
      fill(g, '#231a15');
      // Sweat.
      oval(g, 300, 118, 6, 10, 0.2);
      fill(g, '#bfeaff');
    },
  },
  rickshaw: {
    sky: ['#58c4a6', '#13695e'],
    skin: '#a87048',
    brows: '#1d1512',
    mood: 0.3,
    behind: (g) => shoulders(g, '#a4763b', '#5d3f18'),
    over: (g, t, m) => {
      // Captain's cap and goggles.
      g.beginPath();
      g.moveTo(134, 104);
      g.quadraticCurveTo(150, 36, 224, 40);
      g.quadraticCurveTo(300, 36, 314, 104);
      g.closePath();
      fill(g, '#f4f1e6');
      path(g, [132, 100, 316, 100, 308, 120, 140, 120], true);
      fill(g, '#182338');
      oval(g, 224, 82, 17, 13);
      fill(g, '#f2c14e');
      g.fillStyle = '#7b4b09';
      g.font = `700 18px ${SIGN}`;
      g.textAlign = 'center';
      g.fillText('7', 224, 89);
      moustache(g, '#1d1512', 62, 16 + Math.sin(t * 6) * 3 * m, m);
      // The end of a rope over the shoulder.
      curve(g, [92, 304, 120, 210, 178, 236]);
      stroke(g, '#d9b36a', 12);
    },
  },
  wifi: {
    sky: ['#a7b8d8', '#41527f'],
    skin: '#e0b48f',
    brows: '#e9e6df',
    mood: -0.5,
    tall: 1.04,
    behind: (g, t) => {
      shoulders(g, '#6b5a45', '#efe8d8');
      // The bucket, with waves coming out of it.
      for (let i = 0; i < 3; i += 1) {
        const k = (t * 0.7 + i / 3) % 1;
        g.globalAlpha = 1 - k;
        g.beginPath();
        g.arc(76, 214, 16 + k * 52, -2.3, -0.84);
        stroke(g, '#7df0ff', 7);
        g.globalAlpha = 1;
      }
      path(g, [36, 224, 116, 224, 106, 304, 46, 304], true);
      fill(g, '#3d74c7');
      oval(g, 76, 224, 40, 9);
      fill(g, '#16325e');
    },
    over: (g) => {
      for (const [x, y, r] of [
        [146, 104, 24],
        [138, 134, 20],
        [302, 104, 24],
        [310, 134, 20],
        [168, 76, 18],
        [280, 76, 18],
      ] as const) {
        oval(g, x, y, r, r);
        fill(g, '#f3f1ec');
      }
      glasses(g, 24, '#6d4b1f');
      path(g, [224, 240, 192, 226, 192, 258], true);
      fill(g, '#a8323e');
      path(g, [224, 240, 256, 226, 256, 258], true);
      fill(g, '#a8323e');
    },
  },
  library: {
    sky: ['#d9a7d8', '#6a4a8c'],
    skin: '#e6bfa2',
    brows: '#cfc9c4',
    mood: -0.7,
    behind: (g) => {
      oval(g, 224, 46, 40, 32);
      fill(g, '#ded9d5');
      oval(g, 224, 128, 100, 92);
      fill(g, '#ded9d5');
      shoulders(g, '#8b5fa8', '#efdff5');
    },
    over: (g, t) => {
      g.beginPath();
      g.moveTo(142, 140);
      g.quadraticCurveTo(150, 62, 224, 62);
      g.quadraticCurveTo(298, 62, 306, 140);
      g.quadraticCurveTo(280, 88, 224, 88);
      g.quadraticCurveTo(168, 88, 142, 140);
      fill(g, '#ece8e4');
      glasses(g, 30, '#b0823a', 'rgba(255,255,255,.18)');
      // The book, forty-one years old.
      const y = 262 + Math.sin(t * 2) * 3;
      path(g, [286, y - 30, 372, y - 40, 380, y + 40, 294, y + 48], true);
      fill(g, '#7c3a24');
      path(g, [298, y - 16, 362, y - 24]);
      stroke(g, '#e9c46a', 5);
    },
  },
  excuses: {
    sky: ['#30384f', '#0e1320'],
    skin: '#aeb9c9',
    brows: '#2c3548',
    mood: 0,
    machine: true,
    behind: (g, t, m) => {
      path(g, [224, 60, 224, 26]);
      stroke(g, '#8c98ab', 7);
      oval(g, 224, 22, 10, 10);
      fill(g, m > 0.25 || t % 1 < 0.5 ? '#ff5a4a' : '#6b2420');
      path(g, [120, 304, 150, 236, 298, 236, 328, 304], true);
      fill(g, '#5f6b80');
    },
    over: (g) => headset(g, '#e8622c'),
  },
  samosa: {
    sky: ['#e2503f', '#7c1420'],
    skin: '#cc9870',
    brows: '#241a14',
    mood: -0.8,
    behind: (g) => {
      shoulders(g, '#22304f', '#f7f7f2');
      path(g, [224, 236, 212, 256, 224, 304, 236, 256], true);
      fill(g, '#e2b13c');
    },
    over: (g, t) => {
      g.beginPath();
      g.moveTo(140, 128);
      g.quadraticCurveTo(142, 44, 232, 48);
      g.quadraticCurveTo(316, 48, 308, 132);
      g.quadraticCurveTo(300, 96, 270, 92);
      g.quadraticCurveTo(196, 104, 170, 84);
      g.quadraticCurveTo(152, 98, 140, 128);
      fill(g, '#2b1d15');
      oval(g, 304, 120, 5, 9 + Math.sin(t * 3) * 2);
      fill(g, '#bfeaff');
      // The microphone comes into the picture.
      path(g, [300, 304, 262, 222]);
      stroke(g, '#2a2d36', 15);
      oval(g, 256, 212, 17, 21, -0.4);
      fill(g, '#4a4f5c');
      g.fillStyle = '#ffd23f';
      g.fillRect(272, 236, 38, 26);
      g.fillStyle = '#7c1420';
      g.font = `700 17px ${SIGN}`;
      g.textAlign = 'center';
      g.fillText('LIVE', 291, 255);
    },
  },
  aloo: {
    sky: ['#c8a45d', '#5e4420'],
    skin: '#c08a60',
    brows: '#2a1c15',
    mood: 1,
    behind: (g) => dupatta(g, '#4e5b3a', '#39432a'),
    over: (g) => {
      hem(g, '#4e5b3a', '#39432a');
      // A cap of the department with its badge.
      g.beginPath();
      g.moveTo(142, 92);
      g.quadraticCurveTo(150, 24, 224, 26);
      g.quadraticCurveTo(298, 24, 306, 92);
      g.closePath();
      fill(g, '#6c5a34');
      path(g, [136, 88, 312, 88, 300, 106, 148, 106], true);
      fill(g, '#2f2716');
      oval(g, 224, 62, 22, 16, 0.2);
      fill(g, '#d9a95a');
      for (const [x, y] of [
        [215, 57],
        [230, 66],
        [234, 56],
      ] as const) {
        oval(g, x, y, 2.4, 2);
        fill(g, '#7b5520');
      }
    },
  },
  group: {
    sky: ['#8d7bea', '#33246f'],
    skin: '#c7946d',
    brows: '#1f1613',
    mood: 0.7,
    behind: (g) => {
      dupatta(g, '#e07b39', '#a9521b');
    },
    over: (g, t) => {
      hem(g, '#e07b39', '#ffd9a8');
      headset(g, '#2b2f3c');
      // Post-its fly around a project that is due tomorrow.
      for (let i = 0; i < 4; i += 1) {
        const x = [44, 392, 70, 372][i]!,
          y = [70, 60, 190, 196][i]! + Math.sin(t * 2 + i) * 5;
        g.save();
        g.translate(x, y);
        g.rotate(Math.sin(t + i * 2) * 0.12);
        g.fillStyle = ['#ffe45e', '#9bf6a6', '#ff9bb3', '#9bd8ff'][i]!;
        g.fillRect(-24, -24, 48, 48);
        g.fillStyle = 'rgba(20,20,40,.55)';
        g.fillRect(-16, -12, 32, 4);
        g.fillRect(-16, -2, 24, 4);
        g.restore();
      }
    },
  },
  computer: {
    sky: ['#6fcf97', '#1d5f45'],
    skin: '#b98459',
    brows: '#4a4038',
    mood: -0.2,
    wide: 1.1,
    behind: (g) => {
      shoulders(g, '#7a4b8f', '#e9d9f0');
      for (let i = 0; i < 5; i += 1) {
        path(g, [110 + i * 56, 300, 138 + i * 56, 262, 166 + i * 56, 300]);
        stroke(g, '#a77bbb', 4);
      }
    },
    over: (g, t, m) => {
      oval(g, 138, 132, 11, 26);
      fill(g, '#55493f');
      oval(g, 310, 132, 11, 26);
      fill(g, '#55493f');
      // Four hairs, all of them combed.
      for (let i = 0; i < 4; i += 1) {
        curve(g, [158 + i * 5, 84 - i * 5, 224, 44 + i * 5, 286, 86 - i * 3]);
        stroke(g, '#55493f', 2.6);
      }
      oval(g, 200, 74, 17, 9, -0.5);
      fill(g, 'rgba(255,255,255,.4)');
      glasses(g, 25, '#1e2530');
      moustache(g, '#55493f', 38, -6, m);
      if (t % 1.4 < 0.7) {
        g.fillStyle = '#c9ffe0';
        g.font = `600 20px ${SIGN}`;
        g.textAlign = 'left';
        g.fillText('beep', 372, 74);
      }
    },
  },
  future: {
    sky: ['#25d0d8', '#3a1c71'],
    skin: '#cf9d7a',
    brows: '#5b2a7a',
    mood: -0.3,
    behind: (g, t) => {
      for (let i = 0; i < 7; i += 1) {
        const y = (i * 48 + t * 40) % 330;
        path(g, [0, y, 448, y]);
        stroke(g, 'rgba(255,255,255,.12)', 3);
      }
      dupatta(g, '#d7e2f2', '#8fa5c8');
    },
    over: (g, t) => {
      hem(g, '#d7e2f2', '#22e0ff');
      path(
        g,
        [146, 124, 302, 124, 294, 160, 236, 164, 224, 150, 212, 164, 154, 160],
        true,
      );
      fill(g, 'rgba(34,224,255,.42)');
      stroke(g, '#eafcff', 3.5);
      const x = 156 + ((t * 60) % 130);
      path(g, [x, 128, x - 6, 158]);
      stroke(g, 'rgba(255,255,255,.8)', 4);
      oval(g, 304, 190, 7, 7);
      fill(g, t % 0.8 < 0.4 ? '#22e0ff' : '#0a6f86');
    },
  },
};

/** Draws one picture of a caller. `m` 0..1: how wide the mouth is open. */
export function drawFace(
  g: G,
  id: string,
  name: string,
  t: number,
  m: number,
): void {
  const f = FACES[id] ?? FACES.wifi!;
  const { canvas } = g;
  g.setTransform(canvas.width / WIDE, 0, 0, canvas.height / HIGH, 0, 0);
  const back = g.createLinearGradient(0, 0, 0, HIGH);
  back.addColorStop(0, f.sky[0]);
  back.addColorStop(1, f.sky[1]);
  g.fillStyle = back;
  g.fillRect(0, 0, WIDE, HIGH);
  // Rays, as in a comic.
  g.save();
  g.translate(224, 150);
  g.rotate(t * 0.12);
  g.fillStyle = 'rgba(255,255,255,.09)';
  for (let i = 0; i < 9; i += 1) {
    g.rotate((Math.PI * 2) / 9);
    path(g, [0, 0, 420, -70, 420, 70], true);
    g.fill();
  }
  g.restore();
  // The head bounces with the voice.
  g.save();
  g.translate(224, 150 - m * 7);
  g.rotate(Math.sin(t * 2.1) * 0.035 + Math.sin(t * 9) * 0.03 * m);
  g.translate(-224, -150);
  f.behind?.(g, t, m);
  const w = 82 * (f.wide ?? 1),
    h = 96 * (f.tall ?? 1);
  if (f.machine) {
    g.beginPath();
    g.roundRect(142, 66, 164, 164, 26);
    fill(g, f.skin);
    stroke(g, '#78859a', 5);
  } else {
    path(g, [196, 200, 196, 240, 252, 240, 252, 200], true);
    fill(g, f.skin);
    for (const x of [224 - w, 224 + w]) {
      oval(g, x, 148, 13, 19);
      fill(g, f.skin);
    }
    oval(g, 224, 142, w, h);
    fill(g, f.skin);
    oval(g, 224, 214, w * 0.62, 16);
    fill(g, 'rgba(60,20,10,.09)');
    for (const x of [172, 276]) {
      oval(g, x, 172, 16, 10);
      fill(g, 'rgba(214,72,60,.22)');
    }
  }
  // Eyes: they blink, and grow when it gets loud.
  const shut = t % 3.1 < 0.13;
  for (const s of [-1, 1]) {
    const x = 224 + s * 34;
    if (f.machine) {
      g.fillStyle = shut ? '#24425a' : '#6df3ff';
      g.fillRect(x - 17, 126, 34, shut ? 4 : 22);
    } else {
      oval(g, x, 142, 15, shut ? 2 : 14 + m * 5);
      fill(g, '#fffdf8');
      if (!shut) {
        oval(g, x + Math.sin(t * 0.9) * 4, 143, 6.5, 7);
        fill(g, '#2a1a12');
        oval(g, x + Math.sin(t * 0.9) * 4 + 2, 140, 2.2, 2.2);
        fill(g, '#fff');
      }
    }
    const lift = 114 - m * 8;
    path(g, [
      x - s * 17,
      lift + f.mood * 8,
      x + s * 19,
      lift - f.mood * 6 + (f.mood < 0 ? 4 : 0),
    ]);
    stroke(g, f.brows, 7);
  }
  if (!f.machine) {
    curve(g, [226, 150, 238, 172, 220, 172]);
    stroke(g, 'rgba(70,30,15,.45)', 5);
  }
  // Mouth.
  const open = 3 + m * 30;
  if (f.machine) {
    for (let i = 0; i < 7; i += 1) {
      const k = m * (18 + 10 * Math.sin(t * 31 + i * 2));
      g.fillStyle = '#ff9d5c';
      g.fillRect(176 + i * 14, 196 - k / 2, 9, 4 + k);
    }
  } else {
    oval(g, 224, 200 + open * 0.3, 25 - m * 3, open);
    fill(g, '#5c1519');
    if (m > 0.2) {
      g.save();
      oval(g, 224, 200 + open * 0.3, 25 - m * 3, open);
      g.clip();
      g.fillStyle = '#fff8ee';
      g.fillRect(196, 200 - open * 0.75, 56, 8);
      oval(g, 224, 210 + open * 0.9, 17, 12);
      fill(g, '#d9606a');
      g.restore();
    }
  }
  f.over?.(g, t, m);
  g.restore();
  strip(g, name, t, m);
}

/** Name and line at the foot of the picture. */
function strip(g: G, name: string, t: number, m: number) {
  g.fillStyle = 'rgba(10,14,28,.86)';
  g.fillRect(0, HIGH - 46, WIDE, 46);
  g.fillStyle = '#ff4d3d';
  oval(g, 24, HIGH - 23, 7 + m * 3, 7 + m * 3);
  g.fill();
  g.fillStyle = '#fff6e4';
  g.font = `700 25px ${SIGN}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(name, 44, HIGH - 22, 250);
  g.fillStyle = '#58e0b5';
  for (let i = 0; i < 16; i += 1) {
    const h = 4 + m * 26 * Math.abs(Math.sin(t * 13 + i * 1.9));
    g.fillRect(312 + i * 8, HIGH - 23 - h / 2, 4.5, h);
  }
  g.textBaseline = 'alphabetic';
}

/** The three lines that blink, or a word in the middle. */
export function drawIdle(
  g: G,
  t: number,
  title: string,
  rows: readonly { who: string; tag: string; ringing: boolean }[] = [],
): void {
  const { canvas } = g;
  g.setTransform(canvas.width / WIDE, 0, 0, canvas.height / HIGH, 0, 0);
  g.fillStyle = '#12203a';
  g.fillRect(0, 0, WIDE, HIGH);
  g.fillStyle = 'rgba(255,255,255,.03)';
  for (let y = 0; y < HIGH; y += 6) g.fillRect(0, y, WIDE, 2);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffd98a';
  g.font = `700 ${rows.length ? 30 : 44}px ${SIGN}`;
  g.fillText(title, 224, rows.length ? 34 : 150, 420);
  rows.forEach((r, i) => {
    const y = 60 + i * 80;
    const on = r.ringing && t % 0.9 < 0.5;
    g.fillStyle = on ? '#28518a' : '#1b3458';
    g.beginPath();
    g.roundRect(16, y, 416, 70, 12);
    g.fill();
    g.fillStyle = on ? '#6dffb0' : '#2c7a56';
    oval(g, 48, y + 35, 13, 13);
    g.fill();
    g.textAlign = 'left';
    g.fillStyle = '#f7f0df';
    g.font = `700 27px ${SIGN}`;
    g.fillText(`${i + 1}  ${r.who}`, 78, y + 24, 340);
    g.fillStyle = '#a9bddb';
    g.font = `500 19px ${SIGN}`;
    g.fillText(r.tag, 78, y + 52, 340);
    g.textAlign = 'center';
  });
  g.textBaseline = 'alphabetic';
}
export const FACE_IDS = Object.keys(FACES);
