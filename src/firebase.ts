import { initializeApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  browserPopupRedirectResolver,
  setPersistence,
  GoogleAuthProvider,
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  linkWithCredential,
  updatePassword,
  updateProfile,
  sendEmailVerification,
  reauthenticateWithPopup,
  reload,
  User as FirebaseUser,
  Auth,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  serverTimestamp,
  runTransaction,
  writeBatch,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  Lecture,
  AttachmentFile,
  Quiz,
  UserProfile,
  CloudinaryConfig,
  RedeemCode,
  PointReward,
  PointsHistoryEntry,
  PlatformNotification,
  ExamSecurityAlert,
  HonorBoardEntry,
} from './types';
import {
  SiteConfig,
  DEFAULT_SITE_CONFIG,
  DEFAULT_TEACHER_PORTRAIT,
  DEFAULT_GRADES,
  DEFAULT_FEATURE_FLAGS,
  PlatformFeatureFlags,
} from './types/siteConfig';

const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
const useSameOriginAuthDomain = currentHost === 'moham3d-mostafa.vercel.app';

const runtimeFirebaseConfig = {
  ...firebaseConfig,
  authDomain: useSameOriginAuthDomain ? currentHost : firebaseConfig.authDomain,
};

const app = initializeApp(runtimeFirebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  }
}

export const db = createFirestoreInstance();

let lastCloudWriteError: string | null = null;

export function getLastCloudWriteError(): string | null {
  return lastCloudWriteError;
}

export function setLastCloudWriteError(msg: string | null): void {
  lastCloudWriteError = msg;
}

async function testConnection(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client offline).');
    }
  }
}
if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    testConnection();
  }, 50);
}

function createPersistentAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    const existingAuth = getAuth(app);
    setPersistence(existingAuth, browserLocalPersistence).catch(() => {});
    return existingAuth;
  }
}

export const auth = createPersistentAuth();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function hasPasswordLinked(fbUser?: FirebaseUser | null): boolean {
  if (!fbUser) return false;
  return Boolean(fbUser.providerData?.some((p) => p.providerId === 'password'));
}

export function isGoogleUserWithoutPassword(fbUser?: FirebaseUser | null): boolean {
  if (!fbUser || !fbUser.email) return false;
  const hasGoogle = Boolean(fbUser.providerData?.some((p) => p.providerId === 'google.com'));
  return hasGoogle && !hasPasswordLinked(fbUser);
}

export async function signInManualWithEmail(
  email: string,
  password: string
): Promise<FirebaseUser> {
  const cleanEmail = email.trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return cred.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  await sendPasswordResetEmail(auth, cleanEmail);
}

export async function registerManualWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<FirebaseUser> {
  const cleanEmail = email.trim().toLowerCase();
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (displayName && displayName.trim()) {
    withTimeout(
      updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) }),
      1500,
      undefined
    ).catch(() => {});
  }
  // Dispatch verification email in the background so registration never blocks on slow mail servers
  sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function linkPasswordToCurrentUser(
  newPassword: string,
  options: { allowPopupReauth?: boolean } = {}
): Promise<FirebaseUser> {
  const { allowPopupReauth = true } = options;
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('NO_ACTIVE_AUTH_USER');
  }
  const cleanPass = newPassword.trim();
  const alreadyLinked = hasPasswordLinked(user);

  const performOperation = async (targetUser: FirebaseUser) => {
    if (alreadyLinked) {
      await updatePassword(targetUser, cleanPass);
    } else {
      const credential = EmailAuthProvider.credential(targetUser.email!, cleanPass);
      await linkWithCredential(targetUser, credential);
    }
  };

  try {
    await performOperation(user);
  } catch (err: any) {
    if (err?.code === 'auth/requires-recent-login') {
      const hasGoogle = Boolean(user.providerData?.some((p) => p.providerId === 'google.com'));
      if (hasGoogle && allowPopupReauth) {
        const reauthRes = await reauthenticateWithPopup(user, googleProvider);
        await performOperation(reauthRes.user);
      } else {
        throw err;
      }
    } else if (err?.code === 'auth/provider-already-linked') {
      await updatePassword(user, cleanPass);
    } else {
      throw err;
    }
  }

  try {
    if (auth.currentUser) {
      await reload(auth.currentUser);
    }
  } catch {}

  return auth.currentUser || user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('NO_ACTIVE_AUTH_USER');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentAuthUser(): Promise<FirebaseUser | null> {
  if (!auth.currentUser) return null;
  await reload(auth.currentUser);
  return auth.currentUser;
}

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

export function extractFirestoreErrorDetails(err: unknown): {
  rawMessage: string;
  code: string;
  path: string | null;
  operationType: string | null;
  isPermissionDenied: boolean;
  isUnauthenticated: boolean;
  isNetworkError: boolean;
} {
  let code = String((err as any)?.code || '');
  let rawMessage = err instanceof Error ? err.message : String(err || '');
  let path: string | null = null;
  let operationType: string | null = null;
  try {
    const parsed = JSON.parse(rawMessage);
    if (parsed && typeof parsed.error === 'string') {
      rawMessage = parsed.error;
    }
    if (parsed && typeof parsed.path === 'string') {
      path = parsed.path;
    }
    if (parsed && typeof parsed.operationType === 'string') {
      operationType = parsed.operationType;
    }
  } catch {}
  const lower = `${code} ${rawMessage}`.toLowerCase();
  const isPermissionDenied =
    code === 'permission-denied' ||
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions');
  const isUnauthenticated =
    code === 'unauthenticated' || lower.includes('unauthenticated');
  const isNetworkError =
    code === 'unavailable' ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('offline');
  if (!code && isPermissionDenied) code = 'permission-denied';
  else if (!code && isUnauthenticated) code = 'unauthenticated';
  else if (!code && isNetworkError) code = 'unavailable';

  return {
    rawMessage,
    code,
    path,
    operationType,
    isPermissionDenied,
    isUnauthenticated,
    isNetworkError,
  };
}

async function runWithAdminTokenRetry<T>(operation: () => Promise<T>): Promise<T> {
  const user = auth.currentUser;
  if (user) {
    await withTimeout(user.getIdToken(), 2500, '');
  }
  try {
    return await operation();
  } catch (err: any) {
    const details = extractFirestoreErrorDetails(err);
    if ((details.isPermissionDenied || details.isUnauthenticated) && auth.currentUser) {
      try {
        await reload(auth.currentUser);
      } catch {}
      await withTimeout(auth.currentUser.getIdToken(true), 3000, '');
      await new Promise((r) => setTimeout(r, 250));
      return await operation();
    }
    throw err;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

// Strip undefined, null, and non-finite numbers recursively while preserving Firestore FieldValue sentinels
function isPlainObject(val: unknown): val is Record<string, any> {
  if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) {
    return undefined as unknown as T;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return undefined as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => stripUndefinedDeep(item))
      .filter((item) => item !== undefined) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      const cleaned = stripUndefinedDeep(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeDocId(raw: string | undefined, fallbackPrefix: string, maxLen = 128): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, maxLen);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`.slice(0, maxLen);
}

function sanitizeGradeId(raw: string | undefined, fallback = 'third'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

const ALLOWED_CALLIGRAPHY_FONTS = ['Reem Kufi', 'Aref Ruqaa', 'Amiri', 'Cairo'] as const;
const ALLOWED_BODY_FONTS = ['Cairo', 'Tajawal', 'Almarai'] as const;
const ALLOWED_FEATURE_FLAG_KEYS: (keyof PlatformFeatureFlags)[] = [
  'requireStudentApproval',
  'allowPublicRegistration',
  'allowGoogleAuth',
  'allowManualEmailAuth',
  'enableQuizzes',
  'enableExamAntiCheat',
  'enableHandouts',
  'enablePointsSystem',
  'enableNotifications',
  'enableWhatsAppSupport',
  'enableHonorBoard',
  'maintenanceMode',
];

const SITE_CONFIG_STRING_LIMITS: Partial<Record<keyof SiteConfig, number>> = {
  teacherName: 150,
  teacherTitle: 150,
  tagline: 300,
  heroDescription: 2000,
  heroBadge: 200,
  profileImageUrl: 2000,
  primaryColor: 30,
  googleClientId: 300,
  phone1: 50,
  phone2: 50,
  whatsappNumber: 50,
  facebookUrl: 500,
  youtubeUrl: 500,
  telegramUrl: 500,
  centerBranches: 1000,
  developerName: 150,
  developerHandle: 150,
  developerUrl: 500,
  footerBio: 2000,
  gradeFirstTitleAr: 200,
  gradeFirstTitleEn: 200,
  gradeFirstBadgeAr: 150,
  gradeFirstDescAr: 1000,
  gradeSecondTitleAr: 200,
  gradeSecondTitleEn: 200,
  gradeSecondBadgeAr: 150,
  gradeSecondDescAr: 1000,
  gradeThirdTitleAr: 200,
  gradeThirdTitleEn: 200,
  gradeThirdBadgeAr: 150,
  gradeThirdDescAr: 1000,
  feature1Title: 200,
  feature1Desc: 1000,
  feature2Title: 200,
  feature2Desc: 1000,
  feature3Title: 200,
  feature3Desc: 1000,
  feature4Title: 200,
  feature4Desc: 1000,
};

const ALLOWED_SITE_CONFIG_KEYS: (keyof SiteConfig)[] = [
  'teacherName', 'teacherTitle', 'tagline', 'heroDescription', 'heroBadge',
  'profileImageUrl', 'calligraphyFont', 'bodyFont', 'primaryColor', 'googleClientId',
  'phone1', 'phone2', 'whatsappNumber', 'facebookUrl', 'youtubeUrl', 'telegramUrl',
  'centerBranches', 'developerName', 'developerHandle', 'developerUrl', 'footerBio',
  'footerQuickLinks', 'grades', 'gradeFirstTitleAr', 'gradeFirstTitleEn', 'gradeFirstBadgeAr',
  'gradeFirstDescAr', 'gradeSecondTitleAr', 'gradeSecondTitleEn', 'gradeSecondBadgeAr',
  'gradeSecondDescAr', 'gradeThirdTitleAr', 'gradeThirdTitleEn', 'gradeThirdBadgeAr',
  'gradeThirdDescAr', 'feature1Title', 'feature1Desc', 'feature2Title', 'feature2Desc',
  'feature3Title', 'feature3Desc', 'feature4Title', 'feature4Desc', 'featureFlags',
];

export interface AdminCloudConfig {
  adminEmails?: string[];
  cloudName?: string;
  uploadPreset?: string;
  googleClientId?: string;
}

let inflightAdminConfigFetch: {
  uid: string;
  promise: Promise<AdminCloudConfig | null>;
} | null = null;

let adminConfigCache: {
  uid: string;
  ts: number;
  data: AdminCloudConfig | null;
} | null = null;

export function clearAdminConfigCache(): void {
  adminConfigCache = null;
  inflightAdminConfigFetch = null;
}

/**
 * Fast, session-cached query of protected adminConfig/settings without blocking student logins
 * with redundant reloads or permission-denied retry sleeps.
 */
export async function fetchAdminConfigIfAuthorized(
  timeoutMs = 3500
): Promise<AdminCloudConfig | null> {
  const user = auth.currentUser;
  if (!user || !user.email) return null;

  const hasGoogle = Boolean(user.providerData?.some((p) => p.providerId === 'google.com'));
  if (!user.emailVerified && !hasGoogle) {
    return null;
  }

  const currentEmail = user.email.toLowerCase().trim();
  const now = Date.now();

  if (
    adminConfigCache &&
    adminConfigCache.uid === user.uid &&
    now - adminConfigCache.ts < 60000
  ) {
    return adminConfigCache.data;
  }

  if (inflightAdminConfigFetch && inflightAdminConfigFetch.uid === user.uid) {
    return inflightAdminConfigFetch.promise;
  }

  const runFetch = async (): Promise<AdminCloudConfig | null> => {
    try {
      await withTimeout(user.getIdToken(), 1500, '');

      const readSettingsDoc = async () => {
        try {
          return await getDoc(doc(db, 'adminConfig', 'settings'));
        } catch (err: any) {
          const code = err?.code || '';
          // Only refresh token on unauthenticated; regular students get permission-denied legitimately and must return immediately
          if (code === 'unauthenticated') {
            await withTimeout(user.getIdToken(true), 2000, '');
            return await getDoc(doc(db, 'adminConfig', 'settings'));
          }
          throw err;
        }
      };

      const snap = await withTimeout(readSettingsDoc(), timeoutMs, null);
      if (snap && snap.exists()) {
        const data = snap.data() as AdminCloudConfig;
        const allowedList = Array.from(
          new Set(
            ['mizoo2y2@gmail.com', ...(data.adminEmails || [])]
              .map((e) => String(e).toLowerCase().trim())
              .filter(Boolean)
          )
        );
        const resolved = allowedList.includes(currentEmail)
          ? { ...data, adminEmails: allowedList }
          : null;
        adminConfigCache = { uid: user.uid, ts: Date.now(), data: resolved };
        return resolved;
      }
      const fallback =
        currentEmail === 'mizoo2y2@gmail.com'
          ? { adminEmails: ['mizoo2y2@gmail.com'] }
          : null;
      adminConfigCache = { uid: user.uid, ts: Date.now(), data: fallback };
      return fallback;
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'permission-denied') {
        const fallback =
          currentEmail === 'mizoo2y2@gmail.com'
            ? { adminEmails: ['mizoo2y2@gmail.com'] }
            : null;
        adminConfigCache = { uid: user.uid, ts: Date.now(), data: fallback };
        return fallback;
      }
      return currentEmail === 'mizoo2y2@gmail.com'
        ? { adminEmails: ['mizoo2y2@gmail.com'] }
        : null;
    }
  };

  const promise = runFetch().finally(() => {
    if (inflightAdminConfigFetch?.promise === promise) {
      inflightAdminConfigFetch = null;
    }
  });
  inflightAdminConfigFetch = { uid: user.uid, promise };
  return promise;
}

export async function savePublicSiteConfigToCloud(config: SiteConfig): Promise<void> {
  const path = 'publicConfig/site';
  try {
    const mergedSource: SiteConfig = {
      ...DEFAULT_SITE_CONFIG,
      ...config,
    };

    const cleanPayload: Record<string, any> = {};
    for (const key of ALLOWED_SITE_CONFIG_KEYS) {
      const rawVal = mergedSource[key];
      if (rawVal === undefined || rawVal === null) continue;

      if (key in SITE_CONFIG_STRING_LIMITS) {
        const limit = SITE_CONFIG_STRING_LIMITS[key]!;
        let strVal = String(rawVal).slice(0, limit);
        if (key === 'profileImageUrl') {
          if (strVal.startsWith('data:') && strVal.length > 1800) {
            strVal = DEFAULT_TEACHER_PORTRAIT;
          } else if (strVal.length > 2000) {
            strVal = DEFAULT_TEACHER_PORTRAIT;
          }
        }
        cleanPayload[key] = strVal;
        continue;
      }

      if (key === 'calligraphyFont') {
        const candidate = String(rawVal) as SiteConfig['calligraphyFont'];
        cleanPayload.calligraphyFont = ALLOWED_CALLIGRAPHY_FONTS.includes(candidate)
          ? candidate
          : DEFAULT_SITE_CONFIG.calligraphyFont;
        continue;
      }

      if (key === 'bodyFont') {
        const candidate = String(rawVal) as SiteConfig['bodyFont'];
        cleanPayload.bodyFont = ALLOWED_BODY_FONTS.includes(candidate)
          ? candidate
          : DEFAULT_SITE_CONFIG.bodyFont;
        continue;
      }

      if (key === 'grades') {
        const rawGrades = Array.isArray(rawVal) ? rawVal : [];
        const sanitizedGrades = rawGrades
          .map((g) => stripUndefinedDeep(g))
          .filter((g): g is NonNullable<typeof g> => isPlainObject(g) && typeof g.id === 'string' && g.id.trim().length > 0)
          .slice(0, 20);
        cleanPayload.grades = sanitizedGrades.length > 0 ? sanitizedGrades : DEFAULT_GRADES;
        continue;
      }

      if (key === 'footerQuickLinks') {
        const rawLinks = (Array.isArray(rawVal) ? rawVal : []) as unknown[];
        cleanPayload.footerQuickLinks = rawLinks
          .filter((l): l is Record<string, unknown> => isPlainObject(l))
          .map((l, idx) => ({
            id: String(l.id || `link-${idx + 1}`).slice(0, 80),
            title: String(l.title || '').trim().slice(0, 150),
            url: String(l.url || '#').trim().slice(0, 500),
          }))
          .filter((l) => l.title.length > 0)
          .slice(0, 20);
        continue;
      }

      if (key === 'featureFlags') {
        const rawFlags = (isPlainObject(rawVal) ? rawVal : {}) as Record<string, any>;
        const cleanFlags: Partial<PlatformFeatureFlags> = {};
        for (const fk of ALLOWED_FEATURE_FLAG_KEYS) {
          const fv = rawFlags[fk];
          if (typeof fv === 'boolean') {
            cleanFlags[fk] = fv;
          } else {
            cleanFlags[fk] = DEFAULT_FEATURE_FLAGS[fk];
          }
        }
        cleanPayload.featureFlags = cleanFlags;
        continue;
      }
    }

    cleanPayload.teacherName =
      String(cleanPayload.teacherName || '').trim().slice(0, 150) || DEFAULT_SITE_CONFIG.teacherName;
    cleanPayload.teacherTitle =
      String(cleanPayload.teacherTitle || '').trim().slice(0, 150) || DEFAULT_SITE_CONFIG.teacherTitle;
    if (typeof cleanPayload.profileImageUrl !== 'string') {
      cleanPayload.profileImageUrl = '';
    }
    if (!Array.isArray(cleanPayload.grades) || cleanPayload.grades.length === 0) {
      cleanPayload.grades = DEFAULT_GRADES;
    }

    // Pre-flight validation mirroring isValidSiteConfig in firestore.rules
    const invalidFields: string[] = [];
    for (const k of Object.keys(cleanPayload)) {
      if (!ALLOWED_SITE_CONFIG_KEYS.includes(k as keyof SiteConfig)) {
        invalidFields.push(`unknown:${k}`);
      }
    }
    if (!cleanPayload.teacherName || cleanPayload.teacherName.length > 150) {
      invalidFields.push('teacherName');
    }
    if (!cleanPayload.teacherTitle || cleanPayload.teacherTitle.length > 150) {
      invalidFields.push('teacherTitle');
    }
    if (cleanPayload.profileImageUrl.length > 2000) {
      invalidFields.push('profileImageUrl');
    }
    if (!ALLOWED_CALLIGRAPHY_FONTS.includes(cleanPayload.calligraphyFont)) {
      invalidFields.push('calligraphyFont');
    }
    if (!ALLOWED_BODY_FONTS.includes(cleanPayload.bodyFont)) {
      invalidFields.push('bodyFont');
    }
    if (!Array.isArray(cleanPayload.grades) || cleanPayload.grades.length === 0 || !isPlainObject(cleanPayload.grades[0])) {
      invalidFields.push('grades');
    }
    if (
      cleanPayload.footerQuickLinks !== undefined &&
      (!Array.isArray(cleanPayload.footerQuickLinks) || cleanPayload.footerQuickLinks.length > 20)
    ) {
      invalidFields.push('footerQuickLinks');
    }
    if (cleanPayload.featureFlags !== undefined) {
      if (!isPlainObject(cleanPayload.featureFlags)) {
        invalidFields.push('featureFlags');
      } else {
        for (const [fk, fv] of Object.entries(cleanPayload.featureFlags)) {
          if (!ALLOWED_FEATURE_FLAG_KEYS.includes(fk as keyof PlatformFeatureFlags) || typeof fv !== 'boolean') {
            invalidFields.push(`featureFlags.${fk}`);
          }
        }
      }
    }
    if (invalidFields.length > 0) {
      throw new Error(`SITE_CONFIG_PREFLIGHT_FAILED: ${invalidFields.join(', ')}`);
    }

    const resolvedFlags = (isPlainObject(cleanPayload.featureFlags)
      ? cleanPayload.featureFlags
      : { ...DEFAULT_FEATURE_FLAGS }) as Record<string, boolean>;

    const baseGrades = (cleanPayload.grades as Record<string, any>[]).map((g) => {
      const copy = { ...g };
      delete copy.platformFeatureFlags;
      return copy;
    });
    const cleanFinalPayload = stripUndefinedDeep({
      ...cleanPayload,
      grades: baseGrades,
    });

    try {
      await runWithAdminTokenRetry(async () => {
        await setDoc(doc(db, 'publicConfig', 'site'), {
          ...cleanFinalPayload,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (primaryErr) {
      const primaryDetails = extractFirestoreErrorDetails(primaryErr);
      if (!primaryDetails.isPermissionDenied) {
        throw primaryErr;
      }

      // Compatibility path when deployed ruleset on named DB restricts top-level SiteConfig keys
      const compatPayload: Record<string, any> = stripUndefinedDeep({
        ...cleanFinalPayload,
        grades: baseGrades.map((g, idx) =>
          idx === 0 ? { ...g, platformFeatureFlags: resolvedFlags } : g
        ),
      });
      delete compatPayload.featureFlags;

      await runWithAdminTokenRetry(async () => {
        await setDoc(doc(db, 'publicConfig', 'site'), {
          ...compatPayload,
          updatedAt: serverTimestamp(),
        });
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAdminConfigToCloud(
  adminEmails: string[],
  cloudinaryConfig: CloudinaryConfig,
  googleClientId?: string,
  options?: { preserveExistingAdmins?: boolean }
): Promise<void> {
  const path = 'adminConfig/settings';
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'adminConfig', 'settings');
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const existingData = snap.exists() ? (snap.data() as AdminCloudConfig) : null;

        const baseEmails =
          options?.preserveExistingAdmins && existingData?.adminEmails?.length
            ? existingData.adminEmails
            : adminEmails || [];

        const cleanEmails = Array.from(
          new Set(
            ['mizoo2y2@gmail.com', ...baseEmails]
              .map((e) => e.toLowerCase().trim())
              .filter(Boolean)
          )
        ).slice(0, 25);

        const payload: Record<string, any> = {
          adminEmails: cleanEmails,
          cloudName: (
            cloudinaryConfig.cloudName ||
            existingData?.cloudName ||
            'chemistry-egypt'
          ).slice(0, 150),
          uploadPreset: (
            cloudinaryConfig.uploadPreset ||
            existingData?.uploadPreset ||
            'chemistry_uploads'
          ).slice(0, 150),
          updatedAt: serverTimestamp(),
        };
        const resolvedGoogleClient = googleClientId || existingData?.googleClientId;
        if (resolvedGoogleClient) {
          payload.googleClientId = String(resolvedGoogleClient).slice(0, 300);
        }

        tx.set(ref, payload);
      });
    });
    clearAdminConfigCache();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAdminEmailsToCloud(
  adminEmails: string[],
  fallbackCloudinary: CloudinaryConfig
): Promise<string[]> {
  const path = 'adminConfig/settings';
  try {
    const cleanEmails = Array.from(
      new Set(
        ['mizoo2y2@gmail.com', ...(adminEmails || [])]
          .map((e) => e.toLowerCase().trim())
          .filter(Boolean)
      )
    ).slice(0, 25);

    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'adminConfig', 'settings');
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const existingData = snap.exists() ? (snap.data() as AdminCloudConfig) : null;

        const payload: Record<string, any> = {
          adminEmails: cleanEmails,
          cloudName: (
            existingData?.cloudName ||
            fallbackCloudinary.cloudName ||
            'chemistry-egypt'
          ).slice(0, 150),
          uploadPreset: (
            existingData?.uploadPreset ||
            fallbackCloudinary.uploadPreset ||
            'chemistry_uploads'
          ).slice(0, 150),
          updatedAt: serverTimestamp(),
        };
        if (existingData?.googleClientId) {
          payload.googleClientId = String(existingData.googleClientId).slice(0, 300);
        }

        tx.set(ref, payload);
      });
    });

    clearAdminConfigCache();
    return cleanEmails;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAllStudentsAsAdmin(): Promise<UserProfile[]> {
  const path = 'students';
  try {
    return await runWithAdminTokenRetry(async () => {
      const snap = await getDocs(collection(db, 'students'));
      return snap.docs.map((d) => d.data() as UserProfile);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function reconcileStudentsListWithLedgers(
  studentsList: UserProfile[]
): Promise<UserProfile[]> {
  if (!Array.isArray(studentsList) || studentsList.length === 0) return studentsList;
  return Promise.all(
    studentsList.map(async (student) => {
      if (!student?.id || student.role === 'teacher') return student;
      try {
        const ledger = await fetchStudentPointsLedger(student.id);
        return reconcileStudentWithLedger(student, ledger);
      } catch {
        return student;
      }
    })
  );
}

export async function saveLectureToCloud(lecture: Lecture): Promise<void> {
  const safeId = sanitizeDocId(lecture.id, 'lec');
  const path = `lectures/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'lectures', safeId);
      const cleanUnitId =
        typeof lecture.unitId === 'string' && lecture.unitId.trim()
          ? lecture.unitId.trim().slice(0, 128)
          : undefined;
      const cleanGrade = sanitizeGradeId(lecture.grade, 'third');
      const cleanPdfUrl =
        typeof lecture.pdfUrl === 'string' && lecture.pdfUrl.trim()
          ? lecture.pdfUrl.trim().slice(0, 2000)
          : undefined;
      const cleanPdfTitle =
        typeof lecture.pdfTitle === 'string' && lecture.pdfTitle.trim()
          ? lecture.pdfTitle.trim().slice(0, 300)
          : undefined;
      const cleanQuizId =
        typeof lecture.quizId === 'string' && lecture.quizId.trim()
          ? sanitizeDocId(lecture.quizId, 'quiz', 128)
          : undefined;
      const cleanSessionOrder =
        lecture.sessionOrder !== undefined &&
        lecture.sessionOrder !== null &&
        Number.isFinite(Number(lecture.sessionOrder))
          ? Math.round(Number(lecture.sessionOrder))
          : undefined;

      const clean = stripUndefinedDeep({
        id: safeId,
        title: String(lecture.title || 'محاضرة جديدة').trim().slice(0, 300) || 'محاضرة جديدة',
        grade: cleanGrade,
        gradeLabel:
          String(lecture.gradeLabel || cleanGrade).trim().slice(0, 150) || cleanGrade,
        unitId: cleanUnitId,
        chapter: String(lecture.chapter || '').trim().slice(0, 250),
        duration: String(lecture.duration || '45 دقيقة').trim().slice(0, 100) || '45 دقيقة',
        videoUrl: String(lecture.videoUrl || '').trim().slice(0, 2000),
        thumbnailUrl:
          String(lecture.thumbnailUrl || '/images/chemistry_lab_visual_1794141316456.jpg')
            .trim()
            .slice(0, 2000) || '/images/chemistry_lab_visual_1794141316456.jpg',
        pdfUrl: cleanPdfUrl,
        pdfTitle: cleanPdfTitle,
        description: String(lecture.description || '').trim().slice(0, 3000),
        isFreePreview: Boolean(lecture.isFreePreview),
        viewsCount: Math.max(0, Math.round(Number(lecture.viewsCount) || 0)),
        dateAdded:
          String(lecture.dateAdded || new Date().toISOString().split('T')[0]).slice(0, 50),
        sessionOrder: cleanSessionOrder,
        quizId: cleanQuizId,
        pointsCost: Math.max(0, Math.min(100000, Math.round(Number(lecture.pointsCost) || 0))),
      });

      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const rawCreatedAt = snap.exists() ? snap.data()?.createdAt : undefined;
      const existingCreatedAt = rawCreatedAt !== undefined && rawCreatedAt !== null && rawCreatedAt !== '' ? rawCreatedAt : undefined;
      await setDoc(ref, {
        ...clean,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLectureFromCloud(id: string): Promise<void> {
  const safeId = sanitizeDocId(id, 'lec');
  const path = `lectures/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'lectures', safeId));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAttachmentToCloud(file: AttachmentFile): Promise<void> {
  const safeId = sanitizeDocId(file.id, 'att');
  const path = `attachments/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'attachments', safeId);
      const cleanGrade = sanitizeGradeId(file.grade, 'third');
      const cleanFileType =
        file.fileType === 'doc' || file.fileType === 'image' ? file.fileType : 'pdf';
      const cleanPageCount =
        file.pageCount !== undefined &&
        file.pageCount !== null &&
        Number.isFinite(Number(file.pageCount))
          ? Math.max(0, Math.round(Number(file.pageCount)))
          : undefined;
      const clean = stripUndefinedDeep({
        id: safeId,
        title: String(file.title || 'ملف جديد').trim().slice(0, 300) || 'ملف جديد',
        grade: cleanGrade,
        gradeLabel: String(file.gradeLabel || cleanGrade).trim().slice(0, 150) || cleanGrade,
        chapter: String(file.chapter || '').trim().slice(0, 250),
        fileSize: String(file.fileSize || '1.0 MB').trim().slice(0, 50) || '1.0 MB',
        fileType: cleanFileType,
        downloadUrl: String(file.downloadUrl || '#').trim().slice(0, 2000) || '#',
        pageCount: cleanPageCount,
        dateAdded: String(file.dateAdded || new Date().toISOString().split('T')[0]).slice(0, 50),
        pointsCost: Math.max(0, Math.min(100000, Math.round(Number(file.pointsCost) || 0))),
      });

      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const rawCreatedAt = snap.exists() ? snap.data()?.createdAt : undefined;
      const existingCreatedAt = rawCreatedAt !== undefined && rawCreatedAt !== null && rawCreatedAt !== '' ? rawCreatedAt : undefined;
      await setDoc(ref, {
        ...clean,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAttachmentFromCloud(id: string): Promise<void> {
  const safeId = sanitizeDocId(id, 'att');
  const path = `attachments/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'attachments', safeId));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveQuizToCloud(quiz: Quiz): Promise<void> {
  const safeId = sanitizeDocId(quiz.id, 'quiz');
  const path = `quizzes/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'quizzes', safeId);
      const cleanInstructions = Array.isArray(quiz.examInstructions)
        ? quiz.examInstructions
            .map((s) => String(s ?? '').trim().slice(0, 500))
            .filter(Boolean)
            .slice(0, 25)
        : undefined;
      const cleanQuestions = Array.isArray(quiz.questions)
        ? quiz.questions
            .map((q) => stripUndefinedDeep(q))
            .filter((q) => isPlainObject(q))
            .slice(0, 200)
        : [];
      const cleanLectureId =
        typeof quiz.lectureId === 'string' && quiz.lectureId.trim()
          ? sanitizeDocId(quiz.lectureId, 'lec', 128)
          : undefined;

      const clean = stripUndefinedDeep({
        id: safeId,
        title: String(quiz.title || 'اختبار جديد').trim().slice(0, 300) || 'اختبار جديد',
        grade: sanitizeGradeId(quiz.grade, 'third'),
        chapter: String(quiz.chapter || '').trim().slice(0, 250),
        durationMinutes: Math.max(1, Math.min(600, Math.round(Number(quiz.durationMinutes) || 15))),
        warningMinutes:
          quiz.warningMinutes !== undefined && quiz.warningMinutes !== null
            ? Math.max(0, Math.min(120, Math.round(Number(quiz.warningMinutes) || 0)))
            : undefined,
        passingScore:
          quiz.passingScore !== undefined && quiz.passingScore !== null
            ? Math.max(0, Math.min(100, Math.round(Number(quiz.passingScore) || 60)))
            : undefined,
        requireAgreement:
          quiz.requireAgreement !== undefined && quiz.requireAgreement !== null
            ? Boolean(quiz.requireAgreement)
            : undefined,
        examInstructions: cleanInstructions,
        proctoringEnabled:
          quiz.proctoringEnabled !== undefined && quiz.proctoringEnabled !== null
            ? Boolean(quiz.proctoringEnabled)
            : undefined,
        maxViolations:
          quiz.maxViolations !== undefined && quiz.maxViolations !== null
            ? Math.max(1, Math.min(20, Math.round(Number(quiz.maxViolations) || 3)))
            : undefined,
        lectureId: cleanLectureId,
        questions: cleanQuestions,
      });

      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const rawCreatedAt = snap.exists() ? snap.data()?.createdAt : undefined;
      const existingCreatedAt = rawCreatedAt !== undefined && rawCreatedAt !== null && rawCreatedAt !== '' ? rawCreatedAt : undefined;
      await setDoc(ref, {
        ...clean,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteQuizFromCloud(id: string): Promise<void> {
  const safeId = sanitizeDocId(id, 'quiz');
  const path = `quizzes/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'quizzes', safeId));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveStudentToCloud(
  student: UserProfile,
  authUid?: string,
  allowPointsOverride = false,
  options?: { createOnlyIfMissing?: boolean }
): Promise<void> {
  const docId = sanitizeDocId(student.id, 'std');
  const path = `students/${docId}`;
  try {
    const executeWrite = async () => {
      const ref = doc(db, 'students', docId);
      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const existingData = snap.exists() ? (snap.data() as Record<string, any>) : null;
      const uid =
        (allowPointsOverride
          ? String(existingData?.uid || (student as { uid?: string }).uid || authUid || docId)
          : String(authUid || auth.currentUser?.uid || existingData?.uid || (student as { uid?: string }).uid || docId)
        )
          .trim()
          .slice(0, 128) || docId;
      const cleanGrade = sanitizeGradeId(student.grade, 'third');
      const cleanCancelledQuizIds = Array.isArray(student.cancelledQuizIds)
        ? student.cancelledQuizIds.map((x) => String(x)).filter(Boolean).slice(0, 200)
        : undefined;
      const cleanQuizScores = isPlainObject(student.quizScores)
        ? stripUndefinedDeep(student.quizScores)
        : {};
      const cleanQuizViolations = isPlainObject(student.quizViolations)
        ? stripUndefinedDeep(student.quizViolations)
        : undefined;

      const baseClean = stripUndefinedDeep({
        id: docId,
        uid,
        name: String(student.name || '').trim().slice(0, 200) || 'طالب منصة',
        email: String(student.email || '').trim().slice(0, 200),
        role: student.role === 'teacher' ? 'teacher' : 'student',
        grade: cleanGrade,
        phone: String(student.phone || '').trim().slice(0, 50),
        parentPhone: String(student.parentPhone || '').trim().slice(0, 50),
        governorate: String(student.governorate || 'القاهرة').trim().slice(0, 150),
        avatarUrl: String(student.avatarUrl || '').slice(0, 2000),
        score: Number.isFinite(Number(student.score)) ? Number(student.score) : 0,
        profileCompleted: Boolean(student.profileCompleted),
        watchedLectureIds: Array.isArray(student.watchedLectureIds)
          ? student.watchedLectureIds.map((x) => String(x)).filter(Boolean).slice(0, 500)
          : [],
        passedQuizIds: Array.isArray(student.passedQuizIds)
          ? student.passedQuizIds.map((x) => String(x)).filter(Boolean).slice(0, 500)
          : [],
        quizScores: cleanQuizScores,
        cancelledQuizIds: cleanCancelledQuizIds,
        quizViolations: cleanQuizViolations,
        joinedAt: String(
          student.joinedAt || existingData?.joinedAt || new Date().toISOString().split('T')[0]
        ).slice(0, 50),
      });

      const validApproval =
        student.approvalStatus === 'pending' ||
        student.approvalStatus === 'approved' ||
        student.approvalStatus === 'rejected'
          ? student.approvalStatus
          : existingData?.approvalStatus === 'pending' ||
              existingData?.approvalStatus === 'approved' ||
              existingData?.approvalStatus === 'rejected'
            ? existingData.approvalStatus
            : 'approved';

      const cleanBlockReason =
        typeof student.blockReason === 'string' && student.blockReason.trim()
          ? student.blockReason.trim().slice(0, 500)
          : undefined;

      if (allowPointsOverride) {
        // Full whitelisted write for Admin saves so legacy null/extra fields are scrubbed cleanly
        const resolvedUnlockedLectures = Array.isArray(student.unlockedLectureIds)
          ? student.unlockedLectureIds
          : Array.isArray(existingData?.unlockedLectureIds)
            ? existingData.unlockedLectureIds
            : [];
        const resolvedUnlockedAttachments = Array.isArray(student.unlockedAttachmentIds)
          ? student.unlockedAttachmentIds
          : Array.isArray(existingData?.unlockedAttachmentIds)
            ? existingData.unlockedAttachmentIds
            : [];
        const resolvedClaimedRewards = Array.isArray(student.claimedRewardIds)
          ? student.claimedRewardIds
          : Array.isArray(existingData?.claimedRewardIds)
            ? existingData.claimedRewardIds
            : [];
        const resolvedPointsHistory = Array.isArray(student.pointsHistory)
          ? student.pointsHistory
          : Array.isArray(existingData?.pointsHistory)
            ? existingData.pointsHistory
            : [];
        const resolvedRedeemedCodeIds = Array.isArray(student.redeemedCodeIds)
          ? student.redeemedCodeIds
          : Array.isArray(existingData?.redeemedCodeIds)
            ? existingData.redeemedCodeIds
            : undefined;

        const rawSpendType = existingData?.lastSpendTargetType;
        const validSpendType =
          rawSpendType === 'lecture' || rawSpendType === 'attachment' || rawSpendType === 'reward'
            ? rawSpendType
            : undefined;
        const validSpendTargetId =
          typeof existingData?.lastSpendTargetId === 'string' && existingData.lastSpendTargetId.trim()
            ? existingData.lastSpendTargetId.trim().slice(0, 128)
            : undefined;
        const validRedeemedCode =
          typeof existingData?.lastRedeemedCode === 'string' && existingData.lastRedeemedCode.trim()
            ? existingData.lastRedeemedCode.trim().slice(0, 128)
            : undefined;

        const adminPayload = stripUndefinedDeep({
          ...baseClean,
          points: Math.max(0, Math.min(10000000, Math.round(Number(student.points ?? existingData?.points) || 0))),
          unlockedLectureIds: resolvedUnlockedLectures
            .map((x: any) => String(x))
            .filter(Boolean)
            .slice(0, 500),
          unlockedAttachmentIds: resolvedUnlockedAttachments
            .map((x: any) => String(x))
            .filter(Boolean)
            .slice(0, 500),
          claimedRewardIds: resolvedClaimedRewards
            .map((x: any) => String(x))
            .filter(Boolean)
            .slice(0, 500),
          pointsHistory: resolvedPointsHistory
            .map((entry: any) => stripUndefinedDeep(entry))
            .filter((entry: any) => isPlainObject(entry))
            .slice(0, 50),
          lastRedeemedCode: validRedeemedCode,
          redeemedCodeIds: resolvedRedeemedCodeIds
            ? resolvedRedeemedCodeIds.map((x: any) => String(x)).filter(Boolean).slice(0, 500)
            : undefined,
          lastSpendTargetType: validSpendType,
          lastSpendTargetId: validSpendTargetId,
          isBlocked:
            student.isBlocked !== undefined
              ? Boolean(student.isBlocked)
              : Boolean(existingData?.isBlocked),
          blockReason: cleanBlockReason,
          approvalStatus: validApproval,
        });

        await setDoc(ref, {
          ...adminPayload,
          createdAt: existingData?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        syncStudentHonorBoardToCloud({ ...student, id: docId }, true).catch((err) =>
          console.warn('Admin honorBoard sync warning:', err)
        );
        return;
      }

      if (!snap.exists()) {
        const desiredApproval =
          student.role === 'teacher' || student.approvalStatus === 'approved'
            ? 'approved'
            : 'pending';
        try {
          await setDoc(ref, {
            ...baseClean,
            points: 0,
            unlockedLectureIds: [],
            unlockedAttachmentIds: [],
            claimedRewardIds: [],
            pointsHistory: [],
            approvalStatus: desiredApproval,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (createErr) {
          const createDetails = extractFirestoreErrorDetails(createErr);
          if (createDetails.isPermissionDenied && desiredApproval === 'approved') {
            await setDoc(ref, {
              ...baseClean,
              points: 0,
              unlockedLectureIds: [],
              unlockedAttachmentIds: [],
              claimedRewardIds: [],
              pointsHistory: [],
              approvalStatus: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            throw createErr;
          }
        }
        if (baseClean.profileCompleted && baseClean.role !== 'teacher') {
          syncStudentHonorBoardToCloud({ ...student, id: docId }, false).catch((err) =>
            console.warn('Student honorBoard create sync warning:', err)
          );
        }
      } else if (existingData) {
        if (existingData.isBlocked === true || existingData.approvalStatus === 'rejected') {
          return;
        }
        if (existingData.role === 'teacher') {
          return;
        }

        const missingCreatedAt =
          existingData.createdAt === undefined ||
          existingData.createdAt === null ||
          existingData.createdAt === '';
        const hasUnknownKey = Object.keys(existingData).some((k) => !STUDENT_SCHEMA_KEY_SET.has(k));

        if (options?.createOnlyIfMissing) {
          const invalidName =
            typeof existingData.name !== 'string' ||
            !existingData.name.trim() ||
            existingData.name.length > 200;
          const invalidPhone =
            typeof existingData.phone !== 'string' || existingData.phone.length > 50;
          const invalidProfileCompleted = typeof existingData.profileCompleted !== 'boolean';
          const invalidGrade =
            existingData.grade !== undefined &&
            existingData.grade !== null &&
            existingData.grade !== '' &&
            (typeof existingData.grade !== 'string' ||
              existingData.grade.length > 64 ||
              !/^[a-zA-Z0-9_-]+$/.test(existingData.grade));

          const needsRepair =
            missingCreatedAt ||
            hasUnknownKey ||
            existingData.id !== docId ||
            existingData.uid !== uid ||
            existingData.role !== 'student' ||
            invalidName ||
            invalidPhone ||
            invalidProfileCompleted ||
            invalidGrade;
          if (!needsRepair) {
            return;
          }
          const minimalRepair: Record<string, any> = {
            id: docId,
            uid,
            role: 'student',
            updatedAt: serverTimestamp(),
          };
          if (missingCreatedAt) {
            minimalRepair.createdAt = serverTimestamp();
          }
          if (invalidName) {
            minimalRepair.name = baseClean.name;
          }
          if (invalidPhone) {
            minimalRepair.phone = baseClean.phone;
          }
          if (invalidProfileCompleted) {
            minimalRepair.profileCompleted = baseClean.profileCompleted;
          }
          if (invalidGrade) {
            minimalRepair.grade = cleanGrade;
          }
          if (hasUnknownKey) {
            const scrubbed: Record<string, any> = {};
            for (const [k, v] of Object.entries(existingData)) {
              if (STUDENT_SCHEMA_KEY_SET.has(k)) {
                scrubbed[k] = v;
              }
            }
            Object.assign(scrubbed, minimalRepair);
            await setDoc(ref, scrubbed);
          } else {
            await updateDoc(ref, minimalRepair);
          }
          return;
        }

        if (hasUnknownKey) {
          const scrubbed: Record<string, any> = {};
          for (const [k, v] of Object.entries(existingData)) {
            if (STUDENT_SCHEMA_KEY_SET.has(k)) {
              scrubbed[k] = v;
            }
          }
          Object.assign(scrubbed, baseClean, {
            createdAt: existingData.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(ref, scrubbed);
        } else {
          const updatePayload: Record<string, any> = {
            ...baseClean,
            updatedAt: serverTimestamp(),
          };
          if (missingCreatedAt) {
            updatePayload.createdAt = serverTimestamp();
          }
          await updateDoc(ref, updatePayload);
        }
        if (baseClean.profileCompleted && baseClean.role !== 'teacher') {
          syncStudentHonorBoardToCloud({ ...student, id: docId }, false).catch((err) =>
            console.warn('Student honorBoard update sync warning:', err)
          );
        }
      }
    };

    if (allowPointsOverride) {
      await runWithAdminTokenRetry(executeWrite);
    } else {
      await executeWrite();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStudentFromCloud(studentId: string): Promise<void> {
  const safeId = sanitizeDocId(studentId, 'std');
  const path = `students/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'students', safeId));
      await deleteDoc(doc(db, 'honorBoard', safeId)).catch(() => {});
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

let inflightStudentFetch: {
  uid: string;
  ts: number;
  promise: Promise<UserProfile | null>;
} | null = null;

export async function getStudentFromCloud(
  studentId: string,
  timeoutMs = 2500
): Promise<UserProfile | null> {
  const now = Date.now();
  if (
    inflightStudentFetch &&
    inflightStudentFetch.uid === studentId &&
    now - inflightStudentFetch.ts < 3000
  ) {
    return inflightStudentFetch.promise;
  }

  const runFetch = async (): Promise<UserProfile | null> => {
    try {
      const snap = await withTimeout(
        getDoc(doc(db, 'students', studentId)),
        timeoutMs,
        null
      );
      if (snap && snap.exists()) {
        return snap.data() as UserProfile;
      }
      return null;
    } catch {
      return null;
    }
  };

  const promise = runFetch();
  inflightStudentFetch = { uid: studentId, ts: now, promise };
  return promise;
}

// ==========================================
// REDEEM CODES & STUDENT POINTS SYSTEM
// ==========================================

export function normalizeRedeemCodeInput(raw: string): string {
  const asciiDigits = String(raw || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  return asciiDigits
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_\-]/g, '')
    .slice(0, 64);
}

export async function saveRedeemCodeToCloud(item: RedeemCode): Promise<void> {
  const cleanCode = normalizeRedeemCodeInput(item.code || item.id);
  const path = `voucherCodes/${cleanCode}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'voucherCodes', cleanCode);
      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const existingData = snap.exists() ? (snap.data() as Record<string, any>) : null;
      const resolvedMaxUses = Math.max(1, Math.min(100000, Math.round(Number(item.maxUses) || 1)));
      const rawUsed = snap.exists() ? Number(item.usedCount ?? existingData?.usedCount ?? 0) : 0;
      const resolvedUsed = Math.max(0, Math.min(resolvedMaxUses, Math.round(rawUsed || 0)));

      const clean = stripUndefinedDeep({
        id: cleanCode,
        code: cleanCode,
        points: Math.max(1, Math.min(100000, Math.round(Number(item.points) || 10))),
        maxUses: resolvedMaxUses,
        usedCount: resolvedUsed,
        active: Boolean(item.active),
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim().slice(0, 150)
            : undefined,
        createdBy:
          typeof item.createdBy === 'string' && item.createdBy.trim()
            ? item.createdBy.trim().slice(0, 150)
            : String(existingData?.createdBy || auth.currentUser?.email || 'admin').slice(0, 150),
        createdAtDate: String(
          item.createdAtDate || existingData?.createdAtDate || new Date().toISOString().split('T')[0]
        ).slice(0, 50),
      });

      const existingCreatedAt =
        existingData?.createdAt !== undefined && existingData?.createdAt !== null && existingData?.createdAt !== ''
          ? existingData.createdAt
          : undefined;
      await setDoc(ref, {
        ...clean,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRedeemCodesBatchToCloud(items: RedeemCode[]): Promise<void> {
  if (items.length === 0) return;
  try {
    await runWithAdminTokenRetry(async () => {
      const normalized = items
        .map((item) => ({ item, cleanCode: normalizeRedeemCodeInput(item.code || item.id) }))
        .filter((x) => Boolean(x.cleanCode));
      if (normalized.length === 0) return;

      const existingSnaps = await Promise.all(
        normalized.map(({ cleanCode }) => {
          const ref = doc(db, 'voucherCodes', cleanCode);
          return getDocFromServer(ref).catch(() => getDoc(ref));
        })
      );

      const batch = writeBatch(db);
      normalized.forEach(({ item, cleanCode }, idx) => {
        const ref = doc(db, 'voucherCodes', cleanCode);
        const existingSnap = existingSnaps[idx];
        const existingData = existingSnap?.exists()
          ? (existingSnap.data() as Record<string, any>)
          : null;
        const maxUses = Math.max(1, Math.min(100000, Math.round(Number(item.maxUses) || 1)));
        const usedCount = existingData
          ? Math.max(0, Math.min(maxUses, Math.round(Number(existingData.usedCount) || 0)))
          : 0;
        const existingCreatedAt =
          existingData?.createdAt !== undefined && existingData?.createdAt !== null && existingData?.createdAt !== ''
            ? existingData.createdAt
            : undefined;

        const clean = stripUndefinedDeep({
          id: cleanCode,
          code: cleanCode,
          points: Math.max(1, Math.min(100000, Math.round(Number(item.points) || 10))),
          maxUses,
          usedCount,
          active: Boolean(item.active),
          label:
            typeof item.label === 'string' && item.label.trim()
              ? item.label.trim().slice(0, 150)
              : undefined,
          createdBy: String(existingData?.createdBy || auth.currentUser?.email || 'admin').slice(0, 150),
          createdAtDate: String(
            item.createdAtDate || existingData?.createdAtDate || new Date().toISOString().split('T')[0]
          ).slice(0, 50),
        });
        batch.set(ref, {
          ...clean,
          createdAt: existingCreatedAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'voucherCodes/batch');
  }
}

export async function toggleRedeemCodeActiveInCloud(
  codeId: string,
  active: boolean
): Promise<void> {
  const cleanCode = normalizeRedeemCodeInput(codeId);
  const path = `voucherCodes/${cleanCode}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'voucherCodes', cleanCode);
      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      if (snap.exists()) {
        const d = snap.data() as Record<string, any>;
        const maxUses = Math.max(1, Math.min(100000, Math.round(Number(d.maxUses) || 1)));
        const usedCount = Math.max(0, Math.min(maxUses, Math.round(Number(d.usedCount) || 0)));
        const clean = stripUndefinedDeep({
          id: cleanCode,
          code: cleanCode,
          points: Math.max(1, Math.min(100000, Math.round(Number(d.points) || 10))),
          maxUses,
          usedCount,
          active: Boolean(active),
          label:
            typeof d.label === 'string' && d.label.trim()
              ? d.label.trim().slice(0, 150)
              : undefined,
          createdBy:
            typeof d.createdBy === 'string' && d.createdBy.trim()
              ? d.createdBy.trim().slice(0, 150)
              : String(auth.currentUser?.email || 'admin').slice(0, 150),
          createdAtDate: String(d.createdAtDate || new Date().toISOString().split('T')[0]).slice(0, 50),
        });
        const existingCreatedAt =
          d.createdAt !== undefined && d.createdAt !== null && d.createdAt !== '' ? d.createdAt : undefined;
        await setDoc(ref, {
          ...clean,
          createdAt: existingCreatedAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          active: Boolean(active),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRedeemCodeFromCloud(codeId: string): Promise<void> {
  const cleanCode = normalizeRedeemCodeInput(codeId);
  const path = `voucherCodes/${cleanCode}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'voucherCodes', cleanCode));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePointRewardToCloud(reward: PointReward): Promise<void> {
  const safeId = sanitizeDocId(reward.id, 'rew');
  const path = `rewards/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'rewards', safeId);
      const validCategories = ['perk', 'badge', 'discount', 'material'];
      const cleanCategory = validCategories.includes(reward.category) ? reward.category : 'perk';
      const clean = stripUndefinedDeep({
        id: safeId,
        title: String(reward.title || 'مكافأة جديدة').trim().slice(0, 300) || 'مكافأة جديدة',
        description: String(reward.description || '').trim().slice(0, 1500),
        pointsCost: Math.max(1, Math.min(100000, Math.round(Number(reward.pointsCost) || 50))),
        category: cleanCategory,
        grade: sanitizeGradeId(reward.grade, 'all'),
        active: Boolean(reward.active),
        dateAdded: String(reward.dateAdded || new Date().toISOString().split('T')[0]).slice(0, 50),
      });

      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const rawCreatedAt = snap.exists() ? snap.data()?.createdAt : undefined;
      const existingCreatedAt = rawCreatedAt !== undefined && rawCreatedAt !== null && rawCreatedAt !== '' ? rawCreatedAt : undefined;
      await setDoc(ref, {
        ...clean,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePointRewardFromCloud(rewardId: string): Promise<void> {
  const safeId = sanitizeDocId(rewardId, 'rew');
  const path = `rewards/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'rewards', safeId));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const STUDENT_SCHEMA_KEY_SET = new Set([
  'id', 'uid', 'name', 'email', 'role', 'grade', 'phone', 'parentPhone',
  'governorate', 'avatarUrl', 'score', 'profileCompleted', 'watchedLectureIds',
  'passedQuizIds', 'quizScores', 'joinedAt', 'points', 'unlockedLectureIds',
  'unlockedAttachmentIds', 'claimedRewardIds', 'pointsHistory',
  'lastRedeemedCode', 'redeemedCodeIds', 'lastSpendTargetType', 'lastSpendTargetId',
  'isBlocked', 'blockReason', 'approvalStatus', 'cancelledQuizIds', 'quizViolations',
  'createdAt', 'updatedAt',
]);

export interface VoucherCreditDoc {
  uid: string;
  code: string;
  label?: string;
  points: number;
  date: string;
}

export interface StudentSpendReceiptDoc {
  uid: string;
  targetType: 'lecture' | 'attachment' | 'reward';
  targetId: string;
  title: string;
  pointsCost: number;
  date: string;
}

export interface StudentPointsLedger {
  credits: VoucherCreditDoc[];
  unlockedLectures: StudentSpendReceiptDoc[];
  unlockedAttachments: StudentSpendReceiptDoc[];
  claimedRewards: StudentSpendReceiptDoc[];
}

export const EMPTY_STUDENT_POINTS_LEDGER: StudentPointsLedger = {
  credits: [],
  unlockedLectures: [],
  unlockedAttachments: [],
  claimedRewards: [],
};

export interface VoucherClaimSummary {
  uid: string;
  studentName: string;
  code: string;
  points: number;
  usedCountApplied: boolean;
  walletCredited: boolean;
  claimedAtDate?: string;
}

export async function fetchVoucherClaimsSummaryForAdmin(
  codeIds: string[]
): Promise<Record<string, VoucherClaimSummary[]>> {
  const uniqueIds = Array.from(
    new Set(codeIds.map((id) => normalizeRedeemCodeInput(id) || String(id).trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return {};

  const entries = await Promise.all(
    uniqueIds.map(async (codeId) => {
      try {
        const claimsRef = collection(db, 'voucherCodes', codeId, 'claims');
        const snap = await getDocsFromServer(claimsRef).catch(() => getDocs(claimsRef));
        const list: VoucherClaimSummary[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, any>;
          let claimedAtDate: string | undefined;
          if (data.claimedAt && typeof data.claimedAt.toDate === 'function') {
            try {
              claimedAtDate = data.claimedAt.toDate().toISOString().split('T')[0];
            } catch {}
          }
          return {
            uid: String(data.uid || d.id),
            studentName: String(data.studentName || 'طالب'),
            code: String(data.code || codeId),
            points: Number(data.points) || 0,
            usedCountApplied: Boolean(data.usedCountApplied),
            walletCredited: Boolean(data.walletCredited),
            claimedAtDate,
          };
        });
        return [codeId, list] as const;
      } catch {
        return [codeId, [] as VoucherClaimSummary[]] as const;
      }
    })
  );

  return Object.fromEntries(entries);
}

export async function fetchStudentPointsLedger(uid: string): Promise<StudentPointsLedger> {
  if (!uid) return EMPTY_STUDENT_POINTS_LEDGER;
  const readCol = async <T,>(subcol: string): Promise<T[]> => {
    try {
      const colRef = collection(db, 'students', uid, subcol);
      const snap = await getDocsFromServer(colRef).catch(() => getDocs(colRef));
      return snap.docs.map((d) => d.data() as T);
    } catch {
      return [];
    }
  };
  const [credits, unlockedLectures, unlockedAttachments, claimedRewards] = await Promise.all([
    readCol<VoucherCreditDoc>('voucherCredits'),
    readCol<StudentSpendReceiptDoc>('unlockedLectures'),
    readCol<StudentSpendReceiptDoc>('unlockedAttachments'),
    readCol<StudentSpendReceiptDoc>('claimedRewards'),
  ]);
  return { credits, unlockedLectures, unlockedAttachments, claimedRewards };
}

export function reconcileStudentWithLedger(
  student: UserProfile,
  ledger?: StudentPointsLedger | null
): UserProfile {
  if (!ledger) return student;

  const basePoints = Math.max(0, Number(student.points) || 0);
  const redeemedSet = new Set(
    Array.isArray(student.redeemedCodeIds) ? student.redeemedCodeIds.map((x) => String(x)) : []
  );
  const unlockedLectureSet = new Set(
    Array.isArray(student.unlockedLectureIds) ? student.unlockedLectureIds.map((x) => String(x)) : []
  );
  const unlockedAttachmentSet = new Set(
    Array.isArray(student.unlockedAttachmentIds)
      ? student.unlockedAttachmentIds.map((x) => String(x))
      : []
  );
  const claimedRewardSet = new Set(
    Array.isArray(student.claimedRewardIds) ? student.claimedRewardIds.map((x) => String(x)) : []
  );

  const history: PointsHistoryEntry[] = Array.isArray(student.pointsHistory)
    ? student.pointsHistory.map((h) => ({ ...h }))
    : [];

  let extraEarned = 0;
  let extraSpent = 0;
  const syntheticEntries: PointsHistoryEntry[] = [];

  for (const credit of ledger.credits) {
    const code = String(credit.code || '').trim();
    const pts = Math.max(0, Number(credit.points) || 0);
    if (!code || pts <= 0) continue;
    if (!redeemedSet.has(code)) {
      extraEarned += pts;
      redeemedSet.add(code);
    }
    if (!history.some((h) => h.type === 'redeem' && h.code === code)) {
      syntheticEntries.push({
        id: `pt-vc-${code}`,
        type: 'redeem',
        title: credit.label ? `شحن كود (${credit.label})` : `شحن كود: ${code}`,
        delta: pts,
        code,
        date: credit.date || new Date().toISOString().split('T')[0],
      });
    }
  }

  for (const rec of ledger.unlockedLectures) {
    const targetId = String(rec.targetId || '').trim();
    const cost = Math.max(0, Number(rec.pointsCost) || 0);
    if (!targetId || cost <= 0) continue;
    if (!unlockedLectureSet.has(targetId)) {
      extraSpent += cost;
      unlockedLectureSet.add(targetId);
    }
    const syntheticId = `pt-ul-${targetId}`;
    const expectedTitle = `فتح محاضرة: ${rec.title}`;
    if (!history.some((h) => h.id === syntheticId || (h.type === 'unlock_lecture' && h.title === expectedTitle))) {
      syntheticEntries.push({
        id: syntheticId,
        type: 'unlock_lecture',
        title: expectedTitle,
        delta: -cost,
        date: rec.date || new Date().toISOString().split('T')[0],
      });
    }
  }

  for (const rec of ledger.unlockedAttachments) {
    const targetId = String(rec.targetId || '').trim();
    const cost = Math.max(0, Number(rec.pointsCost) || 0);
    if (!targetId || cost <= 0) continue;
    if (!unlockedAttachmentSet.has(targetId)) {
      extraSpent += cost;
      unlockedAttachmentSet.add(targetId);
    }
    const syntheticId = `pt-ua-${targetId}`;
    const expectedTitle = `فتح مذكرة: ${rec.title}`;
    if (!history.some((h) => h.id === syntheticId || (h.type === 'unlock_file' && h.title === expectedTitle))) {
      syntheticEntries.push({
        id: syntheticId,
        type: 'unlock_file',
        title: expectedTitle,
        delta: -cost,
        date: rec.date || new Date().toISOString().split('T')[0],
      });
    }
  }

  for (const rec of ledger.claimedRewards) {
    const targetId = String(rec.targetId || '').trim();
    const cost = Math.max(0, Number(rec.pointsCost) || 0);
    if (!targetId || cost <= 0) continue;
    if (!claimedRewardSet.has(targetId)) {
      extraSpent += cost;
      claimedRewardSet.add(targetId);
    }
    const syntheticId = `pt-cr-${targetId}`;
    const expectedTitle = `استبدال مكافأة: ${rec.title}`;
    if (!history.some((h) => h.id === syntheticId || (h.type === 'claim_reward' && h.title === expectedTitle))) {
      syntheticEntries.push({
        id: syntheticId,
        type: 'claim_reward',
        title: expectedTitle,
        delta: -cost,
        date: rec.date || new Date().toISOString().split('T')[0],
      });
    }
  }

  const mergedHistory = [...syntheticEntries, ...history].slice(0, 50);

  return {
    ...student,
    points: Math.max(0, basePoints + extraEarned - extraSpent),
    redeemedCodeIds: Array.from(redeemedSet).slice(0, 500),
    unlockedLectureIds: Array.from(unlockedLectureSet).slice(0, 500),
    unlockedAttachmentIds: Array.from(unlockedAttachmentSet).slice(0, 500),
    claimedRewardIds: Array.from(claimedRewardSet).slice(0, 500),
    pointsHistory: mergedHistory,
  };
}

async function ensureStudentCloudDocExists(student: UserProfile): Promise<string> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('يرجى تسجيل الدخول أولاً لتفعيل الأكواد واستخدام محفظة النقاط بأمان.');
  }
  const uid = fbUser.uid;
  const studentRef = doc(db, 'students', uid);
  let snap;
  try {
    snap = await getDocFromServer(studentRef);
  } catch {
    snap = await getDoc(studentRef);
  }
  const isTeacherPreview = student.role === 'teacher';

  if (!snap.exists()) {
    await saveStudentToCloud(
      {
        ...student,
        id: uid,
        email: fbUser.email || student.email || '',
        avatarUrl: fbUser.photoURL || student.avatarUrl || '',
        role: 'student',
        approvalStatus: 'approved',
      },
      uid,
      isTeacherPreview
    );
  } else if (isTeacherPreview) {
    const existingData = snap.data() as Record<string, any>;
    const hasNullField = Object.values(existingData).some((v) => v === null);
    const hasUnknownKey = Object.keys(existingData).some((k) => !STUDENT_SCHEMA_KEY_SET.has(k));
    if (
      hasNullField ||
      hasUnknownKey ||
      !existingData.createdAt ||
      existingData.approvalStatus !== 'approved' ||
      existingData.role !== 'student'
    ) {
      await saveStudentToCloud(
        {
          ...student,
          ...(existingData as Partial<UserProfile>),
          id: uid,
          email: fbUser.email || existingData.email || student.email || '',
          avatarUrl: fbUser.photoURL || existingData.avatarUrl || student.avatarUrl || '',
          role: 'student',
          approvalStatus: 'approved',
        },
        uid,
        true
      );
    }
  } else {
    const existingData = snap.data() as Record<string, any>;
    const hasUnknownKey = Object.keys(existingData).some((k) => !STUDENT_SCHEMA_KEY_SET.has(k));
    const repair1A: Record<string, any> = {};
    if (existingData.uid !== uid) {
      repair1A.uid = uid;
    }
    if (
      typeof existingData.name !== 'string' ||
      !existingData.name.trim() ||
      existingData.name.length > 200
    ) {
      repair1A.name =
        String(student.name || fbUser.displayName || 'طالب منصة')
          .trim()
          .slice(0, 200) || 'طالب منصة';
    }
    if (
      existingData.email !== undefined &&
      existingData.email !== null &&
      (typeof existingData.email !== 'string' || existingData.email.length > 200)
    ) {
      repair1A.email = String(fbUser.email || student.email || '').slice(0, 200);
    }
    if (typeof existingData.phone !== 'string' || existingData.phone.length > 50) {
      repair1A.phone = String(student.phone || '').slice(0, 50);
    }
    if (
      existingData.parentPhone !== undefined &&
      existingData.parentPhone !== null &&
      (typeof existingData.parentPhone !== 'string' || existingData.parentPhone.length > 50)
    ) {
      repair1A.parentPhone = String(student.parentPhone || '').slice(0, 50);
    }
    if (
      existingData.governorate !== undefined &&
      existingData.governorate !== null &&
      (typeof existingData.governorate !== 'string' || existingData.governorate.length > 150)
    ) {
      repair1A.governorate = String(student.governorate || '').slice(0, 150);
    }
    if (
      existingData.avatarUrl !== undefined &&
      existingData.avatarUrl !== null &&
      (typeof existingData.avatarUrl !== 'string' || existingData.avatarUrl.length > 2000)
    ) {
      repair1A.avatarUrl = String(fbUser.photoURL || student.avatarUrl || '').slice(0, 2000);
    }
    if (typeof existingData.profileCompleted !== 'boolean') {
      repair1A.profileCompleted = Boolean(student.profileCompleted);
    }
    if (
      existingData.joinedAt !== undefined &&
      existingData.joinedAt !== null &&
      (typeof existingData.joinedAt !== 'string' || existingData.joinedAt.length > 50)
    ) {
      repair1A.joinedAt = new Date().toISOString().split('T')[0];
    }
    if (
      existingData.grade !== undefined &&
      existingData.grade !== null &&
      existingData.grade !== '' &&
      (typeof existingData.grade !== 'string' ||
        existingData.grade.length > 64 ||
        !/^[a-zA-Z0-9_\-]+$/.test(existingData.grade))
    ) {
      repair1A.grade = sanitizeGradeId(String(existingData.grade || student.grade || 'third'));
    }
    if (
      existingData.createdAt === undefined ||
      existingData.createdAt === null ||
      existingData.createdAt === ''
    ) {
      repair1A.createdAt = serverTimestamp();
    }

    if (hasUnknownKey) {
      const scrubbedDoc: Record<string, any> = {};
      for (const [k, v] of Object.entries(existingData)) {
        if (STUDENT_SCHEMA_KEY_SET.has(k)) {
          scrubbedDoc[k] = v;
        }
      }
      Object.assign(scrubbedDoc, repair1A);
      scrubbedDoc.id = uid;
      scrubbedDoc.uid = uid;
      if (!scrubbedDoc.createdAt) {
        scrubbedDoc.createdAt = serverTimestamp();
      }
      scrubbedDoc.updatedAt = serverTimestamp();
      await setDoc(studentRef, scrubbedDoc).catch((repairErr) => {
        console.warn('Student pre-redeem schema scrub skipped:', repairErr?.message || repairErr);
      });
    } else if (Object.keys(repair1A).length > 0) {
      repair1A.updatedAt = serverTimestamp();
      await updateDoc(studentRef, repair1A).catch((repairErr) => {
        console.warn('Student pre-redeem repair skipped:', repairErr?.message || repairErr);
      });
    }
  }
  return uid;
}

export async function redeemCodeForStudent(
  rawCode: string,
  student: UserProfile
): Promise<{
  pointsAdded: number;
  newBalance: number;
  code: string;
  updatedStudent: UserProfile;
}> {
  const cleanCode = normalizeRedeemCodeInput(rawCode);
  if (!cleanCode || cleanCode.length < 3) {
    throw new Error('من فضلك أدخل كود شحن صحيح (مثال: CHEM-2026).');
  }

  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('يرجى تسجيل الدخول أولاً لتفعيل الأكواد واستخدام محفظة النقاط بأمان.');
  }

  const stepState: {
    step:
      | 'preRead'
      | 'step1_claim'
      | 'step2_incrementCode'
      | 'step3_creditWallet';
  } = { step: 'preRead' };
  const diagMeta: {
    approvalStatus?: string;
    role?: string;
    codeActive?: boolean;
  } = {};

  const isMissingOrEmpty = (v: unknown): boolean => v === undefined || v === null || v === '';

  const getServerOrCacheDoc = async (ref: ReturnType<typeof doc>) => {
    try {
      return await getDocFromServer(ref);
    } catch {
      return await getDoc(ref);
    }
  };

  const executeRedemption = async (): Promise<{
    pointsAdded: number;
    newBalance: number;
    code: string;
    updatedStudent: UserProfile;
  }> => {
    const uid = fbUser.uid;
    const voucherRef = doc(db, 'voucherCodes', cleanCode);
    const claimRef = doc(db, 'voucherCodes', cleanCode, 'claims', uid);
    const creditRef = doc(db, 'students', uid, 'voucherCredits', cleanCode);
    const studentRef = doc(db, 'students', uid);

    stepState.step = 'preRead';
    let [voucherSnap, claimSnap, creditSnap, studentSnap, existingLedger] = await Promise.all([
      getServerOrCacheDoc(voucherRef),
      getServerOrCacheDoc(claimRef),
      getServerOrCacheDoc(creditRef),
      getServerOrCacheDoc(studentRef),
      fetchStudentPointsLedger(uid),
    ]);

    if (!studentSnap.exists()) {
      await ensureStudentCloudDocExists(student);
      studentSnap = await getServerOrCacheDoc(studentRef);
    }

    if (!voucherSnap.exists()) {
      throw new Error('كود الشحن غير صحيح أو غير موجود، تأكد من كتابة الأحرف بشكل سليم.');
    }

    const voucherData = voucherSnap.data() as RedeemCode & { createdAt?: unknown };
    diagMeta.codeActive = Boolean(voucherData.active);
    if (!voucherData.active) {
      throw new Error('هذا الكود متوقف حالياً من قبل الإدارة.');
    }

    const rawUsedCount = Number(voucherData.usedCount);
    const currentUsedCount = Number.isFinite(rawUsedCount) && rawUsedCount >= 0 ? rawUsedCount : 0;
    const rawMaxUses = Number(voucherData.maxUses);
    const maxUses = Number.isFinite(rawMaxUses) && rawMaxUses >= 1 ? rawMaxUses : 1;

    if (!studentSnap.exists()) {
      throw new Error('تعذر العثور على ملف الطالب السحابي.');
    }

    const rawStudentData = studentSnap.data() as UserProfile & {
      uid?: string;
      createdAt?: unknown;
    };
    const reconciledBefore = reconcileStudentWithLedger(
      { ...rawStudentData, id: uid },
      existingLedger
    );

    diagMeta.approvalStatus = rawStudentData.approvalStatus || 'none';
    diagMeta.role = rawStudentData.role;

    if (rawStudentData.isBlocked) {
      throw new Error('هذا الحساب محظور من الإدارة ولا يمكنه شحن الأكواد.');
    }
    if (rawStudentData.approvalStatus === 'rejected') {
      throw new Error('تم رفض تفعيل هذا الحساب من الإدارة، يرجى التواصل مع الدعم.');
    }

    const rawCodePoints = Number(voucherData.points);
    if (!Number.isFinite(rawCodePoints) || rawCodePoints <= 0) {
      throw new Error('قيمة النقاط المسجلة لهذا الكود غير صالحة، يرجى مراجعة الإدارة.');
    }
    const rewardPoints = rawCodePoints;

    const existingRedeemedIdsPre = Array.isArray(reconciledBefore.redeemedCodeIds)
      ? reconciledBefore.redeemedCodeIds.map((x) => String(x))
      : [];

    if (creditSnap.exists() || existingRedeemedIdsPre.includes(cleanCode)) {
      if (
        claimSnap.exists() &&
        claimSnap.data()?.usedCountApplied === true &&
        claimSnap.data()?.walletCredited === false
      ) {
        await updateDoc(claimRef, { walletCredited: true }).catch(() => {});
      }
      throw new Error('لقد قمت بشحن هذا الكود من قبل في حسابك.');
    }

    let claimExists = claimSnap.exists();
    let claimUsedCountApplied = false;
    if (claimExists) {
      const cData = claimSnap.data() as Record<string, any>;
      if (cData.walletCredited === true) {
        throw new Error('لقد قمت بشحن هذا الكود من قبل في حسابك.');
      }
      claimUsedCountApplied = cData.usedCountApplied === true;
    } else if (currentUsedCount >= maxUses) {
      throw new Error('عذراً، تم استهلاك الحد الأقصى لاستخدامات هذا الكود بالكامل.');
    }

    const safeStudentName =
      String(rawStudentData.name || student.name || 'طالب').trim().slice(0, 200) || 'طالب';

    // Step 1: Create unique per-student voucher claim receipt
    if (!claimExists) {
      stepState.step = 'step1_claim';
      await setDoc(claimRef, {
        uid,
        studentName: safeStudentName,
        code: cleanCode,
        points: rewardPoints,
        usedCountApplied: false,
        walletCredited: false,
        claimedAt: serverTimestamp(),
      });
      claimExists = true;
      claimUsedCountApplied = false;
    }

    // Step 2: Atomically increment voucherCodes.usedCount and mark claim.usedCountApplied = true
    if (!claimUsedCountApplied) {
      stepState.step = 'step2_incrementCode';
      await runTransaction(db, async (tx) => {
        const [txVoucherSnap, txClaimSnap] = await Promise.all([
          tx.get(voucherRef),
          tx.get(claimRef),
        ]);
        if (!txVoucherSnap.exists()) {
          throw new Error('كود الشحن غير صحيح أو غير موجود، تأكد من كتابة الأحرف بشكل سليم.');
        }
        const txVoucherData = txVoucherSnap.data() as RedeemCode & { createdAt?: unknown };
        if (!txVoucherData.active) {
          throw new Error('هذا الكود متوقف حالياً من قبل الإدارة.');
        }
        if (!txClaimSnap.exists()) {
          throw new Error('تعذر التحقق من إيصال تفعيل الكود، حاول مرة أخرى.');
        }
        const txClaimData = txClaimSnap.data() as Record<string, any>;
        if (txClaimData.walletCredited === true) {
          throw new Error('لقد قمت بشحن هذا الكود من قبل في حسابك.');
        }
        if (txClaimData.usedCountApplied === true) {
          return;
        }
        const txRawUsed = Number(txVoucherData.usedCount);
        const txCurUsed = Number.isFinite(txRawUsed) && txRawUsed >= 0 ? txRawUsed : 0;
        const txRawMax = Number(txVoucherData.maxUses);
        const txMaxUses = Number.isFinite(txRawMax) && txRawMax >= 1 ? txRawMax : 1;
        if (txCurUsed >= txMaxUses) {
          throw new Error('عذراً، تم استهلاك الحد الأقصى لاستخدامات هذا الكود بالكامل.');
        }

        const voucherUpdate: Record<string, any> = {
          usedCount: txCurUsed + 1,
          updatedAt: serverTimestamp(),
        };
        if (isMissingOrEmpty(txVoucherData.createdAt)) {
          voucherUpdate.createdAt = serverTimestamp();
        }
        tx.update(voucherRef, voucherUpdate);
        tx.update(claimRef, { usedCountApplied: true });
      });
    }

    // Step 3: Atomically write verified voucher credit receipt and lock claim in a single batch commit
    const todayDate = new Date().toISOString().split('T')[0];
    const cleanLabel =
      typeof voucherData.label === 'string' && voucherData.label.trim()
        ? voucherData.label.trim().slice(0, 150)
        : undefined;

    stepState.step = 'step3_creditWallet';
    const creditPayload: VoucherCreditDoc = {
      uid,
      code: cleanCode,
      ...(cleanLabel ? { label: cleanLabel } : {}),
      points: rewardPoints,
      date: todayDate,
    };
    const creditBatch = writeBatch(db);
    creditBatch.set(creditRef, {
      ...creditPayload,
      creditedAt: serverTimestamp(),
    });
    creditBatch.update(claimRef, { walletCredited: true });
    await creditBatch.commit();

    const nextLedger: StudentPointsLedger = {
      ...existingLedger,
      credits: [...existingLedger.credits.filter((c) => c.code !== cleanCode), creditPayload],
    };
    const nextStudentState = reconcileStudentWithLedger(
      { ...rawStudentData, id: uid },
      nextLedger
    );

    return {
      pointsAdded: rewardPoints,
      newBalance: nextStudentState.points || 0,
      code: cleanCode,
      updatedStudent: nextStudentState,
    };
  };

  try {
    return await executeRedemption();
  } catch (err: any) {
    const details = extractFirestoreErrorDetails(err);
    if (details.isUnauthenticated) {
      try {
        await fbUser.getIdToken(true);
        return await executeRedemption();
      } catch (retryErr: any) {
        err = retryErr;
      }
    }

    const finalDetails = extractFirestoreErrorDetails(err);
    if (finalDetails.isPermissionDenied || finalDetails.isUnauthenticated) {
      const currentStep = stepState.step;
      const failingPath =
        currentStep === 'step3_creditWallet'
          ? `students/${fbUser.uid}/voucherCredits/${cleanCode}`
          : currentStep === 'step2_incrementCode'
            ? `voucherCodes/${cleanCode}`
            : `voucherCodes/${cleanCode}/claims/${fbUser.uid}`;
      const diagContext = `[${currentStep} | ${diagMeta.role || student.role} | ${diagMeta.approvalStatus || 'unknown'}]`;
      try {
        const enrichedErr = new Error(
          `${finalDetails.rawMessage || 'Missing or insufficient permissions.'} ${diagContext}`
        );
        handleFirestoreError(enrichedErr, OperationType.WRITE, failingPath);
      } catch {}

      throw new Error(
        `تعذر تفعيل الكود بسبب صلاحيات الحساب السحابية. تأكد من عدم حظر الحساب أو أعد تسجيل الدخول ثم حاول مرة أخرى. [${currentStep}]`
      );
    }
    throw err;
  }
}

export async function unlockLectureWithPoints(
  lecture: Lecture,
  student: UserProfile
): Promise<UserProfile> {
  const rawCost = Number(lecture.pointsCost);
  const cost = Number.isFinite(rawCost) && rawCost > 0 ? rawCost : 0;
  if (cost <= 0) {
    throw new Error('هذه المحاضرة لا تتطلب نقاط لفتحها.');
  }

  const uid = await ensureStudentCloudDocExists(student);
  const studentRef = doc(db, 'students', uid);
  const spendRef = doc(db, 'students', uid, 'unlockedLectures', lecture.id);

  const [studentSnap, existingLedger] = await Promise.all([
    getDocFromServer(studentRef).catch(() => getDoc(studentRef)),
    fetchStudentPointsLedger(uid),
  ]);
  if (!studentSnap.exists()) {
    throw new Error('تعذر الوصول لبيانات المحفظة السحابية.');
  }

  const rawStudent = studentSnap.data() as UserProfile & { createdAt?: unknown };
  const liveStudent = reconcileStudentWithLedger({ ...rawStudent, id: uid }, existingLedger);

  if ((liveStudent.unlockedLectureIds || []).includes(lecture.id)) {
    return liveStudent;
  }

  const currentPoints = Number(liveStudent.points) || 0;
  if (currentPoints < cost) {
    throw new Error(
      `رصيدك الحالي (${currentPoints} نقطة) غير كافٍ — مطلوب ${cost} نقطة لفتح هذه المحاضرة.`
    );
  }

  const todayDate = new Date().toISOString().split('T')[0];
  const spendPayload: StudentSpendReceiptDoc = {
    uid,
    targetType: 'lecture',
    targetId: lecture.id,
    title: String(lecture.title || 'محاضرة').trim().slice(0, 300) || 'محاضرة',
    pointsCost: cost,
    date: todayDate,
  };

  await setDoc(spendRef, {
    ...spendPayload,
    spentAt: serverTimestamp(),
  });

  const nextLedger: StudentPointsLedger = {
    ...existingLedger,
    unlockedLectures: [
      ...existingLedger.unlockedLectures.filter((x) => x.targetId !== lecture.id),
      spendPayload,
    ],
  };
  return reconcileStudentWithLedger({ ...rawStudent, id: uid }, nextLedger);
}

export async function unlockAttachmentWithPoints(
  file: AttachmentFile,
  student: UserProfile
): Promise<UserProfile> {
  const rawCost = Number(file.pointsCost);
  const cost = Number.isFinite(rawCost) && rawCost > 0 ? rawCost : 0;
  if (cost <= 0) {
    throw new Error('هذه المذكرة مجانية ولا تتطلب نقاط.');
  }

  const uid = await ensureStudentCloudDocExists(student);
  const studentRef = doc(db, 'students', uid);
  const spendRef = doc(db, 'students', uid, 'unlockedAttachments', file.id);

  const [studentSnap, existingLedger] = await Promise.all([
    getDocFromServer(studentRef).catch(() => getDoc(studentRef)),
    fetchStudentPointsLedger(uid),
  ]);
  if (!studentSnap.exists()) {
    throw new Error('تعذر الوصول لبيانات المحفظة السحابية.');
  }

  const rawStudent = studentSnap.data() as UserProfile & { createdAt?: unknown };
  const liveStudent = reconcileStudentWithLedger({ ...rawStudent, id: uid }, existingLedger);

  if ((liveStudent.unlockedAttachmentIds || []).includes(file.id)) {
    return liveStudent;
  }

  const currentPoints = Number(liveStudent.points) || 0;
  if (currentPoints < cost) {
    throw new Error(
      `رصيدك الحالي (${currentPoints} نقطة) غير كافٍ — مطلوب ${cost} نقطة لفتح المذكرة.`
    );
  }

  const todayDate = new Date().toISOString().split('T')[0];
  const spendPayload: StudentSpendReceiptDoc = {
    uid,
    targetType: 'attachment',
    targetId: file.id,
    title: String(file.title || 'مذكرة').trim().slice(0, 300) || 'مذكرة',
    pointsCost: cost,
    date: todayDate,
  };

  await setDoc(spendRef, {
    ...spendPayload,
    spentAt: serverTimestamp(),
  });

  const nextLedger: StudentPointsLedger = {
    ...existingLedger,
    unlockedAttachments: [
      ...existingLedger.unlockedAttachments.filter((x) => x.targetId !== file.id),
      spendPayload,
    ],
  };
  return reconcileStudentWithLedger({ ...rawStudent, id: uid }, nextLedger);
}

export async function claimRewardWithPoints(
  reward: PointReward,
  student: UserProfile
): Promise<UserProfile> {
  const rawCost = Number(reward.pointsCost);
  const cost = Number.isFinite(rawCost) && rawCost > 0 ? rawCost : 1;
  const uid = await ensureStudentCloudDocExists(student);
  const studentRef = doc(db, 'students', uid);
  const spendRef = doc(db, 'students', uid, 'claimedRewards', reward.id);

  const [studentSnap, existingLedger] = await Promise.all([
    getDocFromServer(studentRef).catch(() => getDoc(studentRef)),
    fetchStudentPointsLedger(uid),
  ]);
  if (!studentSnap.exists()) {
    throw new Error('تعذر الوصول لبيانات المحفظة السحابية.');
  }

  const rawStudent = studentSnap.data() as UserProfile & { createdAt?: unknown };
  const liveStudent = reconcileStudentWithLedger({ ...rawStudent, id: uid }, existingLedger);

  if ((liveStudent.claimedRewardIds || []).includes(reward.id)) {
    throw new Error('لقد قمت باستبدال هذه المكافأة بالفعل.');
  }

  const currentPoints = Number(liveStudent.points) || 0;
  if (currentPoints < cost) {
    throw new Error(
      `رصيدك الحالي (${currentPoints} نقطة) غير كافٍ — مطلوب ${cost} نقطة للحصول على هذه المكافأة.`
    );
  }

  const todayDate = new Date().toISOString().split('T')[0];
  const spendPayload: StudentSpendReceiptDoc = {
    uid,
    targetType: 'reward',
    targetId: reward.id,
    title: String(reward.title || 'مكافأة').trim().slice(0, 300) || 'مكافأة',
    pointsCost: cost,
    date: todayDate,
  };

  await setDoc(spendRef, {
    ...spendPayload,
    spentAt: serverTimestamp(),
  });

  const nextLedger: StudentPointsLedger = {
    ...existingLedger,
    claimedRewards: [
      ...existingLedger.claimedRewards.filter((x) => x.targetId !== reward.id),
      spendPayload,
    ],
  };
  return reconcileStudentWithLedger({ ...rawStudent, id: uid }, nextLedger);
}

interface ResetBatchOp {
  path: string;
  applyToBatch: (batch: ReturnType<typeof writeBatch>) => void;
  executeSingle: () => Promise<void>;
}

async function commitResetOpsWithFallback(ops: ResetBatchOp[]): Promise<void> {
  if (ops.length === 0) return;
  const CHUNK_SIZE = 350;
  let successCount = 0;
  let firstFatalError: { error: any; path: string } | null = null;

  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      for (const op of chunk) {
        op.applyToBatch(batch);
      }
      await batch.commit();
      successCount += chunk.length;
    } catch (batchErr: any) {
      console.warn('Batch reset chunk failed, falling back to per-doc execution:', batchErr?.message || batchErr);
      for (const op of chunk) {
        try {
          await op.executeSingle();
          successCount += 1;
        } catch (singleErr: any) {
          console.error(`Reset failed for ${op.path}:`, singleErr?.message || singleErr);
          if (!firstFatalError) {
            firstFatalError = { error: singleErr, path: op.path };
          }
        }
      }
    }
  }

  if (firstFatalError && successCount === 0) {
    handleFirestoreError(firstFatalError.error, OperationType.WRITE, firstFatalError.path);
  }
}

export async function resetAllStudentsPointsAndPermissionsInCloud(): Promise<{
  studentsResetCount: number;
  codesResetCount: number;
  updatedStudents: UserProfile[];
  updatedCodes: RedeemCode[];
}> {
  let activeErrorPath = 'students';
  try {
    return await runWithAdminTokenRetry(async () => {
      const getServerOrCachedDocs = async (colRef: ReturnType<typeof collection>) => {
        try {
          return await getDocsFromServer(colRef);
        } catch {
          return await getDocs(colRef);
        }
      };

      const [studentsSnap, vouchersSnap] = await Promise.all([
        getServerOrCachedDocs(collection(db, 'students')),
        getServerOrCachedDocs(collection(db, 'voucherCodes')),
      ]);

      const ops: ResetBatchOp[] = [];
      const updatedStudents: UserProfile[] = [];
      const updatedCodes: RedeemCode[] = [];
      const validIdRegex = /^[a-zA-Z0-9_\-]+$/;

      // Collect all subcollection docs across students and voucherCodes in parallel
      const studentSubSnaps = await Promise.all(
        studentsSnap.docs.map(async (sDoc) => {
          const [vc, ul, ua, cr] = await Promise.all([
            getServerOrCachedDocs(collection(db, 'students', sDoc.id, 'voucherCredits')).catch(() => null),
            getServerOrCachedDocs(collection(db, 'students', sDoc.id, 'unlockedLectures')).catch(() => null),
            getServerOrCachedDocs(collection(db, 'students', sDoc.id, 'unlockedAttachments')).catch(() => null),
            getServerOrCachedDocs(collection(db, 'students', sDoc.id, 'claimedRewards')).catch(() => null),
          ]);
          return { studentId: sDoc.id, subSnaps: [vc, ul, ua, cr] };
        })
      );

      for (const entry of studentSubSnaps) {
        if (!validIdRegex.test(entry.studentId) || entry.studentId.length > 128) continue;
        for (const subSnap of entry.subSnaps) {
          if (!subSnap) continue;
          for (const d of subSnap.docs) {
            if (!validIdRegex.test(d.id) || d.id.length > 128) continue;
            const docPath = d.ref.path;
            ops.push({
              path: docPath,
              applyToBatch: (b) => b.delete(d.ref),
              executeSingle: () => deleteDoc(d.ref),
            });
          }
        }
      }

      const voucherClaimsSnaps = await Promise.all(
        vouchersSnap.docs.map(async (vDoc) => ({
          codeId: vDoc.id,
          snap: await getServerOrCachedDocs(collection(db, 'voucherCodes', vDoc.id, 'claims')).catch(
            () => null
          ),
        }))
      );

      for (const entry of voucherClaimsSnaps) {
        if (!entry.snap || !validIdRegex.test(entry.codeId) || entry.codeId.length > 128) continue;
        for (const d of entry.snap.docs) {
          if (!validIdRegex.test(d.id) || d.id.length > 128) continue;
          const docPath = d.ref.path;
          ops.push({
            path: docPath,
            applyToBatch: (b) => b.delete(d.ref),
            executeSingle: () => deleteDoc(d.ref),
          });
        }
      }

      for (const sDoc of studentsSnap.docs) {
        const d = sDoc.data() as Record<string, any>;
        const cleanDoc = stripUndefinedDeep({
          id: sDoc.id,
          uid: String(d.uid || sDoc.id).trim().slice(0, 128) || sDoc.id,
          name: String(d.name || 'طالب منصة').trim().slice(0, 200) || 'طالب منصة',
          email:
            typeof d.email === 'string' && d.email.trim()
              ? d.email.trim().slice(0, 200)
              : undefined,
          role: d.role === 'teacher' ? 'teacher' : 'student',
          grade: sanitizeGradeId(d.grade, 'third'),
          phone: String(d.phone || '').trim().slice(0, 50),
          parentPhone:
            typeof d.parentPhone === 'string' && d.parentPhone.trim()
              ? d.parentPhone.trim().slice(0, 50)
              : undefined,
          governorate:
            typeof d.governorate === 'string' && d.governorate.trim()
              ? d.governorate.trim().slice(0, 150)
              : undefined,
          avatarUrl:
            typeof d.avatarUrl === 'string' && d.avatarUrl.trim()
              ? d.avatarUrl.trim().slice(0, 2000)
              : undefined,
          score: Number.isFinite(Number(d.score)) ? Number(d.score) : 0,
          profileCompleted: Boolean(d.profileCompleted),
          watchedLectureIds: Array.isArray(d.watchedLectureIds)
            ? d.watchedLectureIds.map((x: unknown) => String(x)).filter(Boolean).slice(0, 500)
            : [],
          passedQuizIds: Array.isArray(d.passedQuizIds)
            ? d.passedQuizIds.map((x: unknown) => String(x)).filter(Boolean).slice(0, 500)
            : [],
          quizScores: isPlainObject(d.quizScores) ? stripUndefinedDeep(d.quizScores) : {},
          cancelledQuizIds: Array.isArray(d.cancelledQuizIds)
            ? d.cancelledQuizIds.map((x: unknown) => String(x)).filter(Boolean).slice(0, 200)
            : undefined,
          quizViolations: isPlainObject(d.quizViolations)
            ? stripUndefinedDeep(d.quizViolations)
            : undefined,
          joinedAt: String(d.joinedAt || new Date().toISOString().split('T')[0]).slice(0, 50),
          points: 0,
          unlockedLectureIds: [],
          unlockedAttachmentIds: [],
          claimedRewardIds: [],
          redeemedCodeIds: [],
          pointsHistory: [],
          isBlocked: false,
          approvalStatus: 'approved',
        });

        updatedStudents.push(cleanDoc as UserProfile);

        if (!validIdRegex.test(sDoc.id) || sDoc.id.length > 128) {
          continue;
        }

        const missingCreatedAt =
          d.createdAt === undefined || d.createdAt === null || d.createdAt === '';
        const hasUnknownKey = Object.keys(d).some((k) => !STUDENT_SCHEMA_KEY_SET.has(k));
        const missingRequired =
          typeof d.id !== 'string' ||
          d.id !== sDoc.id ||
          typeof d.uid !== 'string' ||
          !d.uid.trim() ||
          typeof d.name !== 'string' ||
          !d.name.trim() ||
          (d.role !== 'student' && d.role !== 'teacher') ||
          typeof d.phone !== 'string' ||
          typeof d.profileCompleted !== 'boolean' ||
          (d.grade !== undefined &&
            d.grade !== null &&
            d.grade !== '' &&
            (typeof d.grade !== 'string' || !validIdRegex.test(d.grade) || d.grade.length > 64));

        const invalidOptional =
          (d.score !== undefined && d.score !== null && typeof d.score !== 'number') ||
          (d.email !== undefined && d.email !== null && (typeof d.email !== 'string' || d.email.length > 200)) ||
          (d.parentPhone !== undefined && d.parentPhone !== null && (typeof d.parentPhone !== 'string' || d.parentPhone.length > 50)) ||
          (d.governorate !== undefined && d.governorate !== null && (typeof d.governorate !== 'string' || d.governorate.length > 150)) ||
          (d.avatarUrl !== undefined && d.avatarUrl !== null && (typeof d.avatarUrl !== 'string' || d.avatarUrl.length > 2000)) ||
          (d.joinedAt !== undefined && d.joinedAt !== null && (typeof d.joinedAt !== 'string' || d.joinedAt.length > 50)) ||
          (d.watchedLectureIds !== undefined &&
            d.watchedLectureIds !== null &&
            (!Array.isArray(d.watchedLectureIds) ||
              d.watchedLectureIds.length > 500 ||
              (d.watchedLectureIds.length > 0 && typeof d.watchedLectureIds[0] !== 'string'))) ||
          (d.passedQuizIds !== undefined &&
            d.passedQuizIds !== null &&
            (!Array.isArray(d.passedQuizIds) ||
              d.passedQuizIds.length > 500 ||
              (d.passedQuizIds.length > 0 && typeof d.passedQuizIds[0] !== 'string'))) ||
          (d.quizScores !== undefined && d.quizScores !== null && !isPlainObject(d.quizScores)) ||
          (d.cancelledQuizIds !== undefined &&
            d.cancelledQuizIds !== null &&
            (!Array.isArray(d.cancelledQuizIds) ||
              d.cancelledQuizIds.length > 200 ||
              (d.cancelledQuizIds.length > 0 && typeof d.cancelledQuizIds[0] !== 'string'))) ||
          (d.quizViolations !== undefined && d.quizViolations !== null && !isPlainObject(d.quizViolations)) ||
          (typeof d.phone === 'string' && d.phone.length > 50) ||
          (typeof d.name === 'string' && d.name.length > 200);

        const docPath = `students/${sDoc.id}`;
        if (hasUnknownKey || missingRequired || invalidOptional) {
          const payload = {
            ...cleanDoc,
            createdAt: missingCreatedAt ? serverTimestamp() : d.createdAt,
            updatedAt: serverTimestamp(),
          };
          ops.push({
            path: docPath,
            applyToBatch: (b) => b.set(sDoc.ref, payload),
            executeSingle: () => setDoc(sDoc.ref, payload),
          });
        } else {
          const updatePayload: Record<string, any> = {
            points: 0,
            unlockedLectureIds: [],
            unlockedAttachmentIds: [],
            claimedRewardIds: [],
            redeemedCodeIds: [],
            pointsHistory: [],
            isBlocked: false,
            approvalStatus: 'approved',
            updatedAt: serverTimestamp(),
          };
          if (missingCreatedAt) {
            updatePayload.createdAt = serverTimestamp();
          }
          if ('lastRedeemedCode' in d) {
            updatePayload.lastRedeemedCode = deleteField();
          }
          if ('lastSpendTargetType' in d) {
            updatePayload.lastSpendTargetType = deleteField();
          }
          if ('lastSpendTargetId' in d) {
            updatePayload.lastSpendTargetId = deleteField();
          }
          if ('blockReason' in d) {
            updatePayload.blockReason = deleteField();
          }
          ops.push({
            path: docPath,
            applyToBatch: (b) => b.update(sDoc.ref, updatePayload),
            executeSingle: () => updateDoc(sDoc.ref, updatePayload),
          });
        }
      }

      const voucherSchemaKeys = new Set([
        'id',
        'code',
        'points',
        'maxUses',
        'usedCount',
        'active',
        'label',
        'createdBy',
        'createdAtDate',
        'createdAt',
        'updatedAt',
      ]);

      for (const vDoc of vouchersSnap.docs) {
        const d = vDoc.data() as Record<string, any>;
        const cleanVoucher = stripUndefinedDeep({
          id: vDoc.id,
          code: vDoc.id,
          points: Math.max(1, Math.min(100000, Math.round(Number(d.points) || 10))),
          maxUses: Math.max(1, Math.min(100000, Math.round(Number(d.maxUses) || 1))),
          usedCount: 0,
          active: Boolean(d.active),
          label:
            typeof d.label === 'string' && d.label.trim()
              ? d.label.trim().slice(0, 150)
              : undefined,
          createdBy:
            typeof d.createdBy === 'string' && d.createdBy.trim()
              ? d.createdBy.trim().slice(0, 150)
              : String(auth.currentUser?.email || 'admin').slice(0, 150),
          createdAtDate: String(
            d.createdAtDate || new Date().toISOString().split('T')[0]
          ).slice(0, 50),
        });
        updatedCodes.push(cleanVoucher as RedeemCode);

        if (!validIdRegex.test(vDoc.id) || vDoc.id.length > 64) {
          continue;
        }

        const missingCreatedAt =
          d.createdAt === undefined || d.createdAt === null || d.createdAt === '';
        const hasUnknownKey = Object.keys(d).some((k) => !voucherSchemaKeys.has(k));
        const needsRepair =
          hasUnknownKey ||
          d.id !== vDoc.id ||
          d.code !== vDoc.id ||
          typeof d.points !== 'number' ||
          d.points <= 0 ||
          typeof d.maxUses !== 'number' ||
          d.maxUses <= 0 ||
          typeof d.active !== 'boolean' ||
          typeof d.createdAtDate !== 'string';

        const docPath = `voucherCodes/${vDoc.id}`;
        if (needsRepair) {
          const payload = {
            ...cleanVoucher,
            createdAt: missingCreatedAt ? serverTimestamp() : d.createdAt,
            updatedAt: serverTimestamp(),
          };
          ops.push({
            path: docPath,
            applyToBatch: (b) => b.set(vDoc.ref, payload),
            executeSingle: () => setDoc(vDoc.ref, payload),
          });
        } else {
          const updatePayload: Record<string, any> = {
            usedCount: 0,
            updatedAt: serverTimestamp(),
          };
          if (missingCreatedAt) {
            updatePayload.createdAt = serverTimestamp();
          }
          ops.push({
            path: docPath,
            applyToBatch: (b) => b.update(vDoc.ref, updatePayload),
            executeSingle: () => updateDoc(vDoc.ref, updatePayload),
          });
        }
      }

      activeErrorPath = 'students/batch-reset';
      await commitResetOpsWithFallback(ops);

      return {
        studentsResetCount: updatedStudents.length,
        codesResetCount: updatedCodes.length,
        updatedStudents,
        updatedCodes,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, activeErrorPath);
  }
}

// ==========================================
// ADMIN ANNOUNCEMENTS & NOTIFICATIONS CRUD
// ==========================================

export async function saveNotificationToCloud(notif: PlatformNotification): Promise<void> {
  const safeId = sanitizeDocId(notif.id, 'notif');
  const path = `notifications/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'notifications', safeId);
      const validCategories = ['announcement', 'exam', 'lecture', 'urgent', 'congrats'];
      const validTabs = ['lectures', 'quizzes', 'files', 'points', 'study-hub'];

      const cleanGrade = sanitizeGradeId(notif.grade, 'all');
      const cleanCtaLabel =
        typeof notif.ctaLabel === 'string' && notif.ctaLabel.trim()
          ? notif.ctaLabel.trim().slice(0, 80)
          : undefined;
      const cleanCtaTab =
        notif.ctaTab && validTabs.includes(notif.ctaTab) ? notif.ctaTab : undefined;

      const clean = stripUndefinedDeep({
        id: safeId,
        title: String(notif.title || 'إعلان جديد').trim().slice(0, 200) || 'إعلان جديد',
        message: String(notif.message || 'تنويه هام للطلاب').trim().slice(0, 3000) || 'تنويه هام للطلاب',
        category: validCategories.includes(notif.category) ? notif.category : 'announcement',
        grade: cleanGrade,
        pinned: Boolean(notif.pinned),
        active: Boolean(notif.active),
        authorName:
          String(notif.authorName || 'أ/ محمد مصطفى').trim().slice(0, 150) || 'أ/ محمد مصطفى',
        dateAdded: String(notif.dateAdded || new Date().toISOString().split('T')[0]).slice(0, 50),
        ctaLabel: cleanCtaLabel,
        ctaTab: cleanCtaTab,
      });

      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const rawCreatedAt = snap.exists() ? snap.data()?.createdAt : undefined;
      const existingCreatedAt = rawCreatedAt !== undefined && rawCreatedAt !== null && rawCreatedAt !== '' ? rawCreatedAt : undefined;
      await setDoc(ref, {
        ...clean,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteNotificationFromCloud(id: string): Promise<void> {
  const safeId = sanitizeDocId(id, 'notif');
  const path = `notifications/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'notifications', safeId));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// REAL-TIME EXAM SECURITY & ANTI-CHEAT ALERTS
// ==========================================

export async function createExamSecurityAlertToCloud(
  alert: ExamSecurityAlert
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = sanitizeDocId(alert.id, 'alert');
  try {
    const clean = stripUndefinedDeep({
      id: safeId,
      studentUid: fbUser.uid,
      studentName: String(alert.studentName || 'طالب').trim().slice(0, 200) || 'طالب',
      studentPhone:
        typeof alert.studentPhone === 'string' && alert.studentPhone.trim()
          ? alert.studentPhone.trim().slice(0, 50)
          : undefined,
      studentEmail:
        typeof alert.studentEmail === 'string' && alert.studentEmail.trim()
          ? alert.studentEmail.trim().slice(0, 200)
          : undefined,
      grade: alert.grade ? sanitizeGradeId(alert.grade, 'third') : undefined,
      quizId: sanitizeDocId(alert.quizId, 'quiz'),
      quizTitle: String(alert.quizTitle || 'اختبار').trim().slice(0, 300) || 'اختبار',
      violationCount: Math.max(1, Math.min(100, Math.round(Number(alert.violationCount) || 1))),
      maxViolations: Math.max(1, Math.min(20, Math.round(Number(alert.maxViolations) || 3))),
      reasons: (Array.isArray(alert.reasons) && alert.reasons.length > 0
        ? alert.reasons
        : ['مخالفة لائحة اللجنة']
      )
        .map((r) => String(r ?? '').trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 30),
      actionTaken: alert.actionTaken === 'cancelled' ? 'cancelled' : 'warning',
      resolved: false,
      createdAtDate: String(
        alert.createdAtDate || new Date().toISOString().split('T')[0]
      ).slice(0, 50),
    });
    await setDoc(doc(db, 'examAlerts', safeId), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Exam security alert write failed:', error);
  }
}

export async function updateExamSecurityAlertInCloud(
  alert: ExamSecurityAlert
): Promise<void> {
  const safeId = sanitizeDocId(alert.id, 'alert');
  const path = `examAlerts/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      const ref = doc(db, 'examAlerts', safeId);
      const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
      const d = snap.exists() ? (snap.data() as Record<string, any>) : null;
      const source = { ...(d || {}), ...alert };
      const resolvedReasons = (
        Array.isArray(source.reasons) && source.reasons.length > 0
          ? source.reasons
          : ['مخالفة لائحة اللجنة']
      )
        .map((r: any) => String(r ?? '').trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 30);

      const clean = stripUndefinedDeep({
        id: safeId,
        studentUid: String(source.studentUid || d?.studentUid || 'unknown').slice(0, 128),
        studentName: String(source.studentName || 'طالب').trim().slice(0, 200) || 'طالب',
        studentPhone:
          typeof source.studentPhone === 'string' && source.studentPhone.trim()
            ? source.studentPhone.trim().slice(0, 50)
            : undefined,
        studentEmail:
          typeof source.studentEmail === 'string' && source.studentEmail.trim()
            ? source.studentEmail.trim().slice(0, 200)
            : undefined,
        grade: source.grade ? sanitizeGradeId(source.grade, 'third') : undefined,
        quizId: sanitizeDocId(source.quizId, 'quiz'),
        quizTitle: String(source.quizTitle || 'اختبار').trim().slice(0, 300) || 'اختبار',
        violationCount: Math.max(1, Math.min(100, Math.round(Number(source.violationCount) || 1))),
        maxViolations: Math.max(1, Math.min(20, Math.round(Number(source.maxViolations) || 3))),
        reasons: resolvedReasons.length > 0 ? resolvedReasons : ['مخالفة لائحة اللجنة'],
        actionTaken: source.actionTaken === 'cancelled' ? 'cancelled' : 'warning',
        resolved: Boolean(alert.resolved),
        resolvedNote:
          typeof alert.resolvedNote === 'string' && alert.resolvedNote.trim()
            ? alert.resolvedNote.trim().slice(0, 500)
            : undefined,
        createdAtDate: String(
          source.createdAtDate || new Date().toISOString().split('T')[0]
        ).slice(0, 50),
      });

      const existingCreatedAt =
        d?.createdAt !== undefined && d?.createdAt !== null && d?.createdAt !== '' ? d.createdAt : undefined;
      await setDoc(ref, {
        ...clean,
        createdAt: existingCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExamSecurityAlertFromCloud(alertId: string): Promise<void> {
  const safeId = sanitizeDocId(alertId, 'alert');
  const path = `examAlerts/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'examAlerts', safeId));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// PUBLIC NON-PII HONOR BOARD SYNC
// ==========================================

export function buildHonorBoardPayload(student: UserProfile): HonorBoardEntry {
  const safeId = sanitizeDocId(student.id, 'std');
  const rawQuizScores = isPlainObject(student.quizScores) ? student.quizScores : {};
  const cleanQuizScores: Record<string, number> = {};
  for (const [qid, rawVal] of Object.entries(rawQuizScores).slice(0, 300)) {
    const cleanKey = sanitizeDocId(qid, '');
    const num = Number(rawVal);
    if (cleanKey && Number.isFinite(num)) {
      cleanQuizScores[cleanKey] = Math.max(0, Math.min(100, Math.round(num)));
    }
  }

  const scoreValues = Object.values(cleanQuizScores);
  const rawScore = Number.isFinite(Number(student.score))
    ? Math.max(0, Math.min(100, Math.round(Number(student.score))))
    : 0;
  const score =
    scoreValues.length > 0
      ? Math.round(scoreValues.reduce((acc, v) => acc + v, 0) / scoreValues.length)
      : rawScore;

  const passedQuizzesCount = Math.max(
    0,
    Math.min(500, Array.isArray(student.passedQuizIds) ? student.passedQuizIds.length : 0)
  );
  const attemptedQuizzesCount = Math.max(
    0,
    Math.min(500, Math.max(scoreValues.length, passedQuizzesCount))
  );
  const watchedLecturesCount = Math.max(
    0,
    Math.min(500, Array.isArray(student.watchedLectureIds) ? student.watchedLectureIds.length : 0)
  );

  const eligible =
    student.role !== 'teacher' &&
    student.isBlocked !== true &&
    student.approvalStatus !== 'rejected' &&
    Boolean(
      student.profileCompleted ||
        scoreValues.length > 0 ||
        score > 0 ||
        passedQuizzesCount > 0 ||
        watchedLecturesCount > 0
    );

  return {
    id: safeId,
    name: String(student.name || '').trim().slice(0, 200) || 'طالب منصة',
    grade: sanitizeGradeId(student.grade, 'third'),
    governorate: String(student.governorate || '').trim().slice(0, 150),
    avatarUrl: String(student.avatarUrl || '').trim().slice(0, 2000),
    score,
    passedQuizzesCount,
    attemptedQuizzesCount,
    watchedLecturesCount,
    quizScores: cleanQuizScores,
    eligible,
  };
}

export function getHonorBoardEntrySignature(entry: HonorBoardEntry): string {
  const sortedQuizKeys = Object.keys(entry.quizScores || {}).sort();
  const qs = sortedQuizKeys.map((k) => `${k}:${entry.quizScores?.[k]}`).join(',');
  return [
    entry.id,
    entry.name,
    entry.grade,
    entry.governorate || '',
    entry.avatarUrl || '',
    entry.score,
    entry.passedQuizzesCount,
    entry.attemptedQuizzesCount,
    entry.watchedLecturesCount,
    entry.eligible ? '1' : '0',
    qs,
  ].join('|');
}

export async function syncStudentHonorBoardToCloud(
  student: UserProfile,
  asAdmin = false
): Promise<void> {
  if (!student || !student.id) return;
  if (!asAdmin && student.role === 'teacher') return;

  const payload = buildHonorBoardPayload(student);
  const ref = doc(db, 'honorBoard', payload.id);

  const execute = async () => {
    const snap = await getDoc(ref).catch(() => null);
    if (snap && snap.exists()) {
      const existingData = snap.data() as HonorBoardEntry & { createdAt?: unknown };
      if (getHonorBoardEntrySignature(existingData) === getHonorBoardEntrySignature(payload)) {
        return;
      }
      const existingCreatedAt =
        existingData.createdAt !== undefined &&
        existingData.createdAt !== null &&
        existingData.createdAt !== ''
          ? existingData.createdAt
          : serverTimestamp();
      await setDoc(ref, {
        ...payload,
        createdAt: existingCreatedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  try {
    if (asAdmin) {
      await runWithAdminTokenRetry(execute);
    } else {
      await execute();
    }
  } catch (err) {
    if (asAdmin) {
      handleFirestoreError(err, OperationType.WRITE, `honorBoard/${payload.id}`);
    } else {
      console.warn('Honor board sync warning:', err);
    }
  }
}

export async function batchSyncHonorBoardForAdmin(
  studentsList: UserProfile[],
  existingEntries: HonorBoardEntry[] = []
): Promise<{ syncedCount: number; skippedCount: number }> {
  const targetStudents = studentsList.filter((s) => s && s.id && s.role !== 'teacher');
  if (targetStudents.length === 0) {
    return { syncedCount: 0, skippedCount: 0 };
  }

  let existingMap = new Map<string, HonorBoardEntry & { createdAt?: unknown }>();
  if (existingEntries.length > 0) {
    for (const entry of existingEntries) {
      if (entry?.id) existingMap.set(entry.id, entry);
    }
  } else {
    try {
      const snap = await getDocs(collection(db, 'honorBoard'));
      for (const d of snap.docs) {
        const data = d.data() as HonorBoardEntry & { createdAt?: unknown };
        if (data?.id) existingMap.set(data.id, data);
      }
    } catch {}
  }

  const toWrite: Array<{
    payload: HonorBoardEntry;
    existingCreatedAt?: unknown;
  }> = [];

  for (const stu of targetStudents) {
    const payload = buildHonorBoardPayload(stu);
    const existing = existingMap.get(payload.id);
    if (existing && getHonorBoardEntrySignature(existing) === getHonorBoardEntrySignature(payload)) {
      continue;
    }
    toWrite.push({
      payload,
      existingCreatedAt:
        existing &&
        existing.createdAt !== undefined &&
        existing.createdAt !== null &&
        existing.createdAt !== ''
          ? existing.createdAt
          : undefined,
    });
  }

  if (toWrite.length === 0) {
    return { syncedCount: 0, skippedCount: targetStudents.length };
  }

  try {
    await runWithAdminTokenRetry(async () => {
      const CHUNK_SIZE = 350;
      for (let i = 0; i < toWrite.length; i += CHUNK_SIZE) {
        const chunk = toWrite.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const item of chunk) {
          const ref = doc(db, 'honorBoard', item.payload.id);
          batch.set(ref, {
            ...item.payload,
            createdAt: item.existingCreatedAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'honorBoard/batch-sync');
  }

  return {
    syncedCount: toWrite.length,
    skippedCount: targetStudents.length - toWrite.length,
  };
}

export async function deleteHonorBoardEntryFromCloud(studentId: string): Promise<void> {
  const safeId = sanitizeDocId(studentId, 'std');
  const path = `honorBoard/${safeId}`;
  try {
    await runWithAdminTokenRetry(async () => {
      await deleteDoc(doc(db, 'honorBoard', safeId));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}



