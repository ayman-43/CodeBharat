// LOCAL MODE: stand-in for 'firebase/auth'.
// Everyone is signed in automatically as a local demo user. No passwords are checked or stored remotely.
export type User = {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  getIdToken: () => Promise<string>;
};
export type Auth = {
  currentUser: User | null;
  _listeners: Set<(u: User | null) => void>;
};

const STORAGE_KEY = 'careerlens-local-user';

function makeUser(email = 'demo@local.dev', displayName = 'Demo Student'): User {
  return {
    uid: 'local-demo-user',
    email,
    displayName,
    photoURL: null,
    emailVerified: true,
    getIdToken: async () => 'local-token',
  };
}

function loadUser(): User | null {
  if (typeof window === 'undefined') return makeUser();
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === 'signed-out') return null;
  if (raw) {
    try {
      const { email, displayName } = JSON.parse(raw);
      return makeUser(email, displayName);
    } catch {}
  }
  return makeUser();
}

const auth: Auth = { currentUser: loadUser(), _listeners: new Set() };

function setUser(u: User | null) {
  auth.currentUser = u;
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(
      STORAGE_KEY,
      u ? JSON.stringify({ email: u.email, displayName: u.displayName }) : 'signed-out',
    );
  }
  auth._listeners.forEach((fn) => fn(u));
}

export function getAuth(_app?: unknown): Auth {
  return auth;
}

export function onAuthStateChanged(a: Auth, cb: (u: User | null) => void) {
  a._listeners.add(cb);
  setTimeout(() => cb(a.currentUser), 0);
  return () => a._listeners.delete(cb);
}

async function signInAs(email: string) {
  const user = makeUser(email, email.split('@')[0] || 'Demo Student');
  setUser(user);
  return { user };
}

export const signInWithEmailAndPassword = (_a: Auth, email: string, _pass: string) => signInAs(email);
export const createUserWithEmailAndPassword = (_a: Auth, email: string, _pass: string) => signInAs(email);
export const signInWithPopup = async (_a: Auth, _provider: unknown) => {
  const user = makeUser();
  setUser(user);
  return { user };
};
export const signOut = async (_a: Auth) => setUser(null);
export const updateProfile = async (u: User, data: Partial<User>) => {
  Object.assign(u, data);
  setUser(u);
};

export class GoogleAuthProvider {
  addScope(_s: string) {}
  setCustomParameters(_p: unknown) {}
  static credentialFromResult(_r: unknown) {
    return { accessToken: 'local-token' };
  }
}
