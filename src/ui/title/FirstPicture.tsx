import { useCallback, useEffect, useState } from 'react';
import { HomeSky } from './HomeSky';
import { firstSeen } from './first-seen';
import { fetchAhead } from './scenes';
import { frontWindow } from './arcade';
import { useSheet } from './stage';
import { travel, useFarewell } from './travel';
import { SeeThrough } from './SeeThrough';
import { FootballIcon } from './FootballIcon';
import car from './home/car.webp';
import runner from './film/run1.webm';
import runnerStill from './film/run1.webp';
import gang from './home/gang.webm';
import gangStill from './home/gang.webp';

const ONLY_WITH_OTHERS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'];

/** FAST LAHORE rises behind the domes and five students walk in. Any key goes on. */
export function FirstPicture({ onGo }: { onGo: () => void }) {
  const page = useSheet<HTMLDivElement>();
  // Light comes a moment after the picture: from dawn to morning.
  const [light, setLight] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setLight(true);
      void firstSeen().then(fetchAhead);
    }, 350);
    return () => clearTimeout(timer);
  }, []);

  // The whole morning becomes the picture inside the arch of the menu.
  const intoArch = useCallback((el: HTMLElement, gone: () => void) => {
    travel(el, frontWindow(), 'close', 560, () => {
      el.classList.add('fades');
      setTimeout(gone, 180);
    });
  }, []);
  useFarewell(page, 'going--over', 1100, intoArch);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (ONLY_WITH_OTHERS.includes(event.key) || /^F\d+$/.test(event.key))
        return;
      // The same press must not choose something in the menu too.
      event.preventDefault();
      event.stopPropagation();
      onGo();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onGo]);

  return (
    <div
      className="screen start first"
      ref={page}
      onPointerDown={onGo}
      data-testid="first-picture"
    >
      <h1 className="gone">FAST Lahore Campus</h1>
      <div aria-hidden>
        <HomeSky word="Fast Lahore" hour={light ? 1 : 0} most={1}>
          <img className="first__car" src={car} alt="" />
          <div className="first__late">
            <SeeThrough film={runner} still={runnerStill} loop />
          </div>
          <SeeThrough
            className="first__gang"
            film={gang}
            still={gangStill}
            loop
          />
          <span className="first__ball">
            <FootballIcon />
          </span>
        </HomeSky>
      </div>
      <div className="start__shade first__shade" />
      <div className="words">
        <p className="first__press">
          Press <kbd>any key</kbd>
        </p>
        <p className="start__touch">
          You need a keyboard and a mouse: please open it on a computer.
        </p>
      </div>
    </div>
  );
}
