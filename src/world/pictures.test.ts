import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

// Pictures that ship and can show people. Every woman in them has her head
// covered and loose clothes that cover everything (docs/DECISIONS.md, "M23
// women"). A program cannot see that, so a person looks at each picture and
// writes it down here. A new or changed picture without a line of its own
// fails: look at it, then write [start of the hash, women, day].
//   covered = there are women, and all of them are covered
//   none    = no woman in the picture

type Seen = readonly [hash: string, women: 'covered' | 'none', day: string];
const SEEN: Record<string, Record<string, Seen>> = {
  'public/games/cards': {
    afterdark: ['2dca331c5926', 'none', '2026-12-27'],
    attendance: ['0ef0de08fab1', 'none', '2026-12-27'],
    bikerepair: ['2d3fefda83e2', 'covered', '2026-12-27'],
    bombfblock: ['d41e903f8b71', 'covered', '2026-12-27'],
    examweek: ['634b90b270a9', 'none', '2026-12-27'],
    'farewell-women': ['70c36a603099', 'covered', '2026-12-27'],
    farewell: ['e00fb3c7b3c3', 'none', '2026-12-27'],
    fypdemo: ['9edde38f5243', 'covered', '2026-12-27'],
    labdebug: ['0b46b40f398c', 'covered', '2026-12-27'],
    mystery: ['1b0763a79b5e', 'none', '2026-12-27'],
    paperthrow: ['73d207a1af64', 'none', '2026-12-27'],
    presentation: ['83b674aec6b1', 'covered', '2026-12-27'],
    quiz: ['b378a58ab8e1', 'none', '2026-12-27'],
    radio: ['fdcf67ef0634', 'covered', '2026-12-27'],
    raindash: ['2b196729a285', 'none', '2026-12-27'],
    rumours: ['8fbc87c9df8d', 'none', '2026-12-27'],
    sneakphone: ['c49c23cd65cd', 'none', '2026-12-27'],
    'societyweek-poems': ['3e490f11f84b', 'covered', '2026-12-27'],
    'societyweek-puddles': ['660b8c5f2642', 'covered', '2026-12-27'],
    societyweek: ['f97074f4a32a', 'none', '2026-12-27'],
  },
  'public/mystery/photos': {
    auditorium: ['35c6175601ae', 'none', '2026-12-27'],
    barrow: ['0cf2f639bb52', 'none', '2026-12-27'],
    'big-shade': ['6dbe21253836', 'none', '2026-12-27'],
    birdhouse: ['d2f162ace659', 'none', '2026-12-27'],
    'box-arches': ['9a3a7d2e6e27', 'none', '2026-12-27'],
    'box-auditorium': ['19fc91fac395', 'none', '2026-12-27'],
    'box-basement-plant': ['ab526e5a73d8', 'none', '2026-12-27'],
    'box-benches': ['9dcfac1078d6', 'none', '2026-12-27'],
    'box-court-bench': ['04ebf6a7768f', 'none', '2026-12-27'],
    'box-fan-palm': ['9135ab46aaea', 'none', '2026-12-27'],
    'box-goal': ['cff52f6498c5', 'none', '2026-12-27'],
    'box-lady-palm': ['5f20436d00fa', 'none', '2026-12-27'],
    'box-library-corner': ['ba22866d4bbc', 'none', '2026-12-27'],
    'box-library-shelf': ['9974c3529d91', 'none', '2026-12-27'],
    'box-photocopy': ['93f8ad76d617', 'none', '2026-12-27'],
    'box-shaded-path': ['e8d4e76c0b26', 'none', '2026-12-27'],
    'box-tea-corner': ['36bd66f5ac0f', 'none', '2026-12-27'],
    'box-top-floor': ['b9feaef32c96', 'covered', '2026-12-27'],
    'box-urn': ['3fba34a1baae', 'none', '2026-12-27'],
    'box-west-lawn': ['41df49e3700c', 'none', '2026-12-27'],
    bricks: ['0f96a6581a46', 'none', '2026-12-27'],
    'cafe-balcony': ['4f31541d732d', 'none', '2026-12-27'],
    carrel: ['764525855753', 'none', '2026-12-27'],
    'coned-pole': ['991ec6a159f8', 'none', '2026-12-27'],
    'deep-water': ['c0d1153fc60a', 'none', '2026-12-27'],
    dome: ['f227648b51c4', 'none', '2026-12-27'],
    'drawing-lab': ['67db941c9bc2', 'none', '2026-12-27'],
    'eight-boxes': ['19f0289be1b7', 'none', '2026-12-27'],
    'f-reception': ['a8a21fbcdcc4', 'none', '2026-12-27'],
    'five-stars': ['038857b56454', 'none', '2026-12-27'],
    'flagpole-blue': ['878dd08b835d', 'none', '2026-12-27'],
    'games-table': ['485f4f0d844e', 'none', '2026-12-27'],
    'garden-pool': ['036762223c22', 'none', '2026-12-27'],
    'gate-cabin': ['cc801b6e302f', 'none', '2026-12-27'],
    'issue-counter': ['afb1a4f86ed1', 'covered', '2026-12-27'],
    'ivy-arches': ['6f3d1828bf72', 'none', '2026-12-27'],
    'junction-post': ['f7f33e514884', 'none', '2026-12-27'],
    'lab-18': ['cacfc98c3ad2', 'none', '2026-12-27'],
    'last-row': ['3892e1490c1b', 'none', '2026-12-27'],
    'log-bench': ['59cbcf5abdff', 'none', '2026-12-27'],
    'menu-tea': ['1887ab705667', 'none', '2026-12-27'],
    'micro-lab': ['17ec0aaf36ba', 'none', '2026-12-27'],
    'odd-chair': ['82f40cce7c4d', 'none', '2026-12-27'],
    'open-seating': ['8d0d13a520e3', 'none', '2026-12-27'],
    photocopy: ['58d5511556ac', 'none', '2026-12-27'],
    'physics-lab': ['6d242828e395', 'none', '2026-12-27'],
    plaque: ['29eabab049b9', 'none', '2026-12-27'],
    'printed-star': ['287980c6b10f', 'none', '2026-12-27'],
    'red-court': ['0d575c0e6134', 'none', '2026-12-27'],
    'round-bed': ['d78a90bc41f5', 'none', '2026-12-27'],
    'round-shelter': ['9258236d57fd', 'none', '2026-12-27'],
    'rusty-goal': ['42ff90d8564b', 'none', '2026-12-27'],
    seminar: ['6e16ed83cce4', 'none', '2026-12-27'],
    'seven-arms': ['9e15a9ae9755', 'none', '2026-12-27'],
    'shaded-path': ['32f1bcbb2778', 'none', '2026-12-27'],
    'stone-bench': ['e574fe9281e2', 'none', '2026-12-27'],
    'table-tennis': ['fcfdbd3224e2', 'none', '2026-12-27'],
    'three-bowls': ['fc08894a69c0', 'none', '2026-12-27'],
    'three-lanterns': ['3d2e6b864820', 'none', '2026-12-27'],
    'three-stars': ['f3dde14c9c25', 'none', '2026-12-27'],
    'tin-roof': ['fc4e533abe19', 'none', '2026-12-27'],
    'upside-down-book': ['e25d676639e2', 'none', '2026-12-27'],
    urn: ['11cb53296aec', 'none', '2026-12-27'],
    volleyball: ['e9688125aac1', 'none', '2026-12-27'],
    'way-board': ['d8952995cc7f', 'none', '2026-12-27'],
    'white-fridge': ['b7e63f0a93e1', 'none', '2026-12-27'],
  },
  'public/games/photo-hunt': {
    'a-block': ['13c6f9efa24d', 'none', '2026-12-27'],
    'b-block': ['fccec0e31e47', 'none', '2026-12-27'],
    badminton: ['7f185bdcca48', 'none', '2026-12-27'],
    basketball: ['b684f591ef53', 'none', '2026-12-27'],
    'c-block': ['69034843b2e1', 'none', '2026-12-27'],
    cafe: ['1eace93fb2dd', 'none', '2026-12-27'],
    'd-block': ['7487f10c2582', 'none', '2026-12-27'],
    'f-block-brick': ['88eaa1f7ef99', 'none', '2026-12-27'],
    'f-block': ['a14a30207b8f', 'none', '2026-12-27'],
    'garden-fountain': ['ff2250d2769e', 'none', '2026-12-27'],
    'gate-3': ['e396871fba66', 'none', '2026-12-27'],
    'gate-5': ['8bdc727a1023', 'none', '2026-12-27'],
    'juice-corner': ['d45e5be8da8f', 'none', '2026-12-27'],
    library: ['08b7200a3a6b', 'none', '2026-12-27'],
    'love-garden-fountain': ['8fb6e81094d3', 'none', '2026-12-27'],
  },
  'src/ui/title/arch': {
    'bg-arrive': ['e95dd3eeb6be', 'none', '2026-12-30'],
    'bg-late': ['f367026c1f96', 'none', '2026-12-30'],
    'bg-meet': ['dd20b3832545', 'none', '2026-12-30'],
    'bg-play': ['17a76069a6e5', 'none', '2026-12-30'],
    'bg-read': ['3346ccaeeb7d', 'none', '2026-12-30'],
    evening: ['c9e20c7c605f', 'none', '2026-12-30'],
  },
  'src/ui/title/film': {
    arrive: ['624b8e9aa588', 'covered', '2026-12-30'],
    crowd: ['432c2ccf997a', 'none', '2026-12-30'],
    guard: ['d59b54f195c0', 'none', '2026-12-30'],
    hello: ['2f76ebfc5bb5', 'none', '2026-12-30'],
    kick: ['7fced4ca7503', 'none', '2026-12-30'],
    late: ['a8d7d483c6c9', 'none', '2026-12-30'],
    meet: ['8e1e07c9939f', 'none', '2026-12-30'],
    pass1: ['45d30b09a044', 'none', '2026-12-30'],
    pass2: ['68858cc7fa23', 'covered', '2026-12-30'],
    phone: ['4cdb426c5cf0', 'none', '2026-12-30'],
    run1: ['227715e4964b', 'none', '2026-12-30'],
    six: ['65caf0699745', 'none', '2026-12-30'],
    sneak: ['96879576882c', 'none', '2026-12-30'],
  },
  'src/ui/title/gate': {
    front: ['4ccf3ae1d900', 'none', '2026-12-30'],
  },
  'src/ui/title/home': {
    ball: ['2a0d416400a5', 'none', '2026-12-30'],
    car: ['1c63b7a29182', 'none', '2026-12-30'],
    gang: ['614453352ae5', 'covered', '2026-12-30'],
    'h0-f': ['186580d00448', 'none', '2026-12-30'],
    'h0-s': ['fb23e6fd75c6', 'none', '2026-12-30'],
    'h1-f': ['50c5ff220f5b', 'none', '2026-12-30'],
    'h1-s': ['039f35f11e2a', 'none', '2026-12-30'],
    'h2-f': ['449eb3cbed13', 'none', '2026-12-30'],
    'h2-s': ['fa41f6e673e3', 'none', '2026-12-30'],
    'h3-f': ['decaaf9ec993', 'none', '2026-12-30'],
    'h3-s': ['2ddc3ce501b6', 'none', '2026-12-30'],
    'h4-f': ['4ade94a3b30e', 'none', '2026-12-30'],
    'h4-s': ['6162912f2091', 'none', '2026-12-30'],
    walk: ['1e573d46e1bf', 'none', '2026-12-30'],
  },
};

const hashOf = (file: string) =>
  createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);

describe.each(Object.entries(SEEN))('%s', (folder, seen) => {
  const files = readdirSync(folder).filter((f) =>
    /\.(webp|png|jpe?g|avif|gif)$/.test(f),
  );
  test('every picture was looked at', () => {
    const now = Object.fromEntries(
      files.map((f) => [f.replace(/\.webp$/, ''), hashOf(`${folder}/${f}`)]),
    );
    expect(now).toEqual(
      Object.fromEntries(
        Object.entries(seen).map(([id, [hash]]) => [id, hash]),
      ),
    );
  });
});
