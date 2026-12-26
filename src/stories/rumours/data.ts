import { z } from 'zod';
import { face } from '../live/faces';
import json from '../../../data/stories/rumours.json';
import { personSchema } from '../kit/schema';

// Six rumours of one shape: what really happened, three tellings with exactly
// one new thing each, and the one who began it. The scenes are in `sets/`.

const thing = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
});
const telling = z.strictObject({
  /** Who tells it (cast). */
  who: z.string(),
  /** Said when the player has caught the whisper. */
  hello: z.string().min(1),
  /** Said while it is acted out. */
  lines: z.array(z.string().min(1)).min(1).max(3),
  /** The one thing that is new. */
  add: z.string(),
  /** What it turns out to be, when it is found. */
  why: z.string().min(1),
});
export const rumourSchema = z
  .strictObject({
    id: z.enum(['samosa', 'cat', 'bicycle', 'cooler', 'robot', 'pigeon']),
    title: z.string().min(1),
    truth: z.strictObject({
      when: z.string().min(1),
      lines: z.array(z.string().min(1)).min(1).max(3),
      /** What the witness whispers to the first ear. */
      whisper: z.string().min(1),
    }),
    /** Whispers it into the first ear. */
    witness: z.string(),
    /** To whom it happens in the scenes. */
    main: z.string(),
    things: z.array(thing).min(6),
    tellings: z.tuple([telling, telling, telling]),
    /** The rumour gets worse: one line for every wrong click. */
    worse: z.array(z.string().min(1)).min(3),
    /** Words that fly with the whisper. */
    words: z.array(z.string().min(1)).min(6),
    starter: z.string(),
    confession: z.array(z.string().min(1)).min(2).max(3),
    ending: z.string().min(1),
  })
  .superRefine((r, ctx) => {
    const known = new Set(r.things.map((t) => t.id));
    for (const t of r.tellings)
      if (!known.has(t.add))
        ctx.addIssue(`${r.id}: "${t.add}" is not one of the things`);
    if (new Set(r.tellings.map((t) => t.add)).size !== 3)
      ctx.addIssue(`${r.id}: every telling adds something else`);
    if (r.tellings.some((t) => t.who === r.starter || t.who === r.main))
      ctx.addIssue(`${r.id}: who began it, or was in it, does not tell it`);
    if (r.witness === r.main) ctx.addIssue(`${r.id}: the witness looks on`);
  });
export type Rumour = z.infer<typeof rumourSchema>;
export type RumourId = Rumour['id'];

const dataSchema = z
  .strictObject({
    version: z.literal(2),
    /** Outdoor areas with an open place: where it is told, in this order. */
    places: z
      .array(
        z.strictObject({
          area: z.string(),
          /** Share of the area's box where the search for open ground begins. */
          at: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
        }),
      )
      .length(4),
    cast: z
      .array(
        personSchema.extend({
          shirt: z.string().regex(/^#[0-9a-f]{6}$/),
          person: face,
        }),
      )
      .length(9),
    rumours: z.array(rumourSchema).length(6),
  })
  .superRefine((d, ctx) => {
    const names = new Set(d.cast.map((c) => c.id));
    for (const r of d.rumours)
      for (const who of [
        r.witness,
        r.main,
        r.starter,
        ...r.tellings.map((t) => t.who),
      ])
        if (!names.has(who)) ctx.addIssue(`${r.id}: nobody is called ${who}`);
  });
export type RumourData = z.infer<typeof dataSchema>;
export const rumourData: RumourData = dataSchema.parse(json);
