import * as THREE from 'three';
import type { InteriorLayout } from '../systems/interior';
import type { Rect } from '../systems/interior';
import { PICTURE_SIZE, ROOM_STYLES } from './rooms-style';
import type { PictureId } from './rooms-style';

/**
 * Everything printed inside one block, drawn on a single canvas: room plates with the
 * real codes and names from the data, exit and floor signs, and invented posters (no
 * real people, companies or events). Main thread only (canvas).
 *
 * @example
 * const sheet = signSheet(layout);
 * sheet.places.get('room:C-1-CS2'); // uv rectangle, u0..v1 with v0 at the bottom
 */
export interface SignSheet {
  texture: THREE.CanvasTexture;
  /** Draws the signs one after the other; until then the sheet is plain. */
  drawing: Generator<undefined, void>;
  places: Map<string, Rect>;
  dispose: () => void;
}

const WIDTH = 1024;
const PLATE: [number, number] = [200, 80];
const POSTER: [number, number] = [166, 236];
/** Width / height of each printed thing in metres. */
export const SIGN_SIZE = {
  plate: [0.34, 0.136],
  poster: [0.4, 0.57],
  exit: [0.42, 0.158],
  quiet: [0.62, 0.155],
  level: [0.5, 0.125],
  offices: [1.3, 0.301],
  link: [1.1, 0.22],
} as const;

/** A sign with words: pixels on the sheet; it is as wide to high in the building. */
export const WORDS: [number, number] = [480, 130];

/** Invented, generic notices. */
const POSTERS: [
  title: string,
  line: string,
  back: string,
  ink: string,
  art: number,
][] = [
  ['CODE NIGHT', 'Teams of three. Bring a laptop.', '#14213d', '#fca311', 0],
  ['CHESS EVENING', 'Common room, every Tuesday', '#f1e9d8', '#5a2b1a', 1],
  ['SAVE WATER', 'Close the tap after use', '#d9eef2', '#0f5c73', 2],
  ['PLANT A TREE', 'Green campus week', '#e7f0dc', '#2f5d34', 3],
  ['PROJECT EXPO', 'Show what you built', '#7a1f2b', '#f5e6c8', 4],
  ['LOST & FOUND', 'Ask at the front desk', '#fff7dd', '#33405c', 5],
];

/** Generic canteen food: no brands and no prices, which are not known. */
const MENUS = [
  [
    'HOT DRINKS',
    'Chai',
    'Green tea',
    'Coffee',
    'Doodh patti',
    'Kahwa',
    'Hot milk',
  ],
  [
    'SNACKS',
    'Samosa',
    'Pakora',
    'Fries',
    'Roll paratha',
    'Sandwich',
    'Patties',
  ],
  ['LUNCH', 'Biryani', 'Daal chawal', 'Karahi', 'Pulao', 'Naan', 'Raita'],
  ['COLD', 'Lassi', 'Lemonade', 'Fresh juice', 'Water', 'Milkshake', 'Kheer'],
] as const;

export function signSheet(layout: InteriorLayout): SignSheet {
  const rooms = layout.floors.flatMap((f) => f.rooms);
  const perRow = Math.floor(WIDTH / PLATE[0]);
  const plateRows = Math.ceil(rooms.length / perRow);
  // Menu boards only where there is a cafe.
  const cafe = rooms.find((r) => r.kind === 'cafe'),
    menuTop = plateRows * PLATE[1] + POSTER[1] + 110;
  // Wall pictures only in the blocks that hang them, packed row by row.
  const pictures = new Map<PictureId, [number, number, number, number]>();
  let px = 0,
    height = menuTop + (cafe ? 440 : 0),
    rowEnd = height;
  const shows = [
    ...(ROOM_STYLES.pictures[layout.buildingId] ?? []).map((p) => p.show),
    ...(ROOM_STYLES.prints[layout.buildingId]?.shows ?? []),
  ];
  for (const show of shows) {
    if (pictures.has(show)) continue;
    const [w, h] = PICTURE_SIZE[show].map((m) =>
      Math.round(m * PICTURE_DETAIL[show]),
    ) as [number, number];
    if (px + w > WIDTH) [px, height] = [0, rowEnd];
    pictures.set(show, [px, height, w, h]);
    px += w + 2;
    rowEnd = Math.max(rowEnd, height + h + 2);
  }
  height = rowEnd;
  // Signs with the words of the real ones, two in a row.
  const words = [
      ...new Map(
        (ROOM_STYLES.signs[layout.buildingId] ?? []).map((s) => [s.text, s]),
      ).values(),
    ],
    wordsTop = height;
  height += Math.ceil(words.length / 2) * (WORDS[1] + 2);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#e8e6df';
  g.fillRect(0, 0, WIDTH, height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const places = new Map<string, Rect>();
  const jobs: (() => void)[] = [];
  const place = (
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    draw: () => void,
  ) => {
    // Half a pixel of rim keeps neighbours from bleeding in at a distance.
    places.set(id, {
      u0: (x + 1) / WIDTH,
      u1: (x + w - 1) / WIDTH,
      v0: 1 - (y + h - 1) / height,
      v1: 1 - (y + 1) / height,
    });
    jobs.push(() => {
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.translate(x, y);
      draw();
      g.restore();
    });
  };
  /** Text that shrinks until it fits. */
  const write = (
    text: string,
    x: number,
    y: number,
    max: number,
    size: number,
    weight = 700,
  ) => {
    let s = size;
    do g.font = `${weight} ${s}px "Segoe UI", Arial, sans-serif`;
    while (g.measureText(text).width > max && --s > 9);
    g.fillText(text, x, y, max);
  };

  rooms.forEach((room, i) => {
    const [w, h] = PLATE;
    place(
      `room:${room.spaceId}`,
      (i % perRow) * w,
      Math.floor(i / perRow) * h,
      w,
      h,
      () => {
        g.fillStyle = '#1d3a5f';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#c8a45a';
        g.fillRect(0, h - 5, w, 5);
        g.fillStyle = '#f5f3ec';
        if (room.plate) {
          write(room.plate, w / 2, 27, w - 20, 36);
          write(room.name, w / 2, 58, w - 16, 17, 500);
        } else if (room.code && room.code !== room.name) {
          write(room.code, w / 2, 27, w - 20, 36);
          write(room.name, w / 2, 58, w - 16, 17, 500);
        } else write(room.name, w / 2, h / 2 - 2, w - 20, 26);
      },
    );
  });

  let y = plateRows * PLATE[1];
  POSTERS.forEach(([title, line, back, ink, art], i) => {
    const [w, h] = POSTER;
    place(`poster:${i}`, i * w, y, w, h, () => {
      g.fillStyle = back;
      g.fillRect(0, 0, w, h);
      g.fillStyle = g.strokeStyle = ink;
      g.lineWidth = 4;
      drawArt(g, art, w / 2, 92);
      write(title, w / 2, 178, w - 18, 25, 800);
      write(line, w / 2, 206, w - 18, 13, 500);
      g.globalAlpha = 0.5;
      g.fillRect(16, 220, w - 32, 2);
    });
  });

  y += POSTER[1];
  place('exit', 0, y, 170, 64, () => {
    g.fillStyle = '#0b7a3b';
    g.fillRect(0, 0, 170, 64);
    g.fillStyle = '#f2fff5';
    write('EXIT', 72, 34, 100, 40, 800);
    g.beginPath();
    g.moveTo(128, 18);
    g.lineTo(152, 32);
    g.lineTo(128, 46);
    g.fill();
  });
  place('quiet', 180, y, 256, 64, () => {
    g.fillStyle = '#7a1f2b';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#f7efe0';
    write('QUIET PLEASE', 128, 33, 230, 32);
  });
  // Hangs over the panelled reception front.
  const front = ROOM_STYLES.receptions[layout.buildingId];
  if (front)
    place('offices', 0, y + 66, 190, 44, () => {
      g.fillStyle = '#1c4f8c';
      g.fillRect(0, 0, 190, 44);
      g.fillStyle = '#f4f6f8';
      write(front.words, 95, 23, 170, 32, 700);
    });
  // Over the ways to other blocks.
  [...new Set(layout.links.map((l) => l.words))].forEach((words, i) =>
    place(`link:${words}`, i ? 640 : 200, y + (i ? 52 : 64), 230, 46, () => {
      g.fillStyle = '#1d3a5f';
      g.fillRect(0, 0, 230, 46);
      g.fillStyle = '#f5f3ec';
      write(words, 115, 24, 206, 30);
    }),
  );
  layout.floors.forEach((f, i) => {
    place(
      `level:${f.floorId}`,
      (i % 3) * 190 + 446,
      y + Math.floor(i / 3) * 50,
      184,
      46,
      () => {
        g.fillStyle = '#f3efe4';
        g.fillRect(0, 0, 184, 46);
        g.fillStyle = '#1d3a5f';
        g.fillRect(0, 0, 8, 46);
        write(f.label, 96, 24, 160, 24);
      },
    );
  });

  if (cafe) {
    MENUS.forEach(([title, ...items], i) =>
      place(
        `menu:${i}`,
        (i % 2) * 512,
        menuTop + Math.floor(i / 2) * 170,
        510,
        168,
        () => {
          g.fillStyle = '#17130f';
          g.fillRect(0, 0, 510, 168);
          g.fillStyle = '#e0a63a';
          write(title, 255, 26, 460, 30, 800);
          g.fillRect(24, 46, 462, 3);
          g.fillStyle = '#f6efe0';
          items.forEach((item, k) =>
            write(
              item,
              k % 2 ? 380 : 130,
              72 + Math.floor(k / 2) * 34,
              220,
              24,
              600,
            ),
          );
        },
      ),
    );
    place('menu:name', 0, menuTop + 342, 580, 98, () => {
      g.fillStyle = '#5a1f16';
      g.fillRect(0, 0, 580, 98);
      g.fillStyle = '#f7e7c6';
      write(cafe.name.toUpperCase(), 290, 51, 540, 58, 800);
    });
  }

  words.forEach(({ text, color, ink }, i) => {
    const [w, h] = WORDS,
      [first, second] = text.split('\n') as [string, string?];
    place(
      `words:${text}`,
      (i % 2) * (w + 2),
      wordsTop + Math.floor(i / 2) * (h + 2),
      w,
      h,
      () => {
        g.fillStyle = color;
        g.fillRect(0, 0, w, h);
        g.fillStyle = ink;
        write(first, w / 2, second ? 46 : 68, w - 40, second ? 52 : 64);
        if (second) write(second, w / 2, 96, w - 40, 34, 500);
      },
    );
  });

  for (const [show, [x, top, w, h]] of pictures)
    place(`picture:${show}`, x, top, w, h, () => {
      if (show === 'plaque') {
        const brass = g.createLinearGradient(0, 0, w, h);
        brass.addColorStop(0, '#b8924a');
        brass.addColorStop(0.45, '#d9bb78');
        brass.addColorStop(1, '#a37d38');
        g.fillStyle = brass;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = g.fillStyle = '#4a3512';
        g.lineWidth = 2;
        g.strokeRect(12, 12, w - 24, h - 24);
        write('WELCOME', w / 2, h * 0.32, w - 90, 50, 700);
        write('to all who come', w / 2, h * 0.59, w - 90, 29, 600);
        write('here to learn', w / 2, h * 0.77, w - 90, 29, 600);
        for (const [sx, sy] of [
          [22, 22],
          [w - 22, 22],
          [22, h - 22],
          [w - 22, h - 22],
        ] as const) {
          g.beginPath();
          g.arc(sx, sy, 4, 0, 7);
          g.fill();
        }
      } else drawPicture(g, show, w, h);
    });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const drawing = (function* () {
    for (const draw of jobs) {
      draw();
      yield;
    }
  })();
  return { texture, drawing, places, dispose: () => texture.dispose() };
}

/** Pixels per metre of each picture on the sheet. */
const PICTURE_DETAIL: Record<PictureId, number> = {
  plaque: 380,
  hills: 320,
  valley: 260,
  star: 330,
  waves: 330,
  leaves: 330,
  arches: 330,
  sheet: 200,
  chart: 200,
};

/** Invented pictures: two plain landscapes, four abstract prints and two notices without readable words. Nobody and no real place is shown. */
function drawPicture(
  g: CanvasRenderingContext2D,
  show: Exclude<PictureId, 'plaque'>,
  w: number,
  h: number,
): void {
  /** A smooth range of hills from `y` down to the bottom edge. */
  const range = (y: number, rise: number, turns: number, at: number) => {
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) {
      const t = (x / w) * Math.PI * 2 * turns + at;
      g.lineTo(x, y - rise * (Math.sin(t) + 0.45 * Math.sin(t * 2.3 + at)));
    }
    g.lineTo(w, h);
    g.fill();
  };
  const sky = (top: string, low: string) => {
    const s = g.createLinearGradient(0, 0, 0, h * 0.6);
    s.addColorStop(0, top);
    s.addColorStop(1, low);
    g.fillStyle = s;
    g.fillRect(0, 0, w, h);
  };
  if (show === 'hills' || show === 'valley') {
    const warm = show === 'valley';
    sky(warm ? '#7fa3bd' : '#8db4cf', warm ? '#f2d3a2' : '#e9eedf');
    g.fillStyle = warm ? '#fbe6b8' : '#fbf7e6';
    g.beginPath();
    g.arc(w * (warm ? 0.7 : 0.25), h * 0.33, h * 0.07, 0, 7);
    g.fill();
    const tones = warm
      ? ['#8c98ab', '#6f7f86', '#6c7f5a', '#55683f']
      : ['#93a9b5', '#7b968c', '#6f8f5c', '#567a43'];
    tones.forEach((tone, i) => {
      g.fillStyle = tone;
      range(h * (0.5 + i * 0.11), h * (0.07 - i * 0.012), 1.2 + i * 0.4, i * 2);
    });
    if (warm) {
      // A river winding towards the viewer.
      g.fillStyle = '#c9d8dc';
      g.beginPath();
      g.moveTo(w * 0.52, h * 0.74);
      g.bezierCurveTo(w * 0.38, h * 0.82, w * 0.66, h * 0.86, w * 0.4, h);
      g.lineTo(w * 0.62, h);
      g.bezierCurveTo(
        w * 0.78,
        h * 0.86,
        w * 0.46,
        h * 0.82,
        w * 0.535,
        h * 0.74,
      );
      g.fill();
    }
    // A few round trees in front.
    for (let i = 0; i < 9; i += 1) {
      const x = w * ((i * 0.37 + 0.06) % 1),
        y = h * (0.84 + ((i * 0.29) % 1) * 0.1),
        r = h * (0.035 + ((i * 0.53) % 1) * 0.025);
      if (warm && x > w * 0.36 && x < w * 0.72) continue;
      g.fillStyle = '#4b3a26';
      g.fillRect(x - 1.5, y, 3, r * 1.6);
      g.fillStyle = i % 2 ? '#3c5a2e' : '#4a6b36';
      g.beginPath();
      g.arc(x, y - r * 0.4, r, 0, 7);
      g.fill();
    }
    return;
  }
  if (show === 'sheet' || show === 'chart') {
    const blue = show === 'chart';
    g.fillStyle = blue ? '#23406f' : '#f4f4ef';
    g.fillRect(0, 0, w, h);
    g.fillStyle = blue ? '#e9eef5' : '#2f5f93';
    g.fillRect(w * 0.08, h * 0.05, w * 0.84, h * (blue ? 0.05 : 0.08));
    g.fillStyle = blue ? '#b9c9de' : '#8a8f94';
    // Lines of text, too small to be read.
    for (let i = 0; i < (blue ? 6 : 17); i += 1)
      g.fillRect(
        w * 0.1,
        h * (blue ? 0.14 : 0.18) + i * h * 0.043,
        w * (0.55 + ((i * 0.37) % 1) * 0.24),
        2,
      );
    if (!blue) return;
    g.fillStyle = '#e9eef5';
    g.fillRect(w * 0.1, h * 0.46, w * 0.8, h * 0.44);
    ['#3c7fb4', '#d98b3f', '#4f8f5c', '#a4482f'].forEach((tone, i) => {
      const tall = h * (0.12 + ((i * 0.43) % 1) * 0.22);
      g.fillStyle = tone;
      g.fillRect(w * (0.17 + i * 0.18), h * 0.87 - tall, w * 0.11, tall);
    });
    return;
  }
  // Abstract prints on a pale mount.
  g.fillStyle = '#f0ebdf';
  g.fillRect(0, 0, w, h);
  const m = w * 0.13;
  g.beginPath();
  g.rect(m, m, w - m * 2, h - m * 2);
  g.clip();
  g.fillStyle = {
    star: '#1f4e6b',
    waves: '#e3c58a',
    leaves: '#dfe5d2',
    arches: '#a4482f',
  }[show];
  g.fillRect(0, 0, w, h);
  if (show === 'star') {
    // Eight-pointed stars: two squares, one turned by 45 degrees.
    const step = (w - m * 2) / 2;
    for (let row = 0; row < 4; row += 1)
      for (let col = 0; col < 3; col += 1) {
        g.save();
        g.translate(m + col * step, m + row * step);
        for (const [size, tone] of [
          [0.36, '#7fc4c2'],
          [0.2, '#f0ebdf'],
        ] as const) {
          g.fillStyle = tone;
          for (let k = 0; k < 2; k += 1) {
            g.fillRect(
              -step * size,
              -step * size,
              step * size * 2,
              step * size * 2,
            );
            g.rotate(Math.PI / 4);
          }
          g.rotate(-Math.PI / 2);
        }
        g.restore();
      }
  } else if (show === 'waves') {
    ['#d98f4e', '#b5573a', '#6f3b45', '#33405c'].forEach((tone, i) => {
      g.fillStyle = tone;
      range(h * (0.38 + i * 0.15), h * 0.045, 1.1, i * 1.4);
    });
  } else if (show === 'leaves') {
    for (let i = 0; i < 9; i += 1) {
      const side = i % 2 ? 1 : -1,
        y = h * 0.8 - i * h * 0.068;
      g.fillStyle = i % 3 ? '#4f7350' : '#7f9b62';
      g.beginPath();
      g.moveTo(w / 2, y);
      g.quadraticCurveTo(
        w / 2 + side * w * 0.12,
        y - h * 0.13,
        w / 2 + side * w * 0.3,
        y - h * 0.1,
      );
      g.quadraticCurveTo(w / 2 + side * w * 0.24, y + h * 0.01, w / 2, y);
      g.fill();
    }
    g.fillStyle = '#3d5a3f';
    g.fillRect(w / 2 - 1.5, h * 0.2, 3, h * 0.7);
  } else {
    ['#d98b5f', '#f0dcb4', '#2f5561'].forEach((tone, i) => {
      const r = w * (0.31 - i * 0.09);
      g.fillStyle = tone;
      g.beginPath();
      g.arc(w / 2, h * 0.46, r, Math.PI, 0);
      g.lineTo(w / 2 + r, h);
      g.lineTo(w / 2 - r, h);
      g.fill();
    });
  }
}

function drawArt(
  g: CanvasRenderingContext2D,
  art: number,
  x: number,
  y: number,
): void {
  const circle = (cx: number, cy: number, r: number, fill = true) => {
    g.beginPath();
    g.arc(cx, cy, r, 0, 7);
    if (fill) g.fill();
    else g.stroke();
  };
  if (art === 0) {
    g.font = '700 74px Consolas, monospace';
    g.fillText('{ }', x, y);
  } else if (art === 1) {
    for (let i = 0; i < 16; i += 1)
      if ((i + (i >> 2)) % 2)
        g.fillRect(x - 48 + (i % 4) * 24, y - 48 + (i >> 2) * 24, 24, 24);
    g.strokeRect(x - 48, y - 48, 96, 96);
  } else if (art === 2) {
    g.beginPath();
    g.moveTo(x, y - 56);
    g.bezierCurveTo(x + 54, y + 8, x + 36, y + 48, x, y + 48);
    g.bezierCurveTo(x - 36, y + 48, x - 54, y + 8, x, y - 56);
    g.fill();
  } else if (art === 3) {
    g.fillRect(x - 5, y, 10, 50);
    circle(x, y - 22, 30);
    circle(x - 24, y, 21);
    circle(x + 24, y, 21);
  } else if (art === 4) {
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * 46, y + Math.sin(a) * 46);
      g.stroke();
      circle(x + Math.cos(a) * 46, y + Math.sin(a) * 46, 10);
    }
    circle(x, y, 17);
  } else {
    circle(x - 8, y - 8, 32, false);
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(x + 16, y + 16);
    g.lineTo(x + 44, y + 44);
    g.stroke();
  }
}
