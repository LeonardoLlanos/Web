import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import {
  fetchInitiationContextApi,
  generateInitiationPapersApi,
  saveInitiationDraftApi,
  verifyInitiationMemberApi,
} from '../../services/apiClient';
import {
  canAccessInitiationPapers,
  OFFICIAL_CHAPTER_METADATA,
  type GeneratedInitiationFile,
  type InitiationCandidateInput,
  type InitiationContextResponse,
  type InitiationDepositInfo,
  type InitiationGenerationResponse,
  type InitiationHistoryRecord,
  type InitiationOfficialSponsor,
  type StoredForasteroRecord,
} from '../../types/portal';

// Exclusivamente las 4 imágenes proporcionadas para «Papeles para la Iniciación»
const INITIATION_CAROUSEL_SLIDES = [
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.30.14_PM__1__adf1ab80.jpeg',
    alt: 'Hermanos DeMolay Cochabamba en ceremonia de iniciación',
    caption: 'Ingreso formal de nuevos hermanos a la Orden DeMolay en Cochabamba',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.34.19_PM__3__80f50804.jpeg',
    alt: 'Ceremonia capitular y hermandad en el templo',
    caption: 'Acompañamiento ritual y formación desde el Grado Iniciático',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.34.19_PM__2__a6f8f175.jpeg',
    alt: 'Oficialidad y nuevos iniciáticos del capítulo',
    caption: 'Documentación oficial integrada con rigor y fidelidad institucional',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-02_at_3.24.23_PM__1__f3c94573.jpeg',
    alt: 'Capítulo DeMolay reunido tras sesión solemne',
    caption: 'Orden, respaldo y trazabilidad de cada proceso de iniciación',
  },
];

const WIZARD_STEPS = [
  { num: 1, title: 'Fecha e iniciáticos' },
  { num: 2, title: 'Form. 10 y Asegurados' },
  { num: 3, title: 'Depósitos A-6' },
  { num: 4, title: 'Revisión final' },
] as const;

type WizardStep = 1 | 2 | 3 | 4;
type ModuleViewMode = 'landing' | 'wizard' | 'completed' | 'verification';

const INPUT_BASE_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400/75 placeholder:font-normal outline-none focus:border-[#102A54] transition-colors';

function normalizeSearch(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMmDdYyyy(iso?: string): string {
  if (!iso) return '—';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[2]}/${m[3]}/${m[1]}`;
}

function formatDdMmYy(iso?: string): string {
  if (!iso) return '—';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}-${m[2]}-${m[1].slice(2)}`;
}

function formatDdMmYyyy(iso?: string): string {
  if (!iso) return '—';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatDateTimeEs(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-BO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerBase64Download(base64: string, fileName: string, mimeType: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function createEmptyCandidate(index: number, defaultInitiationDate: string): InitiationCandidateInput {
  return {
    id: `init-cand-${Date.now()}-${index + 1}`,
    forasteroId: undefined,
    nombres: '',
    apellidoPaterno: '',
    apellidoMaterno: '',
    ciNumber: '',
    ciComplement: 'CB',
    birthDate: '',
    initiationDate: defaultInitiationDate,
    mailingAddress: '',
    location: 'Cercado, Cochabamba, 0000',
    email: '',
    parentFullName: '',
    parentIsSeniorDeMolay: false,
    parentMailingAddress: '',
    parentLocation: 'Cercado, Cochabamba, 0000',
    parentEmail: '',
    parentPhone: '',
    sponsorMemberUid: undefined,
    sponsorFullName: '',
    sponsorDemolayId: '',
  };
}

function candidateFromForastero(
  f: StoredForasteroRecord,
  defaultInitiationDate: string,
  sponsors: InitiationOfficialSponsor[]
): InitiationCandidateInput {
  const nombres = [f.primerNombre, f.segundoNombre].filter(Boolean).join(' ').trim();
  const matchedSponsor =
    (f.sponsor?.memberUid && sponsors.find((s) => s.uid === f.sponsor.memberUid)) ||
    (f.sponsor?.memberIdNumber &&
      sponsors.find(
        (s) =>
          s.demolayCard &&
          s.demolayCard.replace(/\s+/g, '') === f.sponsor.memberIdNumber.replace(/\s+/g, '')
      )) ||
    (f.sponsor?.fullName &&
      sponsors.find((s) => normalizeSearch(s.displayName) === normalizeSearch(f.sponsor.fullName))) ||
    undefined;

  const fatherAddress = f.father?.address?.trim() || f.address?.trim() || '';
  return {
    id: `init-for-${f.id}`,
    forasteroId: f.id,
    nombres,
    apellidoPaterno: f.apellidoPaterno || '',
    apellidoMaterno: f.apellidoMaterno || '',
    ciNumber: f.ciNumber || '',
    ciComplement: f.ciComplement || 'CB',
    birthDate: f.birthDate || '',
    initiationDate: f.initiationProcess?.initiationDate || defaultInitiationDate,
    mailingAddress: f.address || '',
    location: 'Cercado, Cochabamba, 0000',
    email: f.email || '',
    parentFullName: f.father?.fullName || '',
    parentIsSeniorDeMolay: Boolean(f.father?.isSeniorDeMolay),
    parentMailingAddress: fatherAddress,
    parentLocation: 'Cercado, Cochabamba, 0000',
    parentEmail: f.father?.email || '',
    parentPhone: f.father?.phone || f.mother?.phone || f.phone || '',
    sponsorMemberUid: matchedSponsor?.uid || f.sponsor?.memberUid || undefined,
    sponsorFullName: matchedSponsor?.displayName || f.sponsor?.fullName || '',
    sponsorDemolayId: matchedSponsor?.demolayCard || f.sponsor?.memberIdNumber || '',
  };
}

function formatCandidateDisplayName(c: InitiationCandidateInput): string {
  return [c.nombres, c.apellidoPaterno, c.apellidoMaterno].filter(Boolean).join(' ').trim() || 'Iniciático sin nombre';
}

function isCandidateComplete(c: InitiationCandidateInput, fallbackInitDate: string): boolean {
  return Boolean(
    c.nombres.trim() &&
      c.apellidoPaterno.trim() &&
      c.ciNumber.trim() &&
      /^\d{4}-\d{2}-\d{2}$/.test(c.birthDate.trim()) &&
      /^\d{4}-\d{2}-\d{2}$/.test((c.initiationDate || fallbackInitDate).trim()) &&
      c.mailingAddress.trim() &&
      c.location.trim() &&
      c.email.trim() &&
      c.parentFullName.trim() &&
      c.parentMailingAddress.trim() &&
      c.parentLocation.trim() &&
      c.sponsorFullName.trim()
  );
}

function getForasteroStatusBadge(status: StoredForasteroRecord['status']) {
  switch (status) {
    case 'iniciado_verificado':
      return {
        label: 'Iniciado e Incorporado',
        cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'documentacion_iniciacion':
      return {
        label: 'Documentación Lista',
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'no_iniciado':
      return {
        label: 'No Iniciado',
        cls: 'bg-slate-100 text-slate-700 border-slate-300',
      };
    case 'pendiente_iniciacion':
      return {
        label: 'Pendiente Iniciación',
        cls: 'bg-blue-50 text-blue-800 border-blue-200',
      };
    default:
      return {
        label: 'En Balotaje',
        cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
  }
}

export function InitiationPapersView() {
  const { currentUser, isDemoMode, showToast } = usePortal();
  const hasAccess = canAccessInitiationPapers(currentUser);

  const [viewMode, setViewMode] = useState<ModuleViewMode>('landing');
  const [step, setStep] = useState<WizardStep>(1);
  const [slideIdx, setSlideIdx] = useState(0);

  const [loadingCtx, setLoadingCtx] = useState(true);
  const [ctxError, setCtxError] = useState('');
  const [contextData, setContextData] = useState<InitiationContextResponse | null>(null);

  // Process state
  const [initiationDate, setInitiationDate] = useState<string>(getTodayIso());
  const [candidates, setCandidates] = useState<InitiationCandidateInput[]>([]);
  const [activeCandIndex, setActiveCandIndex] = useState<number>(0);

  const [deposit, setDeposit] = useState<InitiationDepositInfo>({
    date: getTodayIso(),
    time: '',
    city: 'Cochabamba',
    receiptNumber: '',
    amount: '',
    chapterId: currentUser?.activeChapterId || 'cap-primax-75003',
    responsibleName: '',
    receiptImageBase64: undefined,
    receiptFileName: undefined,
  });

  // Search states
  const [forasteroSearch, setForasteroSearch] = useState('');
  const [sponsorSearchOpen, setSponsorSearchOpen] = useState(false);

  // Action states
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [genResult, setGenResult] = useState<InitiationGenerationResponse | null>(null);

  // Verification modal state (Part 6)
  const [verificationFilter, setVerificationFilter] = useState<
    'pendientes' | 'verificados' | 'no_iniciados' | 'todos'
  >('pendientes');
  const [verifyTarget, setVerifyTarget] = useState<StoredForasteroRecord | null>(null);
  const [verifyMode, setVerifyMode] = useState<'iniciado' | 'no_iniciado'>('iniciado');
  const [verifyInitDate, setVerifyInitDate] = useState('');
  const [verifyDemolayId, setVerifyDemolayId] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [confirmReceived, setConfirmReceived] = useState(false);
  const [confirmDataReviewed, setConfirmDataReviewed] = useState(false);
  const [confirmChapterConfirmed, setConfirmChapterConfirmed] = useState(false);
  const [verifyingSubmit, setVerifyingSubmit] = useState(false);
  const [verifyConflictError, setVerifyConflictError] = useState<string | null>(null);

  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-advance carousel smoothly without user interaction
  useEffect(() => {
    if (viewMode !== 'landing') return undefined;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % INITIATION_CAROUSEL_SLIDES.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [viewMode]);

  const loadContext = async (hydrateDraftIfEmpty = false) => {
    if (!currentUser || !hasAccess) return;
    setLoadingCtx(true);
    setCtxError('');
    try {
      const resp = await fetchInitiationContextApi({
        isDemo: isDemoMode,
        demoRole: currentUser.role,
        demoChapterId: currentUser.activeChapterId,
        demoDisplayName: currentUser.displayName,
      });
      if (!resp.ok) {
        setCtxError(resp.error || 'No se pudo cargar el contexto del módulo de iniciación.');
        return;
      }
      setContextData(resp);
      setDeposit((prev) => ({
        ...prev,
        chapterId: prev.chapterId || resp.chapter?.id || currentUser.activeChapterId,
        responsibleName: prev.responsibleName || resp.defaultResponsibleName || '',
      }));

      if (hydrateDraftIfEmpty && resp.draft) {
        hydrateFromDraft(resp);
      }
    } catch {
      setCtxError('Error de conexión al consultar los datos oficiales de tu capítulo.');
    } finally {
      setLoadingCtx(false);
    }
  };

  useEffect(() => {
    loadContext(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid, currentUser?.role, currentUser?.activeChapterId, isDemoMode]);

  const hydrateFromDraft = (ctx: InitiationContextResponse) => {
    if (!ctx.draft) return;
    setInitiationDate(ctx.draft.initiationDate || getTodayIso());
    setCandidates(ctx.draft.candidates || []);
    setActiveCandIndex(0);
    setDeposit({
      date: ctx.draft.deposit.date || getTodayIso(),
      time: ctx.draft.deposit.time || '',
      city: ctx.draft.deposit.city || 'Cochabamba',
      receiptNumber: ctx.draft.deposit.receiptNumber || '',
      amount: ctx.draft.deposit.amount || '',
      chapterId: ctx.draft.deposit.chapterId || ctx.chapter?.id || currentUser?.activeChapterId || 'cap-primax-75003',
      responsibleName: ctx.draft.deposit.responsibleName || ctx.defaultResponsibleName || '',
      receiptImageBase64: ctx.receiptImageBase64 || undefined,
      receiptFileName: ctx.draft.deposit.receiptFileName,
      receiptImageFile: ctx.draft.deposit.receiptImageFile,
    });
    setLastSavedAt(ctx.draft.updatedAt);
  };

  const savedForasteros = useMemo(() => contextData?.savedForasteros || [], [contextData]);
  const officialSponsors = useMemo(() => contextData?.officialSponsors || [], [contextData]);
  const historyList = useMemo<InitiationHistoryRecord[]>(
    () => contextData?.history || [],
    [contextData]
  );

  const selectedForasteroIds = useMemo(
    () => new Set(candidates.map((c) => c.forasteroId).filter(Boolean) as string[]),
    [candidates]
  );

  const filteredForasteros = useMemo(() => {
    const q = normalizeSearch(forasteroSearch);
    const list = savedForasteros.filter((f) => f.status !== 'iniciado_verificado');
    if (!q) return list;
    return list.filter((f) => {
      const hay = normalizeSearch(
        `${f.fullName} ${f.ciFormatted} ${f.ciNumber} ${f.sponsor?.fullName || ''}`
      );
      return hay.includes(q);
    });
  }, [savedForasteros, forasteroSearch]);

  const pendingVerificationCount = useMemo(
    () =>
      savedForasteros.filter(
        (f) =>
          Boolean(f.initiationProcess?.docsGeneratedAt) &&
          f.status !== 'iniciado_verificado' &&
          f.status !== 'no_iniciado'
      ).length,
    [savedForasteros]
  );

  const verificationRows = useMemo(() => {
    return savedForasteros.filter((f) => {
      if (verificationFilter === 'pendientes') {
        return (
          Boolean(f.initiationProcess?.docsGeneratedAt) &&
          f.status !== 'iniciado_verificado' &&
          f.status !== 'no_iniciado'
        );
      }
      if (verificationFilter === 'verificados') {
        return f.status === 'iniciado_verificado';
      }
      if (verificationFilter === 'no_iniciados') {
        return f.status === 'no_iniciado';
      }
      return true;
    });
  }, [savedForasteros, verificationFilter]);

  const activeCandidate = candidates[activeCandIndex] || null;

  const filteredSponsors = useMemo(() => {
    if (!activeCandidate) return [];
    const q = normalizeSearch(activeCandidate.sponsorFullName || '');
    if (!q) return officialSponsors.slice(0, 12);
    return officialSponsors
      .filter((s) => {
        const hay = normalizeSearch(`${s.displayName} ${s.demolayCard || ''} ${s.degree || ''}`);
        return hay.includes(q);
      })
      .slice(0, 14);
  }, [officialSponsors, activeCandidate]);

  if (!hasAccess) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-[#c8102e] mx-auto" />
        <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
          Acceso restringido a autoridades del capítulo
        </h2>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          El módulo «Papeles para la Iniciación» está habilitado exclusivamente para Maestre
          Consejero, Escriba, Consejo Consultivo y Presidente del Consejo Consultivo dentro de su
          propio capítulo.
        </p>
      </div>
    );
  }

  const chapterMeta =
    contextData?.chapter ||
    (currentUser?.activeChapterId ? OFFICIAL_CHAPTER_METADATA[currentUser.activeChapterId] : undefined);

  const handleStartFreshOrResume = (resumeDraft: boolean) => {
    setGenError('');
    setGenResult(null);
    if (resumeDraft && contextData?.draft) {
      hydrateFromDraft(contextData);
    } else if (candidates.length === 0) {
      setInitiationDate(getTodayIso());
      setDeposit({
        date: getTodayIso(),
        time: '',
        city: 'Cochabamba',
        receiptNumber: '',
        amount: '',
        chapterId: chapterMeta?.id || currentUser?.activeChapterId || 'cap-primax-75003',
        responsibleName: contextData?.defaultResponsibleName || '',
        receiptImageBase64: undefined,
        receiptFileName: undefined,
      });
    }
    setStep(1);
    setViewMode('wizard');
  };

  const handleAddForastero = (f: StoredForasteroRecord) => {
    if (selectedForasteroIds.has(f.id)) {
      showToast('Este forastero ya fue añadido al proceso actual.', 'info');
      return;
    }
    if (candidates.length >= 36) {
      showToast('El límite máximo por proceso es de 36 iniciáticos.', 'error');
      return;
    }
    const mapped = candidateFromForastero(f, initiationDate, officialSponsors);
    setCandidates((prev) => [...prev, mapped]);
    showToast(`Se cargaron los datos de ${f.fullName} desde la base de forasteros.`, 'success');
  };

  const handleAddManualCandidate = () => {
    if (candidates.length >= 36) {
      showToast('El límite máximo por proceso es de 36 iniciáticos.', 'error');
      return;
    }
    const created = createEmptyCandidate(candidates.length, initiationDate);
    setCandidates((prev) => [...prev, created]);
    setActiveCandIndex(candidates.length);
  };

  const handleRemoveCandidate = (idx: number) => {
    setCandidates((prev) => prev.filter((_, i) => i !== idx));
    setActiveCandIndex((prev) => Math.max(0, Math.min(prev, candidates.length - 2)));
  };

  const updateCandidateField = <K extends keyof InitiationCandidateInput>(
    idx: number,
    field: K,
    value: InitiationCandidateInput[K]
  ) => {
    setCandidates((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, [field]: value } : c))
    );
  };

  const handleSyncInitiationDate = (nextDate: string) => {
    setInitiationDate(nextDate);
    setCandidates((prev) =>
      prev.map((c) => ({
        ...c,
        initiationDate: c.initiationDate && c.initiationDate !== initiationDate ? c.initiationDate : nextDate,
      }))
    );
  };

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4.5 * 1024 * 1024) {
      showToast('La imagen del comprobante no debe superar los 4.5 MB.', 'error');
      return;
    }
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      showToast('Adjunta el comprobante en formato PNG o JPG/JPEG.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDeposit((prev) => ({
        ...prev,
        receiptImageBase64: String(reader.result || ''),
        receiptFileName: file.name,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDraft = async (silent = false) => {
    if (!currentUser) return;
    setSavingDraft(true);
    try {
      const resp = await saveInitiationDraftApi({
        initiationDate,
        candidates,
        deposit,
        isDemo: isDemoMode,
        demoRole: currentUser.role,
        demoChapterId: currentUser.activeChapterId,
        demoDisplayName: currentUser.displayName,
      });
      if (!resp.ok) {
        if (!silent) showToast(resp.error || 'No se pudo guardar el borrador.', 'error');
        return;
      }
      if (resp.draft) {
        setLastSavedAt(resp.draft.updatedAt);
        setCandidates(resp.draft.candidates);
      }
      setContextData((prev) =>
        prev
          ? {
              ...prev,
              draft: resp.draft || prev.draft,
              savedForasteros: resp.savedForasteros || prev.savedForasteros,
            }
          : prev
      );
      if (!silent) {
        showToast('Borrador guardado. Podrás salir y retomar el proceso cuando lo necesites.', 'success');
      }
    } catch {
      if (!silent) showToast('Error de conexión al guardar el borrador.', 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  const validationIssues = useMemo(() => {
    const issues: Array<{ step: WizardStep; candIdx?: number; message: string }> = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(initiationDate)) {
      issues.push({ step: 1, message: 'Selecciona una fecha de iniciación válida.' });
    }
    if (candidates.length === 0) {
      issues.push({
        step: 1,
        message: 'Agrega al menos un iniciático desde la base de forasteros o manualmente.',
      });
    }
    candidates.forEach((c, idx) => {
      const label = formatCandidateDisplayName(c);
      if (!c.nombres.trim() || !c.apellidoPaterno.trim()) {
        issues.push({ step: 2, candIdx: idx, message: `${label}: completa nombres y apellido paterno.` });
      }
      if (!c.ciNumber.trim()) {
        issues.push({ step: 2, candIdx: idx, message: `${label}: falta el número de C.I. (requerido para Planilla A-13).` });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.birthDate.trim())) {
        issues.push({ step: 2, candIdx: idx, message: `${label}: falta la fecha de nacimiento válida.` });
      }
      if (!c.mailingAddress.trim() || !c.location.trim() || !c.email.trim()) {
        issues.push({
          step: 2,
          candIdx: idx,
          message: `${label}: completa dirección, ubicación y correo electrónico para Formulario 10.`,
        });
      }
      if (!c.parentFullName.trim() || !c.parentMailingAddress.trim() || !c.parentLocation.trim()) {
        issues.push({
          step: 2,
          candIdx: idx,
          message: `${label}: completa nombre, dirección y ubicación del padre/tutor.`,
        });
      }
      if (!c.sponsorFullName.trim()) {
        issues.push({
          step: 2,
          candIdx: idx,
          message: `${label}: selecciona o registra el padrino (First Line Signer).`,
        });
      }
    });

    if (!/^\d{4}-\d{2}-\d{2}$/.test(deposit.date.trim())) {
      issues.push({ step: 3, message: 'Control de Depósitos A-6: indica una fecha de depósito válida.' });
    }
    if (!deposit.time.trim()) {
      issues.push({ step: 3, message: 'Control de Depósitos A-6: indica la hora del depósito.' });
    }
    if (!deposit.receiptNumber.trim()) {
      issues.push({ step: 3, message: 'Control de Depósitos A-6: indica el número de comprobante.' });
    }
    if (!deposit.amount.trim()) {
      issues.push({ step: 3, message: 'Control de Depósitos A-6: indica el monto depositado.' });
    }
    if (!deposit.responsibleName.trim()) {
      issues.push({ step: 3, message: 'Control de Depósitos A-6: indica el nombre del responsable.' });
    }
    if (!deposit.receiptImageBase64 && !deposit.receiptImageFile) {
      issues.push({
        step: 3,
        message: 'Control de Depósitos A-6: adjunta la imagen del comprobante de depósito.',
      });
    }
    return issues;
  }, [initiationDate, candidates, deposit]);

  const handleGenerateAll = async () => {
    if (!currentUser) return;
    if (validationIssues.length > 0) {
      setGenError(validationIssues[0].message);
      return;
    }
    setGenerating(true);
    setGenError('');
    try {
      const resp = await generateInitiationPapersApi({
        initiationDate,
        candidates,
        deposit,
        isDemo: isDemoMode,
        demoRole: currentUser.role,
        demoChapterId: currentUser.activeChapterId,
        demoDisplayName: currentUser.displayName,
      });
      if (!resp.ok || !resp.files) {
        setGenError(resp.error || 'No se pudieron generar los documentos de iniciación.');
        return;
      }

      setGenResult(resp);
      setContextData((prev) =>
        prev
          ? {
              ...prev,
              savedForasteros: resp.savedForasteros || prev.savedForasteros,
              history: resp.history || prev.history,
            }
          : prev
      );
      setViewMode('completed');
      showToast('Documentación de iniciación generada correctamente.', 'success');

      // Dispara descargas automáticas escalonadas de todos los archivos generados
      resp.files.forEach((file, idx) => {
        window.setTimeout(() => {
          triggerBase64Download(file.base64, file.fileName, file.mimeType);
        }, idx * 450);
      });
    } catch {
      setGenError('Error de conexión al generar los documentos oficiales.');
    } finally {
      setGenerating(false);
    }
  };

  const openVerificationModal = (
    forastero: StoredForasteroRecord,
    mode: 'iniciado' | 'no_iniciado'
  ) => {
    setVerifyTarget(forastero);
    setVerifyMode(mode);
    setVerifyInitDate(forastero.initiationProcess?.initiationDate || initiationDate || getTodayIso());
    setVerifyDemolayId(forastero.initiationProcess?.assignedDemolayId || '');
    setVerifyNotes('');
    setConfirmReceived(false);
    setConfirmDataReviewed(false);
    setConfirmChapterConfirmed(false);
    setVerifyConflictError(null);
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !verifyTarget) return;

    if (verifyMode === 'iniciado') {
      if (!confirmReceived || !confirmDataReviewed || !confirmChapterConfirmed) {
        setVerifyConflictError(
          'Debes marcar las tres confirmaciones obligatorias antes de incorporar a la Base de Datos general.'
        );
        return;
      }
    }

    setVerifyingSubmit(true);
    setVerifyConflictError(null);
    try {
      const resp = await verifyInitiationMemberApi({
        forasteroId: verifyTarget.id,
        decision: verifyMode,
        confirmReceivedInitiation: confirmReceived,
        confirmDataReviewed,
        confirmChapterConfirmed,
        initiationDate: verifyInitDate,
        assignedDemolayId: verifyDemolayId.trim() || undefined,
        notes: verifyNotes.trim() || undefined,
        isDemo: isDemoMode,
        demoRole: currentUser.role,
        demoChapterId: currentUser.activeChapterId,
        demoDisplayName: currentUser.displayName,
      });

      if (!resp.ok) {
        setVerifyConflictError(
          resp.error || 'No se pudo completar la verificación individual.'
        );
        if (resp.savedForasteros || resp.history) {
          setContextData((prev) =>
            prev
              ? {
                  ...prev,
                  savedForasteros: resp.savedForasteros || prev.savedForasteros,
                  history: resp.history || prev.history,
                }
              : prev
          );
        }
        return;
      }

      setContextData((prev) =>
        prev
          ? {
              ...prev,
              savedForasteros: resp.savedForasteros || prev.savedForasteros,
              history: resp.history || prev.history,
            }
          : prev
      );
      setVerifyTarget(null);
      if (verifyMode === 'iniciado') {
        showToast(
          `${verifyTarget.fullName} fue verificado e incorporado a la Base de Datos oficial del capítulo.`,
          'success'
        );
      } else {
        showToast(
          `${verifyTarget.fullName} se conserva únicamente en la Base de Datos de Forasteros como «No Iniciado».`,
          'info'
        );
      }
    } catch {
      setVerifyConflictError('Error de conexión al registrar la verificación.');
    } finally {
      setVerifyingSubmit(false);
    }
  };

  // Computed A-10 / A-13 / A-6 checks on completed screen (§5.1)
  const completedFiles: GeneratedInitiationFile[] = genResult?.files || [];
  const generatedA10Files = completedFiles.filter((f) => f.docType === 'a10');
  const generatedA13File = completedFiles.find((f) => f.docType === 'a13');
  const generatedA6File = completedFiles.find((f) => f.docType === 'a6');

  const depositChapterMeta = OFFICIAL_CHAPTER_METADATA[deposit.chapterId] || chapterMeta;

  return (
    <div className="space-y-6">
      {/* =================================================================== */}
      {/* VIEW 1: LANDING / PORTADA CON CARRUSEL AUTOMÁTICO                   */}
      {/* =================================================================== */}
      {viewMode === 'landing' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9A7418]">
                Documentación Oficial Capitular
              </p>
              <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#102A54] mt-1">
                Papeles para la Iniciación
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                {chapterMeta?.fullName || 'Capítulo DeMolay'} · {chapterMeta?.city || 'Cochabamba'},{' '}
                {chapterMeta?.state || 'Bolivia'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setViewMode('verification')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#102A54] shadow-2xs transition-colors"
              >
                <UserCheck className="w-4 h-4 text-[#9A7418]" />
                <span>Verificación de Iniciados</span>
                {pendingVerificationCount > 0 && (
                  <span className="ml-0.5 px-2 py-0.5 rounded-full bg-[#c8102e] text-white text-[11px] font-bold font-mono-num">
                    {pendingVerificationCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {ctxError && (
            <div
              role="alert"
              className="p-4 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800 flex items-center gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{ctxError}</span>
            </div>
          )}

          {/* Carrusel automático con transición fluida usando exclusivamente las 4 imágenes V.6 */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="relative w-full h-[290px] sm:h-[390px] md:h-[440px] bg-[#0B1F3F] overflow-hidden">
              {INITIATION_CAROUSEL_SLIDES.map((slide, idx) => {
                const isActive = idx === slideIdx;
                return (
                  <div
                    key={slide.src}
                    aria-hidden={!isActive}
                    className={`absolute inset-0 transition-all duration-700 ease-in-out ${
                      isActive ? 'opacity-100 scale-100 z-10' : 'opacity-0 scale-105 z-0 pointer-events-none'
                    }`}
                  >
                    <img
                      src={slide.src}
                      alt={slide.alt}
                      className="w-full h-full object-cover object-center"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#091A36]/85 via-[#091A36]/20 to-transparent" />
                    <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                      <p className="text-sm sm:text-base font-medium text-white drop-shadow-sm max-w-2xl">
                        {slide.caption}
                      </p>
                      <span className="hidden sm:inline-block text-[11px] font-mono-num text-[#F2D872] bg-[#091A36]/70 px-2.5 py-1 rounded-lg border border-white/15">
                        {idx + 1} / {INITIATION_CAROUSEL_SLIDES.length}
                      </span>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  setSlideIdx(
                    (prev) => (prev - 1 + INITIATION_CAROUSEL_SLIDES.length) % INITIATION_CAROUSEL_SLIDES.length
                  )
                }
                aria-label="Imagen anterior"
                className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#091A36]/55 hover:bg-[#091A36]/80 text-white grid place-items-center transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev + 1) % INITIATION_CAROUSEL_SLIDES.length)}
                aria-label="Imagen siguiente"
                className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#091A36]/55 hover:bg-[#091A36]/80 text-white grid place-items-center transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                {INITIATION_CAROUSEL_SLIDES.map((s, idx) => (
                  <button
                    key={s.src}
                    type="button"
                    aria-label={`Ver imagen ${idx + 1}`}
                    onClick={() => setSlideIdx(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === slideIdx ? 'w-7 bg-[#F2D872]' : 'w-2 bg-white/50 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Botón central principal */}
            <div className="px-6 py-7 text-center bg-gradient-to-b from-white to-slate-50/70 space-y-5">
              <div className="max-w-2xl mx-auto space-y-1.5">
                <p className="text-sm text-slate-600">
                  Prepara en un solo flujo ordenado el{' '}
                  <strong className="text-[#102A54]">Formulario 10 (A-10)</strong>, la{' '}
                  <strong className="text-[#102A54]">Planilla de Asegurados (A-13)</strong> y el{' '}
                  <strong className="text-[#102A54]">Control de Depósitos (A-6)</strong>, reutilizando
                  automáticamente la base de forasteros y el padrón oficial de tu capítulo.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={loadingCtx}
                  onClick={() => handleStartFreshOrResume(false)}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white font-semibold text-sm shadow-md transition-all disabled:opacity-60"
                >
                  {loadingCtx ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileText className="w-4 h-4 text-[#F2D872]" />
                  )}
                  <span>Comienza a hacer los papeles</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {contextData?.draft && (
                  <button
                    type="button"
                    onClick={() => handleStartFreshOrResume(true)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-[#102A54]/25 bg-white hover:bg-slate-50 text-[#102A54] font-semibold text-sm transition-colors"
                  >
                    <RotateCcw className="w-4 h-4 text-[#9A7418]" />
                    <span>
                      Reanudar borrador ({contextData.draft.candidates.length} iniciático
                      {contextData.draft.candidates.length === 1 ? '' : 's'})
                    </span>
                  </button>
                )}
              </div>

              {contextData?.draft && (
                <p className="text-[11px] text-slate-500">
                  Último borrador guardado el {formatDateTimeEs(contextData.draft.updatedAt)} por{' '}
                  {contextData.draft.updatedByName}.
                </p>
              )}
            </div>
          </div>

          {/* Resumen institucional de los 3 documentos */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#102A54] font-semibold text-sm">
                <FileText className="w-4 h-4 text-[#c8102e]" />
                <span>Formulario 10 (A-10)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Plantilla oficial en PDF, hasta 4 iniciáticos por archivo, fechas MM/DD/YYYY, padrino
                conectado a la base oficial y página 2 íntegra.
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#102A54] font-semibold text-sm">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                <span>Planilla de Asegurados (A-13)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Archivo Excel editable con formato oficial completo, autocompletado desde el proceso
                sin duplicar carga de datos.
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#102A54] font-semibold text-sm">
                <FileSpreadsheet className="w-4 h-4 text-[#9A7418]" />
                <span>Control de Depósitos (A-6)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Excel editable con marca automática en INICIACIÓN, concepto calculado y comprobante
                incrustado en su recuadro exacto.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: FLUJO GUIADO UNIFICADO (4 PASOS + GUARDADO DE BORRADOR)     */}
      {/* =================================================================== */}
      {viewMode === 'wizard' && (
        <div className="space-y-5">
          {/* Header del flujo */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setViewMode('landing')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Portada</span>
                </button>
                <div>
                  <h2 className="font-serif-display text-lg sm:text-xl font-bold text-[#102A54]">
                    Papeles para la Iniciación
                  </h2>
                  <p className="text-xs text-slate-500">
                    {chapterMeta?.fullName} · {candidates.length} iniciático
                    {candidates.length === 1 ? '' : 's'} ·{' '}
                    {Math.max(1, Math.ceil(candidates.length / 4))} archivo(s) Form. 10
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {lastSavedAt && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Clock className="w-3 h-3" />
                    Guardado {formatDateTimeEs(lastSavedAt)}
                  </span>
                )}
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => handleSaveDraft(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#102A54]/25 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#102A54] transition-colors disabled:opacity-60"
                >
                  {savingDraft ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Guardar borrador</span>
                </button>
              </div>
            </div>

            {/* Stepper */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
              {WIZARD_STEPS.map((ws) => {
                const isCurrent = step === ws.num;
                const isPast = step > ws.num;
                return (
                  <button
                    key={ws.num}
                    type="button"
                    onClick={() => setStep(ws.num as WizardStep)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all ${
                      isCurrent
                        ? 'bg-[#102A54] text-white border-[#102A54] shadow-xs'
                        : isPast
                        ? 'bg-emerald-50/70 text-emerald-900 border-emerald-200 hover:bg-emerald-50'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-bold grid place-items-center shrink-0 font-mono-num ${
                        isCurrent
                          ? 'bg-[#F2D872] text-[#102A54]'
                          : isPast
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isPast ? <Check className="w-3.5 h-3.5" /> : ws.num}
                    </span>
                    <span className="text-xs font-semibold truncate">{ws.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {genError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{genError}</span>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* PASO 1: FECHA DE INICIACIÓN Y SELECCIÓN DE INICIÁTICOS          */}
          {/* --------------------------------------------------------------- */}
          {step === 1 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Columna izquierda: Datos del Capítulo + Buscador de Forasteros */}
              <div className="lg:col-span-7 space-y-5">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h3 className="text-sm font-bold text-[#102A54] flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#9A7418]" />
                    <span>Datos del Capítulo y Fecha de Iniciación</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Capítulo (automático)
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={chapterMeta?.shortName || ''}
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Número y Jurisdicción (automático)
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={`N.º ${chapterMeta?.number || ''} · Cochabamba, Bolivia`}
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 font-medium"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="initDateGlobal"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Fecha de Iniciación *
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          id="initDateGlobal"
                          type="date"
                          value={initiationDate}
                          onChange={(e) => handleSyncInitiationDate(e.target.value)}
                          className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 outline-none focus:border-[#102A54]"
                        />
                        <span className="text-xs text-slate-500">
                          Formato Formulario 10:{' '}
                          <strong className="font-mono-num text-[#102A54]">
                            {formatMmDdYyyy(initiationDate)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Buscador conectado a Base de Datos de Forasteros */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#102A54] flex items-center gap-2">
                        <Users className="w-4 h-4 text-[#9A7418]" />
                        <span>Seleccionar desde la Base de Datos de Forasteros</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Reutiliza automáticamente los datos ya registrados en tu capítulo sin volver a escribirlos.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddManualCandidate}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#102A54] text-[#102A54] hover:bg-[#102A54] hover:text-white text-xs font-semibold transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Agregar manualmente</span>
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={forasteroSearch}
                      onChange={(e) => setForasteroSearch(e.target.value)}
                      placeholder="Buscar forastero por nombre, apellidos o C.I...."
                      className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-[#102A54]"
                    />
                  </div>

                  {filteredForasteros.length === 0 ? (
                    <div className="p-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center space-y-2">
                      <p className="text-xs text-slate-600">
                        {savedForasteros.length === 0
                          ? 'Aún no hay forasteros registrados en este capítulo.'
                          : 'No se encontraron forasteros disponibles con ese criterio de búsqueda.'}
                      </p>
                      <button
                        type="button"
                        onClick={handleAddManualCandidate}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102A54] hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Registrar iniciático manualmente</span>
                      </button>
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                      {filteredForasteros.map((f) => {
                        const alreadyAdded = selectedForasteroIds.has(f.id);
                        const badge = getForasteroStatusBadge(f.status);
                        return (
                          <div
                            key={f.id}
                            className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50/80"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <strong className="text-xs font-semibold text-[#102A54] truncate">
                                  {f.fullName}
                                </strong>
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                                C.I.: {f.ciFormatted || 'Sin C.I.'} · Nac.:{' '}
                                {formatDdMmYyyy(f.birthDate)}
                                {f.sponsor?.fullName ? ` · Padrino: ${f.sponsor.fullName}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={alreadyAdded}
                              onClick={() => handleAddForastero(f)}
                              className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                alreadyAdded
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                  : 'bg-[#102A54] text-white hover:bg-[#0B1F3F]'
                              }`}
                            >
                              {alreadyAdded ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Agregado</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Agregar</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Columna derecha: Lista de iniciáticos seleccionados */}
              <div className="lg:col-span-5">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 sticky top-20">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#102A54]">
                      Iniciáticos en este proceso ({candidates.length})
                    </h3>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {candidates.length > 0
                        ? `${Math.ceil(candidates.length / 4)} PDF Form. 10`
                        : 'Máx. 4 por Form. 10'}
                    </span>
                  </div>

                  {candidates.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 text-center text-xs text-slate-500">
                      Selecciona uno o más forasteros de la izquierda o agrega un iniciático
                      manualmente para comenzar.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                      {candidates.map((c, idx) => {
                        const complete = isCandidateComplete(c, initiationDate);
                        return (
                          <div
                            key={c.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="w-5 h-5 rounded-full bg-[#102A54] text-white text-[10px] font-bold grid place-items-center shrink-0 font-mono-num">
                                  {idx + 1}
                                </span>
                                <strong className="text-xs font-semibold text-[#102A54] truncate">
                                  {formatCandidateDisplayName(c)}
                                </strong>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-1 ml-7">
                                {c.forasteroId ? 'Base de Forasteros' : 'Registro manual'} ·{' '}
                                {complete ? (
                                  <span className="text-emerald-700 font-semibold">Datos completos</span>
                                ) : (
                                  <span className="text-amber-700 font-medium">Completar en Paso 2</span>
                                )}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveCandIndex(idx);
                                  setStep(2);
                                }}
                                aria-label="Editar iniciático"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#102A54] hover:bg-white"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveCandidate(idx)}
                                aria-label="Quitar iniciático"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#c8102e] hover:bg-white"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {candidates.length > 4 && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                      Como hay <strong>{candidates.length} iniciáticos</strong>, el sistema dividirá
                      automáticamente el Formulario 10 en{' '}
                      <strong>{Math.ceil(candidates.length / 4)} archivos PDF oficiales</strong> (4
                      por documento). La Planilla A-13 y el Control A-6 incluirán a todos en un solo
                      archivo cada uno.
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex justify-end">
                    <button
                      type="button"
                      disabled={candidates.length === 0}
                      onClick={() => {
                        setActiveCandIndex(0);
                        setStep(2);
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <span>Continuar a Datos del Form. 10 y A-13</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* PASO 2: DATOS FORMULARIO 10 (A-10) Y PLANILLA ASEGURADOS (A-13) */}
          {/* --------------------------------------------------------------- */}
          {step === 2 && (
            <div className="space-y-4">
              {candidates.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
                  <p className="text-sm text-slate-600">
                    Primero agrega al menos un iniciático en el Paso 1.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-4 py-2 rounded-xl bg-[#102A54] text-white text-xs font-semibold"
                  >
                    Ir al Paso 1
                  </button>
                </div>
              ) : (
                <>
                  {/* Selector horizontal de iniciáticos */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-2">
                    {candidates.map((c, idx) => {
                      const active = idx === activeCandIndex;
                      const complete = isCandidateComplete(c, initiationDate);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setActiveCandIndex(idx);
                            setSponsorSearchOpen(false);
                          }}
                          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-[#102A54] text-white border-[#102A54]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span className="font-mono-num">#{idx + 1}</span>
                          <span className="max-w-[160px] truncate">{formatCandidateDisplayName(c)}</span>
                          {complete ? (
                            <CheckCircle2
                              className={`w-3.5 h-3.5 ${active ? 'text-[#F2D872]' : 'text-emerald-600'}`}
                            />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-amber-400" />
                          )}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={handleAddManualCandidate}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-600 hover:border-[#102A54] hover:text-[#102A54]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nuevo</span>
                    </button>
                  </div>

                  {activeCandidate && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A7418]">
                            Iniciático #{activeCandIndex + 1} de {candidates.length} · Hoja Form. 10{' '}
                            {Math.floor(activeCandIndex / 4) + 1}
                          </p>
                          <h3 className="font-serif-display text-lg font-bold text-[#102A54]">
                            {formatCandidateDisplayName(activeCandidate)}
                          </h3>
                        </div>
                        {activeCandidate.forasteroId && (
                          <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-800">
                            Vinculado a Base de Forasteros
                          </span>
                        )}
                      </div>

                      {/* Bloque A: Identidad y Asegurados */}
                      <div className="space-y-3">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                          1. Identificación del Iniciático (Formulario 10 y Planilla A-13)
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Nombres *
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.nombres}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'nombres', e.target.value)
                              }
                              placeholder="Ej. Alejandro Gabriel"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Apellido Paterno *
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.apellidoPaterno}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'apellidoPaterno', e.target.value)
                              }
                              placeholder="Ej. Bazoaldo"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Apellido Materno
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.apellidoMaterno}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'apellidoMaterno', e.target.value)
                              }
                              placeholder="Ej. Foronda"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              N.º Cédula de Identidad (A-13) *
                            </label>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={activeCandidate.ciNumber}
                                onChange={(e) =>
                                  updateCandidateField(activeCandIndex, 'ciNumber', e.target.value)
                                }
                                placeholder="Ej. 12345678"
                                className={INPUT_BASE_CLASS}
                              />
                              <input
                                type="text"
                                value={activeCandidate.ciComplement || ''}
                                onChange={(e) =>
                                  updateCandidateField(activeCandIndex, 'ciComplement', e.target.value)
                                }
                                placeholder="CB"
                                className="w-20 h-10 px-2.5 rounded-lg border border-slate-300 bg-white text-sm text-center outline-none focus:border-[#102A54]"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Fecha de Nacimiento *
                            </label>
                            <input
                              type="date"
                              value={activeCandidate.birthDate}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'birthDate', e.target.value)
                              }
                              className={INPUT_BASE_CLASS}
                            />
                            <p className="text-[10px] text-slate-500 mt-1 font-mono-num">
                              Form. 10: {formatMmDdYyyy(activeCandidate.birthDate)} · A-13:{' '}
                              {formatDdMmYy(activeCandidate.birthDate)}
                            </p>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Fecha de Iniciación (Initiatory) *
                            </label>
                            <input
                              type="date"
                              value={activeCandidate.initiationDate || initiationDate}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'initiationDate', e.target.value)
                              }
                              className={INPUT_BASE_CLASS}
                            />
                            <p className="text-[10px] text-slate-500 mt-1 font-mono-num">
                              Form. 10: {formatMmDdYyyy(activeCandidate.initiationDate || initiationDate)}{' '}
                              (DeMolay queda en blanco)
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Bloque B: Contacto del iniciático */}
                      <div className="space-y-3 pt-4 border-t border-slate-100">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                          2. Domicilio y Contacto del Iniciático (Formulario 10)
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Mailing Address (Dirección) *
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.mailingAddress}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'mailingAddress', e.target.value)
                              }
                              placeholder="Calle / Av. y número"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Location (Ciudad / Estado / CP) *
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.location}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'location', e.target.value)
                              }
                              placeholder="Cercado, Cochabamba, 0000"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Correo electrónico (E-mail) *
                            </label>
                            <input
                              type="email"
                              value={activeCandidate.email}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'email', e.target.value)
                              }
                              placeholder="correo@ejemplo.com"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Bloque C: Datos del Padre / Tutor */}
                      <div className="space-y-3 pt-4 border-t border-slate-100">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                            3. Padre o Tutor (Parent / Guardian — Formulario 10)
                          </h4>
                          <button
                            type="button"
                            onClick={() => {
                              updateCandidateField(
                                activeCandIndex,
                                'parentMailingAddress',
                                activeCandidate.mailingAddress
                              );
                              updateCandidateField(
                                activeCandIndex,
                                'parentLocation',
                                activeCandidate.location || 'Cercado, Cochabamba, 0000'
                              );
                            }}
                            className="text-[11px] font-semibold text-[#102A54] hover:underline"
                          >
                            Copiar dirección del iniciático
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Nombre completo del padre / tutor *
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.parentFullName}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'parentFullName', e.target.value)
                              }
                              placeholder="Nombre y apellidos del padre o tutor"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div className="flex items-end pb-1.5">
                            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none p-2.5 rounded-lg border border-slate-200 bg-slate-50 w-full">
                              <input
                                type="checkbox"
                                checked={activeCandidate.parentIsSeniorDeMolay}
                                onChange={(e) =>
                                  updateCandidateField(
                                    activeCandIndex,
                                    'parentIsSeniorDeMolay',
                                    e.target.checked
                                  )
                                }
                                className="w-4 h-4 rounded accent-[#102A54]"
                              />
                              <span className="text-xs font-semibold text-slate-700">
                                ¿El padre es Senior DeMolay?
                              </span>
                            </label>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Dirección del padre / tutor *
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.parentMailingAddress}
                              onChange={(e) =>
                                updateCandidateField(
                                  activeCandIndex,
                                  'parentMailingAddress',
                                  e.target.value
                                )
                              }
                              placeholder="Dirección del padre"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Ubicación del padre / tutor *
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.parentLocation}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'parentLocation', e.target.value)
                              }
                              placeholder="Cercado, Cochabamba, 0000"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Teléfono del padre / tutor
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.parentPhone}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'parentPhone', e.target.value)
                              }
                              placeholder="Ej. 70712345"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Correo del padre / tutor
                            </label>
                            <input
                              type="email"
                              value={activeCandidate.parentEmail}
                              onChange={(e) =>
                                updateCandidateField(activeCandIndex, 'parentEmail', e.target.value)
                              }
                              placeholder="padre@ejemplo.com"
                              className={INPUT_BASE_CLASS}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Bloque D: Padrino / First Line Signer conectado al padrón oficial */}
                      <div className="space-y-3 pt-4 border-t border-slate-100">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                            4. Padrino (Name of First Line Signer &amp; ID# — Formulario 10)
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Busca en tiempo real en la Base de Datos oficial del capítulo para
                            autocompletar el nombre y su ID DeMolay, o escribe manualmente si aplica.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div className="sm:col-span-2 relative">
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Nombre del Padrino (First Line Signer) *
                            </label>
                            <div className="relative">
                              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={activeCandidate.sponsorFullName}
                                onFocus={() => setSponsorSearchOpen(true)}
                                onChange={(e) => {
                                  updateCandidateField(activeCandIndex, 'sponsorFullName', e.target.value);
                                  updateCandidateField(activeCandIndex, 'sponsorMemberUid', undefined);
                                  setSponsorSearchOpen(true);
                                }}
                                placeholder="Buscar hermano o tío oficial por nombre o ID DeMolay..."
                                className="w-full h-10 pl-9 pr-8 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-[#102A54]"
                              />
                              {sponsorSearchOpen && (
                                <button
                                  type="button"
                                  onClick={() => setSponsorSearchOpen(false)}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            {sponsorSearchOpen && filteredSponsors.length > 0 && (
                              <div className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg z-30 divide-y divide-slate-100">
                                {filteredSponsors.map((sp) => (
                                  <button
                                    key={sp.uid}
                                    type="button"
                                    onClick={() => {
                                      updateCandidateField(
                                        activeCandIndex,
                                        'sponsorMemberUid',
                                        sp.uid
                                      );
                                      updateCandidateField(
                                        activeCandIndex,
                                        'sponsorFullName',
                                        sp.displayName
                                      );
                                      updateCandidateField(
                                        activeCandIndex,
                                        'sponsorDemolayId',
                                        sp.demolayCard || ''
                                      );
                                      setSponsorSearchOpen(false);
                                    }}
                                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <strong className="block text-xs font-semibold text-[#102A54] truncate">
                                        {sp.displayName}
                                      </strong>
                                      <span className="text-[11px] text-slate-500">
                                        {sp.degree || 'Miembro oficial'}
                                      </span>
                                    </div>
                                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-mono-num font-semibold text-[#102A54]">
                                      {sp.demolayCard ? `ID ${sp.demolayCard}` : 'Sin ID'}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              ID# del Padrino
                            </label>
                            <input
                              type="text"
                              value={activeCandidate.sponsorDemolayId}
                              onChange={(e) =>
                                updateCandidateField(
                                  activeCandIndex,
                                  'sponsorDemolayId',
                                  e.target.value
                                )
                              }
                              placeholder="Ej. 450854 (si aplica)"
                              className={`${INPUT_BASE_CLASS} font-mono-num`}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Footer navegación entre candidatos y pasos */}
                      <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeCandIndex > 0) {
                              setActiveCandIndex(activeCandIndex - 1);
                            } else {
                              setStep(1);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>
                            {activeCandIndex > 0 ? 'Iniciático anterior' : 'Volver al Paso 1'}
                          </span>
                        </button>

                        <div className="flex items-center gap-2">
                          {activeCandIndex < candidates.length - 1 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveCandIndex(activeCandIndex + 1);
                                setSponsorSearchOpen(false);
                              }}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold"
                            >
                              <span>Siguiente iniciático (#{activeCandIndex + 2})</span>
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setStep(3)}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold"
                            >
                              <span>Continuar a Control de Depósitos A-6</span>
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* PASO 3: CONTROL DE DEPÓSITOS (A-6)                              */}
          {/* --------------------------------------------------------------- */}
          {step === 3 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
                <div>
                  <h3 className="font-serif-display text-lg font-bold text-[#102A54]">
                    Control de Depósitos (Formulario A-6)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Completa los datos de la papeleta y adjunta la imagen del comprobante bancario.
                  </p>
                </div>

                {/* Upload comprobante */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Imagen del Comprobante de Depósito (PNG o JPG) *
                  </label>
                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={handleReceiptFileChange}
                    className="hidden"
                  />
                  <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 flex flex-col sm:flex-row items-center gap-4">
                    {deposit.receiptImageBase64 ? (
                      <img
                        src={deposit.receiptImageBase64}
                        alt="Vista previa del comprobante de depósito"
                        className="w-28 h-28 object-contain rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-28 h-28 rounded-lg border border-slate-200 bg-white grid place-items-center text-slate-400 shrink-0">
                        <ImageIcon className="w-8 h-8" />
                      </div>
                    )}
                    <div className="space-y-2 text-center sm:text-left">
                      <p className="text-xs font-semibold text-[#102A54]">
                        {deposit.receiptFileName
                          ? deposit.receiptFileName
                          : deposit.receiptImageBase64
                          ? 'Comprobante cargado y listo para el A-6'
                          : 'Se colocará automáticamente dentro de «Colar papeleta de depósito aquí»'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Formatos admitidos: PNG, JPG/JPEG · Máx. 4.5 MB.
                      </p>
                      <button
                        type="button"
                        onClick={() => receiptInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {deposit.receiptImageBase64 ? 'Cambiar comprobante' : 'Subir comprobante'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Campos de papeleta */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Fecha del depósito *
                    </label>
                    <input
                      type="date"
                      value={deposit.date}
                      onChange={(e) => setDeposit((p) => ({ ...p, date: e.target.value }))}
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Hora del depósito *
                    </label>
                    <input
                      type="text"
                      value={deposit.time}
                      onChange={(e) => setDeposit((p) => ({ ...p, time: e.target.value }))}
                      placeholder="Ej. 09:42"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Ciudad *
                    </label>
                    <input
                      type="text"
                      value={deposit.city}
                      onChange={(e) => setDeposit((p) => ({ ...p, city: e.target.value }))}
                      placeholder="Cochabamba"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      N.º de Comprobante *
                    </label>
                    <input
                      type="text"
                      value={deposit.receiptNumber}
                      onChange={(e) => setDeposit((p) => ({ ...p, receiptNumber: e.target.value }))}
                      placeholder="Número exacto sin alteraciones"
                      className={`${INPUT_BASE_CLASS} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Monto depositado (Bs.) *
                    </label>
                    <input
                      type="text"
                      value={deposit.amount}
                      onChange={(e) => setDeposit((p) => ({ ...p, amount: e.target.value }))}
                      placeholder="Ej. 2900"
                      className={`${INPUT_BASE_CLASS} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Capítulo indicado en el formulario A-6
                    </label>
                    <select
                      value={deposit.chapterId}
                      onChange={(e) => setDeposit((p) => ({ ...p, chapterId: e.target.value }))}
                      className={INPUT_BASE_CLASS}
                    >
                      {Object.values(OFFICIAL_CHAPTER_METADATA).map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.a6Label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Responsable (Presidente del Consejo Consultivo / Oficial) *
                    </label>
                    <input
                      type="text"
                      value={deposit.responsibleName}
                      onChange={(e) =>
                        setDeposit((p) => ({ ...p, responsibleName: e.target.value }))
                      }
                      placeholder="Nombre completo del responsable"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Volver al Paso 2</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold"
                  >
                    <span>Continuar a Revisión Final</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Resumen automático del A-6 */}
              <div className="lg:col-span-5">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 sticky top-20">
                  <h4 className="text-sm font-bold text-[#102A54]">
                    Valores automáticos del A-6
                  </h4>
                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-800">
                        Concepto generado automáticamente
                      </span>
                      <strong className="block text-sm text-[#102A54] mt-0.5">
                        Derecho por Iniciación x #{candidates.length}
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                        Columna marcada con «X»
                      </span>
                      <strong className="block text-xs text-emerald-900 mt-0.5">
                        INICIACIÓN (columna H) · Elevación permanece en blanco
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Detalle de iniciáticos ({candidates.length})
                      </span>
                      <ul className="space-y-1 text-[11px] text-slate-700">
                        {candidates.map((c, i) => (
                          <li key={c.id} className="flex justify-between gap-2">
                            <span className="truncate">
                              {i + 1}. {c.apellidoPaterno} {c.apellidoMaterno}, {c.nombres}
                            </span>
                            <span className="font-bold text-emerald-700 shrink-0">X (INI)</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* PASO 4: REVISIÓN FINAL DE LOS 3 DOCUMENTOS                      */}
          {/* --------------------------------------------------------------- */}
          {step === 4 && (
            <div className="space-y-5">
              {validationIssues.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Hay {validationIssues.length} campo(s) pendiente(s) antes de generar la
                      documentación:
                    </span>
                  </div>
                  <ul className="space-y-1.5 pl-6 list-disc text-xs text-amber-900">
                    {validationIssues.map((issue, i) => (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{issue.message}</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof issue.candIdx === 'number') setActiveCandIndex(issue.candIdx);
                            setStep(issue.step);
                          }}
                          className="font-semibold underline text-[#102A54]"
                        >
                          Corregir en Paso {issue.step}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Preview 1: Formulario 10 */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#102A54] flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#c8102e]" />
                    <span>
                      1. Formulario 10 (A-10) — {Math.max(1, Math.ceil(candidates.length / 4))}{' '}
                      archivo(s) PDF
                    </span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-xs font-semibold text-[#102A54] hover:underline"
                  >
                    Editar datos
                  </button>
                </div>
                <p className="text-xs text-slate-600">
                  Capítulo: <strong>{chapterMeta?.shortName}</strong> N.º{' '}
                  <strong>{chapterMeta?.number}</strong> · Cochabamba, Bolivia · Número recibiendo
                  Grado Iniciático: <strong>{candidates.length}</strong> · Página 2 oficial
                  intacta.
                </p>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#102A54] text-white text-[11px]">
                        <th className="py-2 px-3">PDF</th>
                        <th className="py-2 px-3">Iniciático</th>
                        <th className="py-2 px-3">Nacimiento</th>
                        <th className="py-2 px-3">Iniciación</th>
                        <th className="py-2 px-3">Padre (Senior DM)</th>
                        <th className="py-2 px-3">Padrino / ID#</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {candidates.map((c, idx) => (
                        <tr key={c.id}>
                          <td className="py-2 px-3 font-mono-num text-slate-500">
                            Parte {Math.floor(idx / 4) + 1}
                          </td>
                          <td className="py-2 px-3 font-semibold text-[#102A54]">
                            {formatCandidateDisplayName(c)}
                          </td>
                          <td className="py-2 px-3 font-mono-num">
                            {formatMmDdYyyy(c.birthDate)}
                          </td>
                          <td className="py-2 px-3 font-mono-num">
                            {formatMmDdYyyy(c.initiationDate || initiationDate)}
                          </td>
                          <td className="py-2 px-3">
                            {c.parentFullName}{' '}
                            {c.parentIsSeniorDeMolay && (
                              <span className="text-[10px] font-bold text-[#9A7418]">(Senior DM)</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {c.sponsorFullName}{' '}
                            {c.sponsorDemolayId && (
                              <span className="font-mono-num text-slate-500">
                                ({c.sponsorDemolayId})
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Preview 2: Planilla de Asegurados A-13 */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#102A54] flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    <span>2. Planilla de Asegurados (A-13) — Excel Editable</span>
                  </h3>
                  <span className="text-[11px] font-mono-num text-slate-500">
                    Planilla de Asegurados (📄A-13-PLANILLA DE ASEGURADOS).xlsx
                  </span>
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#92D050] text-slate-950 font-bold text-[11px]">
                        <th className="py-2 px-2.5 text-center">Nº</th>
                        <th className="py-2 px-2.5">PATERNO</th>
                        <th className="py-2 px-2.5">MATERNO</th>
                        <th className="py-2 px-2.5">NOMBRES</th>
                        <th className="py-2 px-2.5">N° C.I.</th>
                        <th className="py-2 px-2.5">FECHA DE NACIMIENTO</th>
                        <th className="py-2 px-2.5 text-center">CAPÍTULO</th>
                        <th className="py-2 px-2.5">CIUDAD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {candidates.map((c, idx) => (
                        <tr key={c.id}>
                          <td className="py-2 px-2.5 text-center font-mono-num">{idx + 1}</td>
                          <td className="py-2 px-2.5">{c.apellidoPaterno}</td>
                          <td className="py-2 px-2.5">{c.apellidoMaterno}</td>
                          <td className="py-2 px-2.5">{c.nombres}</td>
                          <td className="py-2 px-2.5 font-mono-num">
                            {c.ciNumber}
                            {c.ciComplement ? ` ${c.ciComplement}` : ''}
                          </td>
                          <td className="py-2 px-2.5 font-mono-num">
                            {formatDdMmYy(c.birthDate)}
                          </td>
                          <td className="py-2 px-2.5 text-center font-mono-num">
                            {chapterMeta?.number}
                          </td>
                          <td className="py-2 px-2.5">COCHABAMBA</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Preview 3: Control de Depósitos A-6 */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#102A54] flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#9A7418]" />
                    <span>3. Control de Depósitos + Comprobante (A-6) — Excel Editable</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-xs font-semibold text-[#102A54] hover:underline"
                  >
                    Editar depósito
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-500 block">Fecha / Hora / Ciudad</span>
                    <strong className="text-[#102A54]">
                      {formatDdMmYyyy(deposit.date)} · {deposit.time || '—'} · {deposit.city}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-500 block">N.º Comprobante / Monto</span>
                    <strong className="text-[#102A54] font-mono-num">
                      {deposit.receiptNumber || '—'} · Bs. {deposit.amount || '—'}
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-500 block">Capítulo / Responsable</span>
                    <strong className="text-[#102A54]">
                      {depositChapterMeta?.a6Label} · {deposit.responsibleName || '—'}
                    </strong>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  Concepto automático: <strong>Derecho por Iniciación x #{candidates.length}</strong>{' '}
                  · Columna marcada: <strong>INICIACIÓN («X»)</strong> · Comprobante adjunto:{' '}
                  <strong>{deposit.receiptImageBase64 ? 'Listo' : 'Pendiente'}</strong>.
                </p>
              </div>

              {/* Aviso institucional sobre incorporación controlada */}
              <div className="p-4 rounded-xl bg-[#102A54]/5 border border-[#102A54]/15 text-xs text-slate-700 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#102A54] shrink-0 mt-0.5" />
                <p>
                  Al generar esta documentación, los datos quedan guardados en la{' '}
                  <strong>Base de Datos de Forasteros</strong> de tu capítulo. Ninguna persona pasará
                  automáticamente a la Base de Datos general de miembros oficiales hasta que confirmes
                  individualmente que recibió la iniciación en el panel{' '}
                  <strong>«Verificación de Iniciados»</strong>.
                </p>
              </div>

              {/* Acciones finales */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Volver al Paso 3</span>
                </button>

                <button
                  type="button"
                  disabled={generating || validationIssues.length > 0}
                  onClick={handleGenerateAll}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-sm font-semibold shadow-md transition-colors disabled:opacity-50"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Generando documentación oficial...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-[#F2D872]" />
                      <span>Generar y Descargar Documentación</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 3: CONFIRMACIÓN FINAL (§5.1)                                   */}
      {/* =================================================================== */}
      {viewMode === 'completed' && genResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 max-w-3xl mx-auto space-y-6 shadow-xs">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 grid place-items-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="font-serif-display text-2xl font-bold text-[#102A54]">
              ¡Documentación completada!
            </h2>
            <p className="text-sm text-slate-600">
              Se generaron los archivos oficiales de iniciación para{' '}
              <strong>{genResult.totalCandidates} iniciático(s)</strong> de{' '}
              <strong>{genResult.chapterName}</strong>.
            </p>
          </div>

          {/* Lista de verificación exacta según §5.1 (solo marca los generados efectivamente) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3">
            {generatedA10Files.length > 0 && (
              <div className="flex items-center justify-between gap-3 text-sm font-semibold text-[#102A54]">
                <span>
                  Formulario 10 (📄A-10-form_10)
                  {generatedA10Files.length > 1 ? ` · ${generatedA10Files.length} archivos` : ''}
                </span>
                <span className="text-emerald-700" aria-label="Generado">
                  ✔️
                </span>
              </div>
            )}
            {generatedA13File && (
              <div className="flex items-center justify-between gap-3 text-sm font-semibold text-[#102A54]">
                <span>Planilla de Asegurados (📄A-13-PLANILLA DE ASEGURADOS)</span>
                <span className="text-emerald-700" aria-label="Generado">
                  ✔️
                </span>
              </div>
            )}
            {generatedA6File && (
              <div className="flex items-center justify-between gap-3 text-sm font-semibold text-[#102A54]">
                <span>Control de Depósitos + Comprobante (📄A-6-CONTROL DE DEPÓSITOS)</span>
                <span className="text-emerald-700" aria-label="Generado">
                  ✔️
                </span>
              </div>
            )}
          </div>

          {/* Descargas individuales y paquete ZIP alternativo */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-600">
              Descarga individual de cada archivo (si el navegador bloqueó alguna descarga automática):
            </p>
            <div className="space-y-2">
              {completedFiles.map((file) => (
                <div
                  key={file.key}
                  className="p-3 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <strong className="block text-xs font-semibold text-[#102A54] truncate">
                      {file.fileName}
                    </strong>
                    <span className="text-[11px] text-slate-500 font-mono-num">
                      {formatBytes(file.sizeBytes)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerBase64Download(file.base64, file.fileName, file.mimeType)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#102A54]/25 text-xs font-semibold text-[#102A54] hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar</span>
                  </button>
                </div>
              ))}
            </div>

            {genResult.zipBundle && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() =>
                    genResult.zipBundle &&
                    triggerBase64Download(
                      genResult.zipBundle.base64,
                      genResult.zipBundle.fileName,
                      genResult.zipBundle.mimeType
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#102A54]/10 hover:bg-[#102A54]/15 text-[#102A54] text-xs font-bold transition-colors"
                >
                  <Archive className="w-4 h-4" />
                  <span>
                    Descargar todo junto en paquete ZIP ({formatBytes(genResult.zipBundle.sizeBytes)})
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setViewMode('verification')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#102A54] text-[#102A54] hover:bg-[#102A54] hover:text-white text-xs font-semibold transition-colors"
            >
              <UserCheck className="w-4 h-4" />
              <span>Ir a Verificación de Iniciados</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('landing')}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold transition-colors"
            >
              <span>Cerrar</span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 4: VERIFICACIÓN POST-INICIACIÓN E INCORPORACIÓN CONTROLADA     */}
      {/* =================================================================== */}
      {viewMode === 'verification' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setViewMode('landing')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver</span>
              </button>
              <div>
                <h2 className="font-serif-display text-xl sm:text-2xl font-bold text-[#102A54]">
                  Verificación de Iniciados e Incorporación
                </h2>
                <p className="text-xs text-slate-500">
                  {chapterMeta?.fullName} · Paso controlado desde Forasteros hacia la Base de Datos
                  general
                </p>
              </div>
            </div>
          </div>

          {/* Aviso de las 5 condiciones obligatorias */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex items-start gap-3">
            <ClipboardCheck className="w-5 h-5 text-[#9A7418] shrink-0 mt-0.5" />
            <div className="text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-[#102A54]">
                Incorporación individual verificada a la Base de Datos general
              </p>
              <p>
                Ningún forastero se incorpora automáticamente al generar sus papeles. Solo puede pasar
                a miembro oficial tras verificar individualmente que completó su documentación,
                recibió efectivamente la iniciación, sus datos e identificación fueron revisados y se
                confirmó su pertenencia a este capítulo. Quienes no reciban la iniciación permanecerán
                únicamente en la Base de Datos de Forasteros.
              </p>
            </div>
          </div>

          {/* Filtros */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'pendientes', label: `Pendientes de verificación (${pendingVerificationCount})` },
                    { id: 'verificados', label: 'Iniciados incorporados' },
                    { id: 'no_iniciados', label: 'No iniciados' },
                    { id: 'todos', label: 'Todos los forasteros' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVerificationFilter(tab.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      verificationFilter === tab.id
                        ? 'bg-[#102A54] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {verificationRows.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center text-xs text-slate-500">
                No hay registros en esta categoría para tu capítulo.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#102A54] text-white text-[11px] uppercase">
                      <th className="py-2.5 px-3">Forastero</th>
                      <th className="py-2.5 px-3">C.I. / Nacimiento</th>
                      <th className="py-2.5 px-3">Fecha Iniciación</th>
                      <th className="py-2.5 px-3">Estado</th>
                      <th className="py-2.5 px-3 text-right">Acciones de Verificación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {verificationRows.map((f) => {
                      const badge = getForasteroStatusBadge(f.status);
                      const hasDocs = Boolean(f.initiationProcess?.docsGeneratedAt);
                      const isVerified = f.status === 'iniciado_verificado';
                      return (
                        <tr key={f.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-3">
                            <strong className="block text-[#102A54]">{f.fullName}</strong>
                            {f.initiationProcess?.duplicateReviewFlag && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 mt-0.5">
                                <AlertTriangle className="w-3 h-3" />
                                Revisión manual de posible duplicado
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono-num text-slate-700">
                            <div>{f.ciFormatted || 'Sin C.I.'}</div>
                            <div className="text-[11px] text-slate-500">
                              {formatDdMmYyyy(f.birthDate)}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono-num text-slate-700">
                            {formatDdMmYyyy(f.initiationProcess?.initiationDate)}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            {isVerified && f.initiationProcess?.verifiedAt && (
                              <span className="block text-[10px] text-slate-500 mt-0.5">
                                Verificado {formatDateTimeEs(f.initiationProcess.verifiedAt)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {isVerified ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                En Base de Datos oficial
                              </span>
                            ) : hasDocs ? (
                              <div className="inline-flex flex-wrap justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => openVerificationModal(f, 'iniciado')}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Confirmar Iniciación</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openVerificationModal(f, 'no_iniciado')}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 text-[11px] font-semibold"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>No iniciado</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Requiere generar papeles primero
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Historial de procesos generados */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#102A54] flex items-center gap-2">
              <History className="w-4 h-4 text-[#9A7418]" />
              <span>Historial de Procesos de Iniciación ({historyList.length})</span>
            </h3>
            {historyList.length === 0 ? (
              <p className="text-xs text-slate-500">
                Aún no se han generado procesos de iniciación en este capítulo.
              </p>
            ) : (
              <div className="space-y-3">
                {historyList.map((h) => (
                  <div
                    key={h.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-[#102A54]">
                        Iniciación del {formatDdMmYyyy(h.initiationDate)} · {h.totalCandidates}{' '}
                        iniciático(s)
                      </strong>
                      <span className="text-[11px] text-slate-500">
                        Generado el {formatDateTimeEs(h.generatedAt)} por {h.generatedByName}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-mono-num">
                      Comprobante: {h.depositReceiptNumber} · Monto: Bs. {h.depositAmount} ·
                      Archivos: {h.generatedFiles.map((f) => f.fileName).join(' | ')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL DE VERIFICACIÓN INDIVIDUAL POST-INICIACIÓN (PARTE 6)          */}
      {/* =================================================================== */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-[#102A54] text-white flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#F2D872] font-semibold">
                  {verifyMode === 'iniciado'
                    ? 'Verificación e Incorporación Oficial'
                    : 'Registro de No Iniciado'}
                </p>
                <h3 className="font-serif-display text-lg font-bold">{verifyTarget.fullName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="p-1.5 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitVerification} className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2.5">
                <div>
                  <span className="text-slate-500 block">C.I.</span>
                  <strong className="font-mono-num text-[#102A54]">
                    {verifyTarget.ciFormatted || 'Sin C.I.'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Fecha de nacimiento</span>
                  <strong className="font-mono-num text-[#102A54]">
                    {formatDdMmYyyy(verifyTarget.birthDate)}
                  </strong>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 block">Capítulo destino</span>
                  <strong className="text-[#102A54]">{chapterMeta?.fullName}</strong>
                </div>
              </div>

              {verifyConflictError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>{verifyConflictError}</span>
                </div>
              )}

              {verifyMode === 'iniciado' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Fecha efectiva de iniciación *
                      </label>
                      <input
                        type="date"
                        required
                        value={verifyInitDate}
                        onChange={(e) => setVerifyInitDate(e.target.value)}
                        className={INPUT_BASE_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        ID DeMolay oficial (opcional)
                      </label>
                      <input
                        type="text"
                        value={verifyDemolayId}
                        onChange={(e) => setVerifyDemolayId(e.target.value)}
                        placeholder="Dejar vacío si aún no fue asignado"
                        className={`${INPUT_BASE_CLASS} font-mono-num`}
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <label className="flex items-start gap-2.5 cursor-pointer p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={confirmReceived}
                        onChange={(e) => setConfirmReceived(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#102A54]"
                      />
                      <span className="text-slate-700">
                        Confirmo expresamente que esta persona <strong>recibió el Grado Iniciático</strong>.
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={confirmDataReviewed}
                        onChange={(e) => setConfirmDataReviewed(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#102A54]"
                      />
                      <span className="text-slate-700">
                        He revisado sus datos personales, C.I. y fecha de nacimiento.
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={confirmChapterConfirmed}
                        onChange={(e) => setConfirmChapterConfirmed(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#102A54]"
                      />
                      <span className="text-slate-700">
                        Confirmo su incorporación exclusiva a la Base de Datos de{' '}
                        <strong>{chapterMeta?.shortName}</strong>.
                      </span>
                    </label>
                  </div>
                </>
              ) : (
                <p className="text-slate-600 leading-relaxed">
                  Al confirmar <strong>«No Iniciado»</strong>, esta persona permanecerá registrada
                  únicamente en la Base de Datos de Forasteros y <strong>no será incorporada</strong> a
                  la Base de Datos general de miembros oficiales.
                </p>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Observaciones (opcional)
                </label>
                <input
                  type="text"
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  placeholder="Nota administrativa o de seguimiento"
                  className={INPUT_BASE_CLASS}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setVerifyTarget(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={verifyingSubmit}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white font-semibold disabled:opacity-60 ${
                    verifyMode === 'iniciado'
                      ? 'bg-emerald-700 hover:bg-emerald-800'
                      : 'bg-[#102A54] hover:bg-[#0B1F3F]'
                  }`}
                >
                  {verifyingSubmit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {verifyMode === 'iniciado'
                      ? 'Confirmar e Incorporar'
                      : 'Marcar como No Iniciado'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
