import { useAppStore } from '../../../state/app-store';
import { gameClock, useClockStore } from '../../../state/clock-store';
import { useFaithStore } from '../../../state/faith-store';
import { usePlayerStore } from '../../../state/player-store';
import {
  MADHAB,
  METHOD,
  nextPrayer,
  PRAYER_NAME,
  prayerNow,
  prayerTimes,
  qiblaBearing,
  togetherAt,
  waitText,
} from '../../../systems/prayer-times';
import type { Prayer, PrayerTimes } from '../../../systems/prayer-times';
import { askRamadan, lahoreDate, ramadanDay } from '../../../systems/quran';
import { formatTime } from '../../../systems/time';
import { Calm, Choice } from '../quran/parts';
import { useAnswer } from '../quran/use-answer';

const QIBLA = qiblaBearing();

/** Prayer times at the campus, the qibla, and sehri and iftar in Ramadan. */
export default function PrayerApp() {
  useClockStore((s) => s.label); // as time passes
  const { remind, tone, keep } = useFaithStore();
  const { minutes, day } = gameClock;
  const times = prayerTimes();
  const next = nextPrayer(minutes);
  const now = prayerNow(minutes);
  const friday = day === 4;
  /** "Together on campus from 13:03", as the students in the game do. */
  const together = (p: Prayer) => {
    const at = togetherAt(p, friday);
    if (at === undefined) return null;
    return (
      <small>
        {p === 'dhuhr' && friday
          ? 'Jummah in the Masjid'
          : 'Together on campus from'}{' '}
        {formatTime(at)}
      </small>
    );
  };
  return (
    <Calm testId="prayer-app">
      <div className="prayer-next" data-testid="next-prayer">
        <small>Next prayer</small>
        <strong>{PRAYER_NAME[next.prayer]}</strong>
        <span>
          {formatTime(next.at)} · {waitText(next.wait)}
        </span>
      </div>
      <RamadanCard times={times} />
      <ul className="prayer-times" data-testid="prayer-times">
        {(['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const).map(
          (p) => (
            <li
              key={p}
              className={
                p === now ? 'now' : p === 'sunrise' ? 'sun' : undefined
              }
              data-testid={`time-${p}`}
            >
              <span>
                {p === 'sunrise' ? 'Sunrise' : PRAYER_NAME[p]}
                {p === now && <em> now</em>}
                {p !== 'sunrise' && together(p)}
              </span>
              <b>{formatTime(times[p])}</b>
            </li>
          ),
        )}
      </ul>
      <Qibla />
      <Choice
        label="Remind me when a prayer begins"
        hint="A short note at the edge of the screen"
        checked={remind}
        onChange={(on) => keep({ remind: on })}
      />
      {remind && (
        <Choice
          label="Silent"
          hint="The note comes without the phone's soft tone"
          checked={!tone}
          onChange={(silent) => keep({ tone: !silent })}
        />
      )}
      <p className="faith__credit">
        When each prayer begins, calculated for the campus: {METHOD}; {MADHAB}{' '}
        Asr. The hours on campus are those of the game, so follow your own
        mosque for the real prayer.
      </p>
    </Calm>
  );
}

/** The arrow points to the qibla from where the player looks. Up is straight ahead. */
function Qibla() {
  const ahead = usePlayerStore(
    (s) => Math.round((-s.yaw * 180) / Math.PI) % 360,
  );
  const overlay = useAppStore((s) => s.overlay);
  const turn = ((QIBLA - ahead + 540) % 360) - 180;
  const side = turn < 0 ? 'left' : 'right';
  const words =
    Math.abs(turn) < 5
      ? 'You are facing the qibla.'
      : Math.abs(turn) > 170
        ? 'The qibla is behind you.'
        : `The qibla is ${Math.round(Math.abs(turn))}° to your ${side}.`;
  return (
    <div className="qibla" data-testid="qibla">
      <svg viewBox="-60 -60 120 120" aria-hidden>
        <circle r="54" />
        {/* The dial turns with the player: N is north. */}
        <g transform={`rotate(${-ahead})`}>
          {[0, 90, 180, 270].map((a) => (
            <text key={a} transform={`rotate(${a}) translate(0 -40)`}>
              {'NESW'[a / 90]}
            </text>
          ))}
        </g>
        <path
          className="qibla__arrow"
          transform={`rotate(${turn})`}
          d="M0 -50 L9 -22 L2.500 -26 L2.500 24 L-2.500 24 L-2.500 -26 L-9 -22 Z"
        />
        <path className="qibla__ahead" d="M-4 -59 L4 -59 L0 -52 Z" />
      </svg>
      <div>
        <strong>Qibla</strong>
        <p>{words}</p>
        <small>
          {Math.round(QIBLA)}° from north
          {overlay && '. Turn around in the game and look again.'}
        </small>
      </div>
    </div>
  );
}

/** Sehri and iftar, on the days that are Ramadan in the source's calendar. */
function RamadanCard({ times }: { times: PrayerTimes }) {
  const { date } = lahoreDate(Date.now());
  const year = Number(date.slice(0, 4));
  const { answer } = useAnswer(String(year), () => askRamadan(year));
  // Without an answer there is nothing sure to say about the month.
  const day =
    answer.state === 'here' ? ramadanDay(answer.value, date) : undefined;
  if (!day) return null;
  return (
    <div className="quran-card" data-testid="ramadan">
      <small>Ramadan, day {day} by calculation</small>
      <div className="ramadan-times">
        <span>
          Sehri ends <b>{formatTime(times.fajr)}</b>
        </span>
        <span>
          Iftar <b>{formatTime(times.maghrib)}</b>
        </span>
      </div>
      <p>
        The month begins with the sighting of the moon, so the day can differ in
        Pakistan. For your fast, follow the timetable of your mosque.
      </p>
    </div>
  );
}
