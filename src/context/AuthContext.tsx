import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  auth,
  createSheetsProvider,
  googleProvider,
  testConnection,
} from '../lib/firebase';

// In-memory cache only (never store OAuth access tokens in localStorage/sessionStorage)
let cachedSheetsAccessToken: string | null = null;

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  hasSheetsToken: boolean;
  signInWithGoogle: () => Promise<void>;
  requestSheetsAccessToken: (forceRefresh?: boolean) => Promise<string>;
  clearSheetsAccessToken: () => void;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatAuthError(code: string, fallbackMessage: string): string | null {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return `This domain (${window.location.hostname}) is not yet added to Firebase Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/network-request-failed':
      return 'Network error while signing in. Please check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled in Firebase Console. Please enable Google under Authentication → Sign-in method.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is blocked. Enable cookies/storage for this site so your sign-in stays saved.';
    default:
      return fallbackMessage || `Could not sign in with Google (${code || 'unknown error'}).`;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [hasSheetsToken, setHasSheetsToken] = useState(false);

  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        cachedSheetsAccessToken = null;
        setHasSheetsToken(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const rawMessage = err instanceof Error ? err.message : '';
      setAuthError(formatAuthError(code, rawMessage));
      if (code && code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        console.error('Firebase sign-in error:', code, rawMessage);
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const clearSheetsAccessToken = useCallback(() => {
    cachedSheetsAccessToken = null;
    setHasSheetsToken(false);
  }, []);

  const requestSheetsAccessToken = useCallback(async (forceRefresh = false): Promise<string> => {
    if (!forceRefresh && cachedSheetsAccessToken) {
      return cachedSheetsAccessToken;
    }

    const currentUser = auth.currentUser;
    const sheetsProvider = createSheetsProvider(currentUser?.email);

    try {
      const result = currentUser
        ? await reauthenticateWithPopup(currentUser, sheetsProvider)
        : await signInWithPopup(auth, sheetsProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (!cred?.accessToken) {
        throw new Error('Could not obtain Google Sheets access. Please try again.');
      }
      cachedSheetsAccessToken = cred.accessToken;
      setHasSheetsToken(true);
      return cred.accessToken;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error('Google Sheets connection cancelled.');
      }
      if (code === 'auth/user-mismatch') {
        const result = await signInWithPopup(auth, sheetsProvider);
        const cred = GoogleAuthProvider.credentialFromResult(result);
        if (!cred?.accessToken) {
          throw new Error('Could not obtain Google Sheets access.');
        }
        cachedSheetsAccessToken = cred.accessToken;
        setHasSheetsToken(true);
        return cred.accessToken;
      }
      const friendly = formatAuthError(
        code,
        err instanceof Error ? err.message : 'Failed to connect Google Sheets.',
      );
      throw new Error(friendly || 'Failed to connect Google Sheets.');
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await firebaseSignOut(auth);
    cachedSheetsAccessToken = null;
    setHasSheetsToken(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        hasSheetsToken,
        signInWithGoogle,
        requestSheetsAccessToken,
        clearSheetsAccessToken,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
