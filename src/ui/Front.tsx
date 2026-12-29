import { useState } from 'react';
import { RegisterScreen } from './RegisterScreen';
import { Backdrop } from './title/Backdrop';
import { TitleScreen } from './TitleScreen';

/**
 * The pages before the game. They share one picture and one side, so going on is a few
 * steps nearer to the door and other words, never a new page.
 */
export function Front({ screen }: { screen: 'title' | 'register' }) {
  const [near, setNear] = useState(false);
  return (
    <>
      <Backdrop zoom={screen === 'register' ? 1.5 : near ? 1.16 : 1.05} />
      {screen === 'title' ? (
        <TitleScreen onNear={setNear} />
      ) : (
        <RegisterScreen />
      )}
    </>
  );
}
