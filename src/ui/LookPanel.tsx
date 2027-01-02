import { useState } from 'react';
import type { ReactNode } from 'react';
import { BODIES, SKIN_TONES } from '../systems/save';
import type { Avatar } from '../systems/save';
import {
  clothsOf,
  HAIR_COLORS,
  LEG_COLORS,
  OUTFIT_COLORS,
  SCARF_COLORS,
  SCARF_PRINTS,
} from '../systems/wardrobe';
import type { Cloth, ScarfPrint, Wear } from '../systems/wardrobe';
import { ClockChoice } from './ClockChoice';
import { ColourWheel } from './ColourWheel';
import { changeBody } from './look-choice';

// "Your look" beside the student card: one part of the clothes at a time, its
// cut and print above, its colours below. The figure shows every choice at once.

/** What a man chooses is a whole person: hair, beard and cut belong together. */
const MEN: Record<(typeof CUTS)[number], string> = {
  short: 'Shirt',
  long: 'Hoodie',
  tied: 'T-shirt',
  covered: 'Kameez',
  suit: 'Two-piece suit',
};
/** Every woman has her head covered: for her the same choice is the scarf. */
const SCARVES: Record<Avatar['hair'], string> = {
  short: 'Hijab',
  long: 'Wide hijab',
  tied: 'Long hijab',
  covered: 'With glasses',
};
const CLOTH_NAME: Record<Cloth, string> = {
  plain: 'Plain',
  stripes: 'Stripes',
  checks: 'Checks',
  polo: 'Polo bands',
  block: 'Block print',
  flowers: 'Flowers',
  border: 'Embroidery',
};
const PRINT_NAME: Record<ScarfPrint, string> = {
  plain: 'Plain',
  flowers: 'Flowers',
  dots: 'Dots',
  border: 'Border',
};
const DRESSES = ['kameez', 'maxi'] as const;
const DRESS_NAME = { kameez: 'Kameez', maxi: 'Long maxi' } as const;
type Part = 'cloth' | 'scarf' | 'legs' | 'skin';
const PARTS: Record<Avatar['body'], readonly (readonly [Part, string])[]> = {
  male: [
    ['cloth', 'Shirt'],
    ['legs', 'Trousers'],
    ['skin', 'Face'],
  ],
  female: [
    ['cloth', 'Dress'],
    ['scarf', 'Scarf'],
    ['legs', 'Shalwar'],
    ['skin', 'Skin'],
  ],
};
/** Who has glasses without being asked. */
const HAS_GLASSES = { male: 'long', female: 'covered' } as const;
const HAIRS = ['short', 'long', 'tied', 'covered'] as const;
const CUTS = [...HAIRS, 'suit'] as const;

export function LookPanel({
  avatar,
  onChange,
  onPart,
}: {
  avatar: Avatar;
  onChange: (next: Avatar) => void;
  /** Another part is being chosen: the figure is seen from close by for the face. */
  onPart?: (face: boolean) => void;
}) {
  const [part, setPart] = useState<Part>('cloth');
  const woman = avatar.body === 'female';
  const { wear } = avatar;
  const put = (more: Wear) =>
    onChange({ ...avatar, wear: { ...wear, ...more } });
  /** Another cut: a print that it does not come in is taken off. */
  const cutTo = (more: Pick<Wear, 'suit'> & { hair?: Avatar['hair'] }) => {
    const next: Avatar = {
      ...avatar,
      hair: more.hair ?? avatar.hair,
      wear: { ...wear, suit: more.suit },
    };
    const fits = !wear?.cloth || clothsOf(next).includes(wear.cloth);
    onChange(
      fits ? next : { ...next, wear: { ...next.wear, cloth: undefined } },
    );
  };
  return (
    <div className="look">
      <h2>Your look</h2>
      <div className="pills" role="radiogroup" aria-label="Body">
        {BODIES.map((b) => (
          <label key={b}>
            <input
              type="radio"
              name="body"
              checked={avatar.body === b}
              onChange={() => {
                if (b === 'male' && part === 'scarf') setPart('cloth');
                onChange(changeBody(avatar, b));
              }}
            />
            {b === 'male' ? 'Male' : 'Female'}
          </label>
        ))}
      </div>
      <div className="look__parts" role="tablist" aria-label="Part">
        {PARTS[avatar.body].map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={part === id}
            onClick={() => {
              setPart(id);
              onPart?.(id === 'skin');
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="look__part" role="tabpanel" key={part + avatar.body}>
        {part === 'cloth' && (
          <>
            {woman ? (
              <Pills
                legend="Cut"
                name="dress"
                options={DRESSES}
                names={DRESS_NAME}
                value={wear?.suit ? 'maxi' : 'kameez'}
                onPick={(d) => cutTo({ suit: d === 'maxi' || undefined })}
              />
            ) : (
              <Pills
                legend="Cut"
                name="hair"
                options={CUTS}
                names={MEN}
                value={wear?.suit ? 'suit' : avatar.hair}
                onPick={(c) =>
                  cutTo(
                    c === 'suit'
                      ? { suit: true }
                      : { hair: c, suit: undefined },
                  )
                }
              />
            )}
            <Pills
              legend="Print"
              name="cloth"
              options={clothsOf(avatar)}
              names={CLOTH_NAME}
              value={wear?.cloth ?? 'plain'}
              onPick={(cloth) => put({ cloth })}
              icon
            />
            <Colours
              label="Outfit colour"
              colours={OUTFIT_COLORS}
              value={avatar.outfitColor}
              onPick={(outfitColor) => onChange({ ...avatar, outfitColor })}
            />
          </>
        )}
        {part === 'scarf' && (
          <>
            {!wear?.suit && (
              <Pills
                legend="Scarf"
                name="hair"
                options={HAIRS}
                names={SCARVES}
                value={avatar.hair}
                onPick={(hair) => cutTo({ hair, suit: undefined })}
              />
            )}
            <Pills
              legend="Print"
              name="print"
              options={SCARF_PRINTS}
              names={PRINT_NAME}
              value={wear?.print ?? 'plain'}
              onPick={(print) => put({ print })}
              icon
            />
            <Colours
              label="Scarf colour"
              colours={SCARF_COLORS}
              value={wear?.scarf}
              onPick={(scarf) => put({ scarf })}
              auto={['Suits the dress', () => put({ scarf: undefined })]}
            />
            <small className="look__hint">
              A scarf never gets the colour of skin or of the dress.
            </small>
          </>
        )}
        {part === 'legs' && (
          <Colours
            label={woman ? 'Shalwar colour' : 'Trouser colour'}
            colours={LEG_COLORS}
            value={wear?.legs}
            onPick={(legs) => put({ legs })}
            auto={[
              woman || wear?.suit || avatar.hair === 'covered'
                ? 'Like the top'
                : 'Jeans',
              () => put({ legs: undefined }),
            ]}
          />
        )}
        {part === 'skin' && (
          <>
            <Swatches
              label="Skin tone"
              colours={SKIN_TONES}
              value={wear?.tone ?? avatar.skinTone}
              onPick={(skinTone) =>
                onChange({
                  ...avatar,
                  skinTone,
                  ...(wear && { wear: { ...wear, tone: undefined } }),
                })
              }
            />
            {!woman && (
              <Colours
                label="Hair colour"
                colours={HAIR_COLORS}
                value={wear?.hair}
                onPick={(hair) => put({ hair })}
                auto={['As it grew', () => put({ hair: undefined })]}
              />
            )}
            <label className="look__glasses">
              <input
                type="checkbox"
                checked={
                  wear?.glasses ??
                  (!wear?.suit && HAS_GLASSES[avatar.body] === avatar.hair)
                }
                onChange={(e) => put({ glasses: e.target.checked })}
              />
              Glasses
            </label>
          </>
        )}
      </div>
      <label className="look__shades">
        <input
          type="checkbox"
          checked={wear?.shades ?? false}
          onChange={(e) => put({ shades: e.target.checked || undefined })}
        />
        <svg viewBox="0 0 48 20" aria-hidden>
          <path d="M2 4h44M4 5h15v5a7 7 0 0 1-15 0zM29 5h15v5a7 7 0 0 1-15 0zM19 7q5-3 10 0" />
        </svg>
        Sunglasses
      </label>
      <ClockChoice name="clock-register" />
    </div>
  );
}

function Pills<T extends string>({
  legend,
  name,
  options,
  names,
  value,
  onPick,
  icon = false,
}: {
  legend: string;
  name: string;
  options: readonly T[];
  names: Record<T, string>;
  value: T;
  onPick: (value: T) => void;
  icon?: boolean;
}) {
  return (
    <div className="pills look__pills" role="radiogroup" aria-label={legend}>
      {options.map((o) => (
        <label key={o}>
          <input
            type="radio"
            name={name}
            checked={value === o}
            onChange={() => onPick(o)}
          />
          {icon && <i className={`print print--${o}`} aria-hidden />}
          {names[o]}
        </label>
      ))}
    </div>
  );
}

function Swatches<C extends string>({
  label,
  colours,
  value,
  onPick,
  beside,
}: {
  label: string;
  colours: readonly C[];
  value: string | undefined;
  onPick: (colour: C) => void;
  beside?: ReactNode;
}) {
  return (
    <div className="look__row">
      <div className="look__label">
        <p>{label}</p>
        {beside}
      </div>
      <div className="look__colours" role="radiogroup" aria-label={label}>
        {colours.map((c, i) => (
          <button
            type="button"
            key={c}
            role="radio"
            aria-checked={value === c}
            aria-label={`${label} ${i + 1}`}
            style={{ backgroundColor: c }}
            onClick={() => onPick(c)}
          />
        ))}
      </div>
    </div>
  );
}

/** Ready colours, or in their place the wheel with all of them. */
function Colours({
  label,
  colours,
  value,
  onPick,
  auto,
}: {
  label: string;
  colours: readonly string[];
  value: string | undefined;
  onPick: (colour: string) => void;
  /** The game chooses: what it is called, and how it is taken. */
  auto?: readonly [string, () => void];
}) {
  const own = value !== undefined && !colours.includes(value);
  const [wheel, setWheel] = useState(own);
  const beside = (
    <>
      {auto && (
        <button
          type="button"
          className="look__auto"
          aria-pressed={value === undefined}
          onClick={auto[1]}
        >
          {auto[0]}
        </button>
      )}
      <button
        type="button"
        className="look__any"
        aria-pressed={wheel}
        aria-label={`${label}: any colour`}
        onClick={() => setWheel(!wheel)}
      >
        <i aria-hidden />
        {wheel ? 'Back' : 'Any'}
      </button>
    </>
  );
  if (!wheel)
    return <Swatches {...{ label, colours, value, onPick, beside }} />;
  return (
    <div className="look__row">
      <div className="look__label">
        <p>{label}</p>
        {beside}
      </div>
      <ColourWheel label={label} value={value ?? colours[0]!} onPick={onPick} />
    </div>
  );
}
