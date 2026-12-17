import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  getAuth,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

let fbApp: FirebaseApp | null = null;
let fbAuth: Auth | null = null;
let emulatorConnected = false;

export function isFirebaseWebConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.apiKey !== 'your-firebase-web-api-key' &&
      firebaseConfig.projectId
  );
}

export function getFirebaseClientAuth(): Auth | null {
  if (!isFirebaseWebConfigured()) return null;
  if (!fbApp) {
    fbApp = getApps()[0] ?? initializeApp(firebaseConfig);
    fbAuth = getAuth(fbApp);
    if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
      connectAuthEmulator(fbAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
      emulatorConnected = true;
    }
  }
  return fbAuth;
}

export async function signInWithFirebase(
  email: string,
  password: string,
  rememberMe: boolean
): Promise<string | null> {
  const auth = getFirebaseClientAuth();
  if (!auth) return null;
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user.getIdToken();
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseClientAuth();
  if (auth) {
    await signOut(auth).catch(() => undefined);
  }
}

export async function sendFirebaseResetEmail(email: string): Promise<boolean> {
  const auth = getFirebaseClientAuth();
  if (!auth) return false;
  await sendPasswordResetEmail(auth, email);
  return true;
}
