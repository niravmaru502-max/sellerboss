import {
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_APP_SETTINGS,
  ensureBusinessStructureBootstrapped,
} from '../services/dataStore';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'niravmaru502@gmail.com';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function sendResetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export type AdminAccessSource = 'bootstrapped-email' | 'custom-claim' | 'admins-collection';

export interface AdminAccessResult {
  authorized: boolean;
  source?: AdminAccessSource;
  reason?: string;
}

export function getPrimaryUserEmail(user: User): string {
  const direct = user.email?.trim();
  if (direct) return direct;
  const fromProvider = user.providerData.find((p) => p.email)?.email?.trim();
  return fromProvider || '';
}

export async function verifyAdminAccess(user: User): Promise<AdminAccessResult> {
  let tokenClaims: Record<string, unknown> = {};
  try {
    const tokenResult = await user.getIdTokenResult();
    tokenClaims = tokenResult.claims;
  } catch {
    // Fall back to user object properties if token refresh fails transiently
  }

  const emailVerified = Boolean(user.emailVerified || tokenClaims.email_verified === true);
  if (!emailVerified) {
    return {
      authorized: false,
      reason: 'Your email address is not verified. Verify your email or sign in with Google.',
    };
  }

  const normalizedEmail = (
    (typeof tokenClaims.email === 'string' && tokenClaims.email.trim()) ||
    getPrimaryUserEmail(user)
  ).toLowerCase();

  if (normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return { authorized: true, source: 'bootstrapped-email' };
  }

  if (tokenClaims.admin === true || tokenClaims.role === 'admin') {
    return { authorized: true, source: 'custom-claim' };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return { authorized: true, source: 'admins-collection' };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
  }

  return {
    authorized: false,
    reason: 'This account is not authorized as an admin for this Seller Dashboard.',
  };
}

export async function bootstrapAdminWorkspace(user: User): Promise<void> {
  const userEmail = getPrimaryUserEmail(user) || BOOTSTRAPPED_ADMIN_EMAIL;

  // Ensure /admins/{uid} exists for the bootstrapped admin email
  if (userEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    const adminDocPath = `admins/${user.uid}`;
    const adminRef = doc(db, 'admins', user.uid);
    let adminExists = false;
    try {
      const adminSnap = await getDoc(adminRef);
      adminExists = adminSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, adminDocPath);
    }

    if (!adminExists) {
      try {
        await setDoc(adminRef, {
          uid: user.uid,
          email: userEmail,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, adminDocPath);
      }
    }
  }

  const userDocPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  let userExists = false;
  try {
    const userSnap = await getDoc(userRef);
    userExists = userSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userDocPath);
  }
  if (!userExists) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        email: userEmail,
        displayName: user.displayName?.trim() || 'Business Owner',
        businessName: DEFAULT_APP_SETTINGS.businessName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userDocPath);
    }
  }

  // Bootstrap 2 default firms, 4 default seller accounts, and appSettings (NO fake orders/expenses)
  await ensureBusinessStructureBootstrapped(
    { mode: 'firebase', ownerId: user.uid },
    { email: userEmail, displayName: user.displayName?.trim() || 'Business Owner' }
  );
}
