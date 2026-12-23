import * as THREE from 'three';
import type { InteriorLayout } from '../systems/interior';
import type { Rect } from '../systems/interior';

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
} as const;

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
  const height = menuTop + (cafe ? 440 : 0);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#e8e6df';
  g.fillRect(0, 0, WIDTH, height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const places = new Map<string, Rect>();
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
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    draw();
    g.restore();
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
        if (room.code && room.code !== room.name) {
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

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, places, dispose: () => texture.dispose() };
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
