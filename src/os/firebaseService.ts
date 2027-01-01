import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  startAfter,
  where,
  serverTimestamp,
  Timestamp,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const configRecord = firebaseConfig as Record<string, string | undefined>;
const app = initializeApp(firebaseConfig);
export const db = getFirestore(
  app,
  configRecord.firestoreDatabaseId || configRecord.firestoreDatabaseID || '(default)'
);
export const auth = getAuth(app);
export const storage = (() => {
  try {
    return getStorage(app);
  } catch {
    return null;
  }
})();
export const googleProvider = new GoogleAuthProvider();
export { storageRef, uploadBytes, getDownloadURL };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export function formatFirebaseAuthError(
  err: unknown,
  isJa: boolean
): { code: string; message: string } {
  const raw = err as { code?: string; message?: string } | null | undefined;
  const code = typeof raw?.code === 'string' ? raw.code : 'auth/unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        message: isJa
          ? `このドメイン（${host || '現在のURL'}）が Firebase に未登録です。Firebase コンソールの「Authentication → Settings → Authorized domains」に追加してください。`
          : `This domain (${host || 'current host'}) is not registered in Firebase Authorized Domains. Add it in Firebase Console → Authentication → Settings.`,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: isJa
          ? 'ポップアップがブラウザにブロックされました。ポップアップを許可するか、リダイレクト方式でログインしてください。'
          : 'Sign-in popup was blocked by your browser. Allow popups or use Redirect Sign-In.',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: isJa
          ? 'ログインウィンドウが閉じられたためキャンセルされました。'
          : 'Sign-in was cancelled because the popup was closed.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message: isJa
          ? 'このログイン方式は Firebase プロジェクト側で有効化されていません（Google ログインをお試しください）。'
          : 'This sign-in method is not enabled in the Firebase Console (try Google Sign-In).',
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        code,
        message: isJa
          ? '現在のブラウザ環境ではポップアップ認証がサポートされていません。リダイレクト方式をお試しください。'
          : 'Popup authentication is not supported in this browser environment. Try Redirect Sign-In.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: isJa
          ? 'ネットワークエラーにより認証サーバーへ接続できませんでした。通信状態を確認して再試行してください。'
          : 'Network error while contacting Firebase Auth. Check your connection and retry.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: isJa
          ? '短時間に試行回数が多すぎます。しばらく待ってから再度お試しください。'
          : 'Too many sign-in attempts. Please wait a moment and try again.',
      };
    case 'auth/email-already-in-use':
      return {
        code,
        message: isJa
          ? 'このメールアドレスはすでに登録されています。ログインに切り替えてお試しください。'
          : 'This email address is already registered. Switch to Sign In and try again.',
      };
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
      return {
        code,
        message: isJa
          ? 'メールアドレスまたはパスワードが正しくありません。'
          : 'Incorrect email address or password.',
      };
    case 'auth/weak-password':
      return {
        code,
        message: isJa
          ? 'パスワードは6文字以上で設定してください。'
          : 'Password must be at least 6 characters.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        message: isJa
          ? '同じメールアドレスで別のログイン方式が登録されています。'
          : 'An account already exists with the same email using a different sign-in provider.',
      };
    default:
      return {
        code,
        message: isJa
          ? `ログインに失敗しました（${code}）。${raw?.message ? `詳細: ${raw.message}` : ''}`
          : `Sign-in failed (${code}).${raw?.message ? ` Details: ${raw.message}` : ''}`,
      };
  }
}

export async function signInWithGoogleSmart(options?: {
  preferRedirect?: boolean;
}): Promise<{ user: FirebaseUser | null; redirected: boolean }> {
  if (options?.preferRedirect) {
    await signInWithRedirect(auth, googleProvider);
    return { user: null, redirected: true };
  }

  try {
    const res = await signInWithPopup(auth, googleProvider);
    return { user: res.user, redirected: false };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return { user: null, redirected: true };
    }
    throw err;
  }
}

let redirectResultPromise: Promise<{ user: FirebaseUser | null; error?: unknown }> | null = null;

export function consumeRedirectSignInResult(): Promise<{
  user: FirebaseUser | null;
  error?: unknown;
}> {
  if (!redirectResultPromise) {
    redirectResultPromise = getRedirectResult(auth)
      .then((res) => ({ user: res?.user || null }))
      .catch((error) => ({ user: null, error }));
  }
  return redirectResultPromise;
}

export interface EnsureUserDocResult {
  created: boolean;
  data: Record<string, unknown>;
}

export interface CloudUserProfilePayload {
  name: string;
  avatar: string;
  email?: string;
  createdAt?: number;
}

const ALLOWED_CLOUD_PROFILE_KEYS: ReadonlySet<string> = new Set([
  'name',
  'avatar',
  'email',
  'createdAt',
]);

/**
 * Strict allowlist builder for `users/{uid}.profile` written to Firestore.
 * Never uses object spread and explicitly excludes PIN, password, API keys, tokens, and cookies.
 */
export function buildCloudUserProfilePayload(
  input: { name?: unknown; avatar?: unknown; email?: unknown; createdAt?: unknown },
  fallback?: { name?: string; avatar?: string; email?: string }
): CloudUserProfilePayload {
  const rawName =
    typeof input.name === 'string' && input.name.trim()
      ? input.name
      : fallback?.name || 'Glassium User';
  const safeName = rawName.trim().slice(0, 80) || 'Glassium User';

  const rawAvatar =
    typeof input.avatar === 'string' && input.avatar.trim()
      ? input.avatar.trim()
      : (fallback?.avatar || 'avatar-1').trim();
  const safeAvatar =
    rawAvatar.length > 0 && rawAvatar.length <= 200000 ? rawAvatar : 'avatar-1';

  const payload: CloudUserProfilePayload = {
    name: safeName,
    avatar: safeAvatar,
  };

  const rawEmail =
    typeof input.email === 'string' && input.email.trim()
      ? input.email.trim()
      : (fallback?.email || '').trim();
  if (rawEmail && rawEmail.length <= 160) {
    payload.email = rawEmail;
  }

  if (typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) && input.createdAt > 0) {
    payload.createdAt = Math.round(input.createdAt);
  } else {
    payload.createdAt = Date.now();
  }

  return payload;
}

const ALLOWED_CLOUD_SETTINGS_KEYS: ReadonlySet<string> = new Set([
  'version',
  'updatedAt',
  'shellMode',
  'uiStyle',
  'theme',
  'accentColor',
  'language',
  'taskbarAlign',
  'shellLayout',
  'dockPinnedApps',
  'musicTaste',
]);

/**
 * Removes legacy secret fields (e.g. `profile.pin`, `profile.password`, `settings.liteMode`,
 * or any non-allowlisted keys) from an existing Firestore `users/{uid}` document by rewriting
 * affected fields using strict allowlists. Returns true if a scrub write was performed.
 */
export async function scrubLegacyCloudProfileSecrets(
  uid: string,
  docData: Record<string, unknown> | null | undefined,
  fallback?: { name?: string; avatar?: string; email?: string }
): Promise<boolean> {
  const rawProfile = docData?.profile;
  if (!rawProfile || typeof rawProfile !== 'object' || Array.isArray(rawProfile)) return false;
  const profileRec = rawProfile as Record<string, unknown>;
  const hasDisallowedProfileKey = Object.keys(profileRec).some(
    (key) => !ALLOWED_CLOUD_PROFILE_KEYS.has(key)
  );

  const rawSettings = docData?.settings;
  let hasDisallowedSettingsKey = false;
  let cleanSettings: Record<string, unknown> | undefined;
  if (rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)) {
    const settingsRec = rawSettings as Record<string, unknown>;
    hasDisallowedSettingsKey = Object.keys(settingsRec).some(
      (key) => !ALLOWED_CLOUD_SETTINGS_KEYS.has(key)
    );
    if (hasDisallowedSettingsKey) {
      cleanSettings = {};
      for (const key of Object.keys(settingsRec)) {
        if (ALLOWED_CLOUD_SETTINGS_KEYS.has(key)) {
          cleanSettings[key] = settingsRec[key];
        }
      }
    }
  }

  if (!hasDisallowedProfileKey && !hasDisallowedSettingsKey) return false;

  const cleanProfile = buildCloudUserProfilePayload(profileRec, fallback);
  const updatePayload: Record<string, unknown> = {
    profile: cleanProfile,
    updatedAt: Date.now(),
  };
  if (cleanSettings !== undefined) {
    updatePayload.settings = cleanSettings;
  }

  try {
    await updateDoc(doc(db, 'users', uid), updatePayload);
    return true;
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    return false;
  }
}

export async function ensureUserDocument(
  fbUser: FirebaseUser,
  fallback?: { name?: string; avatar?: string; email?: string }
): Promise<EnsureUserDocResult> {
  const userRef = doc(db, 'users', fbUser.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    const existingData = snap.data() as Record<string, unknown>;
    const cleanProfile = buildCloudUserProfilePayload(
      (existingData.profile as Record<string, unknown>) || {},
      {
        name: fallback?.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Glassium User',
        avatar: fallback?.avatar || fbUser.photoURL || 'avatar-1',
        email: fbUser.email || fallback?.email || '',
      }
    );
    // Proactively scrub any legacy `profile.pin` / `profile.password` or disallowed settings keys
    // BEFORE returning so subsequent updates satisfy strict firestore.rules allowlists.
    await scrubLegacyCloudProfileSecrets(fbUser.uid, existingData, {
      name: cleanProfile.name,
      avatar: cleanProfile.avatar,
      email: cleanProfile.email,
    });
    return {
      created: false,
      data: {
        ...existingData,
        profile: cleanProfile,
      },
    };
  }

  const profilePayload = buildCloudUserProfilePayload(
    {
      name: fallback?.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Glassium User',
      avatar: fallback?.avatar || fbUser.photoURL || 'avatar-1',
      email: fbUser.email || fallback?.email || '',
      createdAt: Date.now(),
    }
  );

  const docPayload = {
    profile: profilePayload,
    updatedAt: Date.now(),
  };

  await setDoc(userRef, docPayload);
  return { created: true, data: docPayload };
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
      return false;
    }
    // Permission denied or missing document still confirms active Firestore connectivity
    return true;
  }
}

void testConnection();

export {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  startAfter,
  where,
  serverTimestamp,
  Timestamp,
};
export type { FirebaseUser, QueryDocumentSnapshot, DocumentData };
