import { create } from 'zustand';

/** What is open on the phone. It stays open while the phone is in the pocket. */
interface PhoneState {
  /** Undefined: the home screen. */
  app: string | undefined;
  openApp: (app: string | undefined) => void;
  /** The app that was used last: the home screen begins there. */
  last: string | undefined;
}
export const usePhoneStore = create<PhoneState>((set) => ({
  app: undefined,
  last: undefined,
  openApp: (app) => set((s) => ({ app, last: app ?? s.last })),
}));
