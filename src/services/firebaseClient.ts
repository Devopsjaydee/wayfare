import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(firebaseApp);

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

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export interface FirestoreNewsletterRecord {
  id: string;
  uid: string;
  email: string;
  dealsAlert: boolean;
  travelUpdates: boolean;
  googleSheetSynced: boolean;
  googleSheetId?: string;
}

export async function saveNewsletterSubscriptionToFirestore(params: {
  email: string;
  dealsAlert: boolean;
  travelUpdates: boolean;
  googleSheetSynced: boolean;
  googleSheetId?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return;
  }

  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Invalid email address.');
  }

  const safeSheetId = params.googleSheetId
    ? params.googleSheetId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
    : undefined;

  const docId = `sub_${user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)}_${normalizedEmail
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48)}`;
  const path = `newsletter_subscriptions/${docId}`;

  try {
    await setDoc(doc(db, 'newsletter_subscriptions', docId), {
      uid: user.uid,
      email: normalizedEmail,
      dealsAlert: Boolean(params.dealsAlert),
      travelUpdates: Boolean(params.travelUpdates),
      googleSheetSynced: Boolean(params.googleSheetSynced),
      ...(safeSheetId ? { googleSheetId: safeSheetId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserNewsletterSubscriptions(): Promise<FirestoreNewsletterRecord[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];

  const path = 'newsletter_subscriptions';
  try {
    const q = query(collection(db, path), where('uid', '==', user.uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: String(data.uid || ''),
        email: String(data.email || ''),
        dealsAlert: Boolean(data.dealsAlert),
        travelUpdates: Boolean(data.travelUpdates),
        googleSheetSynced: Boolean(data.googleSheetSynced),
        googleSheetId: typeof data.googleSheetId === 'string' ? data.googleSheetId : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
