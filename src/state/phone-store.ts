import { create } from 'zustand';

/** What is open on the phone. It stays open while the phone is in the pocket. */
interface PhoneState {
  /** Undefined: the home screen. */
  app: string | undefined;
  openApp: (app: string | undefined) => void;
  /** Where the tapped tile was (share of the screen): the app grows out of it. */
  from: { x: number; y: number };
}
export const usePhoneStore = create<PhoneState>((set) => ({
  app: undefined,
  from: { x: 0.5, y: 0.5 },
  openApp: (app) => set({ app }),
}));
