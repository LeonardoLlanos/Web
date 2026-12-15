import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signOutInstitutional,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  createInitialDemoDataset,
  DEFAULT_CHAPTER_ID,
  DEMO_PROFILES,
  type DemoDataset,
} from '../data/demoSeed';
import {
  changeCardPasswordApi,
  fetchPrimaxBootstrapApi,
  loginWithDeMolayCardApi,
  logoutCardSessionApi,
  setCardSessionToken,
  updateMemberClassificationApi,
  validateAutomaticFeeBatchOnServer,
  verifyRoleOnServer,
  type CardLoginResult,
  type PrimaxBootstrapResponse,
} from '../services/apiClient';
import {
  canAccessBalotajePapers,
  canAccessChapterDatabase,
  canAccessElevationPapers,
  canAccessInitiationPapers,
  canAccessMyFees,
  canCreateDepartmentalEvents,
  canManageChapterFees,
  PRIMAX_CHAPTER_ID,
  ROLE_DEFINITIONS,
  SELECTABLE_PROFILE_ROLE_IDS,
  type ActivityState,
  type AgendaEvent,
  type AttendanceRecord,
  type AuditLog,
  type Chapter,
  type CommunicationMinute,
  type DegreeProgress,
  type FeeRecord,
  type Gestion,
  type InstitutionalRequest,
  type MajorityClassification,
  type MemberUser,
  type Officership,
  type PendingValidationRecord,
  type PortalSection,
  type RoleDefinition,
  type RoleId,
} from '../types/portal';

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface PortalContextValue {
  authReady: boolean;
  isAuthenticated: boolean;
  isDemoMode: boolean;
  isCardSession: boolean;
  mustChangePassword: boolean;
  firebaseUser: FirebaseUser | null;
  currentUser: MemberUser | null;
  roleDef: RoleDefinition;
  activeChapter: Chapter | null;
  selectedChapterId: string;
  setSelectedChapterId: (chapterId: string) => void;
  selectedGestionId: string;
  setSelectedGestionId: (gestionId: string) => void;
  activeSection: PortalSection;
  setActiveSection: (section: PortalSection) => void;
  chapters: Chapter[];
  gestiones: Gestion[];
  members: MemberUser[];
  officerships: Officership[];
  events: AgendaEvent[];
  attendance: AttendanceRecord[];
  fees: FeeRecord[];
  degrees: DegreeProgress[];
  requests: InstitutionalRequest[];
  communications: CommunicationMinute[];
  auditLogs: AuditLog[];
  pendingValidation: PendingValidationRecord[];
  unverifiedDirectoryMembers: MemberUser[];
  toast: ToastState | null;
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
  updateMemberClassification: (
    uid: string,
    input: { majorityStatus?: MajorityClassification; activityState?: ActivityState }
  ) => Promise<boolean>;
  loginWithDeMolayCard: (cardNumber: string, password: string) => Promise<CardLoginResult>;
  completeInitialPasswordChange: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  enterDemoMode: (role: RoleId) => void;
  switchDemoRole: (role: RoleId) => void;
  logout: () => Promise<void>;
  // Interactive institutional actions
  submitRequest: (input: {
    type?: string;
    detail: string;
    activityDate?: string;
    presidentName?: string;
    assignedRole?: string;
  }) => Promise<InstitutionalRequest | null>;
  reviewRequest: (
    requestId: string,
    nextStatus: 'aprobada' | 'rechazada' | 'entregada',
    observations: string
  ) => Promise<void>;
  confirmEvent: (eventId: string, status: 'confirmada' | 'excusa') => Promise<void>;
  createEvent: (input: Omit<AgendaEvent, 'id'>) => Promise<boolean>;
  updateEventImage: (
    eventId: string,
    imageUrl?: string,
    imageName?: string
  ) => Promise<void>;
  reportFeePayment: (feeId: string) => Promise<void>;
  verifyFeePayment: (feeId: string) => Promise<void>;
  createFee: (input: {
    memberId: string;
    memberName: string;
    concept: string;
    kind: 'cuota' | 'aporte';
    amountBs: number;
    dueDate: string;
  }) => Promise<void>;
  generateAutomaticPrimaxFees: (input: {
    concept: string;
    kind: 'cuota' | 'aporte';
    amountBs: number;
    dueDate: string;
  }) => Promise<{ ok: boolean; createdCount: number; skippedCount: number; error?: string }>;
  updateChapterPresidentContact: (
    chapterId: string,
    presidentName: string,
    presidentWhatsApp: string
  ) => Promise<void>;
  recordAttendance: (input: {
    memberId: string;
    memberName: string;
    eventTitle: string;
    activityType: AttendanceRecord['activityType'];
    date: string;
    location: string;
    status: AttendanceRecord['status'];
    justificationNote?: string;
  }) => Promise<void>;
  registerDegree: (input: {
    memberId: string;
    degreeName: string;
    degreeOrder: number;
    receivedDate: string;
    requirementsSummary: string;
  }) => Promise<void>;
  openNewGestion: (input: {
    chapterId: string;
    label: string;
    startDate: string;
    endDate: string;
    maestreConsejero: string;
    escriba: string;
    presidenteConsejo: string;
    summaryNote: string;
  }) => Promise<void>;
  publishCommunication: (input: {
    kind: CommunicationMinute['kind'];
    scope: CommunicationMinute['scope'];
    title: string;
    summary: string;
  }) => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

const BOOTSTRAP_ADMIN_EMAIL = 'llanos.leo.aya@gmail.com';
const OFFICIAL_CHAPTER_IDS = new Set([
  'cap-primax-75003',
  'cap-mariscal-75022',
  'cap-fenix-75027',
  'cap-sol-tunari-75029',
]);

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result as Partial<T>;
}

function normalizeFeeDedupKey(memberId: string, concept: string, gestionId: string): string {
  return `${memberId}::${concept.trim().toLowerCase().replace(/\s+/g, ' ')}::${gestionId}`;
}

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [cardUser, setCardUser] = useState<MemberUser | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);

  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    return sessionStorage.getItem('demolay-demo-active') === '1';
  });
  const [demoRole, setDemoRole] = useState<RoleId>(() => {
    const saved = sessionStorage.getItem('demolay-demo-role') as RoleId | null;
    return saved && SELECTABLE_PROFILE_ROLE_IDS.includes(saved) ? saved : 'miembro';
  });

  const [demoData, setDemoData] = useState<DemoDataset>(() => createInitialDemoDataset());
  const [realProfile, setRealProfile] = useState<MemberUser | null>(null);
  const [realChapters, setRealChapters] = useState<Chapter[]>([]);
  const [realGestiones, setRealGestiones] = useState<Gestion[]>([]);
  const [realMembers, setRealMembers] = useState<MemberUser[]>([]);
  const [realOfficerships, setRealOfficerships] = useState<Officership[]>([]);
  const [realEvents, setRealEvents] = useState<AgendaEvent[]>([]);
  const [realAttendance, setRealAttendance] = useState<AttendanceRecord[]>([]);
  const [realFees, setRealFees] = useState<FeeRecord[]>([]);
  const [realDegrees, setRealDegrees] = useState<DegreeProgress[]>([]);
  const [realRequests, setRealRequests] = useState<InstitutionalRequest[]>([]);
  const [realCommunications, setRealCommunications] = useState<CommunicationMinute[]>([]);
  const [realAuditLogs, setRealAuditLogs] = useState<AuditLog[]>([]);
  const [primaxBootstrap, setPrimaxBootstrap] = useState<PrimaxBootstrapResponse | null>(null);

  const [activeSectionState, setActiveSectionState] = useState<PortalSection>('inicio');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(DEFAULT_CHAPTER_ID);
  const [selectedGestionId, setSelectedGestionId] = useState<string>('2026-II');
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  };

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setIsDemoMode(false);
        setCardUser(null);
        setMustChangePassword(false);
        setCardSessionToken(null);
        sessionStorage.removeItem('demolay-demo-active');
        try {
          const userRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userRef);
          const isBootstrapAdmin =
            user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;

          if (!snap.exists()) {
            const display =
              user.displayName || (user.email ? user.email.split('@')[0] : 'Hermano DeMolay');
            const initials =
              display
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('') || 'DM';
            const newProfile: MemberUser = {
              uid: user.uid,
              displayName: display,
              initials,
              role: isBootstrapAdmin ? 'admin_tecnico' : 'miembro',
              titleLabel: isBootstrapAdmin
                ? 'Administrador Técnico · Cochabamba'
                : 'Miembro · Primax «Cochabamba 319»',
              activeChapterId: DEFAULT_CHAPTER_ID,
              degree: isBootstrapAdmin ? 'Consejero Adulto' : 'Grado DeMolay',
              directoryKind: isBootstrapAdmin ? 'departamental' : 'hermano',
              isMinor: false,
              status: 'activo',
              publicEmail: user.email || '',
            };
            await setDoc(userRef, {
              ...newProfile,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
            await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
              uid: user.uid,
              chapterId: DEFAULT_CHAPTER_ID,
              email: user.email || 'miembro@demolaycbba.org',
              updatedAt: new Date().toISOString(),
            });
            setRealProfile(newProfile);
          } else {
            const loaded = snap.data() as MemberUser;
            const normalizedChapter = OFFICIAL_CHAPTER_IDS.has(loaded.activeChapterId)
              ? loaded.activeChapterId
              : DEFAULT_CHAPTER_ID;
            setRealProfile({ ...loaded, activeChapterId: normalizedChapter });
            setSelectedChapterId(normalizedChapter);
          }

          if (isBootstrapAdmin) {
            const chapSnap = await getDocs(collection(db, 'chapters'));
            const hasOfficialPrimax = chapSnap.docs.some((d) => d.id === DEFAULT_CHAPTER_ID);
            if (chapSnap.empty || !hasOfficialPrimax) {
              const seed = createInitialDemoDataset();
              const batch = writeBatch(db);
              seed.chapters.forEach((c) => {
                batch.set(doc(db, 'chapters', c.id), c);
              });
              seed.gestiones.forEach((g) => {
                batch.set(doc(db, 'gestiones', g.id), g);
              });
              seed.events.forEach((ev) => {
                const { myConfirmation: _m, assignedFunction: _f, id, ...rest } = ev;
                batch.set(doc(db, 'events', id), stripUndefined(rest));
              });
              seed.communications.forEach((com) => {
                const { id, ...rest } = com;
                batch.set(doc(db, 'minutes_communications', id), rest);
              });
              await batch.commit();
            }
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
        }
      } else {
        setRealProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Attach Firestore listeners only when Firebase user is authenticated
  useEffect(() => {
    if (!firebaseUser || isDemoMode || cardUser) return;

    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'chapters'), where('status', 'in', ['activo', 'en_formacion', 'historico'])),
        (snap) => setRealChapters(snap.docs.map((d) => d.data() as Chapter)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'chapters')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'gestiones'), where('chapterId', '!=', '')),
        (snap) => setRealGestiones(snap.docs.map((d) => d.data() as Gestion)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'gestiones')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users'), where('status', '==', 'activo')),
        (snap) => setRealMembers(snap.docs.map((d) => d.data() as MemberUser)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'officerships'), where('chapterId', '!=', '')),
        (snap) => setRealOfficerships(snap.docs.map((d) => ({ ...(d.data() as Officership), id: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'officerships')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'events'), where('chapterId', '!=', '')),
        (snap) => setRealEvents(snap.docs.map((d) => ({ ...(d.data() as AgendaEvent), id: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'events')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'attendance'), where('memberId', '==', uid)),
        (snap) => setRealAttendance(snap.docs.map((d) => ({ ...(d.data() as AttendanceRecord), id: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
      )
    );

    if (realProfile?.activeChapterId === PRIMAX_CHAPTER_ID) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'fees'),
            where('memberId', '==', uid),
            where('chapterId', '==', PRIMAX_CHAPTER_ID)
          ),
          (snap) => setRealFees(snap.docs.map((d) => ({ ...(d.data() as FeeRecord), id: d.id }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'fees')
        )
      );
    } else {
      setRealFees([]);
    }

    unsubs.push(
      onSnapshot(
        query(collection(db, 'degrees'), where('memberId', '==', uid)),
        (snap) => setRealDegrees(snap.docs.map((d) => ({ ...(d.data() as DegreeProgress), id: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'degrees')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'requests'), where('memberId', '==', uid)),
        (snap) => setRealRequests(snap.docs.map((d) => ({ ...(d.data() as InstitutionalRequest), id: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'requests')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'minutes_communications'), where('scope', 'in', ['capitular', 'departamental'])),
        (snap) => setRealCommunications(snap.docs.map((d) => ({ ...(d.data() as CommunicationMinute), id: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'minutes_communications')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'audit_logs'), where('actorUid', '==', uid)),
        (snap) => setRealAuditLogs(snap.docs.map((d) => ({ ...(d.data() as AuditLog), id: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, isDemoMode, cardUser, realProfile?.activeChapterId]);

  // Load official Primax II-2026 dataset from server whenever a real session is active
  useEffect(() => {
    if (isDemoMode) {
      setPrimaxBootstrap(null);
      return;
    }
    const hasRealSession = (Boolean(cardUser) && !mustChangePassword) || Boolean(firebaseUser);
    if (!hasRealSession) {
      setPrimaxBootstrap(null);
      return;
    }

    let cancelled = false;
    fetchPrimaxBootstrapApi()
      .then((res) => {
        if (!cancelled && res.ok) {
          setPrimaxBootstrap(res);
        }
      })
      .catch(() => {
        // Silently keep existing data if bootstrap endpoint is temporarily unreachable
      });

    return () => {
      cancelled = true;
    };
  }, [cardUser?.uid, mustChangePassword, firebaseUser?.uid, isDemoMode]);

  const useLocalDataset = isDemoMode || Boolean(cardUser);

  const currentUser = useMemo<MemberUser | null>(() => {
    if (isDemoMode) return DEMO_PROFILES[demoRole];
    if (cardUser) return cardUser;
    return realProfile;
  }, [isDemoMode, demoRole, cardUser, realProfile]);

  const roleDef = useMemo<RoleDefinition>(() => {
    return ROLE_DEFINITIONS[currentUser?.role || 'miembro'] || ROLE_DEFINITIONS.miembro;
  }, [currentUser]);

  const setActiveSection = (section: PortalSection) => {
    if (section === 'cuotas' && !canAccessMyFees(currentUser)) {
      setActiveSectionState('inicio');
      return;
    }
    if (section === 'papeles_elevacion' && !canAccessElevationPapers(currentUser)) {
      setActiveSectionState('inicio');
      return;
    }
    if (section === 'papeles_balotaje' && !canAccessBalotajePapers(currentUser)) {
      setActiveSectionState('inicio');
      return;
    }
    if (section === 'papeles_iniciacion' && !canAccessInitiationPapers(currentUser)) {
      setActiveSectionState('inicio');
      return;
    }
    if (section === 'base_datos' && !canAccessChapterDatabase(currentUser)) {
      setActiveSectionState('inicio');
      return;
    }
    setActiveSectionState(section);
  };

  useEffect(() => {
    if (activeSectionState === 'cuotas' && currentUser && !canAccessMyFees(currentUser)) {
      setActiveSectionState('inicio');
    }
    if (
      activeSectionState === 'papeles_elevacion' &&
      currentUser &&
      !canAccessElevationPapers(currentUser)
    ) {
      setActiveSectionState('inicio');
    }
    if (
      activeSectionState === 'papeles_balotaje' &&
      currentUser &&
      !canAccessBalotajePapers(currentUser)
    ) {
      setActiveSectionState('inicio');
    }
    if (
      activeSectionState === 'papeles_iniciacion' &&
      currentUser &&
      !canAccessInitiationPapers(currentUser)
    ) {
      setActiveSectionState('inicio');
    }
    if (
      activeSectionState === 'base_datos' &&
      currentUser &&
      !canAccessChapterDatabase(currentUser)
    ) {
      setActiveSectionState('inicio');
    }
  }, [activeSectionState, currentUser]);

  const activeSection =
    (activeSectionState === 'cuotas' && !canAccessMyFees(currentUser)) ||
    (activeSectionState === 'papeles_elevacion' && !canAccessElevationPapers(currentUser)) ||
    (activeSectionState === 'papeles_balotaje' && !canAccessBalotajePapers(currentUser)) ||
    (activeSectionState === 'papeles_iniciacion' && !canAccessInitiationPapers(currentUser)) ||
    (activeSectionState === 'base_datos' && !canAccessChapterDatabase(currentUser))
      ? 'inicio'
      : activeSectionState;

  const chapters = useMemo(() => {
    const base = useLocalDataset
      ? demoData.chapters
      : realChapters.filter((c) => OFFICIAL_CHAPTER_IDS.has(c.id));
    if (!primaxBootstrap?.ok || !primaxBootstrap.presidentContact) {
      return base;
    }
    const contact = primaxBootstrap.presidentContact;
    return base.map((c) =>
      c.id === PRIMAX_CHAPTER_ID
        ? {
            ...c,
            presidentName: contact.presidentName,
            presidentWhatsApp: contact.presidentWhatsApp,
          }
        : c
    );
  }, [useLocalDataset, demoData.chapters, realChapters, primaxBootstrap]);

  const gestiones = useMemo(() => {
    const base = useLocalDataset ? demoData.gestiones : realGestiones;
    if (!primaxBootstrap?.ok || !primaxBootstrap.gestiones?.length) {
      return base;
    }
    const otherGestiones = base.filter((g) => g.chapterId !== PRIMAX_CHAPTER_ID);
    return [...primaxBootstrap.gestiones, ...otherGestiones];
  }, [useLocalDataset, demoData.gestiones, realGestiones, primaxBootstrap]);

  const members = useMemo(() => {
    const base = useLocalDataset ? demoData.members : realMembers;
    if (!primaxBootstrap?.ok || !primaxBootstrap.members?.length) {
      return base;
    }
    const otherMembers = base.filter((m) => m.activeChapterId !== PRIMAX_CHAPTER_ID);
    return [...primaxBootstrap.members, ...otherMembers];
  }, [useLocalDataset, demoData.members, realMembers, primaxBootstrap]);

  const officerships = useMemo(() => {
    const base = useLocalDataset ? demoData.officerships : realOfficerships;
    if (!primaxBootstrap?.ok || !primaxBootstrap.officerships?.length) {
      return base;
    }
    const otherOfficerships = base.filter((o) => o.chapterId !== PRIMAX_CHAPTER_ID);
    return [...primaxBootstrap.officerships, ...otherOfficerships];
  }, [useLocalDataset, demoData.officerships, realOfficerships, primaxBootstrap]);

  const events = useLocalDataset ? demoData.events : realEvents;
  const attendance = useLocalDataset ? demoData.attendance : realAttendance;
  const fees = canAccessMyFees(currentUser)
    ? useLocalDataset
      ? demoData.fees
      : realFees
    : [];

  const degrees = useMemo(() => {
    const base = useLocalDataset ? demoData.degrees : realDegrees;
    if (!cardUser) return base;
    const hasOwn = base.some((d) => d.memberId === cardUser.uid);
    if (hasOwn) return base;

    const synthesized: DegreeProgress[] = [];
    if (cardUser.initiationDate) {
      synthesized.push({
        id: `deg-init-${cardUser.uid}`,
        memberId: cardUser.uid,
        chapterId: cardUser.activeChapterId,
        gestionId: '2026-II',
        degreeOrder: 1,
        degreeName: 'Grado Iniciático',
        receivedDate: cardUser.initiationDate,
        status: cardUser.elevationDate ? 'completado' : 'vigente',
        requirementsSummary: 'Registro oficial importado de la base de datos del Capítulo Primax «Cochabamba 319».',
      });
    }
    if (cardUser.elevationDate) {
      synthesized.push({
        id: `deg-elev-${cardUser.uid}`,
        memberId: cardUser.uid,
        chapterId: cardUser.activeChapterId,
        gestionId: '2026-II',
        degreeOrder: 2,
        degreeName: 'Grado DeMolay',
        receivedDate: cardUser.elevationDate,
        status: 'vigente',
        requirementsSummary: 'Elevación registrada en la base de datos oficial del Capítulo Primax «Cochabamba 319».',
      });
    }
    return synthesized.length > 0 ? [...synthesized, ...base] : base;
  }, [useLocalDataset, demoData.degrees, realDegrees, cardUser]);

  const requests = useLocalDataset ? demoData.requests : realRequests;
  const communications = useLocalDataset ? demoData.communications : realCommunications;
  const auditLogs = useLocalDataset ? demoData.auditLogs : realAuditLogs;
  const pendingValidation = useMemo<PendingValidationRecord[]>(() => {
    return primaxBootstrap?.ok && Array.isArray(primaxBootstrap.pendingValidation)
      ? primaxBootstrap.pendingValidation
      : [];
  }, [primaxBootstrap]);

  const unverifiedDirectoryMembers = useMemo<MemberUser[]>(() => {
    return primaxBootstrap?.ok && Array.isArray(primaxBootstrap.unverifiedDirectoryMembers)
      ? primaxBootstrap.unverifiedDirectoryMembers
      : [];
  }, [primaxBootstrap]);

  // Enforce chapter data isolation for non-departmental roles
  const effectiveChapterId = roleDef.capabilities.canViewAllChapters
    ? selectedChapterId
    : currentUser?.activeChapterId || DEFAULT_CHAPTER_ID;

  const activeChapter = useMemo(() => {
    return chapters.find((c) => c.id === effectiveChapterId) || chapters[0] || null;
  }, [chapters, effectiveChapterId]);

  const loginWithDeMolayCard: PortalContextValue['loginWithDeMolayCard'] = async (
    cardNumber,
    password
  ) => {
    const res = await loginWithDeMolayCardApi(cardNumber, password);
    if (res.ok && res.token && res.user) {
      setCardSessionToken(res.token);
      setIsDemoMode(false);
      sessionStorage.removeItem('demolay-demo-active');
      setCardUser(res.user);
      setMustChangePassword(Boolean(res.mustChangePassword));
      setSelectedChapterId(res.user.activeChapterId || DEFAULT_CHAPTER_ID);
      setActiveSectionState('inicio');
      if (res.mustChangePassword) {
        showToast('Debes cambiar tu contraseña inicial antes de continuar.', 'info');
      } else {
        showToast('Sesión institucional iniciada con DeMolay Card.', 'success');
      }
    }
    return res;
  };

  const completeInitialPasswordChange: PortalContextValue['completeInitialPasswordChange'] = async (
    currentPassword,
    newPassword
  ) => {
    const res = await changeCardPasswordApi(currentPassword, newPassword);
    if (res.ok && res.user) {
      setCardUser(res.user);
      setMustChangePassword(false);
      showToast('Contraseña actualizada correctamente. Bienvenido al portal.', 'success');
      return { ok: true };
    }
    return { ok: false, error: res.error || 'No se pudo actualizar la contraseña.' };
  };

  const enterDemoMode = (role: RoleId) => {
    const safeRole = SELECTABLE_PROFILE_ROLE_IDS.includes(role) ? role : 'miembro';
    setCardUser(null);
    setMustChangePassword(false);
    setCardSessionToken(null);
    setDemoRole(safeRole);
    setIsDemoMode(true);
    sessionStorage.setItem('demolay-demo-active', '1');
    sessionStorage.setItem('demolay-demo-role', safeRole);
    setSelectedChapterId(DEMO_PROFILES[safeRole].activeChapterId);
    setActiveSectionState('inicio');
  };

  const switchDemoRole = (role: RoleId) => {
    if (!isDemoMode) return;
    const safeRole = SELECTABLE_PROFILE_ROLE_IDS.includes(role) ? role : 'miembro';
    setDemoRole(safeRole);
    sessionStorage.setItem('demolay-demo-role', safeRole);
    setSelectedChapterId(DEMO_PROFILES[safeRole].activeChapterId);
    if (
      (!canAccessMyFees(DEMO_PROFILES[safeRole]) && activeSectionState === 'cuotas') ||
      (!canAccessElevationPapers(DEMO_PROFILES[safeRole]) &&
        activeSectionState === 'papeles_elevacion') ||
      (!canAccessBalotajePapers(DEMO_PROFILES[safeRole]) &&
        activeSectionState === 'papeles_balotaje') ||
      (!canAccessInitiationPapers(DEMO_PROFILES[safeRole]) &&
        activeSectionState === 'papeles_iniciacion') ||
      (!canAccessChapterDatabase(DEMO_PROFILES[safeRole]) && activeSectionState === 'base_datos')
    ) {
      setActiveSectionState('inicio');
    }
    showToast(`Perfil de demostración cambiado a ${ROLE_DEFINITIONS[safeRole].name}`, 'info');
  };

  const logout = async () => {
    await logoutCardSessionApi();
    if (firebaseUser) {
      await signOutInstitutional();
    }
    setCardUser(null);
    setMustChangePassword(false);
    setPrimaxBootstrap(null);
    setIsDemoMode(false);
    sessionStorage.removeItem('demolay-demo-active');
    sessionStorage.removeItem('demolay-demo-role');
    setActiveSectionState('inicio');
  };

  const appendAuditLog = async (
    action: string,
    targetCollection: string,
    targetId: string,
    summary: string,
    chapterIdOverride?: string
  ) => {
    if (!currentUser) return;
    const entry: AuditLog = {
      id: `aud-${Date.now()}`,
      actorUid: currentUser.uid,
      actorName: currentUser.displayName,
      actorRole: currentUser.role,
      chapterId: chapterIdOverride || effectiveChapterId,
      action,
      targetCollection,
      targetId,
      summary,
      createdAt: new Date().toISOString(),
    };
    if (useLocalDataset) {
      setDemoData((prev) => ({ ...prev, auditLogs: [entry, ...prev.auditLogs] }));
    } else {
      try {
        const { id, ...rest } = entry;
        await setDoc(doc(db, 'audit_logs', id), rest);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `audit_logs/${entry.id}`);
      }
    }
  };

  const submitRequest: PortalContextValue['submitRequest'] = async (input) => {
    if (!currentUser) return null;
    const id = `req-${Date.now()}`;
    const num = Math.floor(100 + Math.random() * 899);
    const trackingNumber = `#LIC-2026-${num}`;
    const today = new Date().toISOString().slice(0, 10);
    const signedAt = new Date().toISOString();
    const assignedRole = input.assignedRole || 'Presidente del Consejo Consultivo';

    const newReq: InstitutionalRequest = {
      id,
      trackingNumber,
      memberId: currentUser.uid,
      memberName: currentUser.displayName,
      chapterId: currentUser.activeChapterId,
      gestionId: selectedGestionId,
      type: 'Justificación de asistencia',
      detail: input.detail,
      activityDate: input.activityDate,
      presidentName: input.presidentName,
      signedAt,
      assignedRole,
      status: 'en_revision',
      observations: 'Carta de solicitud de licencia emitida y pendiente de revisión.',
      submittedDate: today,
      history: [
        {
          date: today,
          actor: currentUser.displayName,
          action: 'Solicitud de licencia generada con firma digital.',
        },
      ],
    };

    if (useLocalDataset) {
      setDemoData((prev) => ({ ...prev, requests: [newReq, ...prev.requests] }));
    } else {
      try {
        const { history: _h, id: _id, ...firestorePayload } = newReq;
        await setDoc(doc(db, 'requests', id), stripUndefined(firestorePayload));
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `requests/${id}`);
      }
    }
    await appendAuditLog(
      'CREAR_SOLICITUD_LICENCIA',
      'requests',
      id,
      `Generó solicitud de licencia ${trackingNumber} para ${input.activityDate || 'actividad capitular'}.`
    );
    showToast(`Solicitud de licencia ${trackingNumber} registrada y carta PDF generada.`, 'success');
    return newReq;
  };

  const reviewRequest: PortalContextValue['reviewRequest'] = async (requestId, nextStatus, observations) => {
    if (!currentUser || !roleDef.capabilities.canApproveRequests) {
      showToast('No tienes autorización para resolver solicitudes de licencia.', 'error');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        requests: prev.requests.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: nextStatus,
                observations,
                history: [
                  ...(r.history || []),
                  {
                    date: today,
                    actor: `${currentUser.displayName} (${roleDef.name})`,
                    action: `Estado actualizado a ${nextStatus}: ${observations}`,
                  },
                ],
              }
            : r
        ),
      }));
    } else {
      try {
        await updateDoc(doc(db, 'requests', requestId), {
          status: nextStatus,
          observations,
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `requests/${requestId}`);
      }
    }
    await appendAuditLog('RESOLVER_SOLICITUD', 'requests', requestId, `Actualizó solicitud ${requestId} a ${nextStatus}.`);
    showToast('Resolución registrada correctamente.', 'success');
  };

  const confirmEvent: PortalContextValue['confirmEvent'] = async (eventId, status) => {
    if (!currentUser) return;
    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId ? { ...ev, myConfirmation: status } : ev
        ),
      }));
    } else {
      try {
        await setDoc(doc(db, 'events', eventId, 'confirmations', currentUser.uid), {
          uid: currentUser.uid,
          memberName: currentUser.displayName,
          chapterId: currentUser.activeChapterId,
          status,
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `events/${eventId}/confirmations/${currentUser.uid}`);
      }
    }
    showToast(status === 'confirmada' ? 'Participación confirmada' : 'Excusa registrada en agenda', 'success');
  };

  const createEvent: PortalContextValue['createEvent'] = async (input) => {
    if (!currentUser) return false;

    const allowDept = canCreateDepartmentalEvents(roleDef);
    const enforcedScope: AgendaEvent['scope'] = allowDept ? input.scope : 'capitular';
    const enforcedChapterId = allowDept ? input.chapterId : currentUser.activeChapterId;

    if (!allowDept && input.scope === 'departamental') {
      showToast('Tu cargo capitular solo puede crear actividades dentro de tu propio capítulo.', 'error');
      return false;
    }

    try {
      const check = await verifyRoleOnServer({
        role: currentUser.role,
        actionChapterId: enforcedChapterId,
        memberActiveChapterId: currentUser.activeChapterId,
        actionType: 'create_event',
        eventScope: enforcedScope,
        isDemo: isDemoMode,
      });
      if (!check.allowed) {
        showToast(check.reason || 'Acción no autorizada por el servidor.', 'error');
        return false;
      }
    } catch {
      // Allow offline fallback only if client-side checks already passed
    }

    const id = `evt-${Date.now()}`;
    const newEvt: AgendaEvent = {
      ...input,
      id,
      scope: enforcedScope,
      chapterId: enforcedChapterId,
    };

    if (useLocalDataset) {
      setDemoData((prev) => ({ ...prev, events: [newEvt, ...prev.events] }));
    } else {
      try {
        const { id: _id, myConfirmation: _m, assignedFunction: _a, ...payload } = newEvt;
        const cleanPayload = stripUndefined(payload as Record<string, unknown>);
        if (!cleanPayload.imageUrl) delete cleanPayload.imageUrl;
        if (!cleanPayload.imageName) delete cleanPayload.imageName;
        await setDoc(doc(db, 'events', id), cleanPayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `events/${id}`);
        return false;
      }
    }
    await appendAuditLog(
      'CREAR_ACTIVIDAD',
      'events',
      id,
      `Programó actividad "${input.title}" (${input.date}).`,
      enforcedChapterId
    );
    showToast('Actividad agregada al calendario institucional.', 'success');
    return true;
  };

  const updateEventImage: PortalContextValue['updateEventImage'] = async (
    eventId,
    imageUrl,
    imageName
  ) => {
    if (!currentUser) return;
    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId ? { ...ev, imageUrl, imageName } : ev
        ),
      }));
    } else {
      try {
        await updateDoc(doc(db, 'events', eventId), {
          imageUrl: imageUrl ? imageUrl : deleteField(),
          imageName: imageName ? imageName : deleteField(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
      }
    }
    await appendAuditLog(
      imageUrl ? 'ACTUALIZAR_IMAGEN_ACTIVIDAD' : 'ELIMINAR_IMAGEN_ACTIVIDAD',
      'events',
      eventId,
      imageUrl
        ? `Actualizó la imagen de referencia de la actividad ${eventId}.`
        : `Quitó la imagen de referencia de la actividad ${eventId}.`
    );
    showToast(
      imageUrl ? 'Imagen de referencia actualizada.' : 'Imagen de referencia eliminada.',
      'success'
    );
  };

  const reportFeePayment: PortalContextValue['reportFeePayment'] = async (feeId) => {
    if (!canAccessMyFees(currentUser)) return;
    const today = new Date().toISOString().slice(0, 10);
    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        fees: prev.fees.map((f) =>
          f.id === feeId ? { ...f, status: 'en_verificacion', paidDate: today } : f
        ),
      }));
    } else {
      try {
        await updateDoc(doc(db, 'fees', feeId), { status: 'en_verificacion', paidDate: today });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `fees/${feeId}`);
      }
    }
    showToast('Pago informado. Pendiente de verificación.', 'success');
  };

  const verifyFeePayment: PortalContextValue['verifyFeePayment'] = async (feeId) => {
    if (!canManageChapterFees(currentUser)) {
      showToast('No tienes autorización para verificar pagos en Primax «Cochabamba 319».', 'error');
      return;
    }
    const receipt = `Recibo #000${Math.floor(190 + Math.random() * 800)}`;
    const today = new Date().toISOString().slice(0, 10);
    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        fees: prev.fees.map((f) =>
          f.id === feeId ? { ...f, status: 'pagada', paidDate: f.paidDate || today, receiptNumber: receipt } : f
        ),
      }));
    } else {
      try {
        await updateDoc(doc(db, 'fees', feeId), {
          status: 'pagada',
          paidDate: today,
          receiptNumber: receipt,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `fees/${feeId}`);
      }
    }
    await appendAuditLog('VERIFICAR_PAGO', 'fees', feeId, `Verificó pago y emitió ${receipt}.`);
    showToast(`Pago verificado y ${receipt} emitido.`, 'success');
  };

  const createFee: PortalContextValue['createFee'] = async (input) => {
    if (!currentUser || !canManageChapterFees(currentUser)) {
      showToast('No tienes autorización para generar cuotas en Primax «Cochabamba 319».', 'error');
      return;
    }

    const dedupKey = normalizeFeeDedupKey(input.memberId, input.concept, selectedGestionId);
    const exists = fees.some(
      (f) =>
        f.chapterId === PRIMAX_CHAPTER_ID &&
        normalizeFeeDedupKey(f.memberId, f.concept, f.gestionId) === dedupKey
    );
    if (exists) {
      showToast(`Ya existe una cuota registrada con el concepto "${input.concept}" para ${input.memberName}.`, 'error');
      return;
    }

    const id = `fee-${Date.now()}`;
    const newFee: FeeRecord = {
      id,
      memberId: input.memberId,
      memberName: input.memberName,
      chapterId: PRIMAX_CHAPTER_ID,
      gestionId: selectedGestionId,
      concept: input.concept.trim(),
      kind: input.kind,
      amountBs: input.amountBs,
      dueDate: input.dueDate,
      status: 'pendiente',
    };
    if (useLocalDataset) {
      setDemoData((prev) => ({ ...prev, fees: [newFee, ...prev.fees] }));
    } else {
      try {
        const { id: _id, ...payload } = newFee;
        await setDoc(doc(db, 'fees', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `fees/${id}`);
      }
    }
    await appendAuditLog('GENERAR_CUOTA', 'fees', id, `Generó ${input.concept} (Bs ${input.amountBs}) para ${input.memberName}.`);
    showToast('Obligación registrada en tesorería de Primax «Cochabamba 319».', 'success');
  };

  const generateAutomaticPrimaxFees: PortalContextValue['generateAutomaticPrimaxFees'] = async (
    input
  ) => {
    if (!currentUser || !canManageChapterFees(currentUser)) {
      const msg =
        'Solo cargos autorizados de Primax «Cochabamba 319» pueden generar cuotas automáticamente.';
      showToast(msg, 'error');
      return { ok: false, createdCount: 0, skippedCount: 0, error: msg };
    }

    try {
      const validation = await validateAutomaticFeeBatchOnServer({
        role: currentUser.role,
        memberActiveChapterId: currentUser.activeChapterId,
        targetChapterId: PRIMAX_CHAPTER_ID,
        concept: input.concept,
        kind: input.kind,
        amountBs: input.amountBs,
        dueDate: input.dueDate,
        isDemo: isDemoMode,
      });
      if (!validation.allowed) {
        const msg = validation.error || 'No autorizado para generar cuotas automáticamente.';
        showToast(msg, 'error');
        return { ok: false, createdCount: 0, skippedCount: 0, error: msg };
      }
    } catch {
      // Proceed if local checks already validated
    }

    // Identificar únicamente miembros jóvenes activos pertenecientes a Primax «Cochabamba 319»
    // (excluyendo registros históricos de mayoría de edad y miembros del Consejo Consultivo)
    const activePrimaxMembers = members.filter(
      (m) =>
        m.activeChapterId === PRIMAX_CHAPTER_ID &&
        m.directoryKind === 'hermano' &&
        (m.activityState ? m.activityState === 'activo' : m.status === 'activo')
    );

    const existingKeys = new Set(
      fees
        .filter((f) => f.chapterId === PRIMAX_CHAPTER_ID)
        .map((f) => normalizeFeeDedupKey(f.memberId, f.concept, f.gestionId))
    );

    const toCreate: FeeRecord[] = [];
    let skippedCount = 0;
    const baseStamp = Date.now();

    activePrimaxMembers.forEach((member, idx) => {
      const key = normalizeFeeDedupKey(member.uid, input.concept, selectedGestionId);
      if (existingKeys.has(key)) {
        skippedCount += 1;
        return;
      }
      existingKeys.add(key);
      toCreate.push({
        id: `fee-auto-${baseStamp}-${idx}`,
        memberId: member.uid,
        memberName: member.displayName,
        chapterId: PRIMAX_CHAPTER_ID,
        gestionId: selectedGestionId,
        concept: input.concept.trim(),
        kind: input.kind,
        amountBs: input.amountBs,
        dueDate: input.dueDate,
        status: 'pendiente',
      });
    });

    if (toCreate.length > 0) {
      if (useLocalDataset) {
        setDemoData((prev) => ({ ...prev, fees: [...toCreate, ...prev.fees] }));
      } else {
        try {
          const batch = writeBatch(db);
          toCreate.forEach((fee) => {
            const { id, ...payload } = fee;
            batch.set(doc(db, 'fees', id), payload);
          });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'fees');
          return {
            ok: false,
            createdCount: 0,
            skippedCount,
            error: 'No se pudieron guardar las cuotas generadas automáticamente.',
          };
        }
      }

      await appendAuditLog(
        'GENERAR_CUOTAS_AUTOMATICAS',
        'fees',
        `batch-${baseStamp}`,
        `Generó automáticamente "${input.concept}" (Bs ${input.amountBs}) para ${toCreate.length} miembro(s) de Primax «Cochabamba 319» (${skippedCount} omitidos por duplicado).`,
        PRIMAX_CHAPTER_ID
      );
    }

    showToast(
      toCreate.length > 0
        ? `Se generaron ${toCreate.length} cuota(s) en Primax «Cochabamba 319»${skippedCount > 0 ? ` (${skippedCount} ya existentes omitidas)` : ''}.`
        : `Todos los miembros activos ya contaban con "${input.concept}" registrada (${skippedCount} duplicados evitados).`,
      toCreate.length > 0 ? 'success' : 'info'
    );

    return { ok: true, createdCount: toCreate.length, skippedCount };
  };

  const updateChapterPresidentContact: PortalContextValue['updateChapterPresidentContact'] = async (
    chapterId,
    presidentName,
    presidentWhatsApp
  ) => {
    if (!currentUser) return;
    const cleanName = presidentName.trim();
    const cleanPhone = presidentWhatsApp.trim();
    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        chapters: prev.chapters.map((c) =>
          c.id === chapterId
            ? { ...c, presidentName: cleanName, presidentWhatsApp: cleanPhone }
            : c
        ),
      }));
    } else {
      try {
        await updateDoc(doc(db, 'chapters', chapterId), {
          presidentName: cleanName,
          presidentWhatsApp: cleanPhone,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `chapters/${chapterId}`);
        return;
      }
    }
    await appendAuditLog(
      'ACTUALIZAR_CONTACTO_PRESIDENTE_CC',
      'chapters',
      chapterId,
      `Actualizó los datos del Presidente del Consejo Consultivo del capítulo.`,
      chapterId
    );
    showToast('Datos del Presidente del Consejo Consultivo guardados.', 'success');
  };

  const recordAttendance: PortalContextValue['recordAttendance'] = async (input) => {
    if (!roleDef.capabilities.canManageAttendance) return;
    const id = `att-${Date.now()}`;
    const rec: AttendanceRecord = {
      id,
      memberId: input.memberId,
      memberName: input.memberName,
      chapterId: effectiveChapterId,
      gestionId: selectedGestionId,
      eventTitle: input.eventTitle,
      activityType: input.activityType,
      date: input.date,
      location: input.location,
      status: input.status,
      justificationNote: input.justificationNote,
    };
    if (useLocalDataset) {
      setDemoData((prev) => ({ ...prev, attendance: [rec, ...prev.attendance] }));
    } else {
      try {
        const { id: _id, ...payload } = rec;
        await setDoc(doc(db, 'attendance', id), stripUndefined(payload));
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `attendance/${id}`);
      }
    }
    await appendAuditLog(
      'REGISTRAR_ASISTENCIA',
      'attendance',
      id,
      `Registró asistencia (${input.status}) de ${input.memberName} en ${input.eventTitle}.`
    );
    showToast('Asistencia registrada en el historial de la gestión.', 'success');
  };

  const registerDegree: PortalContextValue['registerDegree'] = async (input) => {
    if (!roleDef.capabilities.canManageDegrees) return;
    const id = `deg-${Date.now()}`;
    const rec: DegreeProgress = {
      id,
      memberId: input.memberId,
      chapterId: effectiveChapterId,
      gestionId: selectedGestionId,
      degreeOrder: input.degreeOrder,
      degreeName: input.degreeName,
      receivedDate: input.receivedDate,
      status: 'vigente',
      requirementsSummary: input.requirementsSummary,
    };
    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        degrees: [
          ...prev.degrees.map((d) =>
            d.memberId === input.memberId ? { ...d, status: 'completado' as const } : d
          ),
          rec,
        ],
      }));
    } else {
      try {
        const { id: _id, ...payload } = rec;
        await setDoc(doc(db, 'degrees', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `degrees/${id}`);
      }
    }
    await appendAuditLog('OTORGAR_GRADO', 'degrees', id, `Registró grado ${input.degreeName}.`);
    showToast(`Grado "${input.degreeName}" registrado correctamente.`, 'success');
  };

  const openNewGestion: PortalContextValue['openNewGestion'] = async (input) => {
    if (!roleDef.capabilities.canManageChapters && !roleDef.capabilities.canManageDegrees) return;
    const id = `${input.label.replace(/[^a-zA-Z0-9]+/g, '-')}-${Date.now().toString().slice(-4)}`;
    const newGestion: Gestion = {
      id,
      label: input.label,
      chapterId: input.chapterId,
      startDate: input.startDate,
      endDate: input.endDate,
      status: 'vigente',
      maestreConsejero: input.maestreConsejero,
      escriba: input.escriba,
      presidenteConsejo: input.presidenteConsejo,
      summaryNote: input.summaryNote,
    };

    if (useLocalDataset) {
      setDemoData((prev) => ({
        ...prev,
        gestiones: [
          newGestion,
          ...prev.gestiones.map((g) =>
            g.chapterId === input.chapterId && g.status === 'vigente'
              ? { ...g, status: 'cerrada' as const }
              : g
          ),
        ],
      }));
    } else {
      try {
        await setDoc(doc(db, 'gestiones', id), newGestion);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `gestiones/${id}`);
      }
    }
    setSelectedGestionId(id);
    await appendAuditLog(
      'ABRIR_GESTION',
      'gestiones',
      id,
      `Inició ${input.label} archivando gestiones previas sin pérdida de registros.`,
      input.chapterId
    );
    showToast(`Nueva gestión "${input.label}" iniciada. El historial anterior permanece intacto.`, 'success');
  };

  const publishCommunication: PortalContextValue['publishCommunication'] = async (input) => {
    if (!currentUser) return;
    const id = `com-${Date.now()}`;
    const today = new Date().toISOString().slice(0, 10);
    const rec: CommunicationMinute = {
      id,
      chapterId: effectiveChapterId,
      gestionId: selectedGestionId,
      kind: input.kind,
      scope: input.scope,
      title: input.title,
      summary: input.summary,
      authorName: `${currentUser.displayName} · ${roleDef.name}`,
      publishedDate: today,
    };
    if (useLocalDataset) {
      setDemoData((prev) => ({ ...prev, communications: [rec, ...prev.communications] }));
    } else {
      try {
        const { id: _id, ...payload } = rec;
        await setDoc(doc(db, 'minutes_communications', id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `minutes_communications/${id}`);
      }
    }
    await appendAuditLog('PUBLICAR_ACTA_COMUNICADO', 'minutes_communications', id, `Publicó ${input.kind}: "${input.title}".`);
    showToast('Documento institucional publicado en el historial.', 'success');
  };

  const updateMemberClassification: PortalContextValue['updateMemberClassification'] = async (
    uid,
    input
  ) => {
    if (!currentUser) return false;
    const allowedRoles: RoleId[] = [
      'maestre_consejero',
      'escriba',
      'consejo_consultivo',
      'presidente_consejo_consultivo',
      'escriba_departamental',
      'admin_tecnico',
    ];
    if (!allowedRoles.includes(currentUser.role)) {
      showToast('No tienes autorización para actualizar la clasificación de miembros.', 'error');
      return false;
    }

    if (!isDemoMode && primaxBootstrap?.ok) {
      try {
        const res = await updateMemberClassificationApi(uid, input);
        if (!res.ok || !res.member) {
          showToast(res.error || 'No se pudo guardar la clasificación del miembro.', 'error');
          return false;
        }
        const updated = res.member;
        setPrimaxBootstrap((prev) =>
          prev
            ? {
                ...prev,
                members: (prev.members || []).map((m) => (m.uid === uid ? updated : m)),
              }
            : prev
        );
        if (cardUser?.uid === uid) {
          setCardUser(updated);
        }
      } catch {
        showToast('Error de conexión al actualizar la clasificación del miembro.', 'error');
        return false;
      }
    } else {
      setDemoData((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.uid === uid
            ? {
                ...m,
                ...(input.majorityStatus ? { majorityStatus: input.majorityStatus } : {}),
                ...(input.activityState ? { activityState: input.activityState } : {}),
                ...(input.majorityStatus === 'mayoria_de_edad' ? { isMinor: false } : {}),
              }
            : m
        ),
      }));
    }

    await appendAuditLog(
      'ACTUALIZAR_CLASIFICACION_MIEMBRO',
      'users',
      uid,
      `Actualizó clasificación independiente (${input.majorityStatus || 'sin cambio'} / ${input.activityState || 'sin cambio'}) sin alterar fechas de nacimiento.`
    );
    showToast('Clasificación actualizada sin modificar fechas de nacimiento.', 'success');
    return true;
  };

  return (
    <PortalContext.Provider
      value={{
        authReady,
        isAuthenticated: Boolean(firebaseUser) || Boolean(cardUser) || isDemoMode,
        isDemoMode,
        isCardSession: Boolean(cardUser),
        mustChangePassword,
        firebaseUser,
        currentUser,
        roleDef,
        activeChapter,
        selectedChapterId: effectiveChapterId,
        setSelectedChapterId,
        selectedGestionId,
        setSelectedGestionId,
        activeSection,
        setActiveSection,
        chapters,
        gestiones,
        members,
        officerships,
        events,
        attendance,
        fees,
        degrees,
        requests,
        communications,
        auditLogs,
        pendingValidation,
        unverifiedDirectoryMembers,
        toast,
        showToast,
        updateMemberClassification,
        loginWithDeMolayCard,
        completeInitialPasswordChange,
        enterDemoMode,
        switchDemoRole,
        logout,
        submitRequest,
        reviewRequest,
        confirmEvent,
        createEvent,
        updateEventImage,
        reportFeePayment,
        verifyFeePayment,
        createFee,
        generateAutomaticPrimaxFees,
        updateChapterPresidentContact,
        recordAttendance,
        registerDegree,
        openNewGestion,
        publishCommunication,
      }}
    >
      {children}
    </PortalContext.Provider>
  );
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal debe usarse dentro de PortalProvider');
  return ctx;
}
