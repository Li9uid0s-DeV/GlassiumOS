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

export async function ensureUserDocument(
  fbUser: FirebaseUser,
  fallback?: { name?: string; avatar?: string; email?: string }
): Promise<EnsureUserDocResult> {
  const userRef = doc(db, 'users', fbUser.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    return { created: false, data: snap.data() as Record<string, unknown> };
  }

  const resolvedName = (
    fallback?.name ||
    fbUser.displayName ||
    fbUser.email?.split('@')[0] ||
    'Glassium User'
  )
    .trim()
    .slice(0, 80) || 'Glassium User';

  const rawAvatar = (fallback?.avatar || fbUser.photoURL || 'avatar-1').trim();
  const resolvedAvatar =
    rawAvatar.length > 0 && rawAvatar.length <= 200000 ? rawAvatar : 'avatar-1';

  const profilePayload: Record<string, unknown> = {
    name: resolvedName,
    avatar: resolvedAvatar,
    createdAt: Date.now(),
  };
  const resolvedEmail = (fbUser.email || fallback?.email || '').trim();
  if (resolvedEmail) {
    profilePayload.email = resolvedEmail;
  }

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
