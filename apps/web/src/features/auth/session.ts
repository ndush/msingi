import { create } from 'zustand';
import { logout, refreshSession, setAccessToken } from '../../lib/api';

type Status = 'unknown' | 'signedOut' | 'mfaEnrol' | 'signedIn';

interface SessionState {
  status: Status;
  /** Called on load: a valid refresh cookie silently signs the user back in. */
  restore: () => Promise<void>;
  acceptToken: (accessToken: string) => void;
  /** Two-step sign-in was just turned on: carry on into the app. */
  mfaDone: () => void;
  signOut: () => Promise<void>;
}

/** Reads the mfaPending claim for routing only. The API enforces it; this never grants access. */
function mfaPending(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/') ?? '')) as { mfaPending?: boolean };
    return payload.mfaPending === true;
  } catch {
    return false;
  }
}

export const useSession = create<SessionState>()((set) => ({
  status: 'unknown',
  restore: async () => {
    set({ status: (await refreshSession()) ? 'signedIn' : 'signedOut' });
  },
  acceptToken: (accessToken) => {
    setAccessToken(accessToken);
    set({ status: mfaPending(accessToken) ? 'mfaEnrol' : 'signedIn' });
  },
  mfaDone: () => set({ status: 'signedIn' }),
  signOut: async () => {
    await logout();
    set({ status: 'signedOut' });
  },
}));
