// One drawing for every slide of the presentations: thick felt-pen lines in a
// field of 300 × 300. It says what the slide is about before a word is read.

type G = CanvasRenderingContext2D;
type Draw = (g: G, color: string) => void;

const INK = '#1b2148';

const line = (g: G, ...points: number[]) => {
  g.beginPath();
  g.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2)
    g.lineTo(points[i]!, points[i + 1]!);
  g.stroke();
};
const dot = (g: G, x: number, y: number, r: number, fill: string) => {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
};
const box = (
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  round = 8,
) => {
  g.beginPath();
  g.roundRect(x, y, w, h, round);
  g.fillStyle = fill;
  g.fill();
  g.stroke();
};
const person = (g: G, x: number, y: number, fill: string, size = 1) => {
  dot(g, x, y - 20 * size, 11 * size, fill);
  g.beginPath();
  g.roundRect(x - 13 * size, y - 7 * size, 26 * size, 32 * size, 9 * size);
  g.fill();
};
const write = (g: G, text: string, x: number, y: number, size: number) => {
  g.fillStyle = INK;
  g.font = `700 ${size}px Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif`;
  g.textAlign = 'center';
  g.fillText(text, x, y);
  g.textAlign = 'left';
};
const cross = (g: G, x: number, y: number, r: number) => {
  g.save();
  g.strokeStyle = '#c8372d';
  g.lineWidth = 14;
  line(g, x - r, y - r, x + r, y + r);
  line(g, x + r, y - r, x - r, y + r);
  g.restore();
};
const drop = (g: G, x: number, y: number, r: number, fill = '#3f8fd6') => {
  g.beginPath();
  g.moveTo(x, y - r * 1.7);
  g.bezierCurveTo(x + r * 0.5, y - r, x + r, y - r * 0.4, x + r, y);
  g.arc(x, y, r, 0, Math.PI);
  g.bezierCurveTo(x - r, y - r * 0.4, x - r * 0.5, y - r, x, y - r * 1.7);
  g.fillStyle = fill;
  g.fill();
};
const samosa = (g: G, x: number, y: number, r: number) => {
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + r * 0.7, y, x + r, y + r * 0.62);
  g.quadraticCurveTo(x, y + r * 0.86, x - r, y + r * 0.62);
  g.quadraticCurveTo(x - r * 0.7, y, x, y - r);
  g.fillStyle = '#d99a43';
  g.fill();
  g.stroke();
  g.save();
  g.lineWidth = 4;
  g.strokeStyle = '#a5681f';
  line(g, x - r * 0.05, y - r * 0.6, x + r * 0.4, y + r * 0.6);
  g.restore();
};
const counters = (g: G, color: string) => {
  for (const x of [50, 150, 250]) box(g, x - 36, 14, 72, 38, color);
};

const DRAWINGS: Record<string, readonly Draw[]> = {
  queue: [
    (g) => {
      samosa(g, 150, 170, 105);
      write(g, '?', 150, 215, 96);
    },
    (g, color) => {
      counters(g, color);
      for (let i = 0; i < 2; i += 1) person(g, 50, 100 + i * 58, '#9aa3b8');
      for (let i = 0; i < 3; i += 1) person(g, 250, 100 + i * 58, '#9aa3b8');
      for (let i = 0; i < 3; i += 1) person(g, 150, 100 + i * 58, '#9aa3b8');
      person(g, 150, 274, '#c8372d');
      write(g, 'me', 196, 284, 30);
    },
    (g, color) => {
      counters(g, color);
      g.save();
      g.setLineDash([12, 12]);
      line(g, 150, 112, 50, 66);
      line(g, 150, 112, 150, 66);
      line(g, 150, 112, 250, 66);
      g.restore();
      for (let i = 0; i < 3; i += 1) person(g, 150, 150 + i * 58, '#9aa3b8');
    },
    (g, color) => {
      line(g, 30, 20, 30, 260, 290, 260);
      g.save();
      g.strokeStyle = color;
      g.lineWidth = 13;
      g.beginPath();
      g.moveTo(36, 244);
      g.bezierCurveTo(190, 240, 246, 214, 268, 24);
      g.stroke();
      g.restore();
      write(g, 'busy', 236, 294, 30);
      write(g, 'wait', 74, 44, 30);
    },
    (g, color) => {
      dot(g, 110, 120, 96, '#ffffff');
      g.save();
      g.strokeStyle = color;
      g.lineWidth = 12;
      g.beginPath();
      g.arc(110, 120, 92, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      // Ten to one.
      line(g, 110, 120, 132, 72);
      line(g, 110, 120, 48, 84);
      samosa(g, 222, 226, 62);
    },
  ],
  password: [
    (g, color) => {
      g.save();
      g.lineWidth = 18;
      g.beginPath();
      g.arc(130, 122, 52, Math.PI, 0);
      g.stroke();
      g.restore();
      box(g, 50, 122, 160, 128, color, 16);
      dot(g, 130, 176, 17, INK);
      box(g, 123, 180, 14, 36, INK, 4);
      write(g, 'z', 222, 104, 44);
      write(g, 'z', 250, 70, 58);
      write(g, 'z', 278, 26, 40);
    },
    (g, color) => {
      box(g, 20, 22, 260, 76, '#ffffff');
      write(g, 'samosa12', 150, 74, 42);
      cross(g, 150, 60, 44);
      line(g, 150, 118, 150, 172);
      line(g, 130, 152, 150, 174, 170, 152);
      box(g, 20, 192, 260, 76, color);
      write(g, '7f3a·c09e', 150, 244, 42);
    },
    (g, color) => {
      box(g, 10, 104, 104, 74, '#ffffff');
      write(g, 'word', 62, 152, 34);
      box(g, 196, 104, 98, 74, color);
      write(g, 'code', 245, 152, 34);
      line(g, 122, 118, 184, 118);
      line(g, 168, 104, 186, 118, 168, 132);
      g.save();
      g.globalAlpha = 0.4;
      line(g, 188, 164, 126, 164);
      g.restore();
      cross(g, 156, 166, 18);
      write(g, 'easy', 154, 86, 28);
      write(g, 'only guessing', 154, 228, 28);
    },
    (g, color) => {
      g.save();
      g.translate(168, 116);
      g.rotate(2.4);
      box(g, -44, -58, 88, 116, '#ffffff', 12);
      box(g, -40, -92, 80, 38, color, 12);
      for (const x of [-18, 0, 18]) dot(g, x, -76, 5, INK);
      g.restore();
      for (let i = 0; i < 9; i += 1)
        write(
          g,
          'xK7qR2mZ9'[i]!,
          22 + (i % 5) * 34 + (i > 4 ? 14 : 0),
          232 + (i > 4 ? 44 : 0) + (i % 2) * 8,
          32,
        );
    },
    (g, color) => {
      const rows = ['long', 'new for each', 'no phone no.'];
      rows.forEach((r, i) => {
        const y = 40 + i * 88;
        g.save();
        g.strokeStyle = color;
        g.lineWidth = 15;
        line(g, 14, y + 14, 34, y + 36, 70, y - 8);
        g.restore();
        write(g, r, 192, y + 28, 34);
      });
    },
  ],
  concrete: [
    (g) => {
      for (let y = 0; y < 3; y += 1)
        for (let x = 0; x < 3; x += 1)
          box(
            g,
            10 + x * 92 - (y % 2 ? 30 : 0),
            96 + y * 62,
            88,
            58,
            '#a9adb4',
            3,
          );
      g.save();
      g.strokeStyle = '#e0912b';
      dot(g, 226, 48, 26, '#f0b13d');
      g.lineWidth = 8;
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        line(
          g,
          226 + Math.cos(a) * 36,
          48 + Math.sin(a) * 36,
          226 + Math.cos(a) * 48,
          48 + Math.sin(a) * 48,
        );
      }
      g.restore();
      cross(g, 226, 48, 44);
    },
    (g) => {
      box(g, 14, 110, 86, 124, '#c9b99a', 12);
      write(g, 'cement', 57, 180, 23);
      g.beginPath();
      g.moveTo(104, 236);
      g.quadraticCurveTo(156, 88, 208, 236);
      g.closePath();
      g.fillStyle = '#d8ab5f';
      g.fill();
      g.stroke();
      for (const [x, y] of [
        [138, 212],
        [160, 176],
        [174, 218],
        [152, 200],
      ] as const)
        dot(g, x, y, 7, '#7a7f88');
      drop(g, 254, 190, 40);
      write(g, '+', 104, 74, 54);
      write(g, '+', 214, 74, 54);
    },
    (g, color) => {
      for (const [x, y, r] of [
        [72, 82, 58],
        [226, 98, 62],
        [140, 222, 66],
      ] as const)
        dot(g, x, y, r, '#a9adb4');
      g.save();
      g.strokeStyle = color;
      g.lineWidth = 6;
      for (let i = 0; i < 14; i += 1) {
        const a = i * 0.9,
          x = 148 + Math.cos(a * 2.3) * 44,
          y = 128 + Math.sin(a * 1.7) * 38;
        line(g, x, y, x + Math.cos(a) * 34, y + Math.sin(a) * 34);
      }
      g.restore();
    },
    (g) => {
      box(g, 14, 196, 272, 46, '#a9adb4', 4);
      line(g, 42, 242, 42, 292);
      line(g, 258, 242, 258, 292);
      g.save();
      g.strokeStyle = '#2f8a4e';
      g.lineWidth = 18;
      g.beginPath();
      g.moveTo(-6, 96);
      g.quadraticCurveTo(70, 10, 132, 62);
      g.stroke();
      g.restore();
      for (const [x, y] of [
        [152, 96],
        [184, 128],
        [214, 104],
        [168, 158],
        [232, 160],
      ] as const)
        drop(g, x, y, 13);
    },
    (g) => {
      box(g, 78, 150, 144, 96, '#a9adb4', 4);
      g.save();
      g.globalAlpha = 0.45;
      g.fillStyle = '#3f8fd6';
      g.fillRect(0, 96, 300, 190);
      g.restore();
      g.save();
      g.strokeStyle = '#2b6fb0';
      g.beginPath();
      g.moveTo(0, 96);
      for (let x = 0; x < 300; x += 50)
        g.quadraticCurveTo(x + 25, x % 100 ? 116 : 76, x + 50, 96);
      g.stroke();
      g.restore();
      // A fish that has seen stranger things.
      g.fillStyle = '#e88b3c';
      g.beginPath();
      g.ellipse(248, 136, 24, 13, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(268, 136);
      g.lineTo(290, 122);
      g.lineTo(290, 150);
      g.fill();
      dot(g, 236, 132, 3, INK);
    },
  ],
};

/** `size`: side of the square the drawing goes into, with its corner at x, y. */
export function drawOn(
  g: G,
  topic: string,
  slide: number,
  color: string,
  x: number,
  y: number,
  size: number,
): void {
  const draw = DRAWINGS[topic]?.[slide];
  if (!draw) return;
  g.save();
  g.translate(x, y);
  g.scale(size / 300, size / 300);
  g.lineWidth = 7;
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = INK;
  draw(g, color);
  g.restore();
}
/** For the test: every slide has one. */
export const drawingsOf = (topic: string) => DRAWINGS[topic]?.length ?? 0;
