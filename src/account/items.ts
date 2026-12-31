import type { Item } from '../ui/TitleScreen';
import { accountsOpen, choose, deleteAccount, signIn, signOut } from './store';
import type { useAccountStore } from './store';

type State = ReturnType<typeof useAccountStore.getState>;

/**
 * The lines of the account in the main menu. `only`: a question that comes before
 * everything else. `locked`: nobody plays before the login.
 */
export function accountItems(
  { roll, ask, busy }: State,
  sure: boolean,
  setSure: (sure: boolean) => void,
  saved: boolean,
  showRules: () => void,
): { only?: Item[]; more: Item[]; locked?: boolean } {
  if (!accountsOpen) return { more: [] };
  if (ask) {
    const { save } = ask.theirs;
    return {
      only: [
        {
          id: 'account-theirs',
          label: save ? 'Progress of my account' : 'Begin as a new player',
          scene: 'late',
          head: `Which progress is yours, ${roll}?`,
          text: save
            ? 'Go on with what is saved in your account. The progress in this browser is replaced.'
            : 'This browser has the progress of another card. It is removed, and you begin anew.',
          go: () => choose('account'),
        },
        {
          id: 'account-mine',
          label: 'Progress of this browser',
          scene: 'arrive',
          head: `Which progress is yours, ${roll}?`,
          text: 'Go on with what is in this browser. The progress in your account is replaced.',
          go: () => choose('browser'),
        },
      ],
      more: [],
    };
  }
  if (!roll)
    return {
      locked: true,
      more: [
        {
          id: 'sign-in',
          label: 'Sign in with Google',
          scene: 'arrive',
          head: 'Students of FAST Lahore',
          text: saved
            ? 'Use your university account. What you have played in this browser is not lost: you go on with it after that.'
            : 'Use your university account. Your progress is saved under your roll number, and you go on with it on any computer.',
          go: () => void signIn(),
        },
        {
          id: 'guest',
          label: 'Play as guest',
          scene: 'meet',
          head: 'Not a student of FAST Lahore?',
          text: 'Any Google account will do. You get an ID from the game, play alone and join the rooms of friends. The rules come first.',
          go: showRules,
        },
      ],
    };
  return {
    more: [
      {
        id: 'sign-out',
        label: sure ? 'Log out anyway' : 'Log out',
        scene: 'guard',
        small: true,
        head: `Signed in: ${roll}`,
        text: sure
          ? 'What is not in your account yet will be lost.'
          : 'Your progress leaves this browser and waits in your account.',
        go: () => {
          if (busy) return;
          void signOut(sure).then((done) => setSure(!done));
        },
      },
      {
        id: 'account-delete',
        label: sure ? 'Yes, delete it' : 'Delete account',
        scene: 'guard',
        small: true,
        head: sure ? 'Are you sure?' : `Delete the account ${roll}?`,
        text: sure
          ? 'Press it once more. This cannot be undone.'
          : 'Everything saved under your roll number will be gone. You are asked once more.',
        go: () => {
          if (busy) return;
          if (!sure) return setSure(true);
          setSure(false);
          void deleteAccount();
        },
      },
    ],
  };
}
