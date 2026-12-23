import { create } from 'zustand';

/** What is open on the phone. It stays open while the phone is in the pocket. */
interface PhoneState {
  app: string | undefined;
  openApp: (app: string | undefined) => void;
}
export const usePhoneStore = create<PhoneState>((set) => ({
  app: undefined,
  openApp: (app) => set({ app }),
}));
