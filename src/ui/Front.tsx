import { useCallback, useState } from 'react';
import { RegisterScreen } from './RegisterScreen';
import { FirstPicture } from './title/FirstPicture';
import './title/start.css';
import { TitleScreen } from './TitleScreen';

/** The first picture comes once; back from the game one stands in the menu at once. */
let begun = false;

/**
 * The pages before the game: first picture, menu, name. One day in one place, and every
 * page opens out of the picture of the one before (src/ui/title/travel.ts).
 */
export function Front({ screen }: { screen: 'title' | 'register' }) {
  const [first, setFirst] = useState(!begun);
  const go = useCallback(() => {
    begun = true;
    setFirst(false);
  }, []);
  if (screen === 'register') return <RegisterScreen />;
  return first ? <FirstPicture onGo={go} /> : <TitleScreen />;
}
