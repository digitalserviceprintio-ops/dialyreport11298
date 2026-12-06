import { initializeApp } from 'firebase/app';
import {
  applyActionCode,
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
auth.languageCode = 'id';
export const firebaseProjectId = firebaseConfig.projectId;
export const verificationSenderEmail = `noreply@${firebaseConfig.projectId}.firebaseapp.com`;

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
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
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function mapFirebaseAuthError(err: unknown): { code: string; message: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'Email sudah terdaftar. Silakan masuk dengan kata sandi Anda untuk melanjutkan atau mengirim ulang link verifikasi.',
      };
    case 'auth/invalid-email':
      return { code, message: 'Format alamat email tidak valid.' };
    case 'auth/weak-password':
      return {
        code,
        message:
          'Kata sandi terlalu lemah. Gunakan minimal 6 karakter yang terdiri dari huruf besar, huruf kecil, angka, dan simbol.',
      };
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return { code, message: 'Email atau kata sandi salah, atau akun belum terdaftar.' };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Terlalu banyak permintaan pengiriman email dalam waktu singkat. Tunggu 1-2 menit lalu coba lagi, dan cek folder Spam.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Koneksi jaringan terganggu saat menghubungi layanan autentikasi.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Penyedia login Email/Password belum diaktifkan di Firebase Console. Aktifkan di menu Authentication -> Sign-in method -> Email/Password.',
      };
    default:
      return {
        code,
        message: err instanceof Error ? err.message : 'Gagal memproses autentikasi Firebase.',
      };
  }
}

async function sendVerificationSafely(user: FirebaseUser): Promise<'sent' | 'rate_limited'> {
  try {
    await sendEmailVerification(user, {
      url: `${window.location.origin}/?verified=1`,
      handleCodeInApp: false,
    });
    return 'sent';
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      try {
        await sendEmailVerification(user);
        return 'sent';
      } catch (fallbackErr) {
        const fbCode =
          typeof fallbackErr === 'object' && fallbackErr !== null && 'code' in fallbackErr
            ? String((fallbackErr as { code?: unknown }).code || '')
            : '';
        if (fbCode === 'auth/too-many-requests') return 'rate_limited';
        throw fallbackErr;
      }
    }

    if (code === 'auth/too-many-requests') {
      return 'rate_limited';
    }
    throw err;
  }
}

export async function registerWithEmailVerification(params: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: FirebaseUser; delivery: 'sent' | 'rate_limited' | 'already_verified' }> {
  const cleanName = params.name.trim().slice(0, 120);
  const cleanEmail = params.email.trim().toLowerCase();

  try {
    const credential = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
    if (cleanName) {
      await updateProfile(credential.user, { displayName: cleanName });
    }
    const delivery = await sendVerificationSafely(credential.user);
    return { user: credential.user, delivery };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    if (code === 'auth/email-already-in-use') {
      const signInCred = await signInWithEmailAndPassword(auth, cleanEmail, params.password);
      await signInCred.user.reload();
      if (signInCred.user.emailVerified) {
        return { user: signInCred.user, delivery: 'already_verified' };
      }
      const delivery = await sendVerificationSafely(signInCred.user);
      return { user: signInCred.user, delivery };
    }
    throw err;
  }
}

export async function signInWithFirebaseEmail(email: string, password: string): Promise<FirebaseUser> {
  const cleanEmail = email.trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
  await credential.user.reload();
  return credential.user;
}

export async function resendVerificationEmail(): Promise<'sent' | 'rate_limited'> {
  await auth.authStateReady();
  if (!auth.currentUser) {
    throw new Error('Silakan masuk terlebih dahulu dengan email dan kata sandi Anda untuk mengirim ulang verifikasi.');
  }
  await auth.currentUser.reload();
  return sendVerificationSafely(auth.currentUser);
}

export async function refreshCurrentFirebaseUser(): Promise<{
  user: FirebaseUser | null;
  emailVerified: boolean;
  idToken: string | null;
}> {
  await auth.authStateReady();
  if (!auth.currentUser) {
    return { user: null, emailVerified: false, idToken: null };
  }
  await auth.currentUser.reload();
  const verified = Boolean(auth.currentUser.emailVerified);
  const idToken = verified ? await auth.currentUser.getIdToken(true) : null;
  return { user: auth.currentUser, emailVerified: verified, idToken };
}

export async function handleEmailVerificationActionIfPresent(): Promise<boolean> {
  await auth.authStateReady();
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  const oobCode = params.get('oobCode');
  if (mode === 'verifyEmail' && oobCode) {
    try {
      await applyActionCode(auth, oobCode);
      if (auth.currentUser) {
        await auth.currentUser.reload();
      }
      window.history.replaceState({}, document.title, window.location.pathname);
      return true;
    } catch {
      return false;
    }
  }
  if (params.get('verified') === '1') {
    if (auth.currentUser) {
      await auth.currentUser.reload();
    }
    window.history.replaceState({}, document.title, window.location.pathname);
    return true;
  }
  return false;
}

export async function syncVerifiedUserProfile(input: {
  uid: string;
  name: string;
  email: string;
  username: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || currentUser.uid !== input.uid) {
    return;
  }

  const cleanUid = input.uid.trim().slice(0, 128);
  const cleanName = (input.name || currentUser.displayName || 'Pengguna').trim().slice(0, 120) || 'Pengguna';
  const cleanEmail = (currentUser.email || input.email).trim().toLowerCase().slice(0, 160);
  const cleanUsername =
    (input.username || cleanEmail.split('@')[0] || 'pengguna')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 80) || 'pengguna';

  const docPath = `users/${cleanUid}`;
  const ref = doc(db, 'users', cleanUid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: cleanUid,
        name: cleanName,
        email: cleanEmail,
        username: cleanUsername,
        emailVerified: true,
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: cleanName,
        username: cleanUsername,
        emailVerified: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(auth);
  } catch {
    // Ignore sign-out errors if session already cleared
  }
}
