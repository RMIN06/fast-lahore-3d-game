import { GAIN } from '../../stories/radio/voice';
import { callData, recordings } from '../../stories/radio/calls';
import { namesOf, recipeOf, render } from '../../world/audio-library';
import type { Group } from '../../world/audio-library';
import { loadRecorded, PACKS } from '../../world/audio-recorded';

// The owner's ear decides: every laugh, breath and caller of the game on one
// page (http://localhost:5173/src/dev/listen/index.html). Not in the build.

/** Loudness of the effects on the way out (src/world/audio-engine.ts). */
const DESK = 1.7 * 0.8;
const GROUPS: readonly (readonly [title: string, group: Group, RegExp])[] = [
  ['Laughing', 'fx-laugh', /./],
  ['Laughing friends', 'fx-laughs', /./],
  ['The class', 'fx-class', /giggle|laughter|pant|snore|gasp/],
  ['The night', 'fx-night', /laugh|gasp|boo|crickets/],
  ['The radio', 'fx-radio', /crowd|giggle|gasp|cricket|low|high/],
  ['Exam week', 'fx-exam', /./],
];

let ctx: AudioContext | undefined, playing: AudioBufferSourceNode | undefined;
const main = document.querySelector('main')!;

function play(buffer: AudioBuffer, gain: number, from = 0, long?: number) {
  playing?.stop();
  const source = ctx!.createBufferSource(),
    level = ctx!.createGain();
  source.buffer = buffer;
  level.gain.value = gain;
  source.connect(level).connect(ctx!.destination);
  source.start(0, from, long);
  playing = source;
}
function section(title: string): HTMLElement {
  const h = document.createElement('h2');
  h.textContent = title;
  const box = document.createElement('div');
  main.append(h, box);
  return box;
}
function button(box: HTMLElement, label: string, click: () => unknown) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => {
    ctx ??= new AudioContext();
    void click();
  };
  box.append(b);
}

/** The computed sound, the next take each time. */
function computed(name: string, take: number): AudioBuffer {
  const { channels, rate } = render(name, take, ctx!.sampleRate);
  const buffer = ctx!.createBuffer(channels.length, channels[0]!.length, rate);
  channels.forEach((c, i) => buffer.copyToChannel(c, i));
  return buffer;
}

// Recorded on 29 December 2026: each name twice, as it was and as it is.
for (const [group, pack] of Object.entries(PACKS)) {
  const box = section(`Old and new: ${group}`);
  let takes: Promise<Map<string, AudioBuffer[]>> | undefined;
  const real = () =>
    (takes ??= (async () => {
      const all = new Map<string, AudioBuffer[]>();
      await loadRecorded(group as Group, ctx!.sampleRate, (name, list) =>
        all.set(name, list),
      );
      return all;
    })());
  for (const name of Object.keys(pack.sounds)) {
    const label = name.replace(/^fx-/, '');
    let old = 0,
      now = 0;
    button(box, `${label}: old`, () =>
      play(computed(name, old++ % recipeOf(name)!.takes), DESK),
    );
    button(box, `${label}: NEW`, async () => {
      const list = (await real()).get(name)!;
      play(list[now++ % list.length]!, DESK);
    });
  }
}

for (const [title, group, wanted] of GROUPS) {
  const box = section(title);
  for (const name of namesOf(group)) {
    if (!wanted.test(name)) continue;
    let take = 0;
    button(box, name.replace(/^fx-/, ''), () => {
      play(computed(name, take), DESK);
      take = (take + 1) % recipeOf(name)!.takes;
    });
  }
}

const files = new Map<string, Promise<AudioBuffer>>();
for (const call of callData()) {
  const r = recordings()[call.id];
  if (!r) continue;
  const box = section(`Caller: ${call.who}`);
  for (const [id, line] of Object.entries(r.lines))
    button(box, id, async () => {
      if (!files.has(r.file))
        files.set(
          r.file,
          fetch(r.file)
            .then((x) => x.arrayBuffer())
            .then((x) => ctx!.decodeAudioData(x)),
        );
      play(await files.get(r.file)!, GAIN * DESK, line.from, line.long);
    });
}
