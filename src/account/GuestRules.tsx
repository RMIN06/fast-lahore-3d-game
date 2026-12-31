import { MenuPage } from '../ui/menus/MenuPage';
import { signIn } from './store';

/** What a guest reads and agrees to before the first game. */
export function GuestRules({ onClose }: { onClose: () => void }) {
  return (
    <MenuPage title="Rules for guests" className="credits" back={onClose}>
      <div className="page__list">
        <p>
          You play with real people here. Their safety and yours come first.
        </p>
        <h3>Be decent</h3>
        <ul>
          <li>No insults, no threats, no bullying, also not by microphone.</li>
          <li>Nothing against anybody’s faith, family, origin or body.</li>
          <li>Nothing indecent. Leave alone whoever wants to be left alone.</li>
          <li>Do not spoil the games of others on purpose.</li>
        </ul>
        <h3>Stay safe</h3>
        <ul>
          <li>
            Never tell or ask for real names, telephone numbers, addresses,
            passwords or pictures.
          </li>
          <li>
            In a room others hear you when your microphone is on. The game
            records nothing.
          </li>
          <li>Somebody troubles you? Mute that player or leave the room.</li>
        </ul>
        <h3>What a guest can do</h3>
        <ul>
          <li>
            You get an ID from the game. Everybody sees it in place of a name.
          </li>
          <li>You play alone, and you join rooms. You cannot make a room.</li>
          <li>
            You sign in with any Google account. Your progress is saved under
            your ID. Your e-mail address is not stored, and nobody sees it.
          </li>
          <li>
            <strong>
              Students can report you. After three reports you are banned and
              cannot play any more.
            </strong>
          </li>
        </ul>
        <button
          className="primary"
          style={{ marginTop: 16 }}
          onClick={() => {
            void signIn(true);
            onClose();
          }}
        >
          I agree, sign in with Google
        </button>
      </div>
    </MenuPage>
  );
}
