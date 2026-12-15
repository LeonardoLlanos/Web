import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eraser,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  PenTool,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import {
  fetchElevationContextApi,
  generateElevationPapersApi,
  type ElevationContextResponse,
} from '../../services/apiClient';
import {
  canAccessElevationPapers,
  OFFICIAL_CHAPTER_METADATA,
  type ElevationCandidateInput,
  type ElevationDepositInfo,
  type ElevationExamInfo,
  type ElevationGenerationResponse,
  type ElevationModuleInfo,
  type GeneratedElevationFile,
} from '../../types/portal';
import {
  calculateExactAge,
  deduplicateAndSortMembers,
  splitFullNameSpanish,
} from '../../utils/memberSelectors';

const CAROUSEL_SLIDES = [
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.34.19_PM__1__a6f8f175.jpeg',
    alt: 'Ceremonia capitular de la Orden DeMolay Cochabamba',
    caption: 'Solemne vida ritual y fraternidad capitular en Cochabamba',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.34.19_PM_80f50804.jpeg',
    alt: 'Hermanos y tíos del capítulo tras ceremonia oficial',
    caption: 'Formación de jóvenes líderes bajo las siete virtudes cardinales',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-02_at_3.24.23_PM_f3c94573.jpeg',
    alt: 'Hermanos DeMolay reunidos en sesión capitular',
    caption: 'Trabajo capitular ordenado y acompañamiento en cada grado',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.30.14_PM_adf1ab80.jpeg',
    alt: 'Oficialidad y hermanos en el templo capitular',
    caption: 'Documentación oficial preparada con rigor institucional',
  },
];

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const WIZARD_STEPS = [
  { num: 1, title: 'Datos generales' },
  { num: 2, title: 'Candidatos' },
  { num: 3, title: 'Formulario 10' },
  { num: 4, title: 'Depósitos A-6' },
  { num: 5, title: 'Informe y firma' },
  { num: 6, title: 'Revisión final' },
] as const;

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;
type ModuleViewMode = 'landing' | 'wizard' | 'completed';

const INPUT_BASE_CLASS =
  'w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400/70 placeholder:font-normal outline-none focus:border-[#102A54] transition-colors';

function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function createEmptyCandidate(index: number, defaultElevationDate: string): ElevationCandidateInput {
  return {
    id: `cand-${index + 1}`,
    memberUid: undefined,
    demolayCard: undefined,
    nombres: '',
    apellidoPaterno: '',
    apellidoMaterno: '',
    mailingAddress: '',
    location: '',
    email: '',
    parentFullName: '',
    parentIsSeniorDeMolay: false,
    parentMailingAddress: '',
    parentLocation: 'Cercado, Cochabamba, 0000',
    parentEmail: '',
    parentPhone: '',
    birthDate: '',
    initiationDate: '',
    initiationDateFromDb: false,
    elevationDate: defaultElevationDate,
    examScore: '',
  };
}

function createEmptyModule(year: string): ElevationModuleInfo {
  return {
    date: '',
    day: '',
    month: '',
    year,
    time: '',
    instructorName: '',
    attendeeIds: [],
    absentSisterChapter: '',
  };
}

function parseIsoParts(iso: string): { day: string; month: string; year: string } | null {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return {
    year: m[1],
    month: String(Number(m[2])),
    day: String(Number(m[3])),
  };
}

function getSpanishMonthLabel(monthVal: string): string {
  const num = Number(monthVal);
  if (Number.isInteger(num) && num >= 1 && num <= 12) {
    return SPANISH_MONTHS[num - 1];
  }
  return monthVal;
}

function formatDateMMDDYYYYPreview(iso: string): string {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '—';
  return `${m[2]}/${m[3]}/${m[1]}`;
}

function isValidIsoDate(val: string): boolean {
  const m = val.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Converts PNG, JPEG, or WEBP uploaded images into a clean PNG or JPEG base64 string
 * within the 4 MB limit so server-side magic-byte checks always succeed reliably.
 */
async function normalizeImageFileToDataUrl(
  file: File,
  maxDimension = 1800
): Promise<{ dataUrl: string; mime: 'image/png' | 'image/jpeg'; fileName: string }> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('La imagen seleccionada excede el máximo permitido (8 MB antes de compresión).');
  }
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Solo se admiten imágenes en formato PNG, JPG o WEBP.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });

  if ((file.type === 'image/png' || file.type === 'image/jpeg') && file.size <= 3.5 * 1024 * 1024) {
    return {
      dataUrl: rawDataUrl,
      mime: file.type,
      fileName: file.name,
    };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
    el.src = rawDataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDimension || height > maxDimension) {
    const scale = maxDimension / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no pudo inicializar el lienzo de imagen.');
  ctx.drawImage(img, 0, 0, width, height);

  const targetMime: 'image/png' | 'image/jpeg' =
    file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const converted = canvas.toDataURL(targetMime, 0.9);
  return {
    dataUrl: converted,
    mime: targetMime,
    fileName: file.name.replace(/\.webp$/i, '.png'),
  };
}

function triggerBase64Download(base64: string, mimeType: string, fileName: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface CandidateOption {
  uid: string;
  displayName: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  demolayCard?: string;
  degree: string;
  initiationDate: string;
  birthDate: string;
  email?: string;
  address?: string;
  guardianName?: string;
  guardianPhone?: string;
  searchIndex: string;
}

interface InstructorOption {
  uid: string;
  displayName: string;
  demolayCard?: string;
  degree: string;
  directoryKind: 'hermano' | 'consejo' | 'departamental';
  searchIndex: string;
}

/**
 * Buscador y selector de candidatos elegibles (sin fecha de elevación y debidamente validados).
 * Permite visualizar todos los candidatos disponibles sin escribir o filtrar en tiempo real
 * por nombres, apellido paterno, apellido materno o nombre completo.
 */
function CandidateSearchCombobox({
  options,
  selectedUid,
  onSelect,
  ariaLabel,
}: {
  options: CandidateOption[];
  selectedUid?: string;
  onSelect: (uid: string) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.uid === selectedUid) || null,
    [options, selectedUid]
  );

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const filtered = useMemo(() => {
    const norm = normalizeSearchText(queryText);
    if (!norm) return options;
    const tokens = norm.split(' ').filter(Boolean);
    return options.filter((opt) => tokens.every((tok) => opt.searchIndex.includes(tok)));
  }, [options, queryText]);

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          type="text"
          aria-label={ariaLabel}
          value={open ? queryText : selectedOption ? selectedOption.displayName : queryText}
          onFocus={() => {
            setQueryText('');
            setOpen(true);
          }}
          onChange={(e) => {
            setQueryText(e.target.value);
            if (!open) setOpen(true);
          }}
          placeholder="Buscar hermano por nombres o apellidos..."
          className="w-full h-9 pl-8 pr-14 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400/75 placeholder:font-normal outline-none focus:border-[#102A54]"
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {selectedUid && (
            <button
              type="button"
              onClick={() => {
                onSelect('');
                setQueryText('');
              }}
              aria-label="Quitar selección"
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen((v) => !v);
              setQueryText('');
            }}
            aria-label="Desplegar lista de candidatos"
            className="p-1 text-slate-400 hover:text-[#102A54]"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 text-center">
              {options.length === 0
                ? 'No hay hermanos pendientes de elevación registrados en la base de tu capítulo.'
                : 'No se encontraron coincidencias entre los hermanos elegibles para elevación.'}
            </div>
          ) : (
            filtered.map((opt) => {
              const isSelected = opt.uid === selectedUid;
              return (
                <button
                  key={opt.uid}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelect(opt.uid);
                    setQueryText('');
                    setOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-[#102A54]/8 text-[#102A54] font-semibold'
                      : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{opt.displayName}</span>
                  <span className="text-[11px] font-mono-num text-slate-400 shrink-0">
                    {opt.demolayCard ? `#${opt.demolayCard}` : opt.degree}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Autocompletado para Instructor / Expositor / Examinador alimentado exclusivamente
 * desde los miembros validados del capítulo en la base de datos oficial, permitiendo
 * también escritura manual cuando el expositor es externo.
 */
function InstructorAutocompleteInput({
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (nextVal: string) => void;
  options: InstructorOption[];
  placeholder: string;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const filtered = useMemo(() => {
    const norm = normalizeSearchText(value);
    if (!norm) return options.slice(0, 25);
    const tokens = norm.split(' ').filter(Boolean);
    return options.filter((opt) => tokens.every((tok) => opt.searchIndex.includes(tok))).slice(0, 25);
  }, [options, value]);

  return (
    <div ref={containerRef} className="relative w-full">
      <input
        type="text"
        aria-label={ariaLabel}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          if (!open) setOpen(true);
        }}
        placeholder={placeholder}
        className={INPUT_BASE_CLASS}
      />
      {open && filtered.length > 0 && (
        <div className="absolute left-0 right-0 mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto py-1">
          {filtered.map((opt) => (
            <button
              key={opt.uid}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(opt.displayName);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-xs text-slate-800 hover:bg-slate-50 flex items-center justify-between gap-2"
            >
              <span className="truncate font-medium">{opt.displayName}</span>
              <span className="text-[10px] text-slate-400 shrink-0">
                {opt.directoryKind === 'consejo' ? 'Consejo / Tío' : opt.degree}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface ValidationIssue {
  step: WizardStep;
  message: string;
}

export function ElevationPapersView() {
  const { currentUser, roleDef, activeChapter, members, pendingValidation, isDemoMode, showToast } =
    usePortal();

  const authorized = canAccessElevationPapers(currentUser);
  const userChapterId = currentUser?.activeChapterId || '';
  const chapterMeta = OFFICIAL_CHAPTER_METADATA[userChapterId];

  const [mode, setMode] = useState<ModuleViewMode>('landing');
  const [step, setStep] = useState<WizardStep>(1);
  const [slideIdx, setSlideIdx] = useState(0);

  const [serverContext, setServerContext] = useState<ElevationContextResponse | null>(null);
  const [loadingContext, setLoadingContext] = useState(false);

  // Step 1: General Data
  const currentYear = String(new Date().getFullYear());
  const defaultTerm: 'I' | 'II' = new Date().getMonth() >= 6 ? 'II' : 'I';
  const [candidateCount, setCandidateCount] = useState<number>(1);
  const [defaultElevationDate, setDefaultElevationDate] = useState<string>('');
  const [gestionTerm, setGestionTerm] = useState<'I' | 'II'>(defaultTerm);
  const [gestionYear, setGestionYear] = useState<string>(currentYear);
  const [pccNameOverride, setPccNameOverride] = useState<string>(
    activeChapter?.presidentName || chapterMeta?.defaultPccName || ''
  );

  // Step 2 & 3: Candidates
  const [candidates, setCandidates] = useState<ElevationCandidateInput[]>(() => [
    createEmptyCandidate(0, ''),
  ]);
  const [birthDateFromDbMap, setBirthDateFromDbMap] = useState<Record<string, boolean>>({});
  const [parentAddressTouchedMap, setParentAddressTouchedMap] = useState<Record<string, boolean>>(
    {}
  );
  const [activeCandidateIdx, setActiveCandidateIdx] = useState<number>(0);

  // Step 4: Deposit A-6 (empty initial fields so suggestions are clearly placeholders, not fake defaults)
  const [deposit, setDeposit] = useState<ElevationDepositInfo>(() => ({
    date: '',
    time: '',
    city: '',
    receiptNumber: '',
    amount: '',
    chapterId: userChapterId,
    responsibleName: currentUser?.displayName || '',
    receiptImageBase64: undefined,
    receiptImageName: undefined,
    receiptImageMime: undefined,
  }));

  // Step 5: Instruction Report & Signature
  const [modules, setModules] = useState<{
    normativa: ElevationModuleInfo;
    historia: ElevationModuleInfo;
    ritual: ElevationModuleInfo;
  }>(() => ({
    normativa: createEmptyModule(currentYear),
    historia: createEmptyModule(currentYear),
    ritual: createEmptyModule(currentYear),
  }));

  const [exam, setExam] = useState<ElevationExamInfo>(() => ({
    date: '',
    day: '',
    month: '',
    year: currentYear,
    time: '',
    examinerName: '',
  }));

  const [signatureMode, setSignatureMode] = useState<'draw' | 'upload'>('draw');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');
  const [signatureMime, setSignatureMime] = useState<'image/png' | 'image/jpeg'>('image/png');
  const [signatureFileName, setSignatureFileName] = useState<string>('');
  const [hasDrawnSignature, setHasDrawnSignature] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  // Generation State
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string>('');
  const [result, setResult] = useState<ElevationGenerationResponse | null>(null);

  // Automatic smooth continuous carousel progression without requiring user interaction
  useEffect(() => {
    if (mode !== 'landing') return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % CAROUSEL_SLIDES.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [mode]);

  // Fetch authoritative chapter context from server
  useEffect(() => {
    if (!authorized || !currentUser) return;
    let cancelled = false;
    setLoadingContext(true);
    fetchElevationContextApi({
      isDemo: isDemoMode,
      demoRole: isDemoMode ? currentUser.role : undefined,
      demoChapterId: isDemoMode ? currentUser.activeChapterId : undefined,
      demoDisplayName: isDemoMode ? currentUser.displayName : undefined,
      pccNameOverride: activeChapter?.presidentName || undefined,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setServerContext(res);
          if (res.pccName) {
            setPccNameOverride(res.pccName);
          }
          setDeposit((prev) => ({
            ...prev,
            chapterId: res.chapter?.id || userChapterId,
            responsibleName:
              prev.responsibleName || res.signer?.displayName || currentUser.displayName,
          }));
        }
      })
      .catch(() => {
        // Fallback to local chapter metadata cleanly
      })
      .finally(() => {
        if (!cancelled) setLoadingContext(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authorized, currentUser?.uid, currentUser?.role, currentUser?.activeChapterId, isDemoMode]);

  // Sync candidate array length when candidateCount changes, preserving entered data
  const handleCandidateCountChange = (nextCountRaw: number) => {
    const clamped = Math.max(
      1,
      Math.min(40, Number.isFinite(nextCountRaw) ? Math.floor(nextCountRaw) : 1)
    );
    setCandidateCount(clamped);
    setCandidates((prev) => {
      if (prev.length === clamped) return prev;
      if (prev.length > clamped) {
        return prev.slice(0, clamped);
      }
      const next = [...prev];
      for (let i = prev.length; i < clamped; i += 1) {
        next.push(createEmptyCandidate(i, defaultElevationDate));
      }
      return next;
    });
    setActiveCandidateIdx((idx) => Math.min(idx, clamped - 1));
  };

  // Update default elevation date and propagate to candidates still using the previous default or empty
  const handleDefaultElevationDateChange = (nextDate: string) => {
    const prevDefault = defaultElevationDate;
    setDefaultElevationDate(nextDate);
    setCandidates((prev) =>
      prev.map((c) =>
        !c.elevationDate || c.elevationDate === prevDefault ? { ...c, elevationDate: nextDate } : c
      )
    );
  };

  // Lookup sets to strictly exclude any member flagged as "Pendiente de validación" across all selectors
  const pendingValidationExclusion = useMemo(() => {
    const cards = new Set<string>();
    const names = new Set<string>();
    for (const p of pendingValidation || []) {
      if (p.demolayCard) cards.add(p.demolayCard.trim().toUpperCase());
      if (p.fullName) names.add(normalizeSearchText(p.fullName));
    }
    return { cards, names };
  }, [pendingValidation]);

  const isExcludedPendingValidation = (displayName: string, demolayCard?: string): boolean => {
    if (demolayCard && pendingValidationExclusion.cards.has(demolayCard.trim().toUpperCase())) {
      return true;
    }
    return pendingValidationExclusion.names.has(normalizeSearchText(displayName));
  };

  // Eligible elevation candidates: strictly own chapter, hermanos WITHOUT elevationDate, NOT pending validation, AND dynamic age <= 21
  const eligibleCandidateOptions = useMemo<CandidateOption[]>(() => {
    const byUid = new Map<string, CandidateOption>();
    const now = new Date();

    const upsert = (entry: {
      uid: string;
      displayName: string;
      demolayCard?: string;
      degree: string;
      initiationDate?: string;
      elevationDate?: string;
      birthDate?: string;
      email?: string;
      address?: string;
      guardianName?: string;
      guardianPhone?: string;
    }) => {
      if (entry.elevationDate && entry.elevationDate.trim()) return;
      if (isExcludedPendingValidation(entry.displayName, entry.demolayCard)) return;

      const split = splitFullNameSpanish(entry.displayName);
      const existing = byUid.get(entry.uid);
      const mergedDisplay = existing?.displayName || entry.displayName;
      const mergedCard = existing?.demolayCard || entry.demolayCard;
      const mergedInit = existing?.initiationDate || entry.initiationDate || '';
      const mergedBirth = existing?.birthDate || entry.birthDate || '';
      const exactAge = calculateExactAge(mergedBirth, now);
      if (exactAge === null || exactAge > 21) return;

      const searchIndex = normalizeSearchText(
        `${mergedDisplay} ${split.nombres} ${split.apellidoPaterno} ${split.apellidoMaterno} ${
          mergedCard || ''
        }`
      );

      byUid.set(entry.uid, {
        uid: entry.uid,
        displayName: mergedDisplay,
        nombres: split.nombres,
        apellidoPaterno: split.apellidoPaterno,
        apellidoMaterno: split.apellidoMaterno,
        demolayCard: mergedCard,
        degree: existing?.degree || entry.degree,
        initiationDate: mergedInit,
        birthDate: mergedBirth,
        email: existing?.email || entry.email || '',
        address: existing?.address || entry.address || '',
        guardianName: existing?.guardianName || entry.guardianName || '',
        guardianPhone: existing?.guardianPhone || entry.guardianPhone || '',
        searchIndex,
      });
    };

    if (serverContext?.chapterMembers) {
      for (const m of serverContext.chapterMembers) {
        upsert({
          uid: m.uid,
          displayName: m.displayName,
          demolayCard: m.demolayCard,
          degree: m.degree,
          initiationDate: m.initiationDate,
          elevationDate: m.elevationDate,
          birthDate: m.birthDate,
        });
      }
    }

    const chapterBrothers = deduplicateAndSortMembers(
      members.filter(
        (m) =>
          !m.isUnverifiedRecord &&
          m.activeChapterId === userChapterId &&
          m.directoryKind === 'hermano' &&
          (!m.elevationDate || !m.elevationDate.trim())
      )
    );
    for (const m of chapterBrothers) {
      upsert({
        uid: m.uid,
        displayName: m.displayName,
        demolayCard: m.demolayCard,
        degree: m.degree,
        initiationDate: m.initiationDate,
        elevationDate: m.elevationDate,
        birthDate: m.privateContact?.birthDate,
        email: m.publicEmail || m.privateContact?.email,
        address: m.privateContact?.address,
        guardianName: m.privateContact?.guardianName,
        guardianPhone: m.privateContact?.guardianPhone,
      });
    }

    const collator = new Intl.Collator('es', { sensitivity: 'base' });
    return Array.from(byUid.values()).sort((a, b) => collator.compare(a.displayName, b.displayName));
  }, [serverContext?.chapterMembers, members, userChapterId, pendingValidationExclusion]);

  // Validated chapter members for Instructor / Expositor / Examinador autocomplete (brothers + Tíos, excluding pending validation)
  const instructorOptions = useMemo<InstructorOption[]>(() => {
    const byUid = new Map<string, InstructorOption>();

    const addInstructor = (entry: {
      uid: string;
      displayName: string;
      demolayCard?: string;
      degree: string;
      directoryKind: 'hermano' | 'consejo' | 'departamental';
    }) => {
      if (isExcludedPendingValidation(entry.displayName, entry.demolayCard)) return;
      if (byUid.has(entry.uid)) return;
      const split = splitFullNameSpanish(entry.displayName);
      byUid.set(entry.uid, {
        ...entry,
        searchIndex: normalizeSearchText(
          `${entry.displayName} ${split.nombres} ${split.apellidoPaterno} ${split.apellidoMaterno} ${
            entry.demolayCard || ''
          }`
        ),
      });
    };

    if (serverContext?.chapterInstructors) {
      for (const inst of serverContext.chapterInstructors) {
        addInstructor(inst);
      }
    }

    const localChapterValidated = deduplicateAndSortMembers(
      members.filter((m) => m.activeChapterId === userChapterId)
    );
    for (const m of localChapterValidated) {
      addInstructor({
        uid: m.uid,
        displayName: m.displayName,
        demolayCard: m.demolayCard,
        degree: m.degree,
        directoryKind: m.directoryKind,
      });
    }

    const collator = new Intl.Collator('es', { sensitivity: 'base' });
    return Array.from(byUid.values()).sort((a, b) => collator.compare(a.displayName, b.displayName));
  }, [serverContext?.chapterInstructors, members, userChapterId, pendingValidationExclusion]);

  const updateCandidate = (idx: number, patch: Partial<ElevationCandidateInput>) => {
    setCandidates((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const handleSelectEligibleCandidate = (idx: number, memberUid: string) => {
    const candId = candidates[idx]?.id || `cand-${idx + 1}`;
    if (!memberUid) {
      updateCandidate(idx, {
        memberUid: undefined,
        demolayCard: undefined,
        initiationDateFromDb: false,
      });
      setBirthDateFromDbMap((prev) => ({ ...prev, [candId]: false }));
      return;
    }

    const picked = eligibleCandidateOptions.find((m) => m.uid === memberUid);
    if (!picked) return;

    const hasValidDbInit = Boolean(picked.initiationDate && isValidIsoDate(picked.initiationDate));
    const hasValidDbBirth = Boolean(picked.birthDate && isValidIsoDate(picked.birthDate));

    updateCandidate(idx, {
      memberUid: picked.uid,
      demolayCard: picked.demolayCard,
      nombres: picked.nombres,
      apellidoPaterno: picked.apellidoPaterno,
      apellidoMaterno: picked.apellidoMaterno,
      email: picked.email || candidates[idx]?.email || '',
      // Automatic Birth Date from official database (editable in Step 3); blank if absent in DB
      birthDate: hasValidDbBirth ? picked.birthDate : '',
      mailingAddress: picked.address || candidates[idx]?.mailingAddress || '',
      parentFullName: picked.guardianName || candidates[idx]?.parentFullName || '',
      parentPhone: picked.guardianPhone || candidates[idx]?.parentPhone || '',
      initiationDate: hasValidDbInit ? picked.initiationDate : '',
      initiationDateFromDb: hasValidDbInit,
    });
    setBirthDateFromDbMap((prev) => ({ ...prev, [candId]: hasValidDbBirth }));
  };

  const toggleModuleAttendee = (
    moduleKey: 'normativa' | 'historia' | 'ritual',
    candidateId: string
  ) => {
    setModules((prev) => {
      const current = prev[moduleKey];
      const exists = current.attendeeIds.includes(candidateId);
      const nextIds = exists
        ? current.attendeeIds.filter((id) => id !== candidateId)
        : [...current.attendeeIds, candidateId];
      return {
        ...prev,
        [moduleKey]: {
          ...current,
          attendeeIds: nextIds,
        },
      };
    });
  };

  // Signature Pad Drawing Handlers (Pointer Events: mouse + touch)
  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCanvasCoords(e);
    ctx.strokeStyle = '#0F254A';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawnSignature(true);
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      setSignatureDataUrl(canvas.toDataURL('image/png'));
      setSignatureMime('image/png');
      setSignatureFileName('firma-digital.png');
    }
  };

  const clearCanvasSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    setHasDrawnSignature(false);
    setSignatureDataUrl('');
    setSignatureFileName('');
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const normalized = await normalizeImageFileToDataUrl(file, 1600);
      setDeposit((prev) => ({
        ...prev,
        receiptImageBase64: normalized.dataUrl,
        receiptImageMime: normalized.mime,
        receiptImageName: normalized.fileName,
      }));
      showToast('Papeleta de depósito cargada correctamente.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar la papeleta.', 'error');
    }
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const normalized = await normalizeImageFileToDataUrl(file, 1000);
      setSignatureDataUrl(normalized.dataUrl);
      setSignatureMime(normalized.mime);
      setSignatureFileName(normalized.fileName);
      setHasDrawnSignature(true);
      showToast('Imagen de firma cargada correctamente.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar la firma.', 'error');
    }
  };

  // Comprehensive validation mirroring server-side rules
  const validationIssues = useMemo<ValidationIssue[]>(() => {
    const issues: ValidationIssue[] = [];

    if (candidates.length < 1 || candidates.length > 40) {
      issues.push({ step: 1, message: 'Define entre 1 y 40 hermanos a elevar.' });
    }
    if (!/^\d{4}$/.test(gestionYear.trim())) {
      issues.push({ step: 1, message: 'Indica un año válido de gestión (ej. 2026).' });
    }

    candidates.forEach((c, idx) => {
      const label =
        [c.nombres, c.apellidoPaterno].filter(Boolean).join(' ').trim() || `Hermano #${idx + 1}`;
      if (!c.nombres.trim() || !c.apellidoPaterno.trim() || !c.apellidoMaterno.trim()) {
        issues.push({
          step: 2,
          message: `Hermano #${idx + 1}: completa Nombres, Apellido paterno y Apellido materno.`,
        });
      }
      if (!c.mailingAddress.trim()) {
        issues.push({ step: 3, message: `${label}: falta la dirección de domicilio (Form. 10).` });
      }
      if (!c.location.trim()) {
        issues.push({ step: 3, message: `${label}: falta la ciudad/ubicación (Form. 10).` });
      }
      if (!c.parentFullName.trim()) {
        issues.push({ step: 3, message: `${label}: falta el nombre del padre/madre o tutor.` });
      }
      if (!isValidIsoDate(c.birthDate)) {
        issues.push({ step: 3, message: `${label}: ingresa una fecha de nacimiento válida.` });
      } else {
        const computedAge = calculateExactAge(c.birthDate);
        if (computedAge === null || computedAge > 21) {
          issues.push({
            step: 3,
            message: `${label}: supera la edad máxima permitida (21 años) para el proceso de elevación.`,
          });
        }
      }
      if (!isValidIsoDate(c.initiationDate)) {
        issues.push({ step: 3, message: `${label}: ingresa una fecha de iniciación válida.` });
      }
      if (!isValidIsoDate(c.elevationDate)) {
        issues.push({ step: 3, message: `${label}: ingresa una fecha de elevación válida.` });
      }
      if (c.examScore.trim() === '') {
        issues.push({
          step: 5,
          message: `${label}: ingresa manualmente su calificación del examen (0 a 100).`,
        });
      } else {
        const parsed = Number(c.examScore);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
          issues.push({
            step: 5,
            message: `${label}: la calificación del examen debe estar entre 0 y 100.`,
          });
        }
      }
    });

    if (!isValidIsoDate(deposit.date)) {
      issues.push({ step: 4, message: 'Depósito A-6: ingresa una fecha de depósito válida.' });
    }
    if (!deposit.time.trim()) {
      issues.push({ step: 4, message: 'Depósito A-6: ingresa la hora del depósito.' });
    }
    if (!deposit.receiptNumber.trim()) {
      issues.push({ step: 4, message: 'Depósito A-6: ingresa el número de comprobante.' });
    }
    if (!deposit.amount.trim()) {
      issues.push({ step: 4, message: 'Depósito A-6: ingresa el monto depositado.' });
    }
    if (!deposit.responsibleName.trim()) {
      issues.push({
        step: 4,
        message: 'Depósito A-6: indica el nombre del responsable del depósito.',
      });
    }

    const modDefs: Array<{ key: 'normativa' | 'historia' | 'ritual'; label: string }> = [
      { key: 'normativa', label: 'Módulo Normativa y Premiaciones' },
      { key: 'historia', label: 'Módulo Historia' },
      { key: 'ritual', label: 'Módulo Ritual' },
    ];
    for (const md of modDefs) {
      const m = modules[md.key];
      if (!m.date || !isValidIsoDate(m.date)) {
        issues.push({ step: 5, message: `${md.label}: selecciona una fecha válida.` });
      }
      if (!m.time.trim()) {
        issues.push({ step: 5, message: `${md.label}: indica la hora de la instrucción.` });
      }
      if (!m.instructorName.trim()) {
        issues.push({
          step: 5,
          message: `${md.label}: indica el nombre del expositor/instructor.`,
        });
      }
    }

    if (!exam.date || !isValidIsoDate(exam.date)) {
      issues.push({ step: 5, message: 'Examen de conocimientos: selecciona una fecha válida.' });
    }
    if (!exam.time.trim()) {
      issues.push({ step: 5, message: 'Examen de conocimientos: indica la hora del examen.' });
    }
    if (!exam.examinerName.trim()) {
      issues.push({
        step: 5,
        message: 'Examen de conocimientos: indica el nombre del encargado del examen.',
      });
    }

    if (!signatureDataUrl) {
      issues.push({
        step: 5,
        message: 'Firma del responsable: dibuja tu firma o sube una imagen de firma.',
      });
    }

    return issues;
  }, [candidates, gestionYear, deposit, modules, exam, signatureDataUrl]);

  const handleGenerateDocuments = async () => {
    if (!authorized || !currentUser) return;
    if (validationIssues.length > 0) {
      setGenerationError('Revisa los campos pendientes indicados arriba antes de generar.');
      return;
    }

    setGenerating(true);
    setGenerationError('');
    try {
      const response = await generateElevationPapersApi({
        gestionTerm,
        gestionYear: gestionYear.trim(),
        pccNameOverride: pccNameOverride.trim() || undefined,
        candidates,
        deposit: {
          ...deposit,
          city: deposit.city.trim() || 'Cochabamba',
          chapterId: serverContext?.chapter?.id || userChapterId,
        },
        modules,
        exam,
        signatureImageBase64: signatureDataUrl || undefined,
        signatureImageMime: signatureMime,
        isDemo: isDemoMode,
        demoRole: isDemoMode ? currentUser.role : undefined,
        demoChapterId: isDemoMode ? currentUser.activeChapterId : undefined,
        demoDisplayName: isDemoMode ? currentUser.displayName : undefined,
      });

      if (!response.ok || !response.files?.length) {
        setGenerationError(
          response.error || 'No se pudieron generar los documentos de elevación.'
        );
        return;
      }

      setResult(response);
      setMode('completed');
      showToast(
        `Documentos generados correctamente (${response.files.length} archivos listos).`,
        'success'
      );

      response.files.forEach((file, idx) => {
        window.setTimeout(() => {
          triggerBase64Download(file.base64, file.mimeType, file.fileName);
        }, 320 * (idx + 1));
      });
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : 'Error de conexión al generar los documentos de elevación.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const resetWizardForNewBatch = () => {
    setCandidateCount(1);
    setDefaultElevationDate('');
    setCandidates([createEmptyCandidate(0, '')]);
    setBirthDateFromDbMap({});
    setParentAddressTouchedMap({});
    setActiveCandidateIdx(0);
    setDeposit({
      date: '',
      time: '',
      city: '',
      receiptNumber: '',
      amount: '',
      chapterId: serverContext?.chapter?.id || userChapterId,
      responsibleName: serverContext?.signer?.displayName || currentUser?.displayName || '',
      receiptImageBase64: undefined,
      receiptImageName: undefined,
      receiptImageMime: undefined,
    });
    setModules({
      normativa: createEmptyModule(currentYear),
      historia: createEmptyModule(currentYear),
      ritual: createEmptyModule(currentYear),
    });
    setExam({
      date: '',
      day: '',
      month: '',
      year: currentYear,
      time: '',
      examinerName: '',
    });
    clearCanvasSignature();
    setResult(null);
    setGenerationError('');
    setStep(1);
    setMode('landing');
  };

  if (!authorized || !chapterMeta) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl mx-auto">
        <ShieldCheck className="w-10 h-10 text-[#102A54] mx-auto mb-3" />
        <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
          Acceso restringido a autoridades capitulares
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          El módulo «Papeles para la Elevación» está habilitado exclusivamente para el Maestre
          Consejero, Escriba, Consejo Consultivo y Presidente del Consejo Consultivo de cada
          capítulo oficial.
        </p>
      </section>
    );
  }

  const lockedChapterName = serverContext?.chapter?.fullName || chapterMeta.fullName;
  const lockedChapterNumber = serverContext?.chapter?.number || chapterMeta.number;
  const lockedChapterA6Label = serverContext?.chapter?.a6Label || chapterMeta.a6Label;
  const lockedSignerName = serverContext?.signer?.displayName || currentUser?.displayName || '';
  const lockedSignerRole = serverContext?.signer?.roleLabel || roleDef.name;
  const form10Count = Math.ceil(candidates.length / 4);

  // ---------------------------------------------------------------------------
  // VIEW 1: LANDING SCREEN
  // ---------------------------------------------------------------------------
  if (mode === 'landing') {
    const activeSlide = CAROUSEL_SLIDES[slideIdx];
    return (
      <section className="space-y-8">
        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9A7418]">
            {lockedChapterName}
          </p>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-bold text-[#102A54] tracking-tight">
            Papeles para la Elevación
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            Prepara en un solo proceso el Formulario 10 (A-1), el Control de Depósitos con
            comprobante (A-6) y el Informe de Examen de Instrucción para la elevación al Grado
            DeMolay de tu capítulo.
          </p>
        </header>

        {/* Smooth Auto-Advancing Ceremony Carousel (exclusively the 4 official chapter photos) */}
        <div className="relative rounded-2xl overflow-hidden bg-[#0B1E3D] border border-[#102A54]/15 shadow-sm">
          <div className="aspect-[16/9] sm:aspect-[21/9] w-full relative overflow-hidden bg-[#0B1E3D]">
            <div
              className="flex w-full h-full transition-transform duration-700 ease-in-out"
              style={{ transform: `translateX(-${slideIdx * 100}%)` }}
            >
              {CAROUSEL_SLIDES.map((slide) => (
                <div key={slide.src} className="w-full h-full shrink-0 relative">
                  <img
                    src={slide.src}
                    alt={slide.alt}
                    className="w-full h-full object-cover object-center"
                  />
                </div>
              ))}
            </div>

            <div className="absolute inset-0 bg-gradient-to-t from-[#091A36]/80 via-[#091A36]/15 to-transparent pointer-events-none" />

            {/* Subtle Optional Navigation Controls */}
            <button
              type="button"
              onClick={() =>
                setSlideIdx((prev) => (prev - 1 + CAROUSEL_SLIDES.length) % CAROUSEL_SLIDES.length)
              }
              aria-label="Fotografía anterior"
              className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl bg-[#091A36]/60 hover:bg-[#091A36]/90 text-white border border-white/15 grid place-items-center transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSlideIdx((prev) => (prev + 1) % CAROUSEL_SLIDES.length)}
              aria-label="Fotografía siguiente"
              className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl bg-[#091A36]/60 hover:bg-[#091A36]/90 text-white border border-white/15 grid place-items-center transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-4">
              <p className="text-xs sm:text-sm text-white/95 font-medium max-w-xl drop-shadow-xs">
                {activeSlide.caption}
              </p>
              <div
                className="flex items-center gap-1.5 shrink-0"
                role="tablist"
                aria-label="Diapositivas"
              >
                {CAROUSEL_SLIDES.map((s, idx) => (
                  <button
                    key={s.src}
                    type="button"
                    role="tab"
                    aria-selected={idx === slideIdx}
                    aria-label={`Ver imagen ${idx + 1}`}
                    onClick={() => setSlideIdx(idx)}
                    className={`h-1.5 rounded-full transition-all duration-500 ${
                      idx === slideIdx ? 'w-7 bg-[#E6C55B]' : 'w-2.5 bg-white/45 hover:bg-white/75'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Central Prominent CTA */}
        <div className="flex flex-col items-center justify-center py-4 space-y-4">
          <button
            type="button"
            onClick={() => {
              setStep(1);
              setMode('wizard');
            }}
            className="inline-flex items-center justify-center gap-3 px-8 py-4 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white font-semibold text-base shadow-md border border-[#d4af37]/40 transition-all hover:shadow-lg cursor-pointer"
          >
            <ScrollText className="w-5 h-5 text-[#E6C55B]" />
            <span>Comienza a crear los papeles</span>
            <ArrowRight className="w-4 h-4 text-[#E6C55B]" />
          </button>
          <p className="text-xs text-slate-500 text-center">
            Sesión autorizada como <strong className="text-[#102A54]">{lockedSignerName}</strong> (
            {lockedSignerRole})
            {loadingContext ? ' · Sincronizando padrón del capítulo...' : ''}
          </p>
        </div>

        {/* Compact Institutional Scope Reference */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-[#102A54]">
              <FileText className="w-4 h-4 text-[#9A7418]" />
              <h3 className="text-sm font-semibold">Formulario 10 (A-1)</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Generación automática sobre la plantilla oficial de dos páginas (máximo 4 hermanos
              por archivo) con fechas en formato MM/DD/AAAA.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-[#102A54]">
              <FileSpreadsheet className="w-4 h-4 text-[#9A7418]" />
              <h3 className="text-sm font-semibold">Control de Depósitos (A-6)</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Hoja Excel editable fiel a la plantilla oficial con apellidos y nombres separados,
              concepto automático de elevación y papeleta incrustada.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <div className="flex items-center gap-2 text-[#102A54]">
              <PenTool className="w-4 h-4 text-[#9A7418]" />
              <h3 className="text-sm font-semibold">Informe de Instrucción</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Documento Word editable con los tres módulos formativos, cuadro de calificaciones
              manuales y firma del responsable.
            </p>
          </div>
        </div>
      </section>
    );
  }

  // ---------------------------------------------------------------------------
  // VIEW 3: COMPLETION & DOWNLOADS SCREEN
  // ---------------------------------------------------------------------------
  if (mode === 'completed' && result?.ok && result.files) {
    const a10Files = result.files.filter((f) => f.docType === 'a10');
    const a6File = result.files.find((f) => f.docType === 'a6');
    const informeFile = result.files.find((f) => f.docType === 'informe');

    return (
      <section className="space-y-6 max-w-4xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 grid place-items-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </span>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-emerald-700">
                Expediente generado · {result.chapterName}
              </p>
              <h2 className="font-serif-display text-2xl font-bold text-[#102A54]">
                Tus documentos han sido creados con éxito
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Se inició la descarga automática de los {result.files.length} archivos generados
                para {result.totalCandidates} hermano(s). También puedes descargar cada documento
                individualmente o todo junto en un archivo comprimido ZIP.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFD] p-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#102A54]">
              Resumen del paquete de elevación
            </p>

            <ul className="space-y-2.5 text-sm">
              {a10Files.map((file: GeneratedElevationFile) => (
                <li
                  key={file.key}
                  className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="font-medium text-slate-800 truncate">{file.fileName}</span>
                    <span className="text-xs text-slate-400 font-mono-num shrink-0">
                      {(file.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => triggerBase64Download(file.base64, file.mimeType, file.fileName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar PDF</span>
                  </button>
                </li>
              ))}

              {a6File && (
                <li className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="font-medium text-slate-800 truncate">{a6File.fileName}</span>
                    <span className="text-xs text-slate-400 font-mono-num shrink-0">
                      {(a6File.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      triggerBase64Download(a6File.base64, a6File.mimeType, a6File.fileName)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar Excel</span>
                  </button>
                </li>
              )}

              {informeFile && (
                <li className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="font-medium text-slate-800 truncate">
                      {informeFile.fileName}
                    </span>
                    <span className="text-xs text-slate-400 font-mono-num shrink-0">
                      {(informeFile.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      triggerBase64Download(
                        informeFile.base64,
                        informeFile.mimeType,
                        informeFile.fileName
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar Word</span>
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setStep(6);
                  setMode('wizard');
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Volver a editar datos</span>
              </button>
              <button
                type="button"
                onClick={resetWizardForNewBatch}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Finalizar</span>
              </button>
            </div>

            {result.zipBundle && (
              <button
                type="button"
                onClick={() =>
                  triggerBase64Download(
                    result.zipBundle!.base64,
                    result.zipBundle!.mimeType,
                    result.zipBundle!.fileName
                  )
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#9A7418] hover:bg-[#826112] text-white text-xs font-semibold shadow-xs transition-colors"
              >
                <Archive className="w-4 h-4" />
                <span>
                  Descargar todo en ZIP ({(result.zipBundle.sizeBytes / 1024).toFixed(1)} KB)
                </span>
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ---------------------------------------------------------------------------
  // VIEW 2: UNIFIED 6-STEP WIZARD
  // ---------------------------------------------------------------------------
  const activeCandidate = candidates[activeCandidateIdx] || candidates[0];
  const activeBirthFromDb = Boolean(activeCandidate && birthDateFromDbMap[activeCandidate.id]);

  return (
    <section className="space-y-6">
      {/* Top Wizard Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7418]">
            {lockedChapterName} · N.º {lockedChapterNumber}
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#102A54]">
            Papeles para la Elevación
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setMode('landing')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-[#102A54] hover:border-slate-300 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver a portada</span>
        </button>
      </div>

      {/* Step Indicator Bar */}
      <nav
        aria-label="Pasos del proceso de elevación"
        className="bg-white border border-slate-200 rounded-2xl p-3"
      >
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {WIZARD_STEPS.map((s) => {
            const isCurrent = step === s.num;
            const isDone = step > s.num;
            return (
              <li key={s.num}>
                <button
                  type="button"
                  onClick={() => setStep(s.num)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    isCurrent
                      ? 'bg-[#102A54] text-white shadow-xs'
                      : isDone
                      ? 'bg-slate-100 text-[#102A54] hover:bg-slate-200/70'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-lg text-xs font-bold font-mono-num grid place-items-center shrink-0 ${
                      isCurrent
                        ? 'bg-[#E6C55B] text-[#102A54]'
                        : isDone
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : s.num}
                  </span>
                  <span className="text-xs font-semibold truncate">{s.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Main Step Body */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-xs space-y-6">
        {/* STEP 1: GENERAL INFO */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
                1. Datos generales de la elevación
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Los datos de tu capítulo están vinculados automáticamente a tu sesión autorizada.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#F8FAFD] border border-slate-200/80 rounded-xl p-4">
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                  Capítulo oficial
                </span>
                <strong className="block text-sm font-semibold text-[#102A54] mt-0.5">
                  {lockedChapterName}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                  Número de capítulo
                </span>
                <strong className="block text-sm font-semibold text-[#102A54] font-mono-num mt-0.5">
                  N.º {lockedChapterNumber}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                  Jurisdicción
                </span>
                <strong className="block text-sm font-semibold text-[#102A54] mt-0.5">
                  Cochabamba, Bolivia
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label
                  htmlFor="elevCount"
                  className="block text-xs font-semibold text-[#102A54] mb-1.5"
                >
                  ¿Cuántos hermanos serán elevados?
                </label>
                <input
                  id="elevCount"
                  type="number"
                  min={1}
                  max={40}
                  value={candidateCount}
                  onChange={(e) => handleCandidateCountChange(Number(e.target.value))}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400/70 text-sm font-mono-num outline-none focus:border-[#102A54]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Generará <strong className="text-[#102A54]">{form10Count}</strong> archivo(s) de
                  Formulario 10 (hasta 4 hermanos por archivo).
                </p>
              </div>

              <div>
                <label
                  htmlFor="elevDefaultDate"
                  className="block text-xs font-semibold text-[#102A54] mb-1.5"
                >
                  Fecha de elevación predeterminada
                </label>
                <input
                  id="elevDefaultDate"
                  type="date"
                  value={defaultElevationDate}
                  onChange={(e) => handleDefaultElevationDateChange(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:border-[#102A54]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Se aplicará a cada candidato (editable individualmente en el paso 3).
                </p>
              </div>

              <div>
                <label
                  htmlFor="elevGestionTerm"
                  className="block text-xs font-semibold text-[#102A54] mb-1.5"
                >
                  Gestión
                </label>
                <select
                  id="elevGestionTerm"
                  value={gestionTerm}
                  onChange={(e) => setGestionTerm(e.target.value === 'I' ? 'I' : 'II')}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:border-[#102A54]"
                >
                  <option value="I">Gestión I</option>
                  <option value="II">Gestión II</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="elevGestionYear"
                  className="block text-xs font-semibold text-[#102A54] mb-1.5"
                >
                  Año de gestión
                </label>
                <input
                  id="elevGestionYear"
                  type="text"
                  maxLength={4}
                  value={gestionYear}
                  onChange={(e) => setGestionYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                  placeholder="Ej. 2026"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400/70 text-sm font-mono-num outline-none focus:border-[#102A54]"
                />
              </div>
            </div>

            <div className="max-w-xl">
              <label
                htmlFor="elevPccName"
                className="block text-xs font-semibold text-[#102A54] mb-1.5"
              >
                Presidente del Consejo Consultivo del capítulo (para el encabezado del Informe)
              </label>
              <input
                id="elevPccName"
                type="text"
                value={pccNameOverride}
                onChange={(e) => setPccNameOverride(e.target.value)}
                placeholder="Ej. Nombre completo del Presidente del Consejo Consultivo"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400/70 text-sm outline-none focus:border-[#102A54]"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Corresponde exclusivamente a {lockedChapterName}.
              </p>
            </div>
          </div>
        )}

        {/* STEP 2: CANDIDATES LIST WITH ELIGIBILITY FILTER & LIVE SEARCH */}
        {step === 2 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
                  2. Hermanos a elevar ({candidates.length})
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  El buscador muestra únicamente hermanos validados de tu capítulo con 21 años o
                  menos que aún no tienen fecha de elevación registrada. También puedes ingresar los
                  nombres manualmente.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 font-mono-num">
                {eligibleCandidateOptions.length} candidato(s) elegible(s) (≤ 21 años, sin elevación)
              </span>
            </div>

            <div className="space-y-4">
              {candidates.map((cand, idx) => (
                <div
                  key={cand.id}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFD]/60 p-4 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-[#102A54]">
                      <span className="w-6 h-6 rounded-lg bg-[#102A54] text-white grid place-items-center font-mono-num">
                        {idx + 1}
                      </span>
                      <span>Hermano #{idx + 1}</span>
                      {cand.demolayCard && (
                        <span className="text-[11px] font-mono-num font-medium text-slate-500">
                          · ID #{cand.demolayCard}
                        </span>
                      )}
                    </span>

                    <div className="flex-1 min-w-[240px] max-w-md">
                      <CandidateSearchCombobox
                        options={eligibleCandidateOptions}
                        selectedUid={cand.memberUid}
                        onSelect={(uid) => handleSelectEligibleCandidate(idx, uid)}
                        ariaLabel={`Buscar y seleccionar Hermano ${idx + 1} desde la base del capítulo`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Nombres *
                      </label>
                      <input
                        type="text"
                        value={cand.nombres}
                        onChange={(e) => updateCandidate(idx, { nombres: e.target.value })}
                        placeholder="Ej. Gabriel Ignacio"
                        className={INPUT_BASE_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Apellido paterno *
                      </label>
                      <input
                        type="text"
                        value={cand.apellidoPaterno}
                        onChange={(e) => updateCandidate(idx, { apellidoPaterno: e.target.value })}
                        placeholder="Ej. Sanjinez"
                        className={INPUT_BASE_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Apellido materno *
                      </label>
                      <input
                        type="text"
                        value={cand.apellidoMaterno}
                        onChange={(e) => updateCandidate(idx, { apellidoMaterno: e.target.value })}
                        placeholder="Ej. Zambrana"
                        className={INPUT_BASE_CLASS}
                      />
                    </div>
                  </div>

                  {(cand.initiationDateFromDb || birthDateFromDbMap[cand.id]) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-emerald-800">
                      {cand.initiationDateFromDb && cand.initiationDate && (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>
                            Iniciación desde base oficial:{' '}
                            <strong className="font-mono-num">
                              {formatDateMMDDYYYYPreview(cand.initiationDate)}
                            </strong>
                          </span>
                        </span>
                      )}
                      {birthDateFromDbMap[cand.id] && cand.birthDate && (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>
                            Nacimiento desde base oficial:{' '}
                            <strong className="font-mono-num">
                              {formatDateMMDDYYYYPreview(cand.birthDate)}
                            </strong>{' '}
                            (editable en el paso 3)
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 3: FORMULARIO 10 (A-1) PER CANDIDATE */}
        {step === 3 && activeCandidate && (
          <div className="space-y-6">
            <div>
              <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
                3. Datos del Formulario 10 (A-1)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Completa los datos individuales de cada hermano. Las fechas se formatearán
                automáticamente como <span className="font-mono-num">MM/DD/AAAA</span> sobre la
                plantilla oficial.
              </p>
            </div>

            {/* Candidate Selector Tabs */}
            <div className="flex flex-wrap gap-2 pb-2 border-b border-slate-200">
              {candidates.map((c, idx) => {
                const name =
                  [c.nombres, c.apellidoPaterno].filter(Boolean).join(' ').trim() ||
                  `Hermano #${idx + 1}`;
                const complete =
                  Boolean(c.mailingAddress.trim()) &&
                  Boolean(c.location.trim()) &&
                  Boolean(c.parentFullName.trim()) &&
                  isValidIsoDate(c.birthDate) &&
                  isValidIsoDate(c.initiationDate) &&
                  isValidIsoDate(c.elevationDate);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveCandidateIdx(idx)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      idx === activeCandidateIdx
                        ? 'bg-[#102A54] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span className="font-mono-num">{idx + 1}.</span>
                    <span>{name}</span>
                    {complete && (
                      <Check
                        className={`w-3.5 h-3.5 ${
                          idx === activeCandidateIdx ? 'text-[#E6C55B]' : 'text-emerald-700'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Candidate Form 10 Fields */}
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFD] border border-slate-200 rounded-xl px-4 py-3">
                <div className="text-sm font-semibold text-[#102A54]">
                  {[
                    activeCandidate.nombres,
                    activeCandidate.apellidoPaterno,
                    activeCandidate.apellidoMaterno,
                  ]
                    .filter(Boolean)
                    .join(' ') || `Hermano #${activeCandidateIdx + 1}`}
                </div>
                <span className="text-xs text-slate-500">
                  Archivo Formulario 10 #{Math.floor(activeCandidateIdx / 4) + 1} · Posición{' '}
                  {(activeCandidateIdx % 4) + 1} de 4
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#102A54] mb-1">
                    Dirección de domicilio (Mailing Address) *
                  </label>
                  <input
                    type="text"
                    value={activeCandidate.mailingAddress}
                    onChange={(e) => {
                      const nextAddr = e.target.value;
                      const isTutorTouched = Boolean(parentAddressTouchedMap[activeCandidate.id]);
                      const shouldSyncTutor =
                        !isTutorTouched &&
                        (!activeCandidate.parentMailingAddress ||
                          activeCandidate.parentMailingAddress === activeCandidate.mailingAddress);
                      updateCandidate(activeCandidateIdx, {
                        mailingAddress: nextAddr,
                        ...(shouldSyncTutor ? { parentMailingAddress: nextAddr } : {}),
                      });
                    }}
                    placeholder="Ej. Av. América N.º 450"
                    className={INPUT_BASE_CLASS}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-[#102A54]">
                      Ciudad, Departamento y Código Postal *
                    </label>
                    {!activeCandidate.location && (
                      <button
                        type="button"
                        onClick={() =>
                          updateCandidate(activeCandidateIdx, {
                            location: 'Cercado, Cochabamba, 0000',
                          })
                        }
                        className="text-[11px] font-medium text-slate-500 hover:text-[#102A54] underline"
                      >
                        Usar Cercado, Cochabamba, 0000
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={activeCandidate.location}
                    onChange={(e) =>
                      updateCandidate(activeCandidateIdx, { location: e.target.value })
                    }
                    placeholder="Ej. Cercado, Cochabamba, 0000"
                    className={INPUT_BASE_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#102A54] mb-1">
                    Correo electrónico del hermano
                  </label>
                  <input
                    type="email"
                    value={activeCandidate.email}
                    onChange={(e) => updateCandidate(activeCandidateIdx, { email: e.target.value })}
                    placeholder="Ej. nombre@correo.com"
                    className={INPUT_BASE_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#102A54] mb-1">
                    Fecha de nacimiento (Birth Date) *
                  </label>
                  <input
                    type="date"
                    value={activeCandidate.birthDate}
                    onChange={(e) => {
                      updateCandidate(activeCandidateIdx, { birthDate: e.target.value });
                      setBirthDateFromDbMap((prev) => ({
                        ...prev,
                        [activeCandidate.id]: false,
                      }));
                    }}
                    className={INPUT_BASE_CLASS}
                  />
                  {activeBirthFromDb && activeCandidate.birthDate && (
                    <p className="text-[11px] text-emerald-700 mt-1">
                      Completada automáticamente desde la base oficial (puedes editarla si existe
                      algún error).
                    </p>
                  )}
                </div>
              </div>

              {/* Dates Row: Initiatory & Elevation */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-[#102A54] mb-1">
                    Fecha de Grado Iniciático (Initiatory Date) *
                  </label>
                  {activeCandidate.initiationDateFromDb && activeCandidate.initiationDate ? (
                    <div className="h-10 px-3 rounded-lg border border-emerald-200 bg-emerald-50/70 flex items-center justify-between text-xs text-emerald-900">
                      <span className="font-medium">
                        Verificada desde base oficial:{' '}
                        <strong className="font-mono-num">
                          {formatDateMMDDYYYYPreview(activeCandidate.initiationDate)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateCandidate(activeCandidateIdx, { initiationDateFromDb: false })
                        }
                        className="text-[11px] underline text-emerald-800 hover:text-emerald-950"
                      >
                        Cambiar
                      </button>
                    </div>
                  ) : (
                    <input
                      type="date"
                      value={activeCandidate.initiationDate}
                      onChange={(e) =>
                        updateCandidate(activeCandidateIdx, { initiationDate: e.target.value })
                      }
                      className={INPUT_BASE_CLASS}
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#102A54] mb-1">
                    Fecha de Elevación (DeMolay Degree Date) *
                  </label>
                  <input
                    type="date"
                    value={activeCandidate.elevationDate}
                    onChange={(e) =>
                      updateCandidate(activeCandidateIdx, { elevationDate: e.target.value })
                    }
                    className={INPUT_BASE_CLASS}
                  />
                </div>
              </div>

              {/* Parent / Guardian Info */}
              <div className="pt-4 border-t border-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#102A54]">
                    Datos del padre, madre o tutor
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      updateCandidate(activeCandidateIdx, {
                        parentMailingAddress: activeCandidate.mailingAddress,
                        parentLocation: activeCandidate.location,
                      })
                    }
                    className="text-xs font-semibold text-[#102A54] hover:underline"
                  >
                    Copiar domicilio del candidato
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Nombre completo del padre, madre o tutor *
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.parentFullName}
                      onChange={(e) =>
                        updateCandidate(activeCandidateIdx, { parentFullName: e.target.value })
                      }
                      placeholder="Ej. Nombre y apellidos del padre o tutor"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[#102A54] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeCandidate.parentIsSeniorDeMolay}
                        onChange={(e) =>
                          updateCandidate(activeCandidateIdx, {
                            parentIsSeniorDeMolay: e.target.checked,
                          })
                        }
                        className="w-4 h-4 rounded border-slate-300 accent-[#102A54]"
                      />
                      <span>¿Es Senior DeMolay?</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Dirección del padre/madre o tutor
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.parentMailingAddress}
                      onChange={(e) => {
                        setParentAddressTouchedMap((prev) => ({
                          ...prev,
                          [activeCandidate.id]: true,
                        }));
                        updateCandidate(activeCandidateIdx, {
                          parentMailingAddress: e.target.value,
                        });
                      }}
                      placeholder="Se sugiere automáticamente el domicilio del hijo (editable)"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Ciudad / Ubicación del tutor
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.parentLocation}
                      onChange={(e) =>
                        updateCandidate(activeCandidateIdx, { parentLocation: e.target.value })
                      }
                      placeholder="Ej. Cercado, Cochabamba, 0000"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Correo electrónico del tutor
                    </label>
                    <input
                      type="email"
                      value={activeCandidate.parentEmail}
                      onChange={(e) =>
                        updateCandidate(activeCandidateIdx, { parentEmail: e.target.value })
                      }
                      placeholder="Ej. tutor@correo.com"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Teléfono del tutor (sugerido +591, opcional)
                    </label>
                    <input
                      type="tel"
                      value={activeCandidate.parentPhone}
                      onChange={(e) =>
                        updateCandidate(activeCandidateIdx, { parentPhone: e.target.value })
                      }
                      placeholder="Ej. +591 7XXXXXXX"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                </div>
              </div>

              {/* Prev / Next Brother helper */}
              {candidates.length > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={activeCandidateIdx === 0}
                    onClick={() => setActiveCandidateIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102A54] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Hermano anterior</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeCandidateIdx === candidates.length - 1}
                    onClick={() =>
                      setActiveCandidateIdx((i) => Math.min(candidates.length - 1, i + 1))
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102A54] disabled:opacity-40"
                  >
                    <span>Siguiente hermano</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 4: FORMULARIO A-6 CONTROL DE DEPÓSITOS */}
        {step === 4 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
                4. Formulario A-6 — Control de Depósitos
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Se generará en formato Excel editable (.xlsx) conservando fielmente la plantilla
                oficial, con la marca «x» únicamente en ELEVACION y la papeleta incrustada.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Fecha del depósito *
                    </label>
                    <input
                      type="date"
                      value={deposit.date}
                      onChange={(e) => setDeposit((d) => ({ ...d, date: e.target.value }))}
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Hora del depósito *
                    </label>
                    <input
                      type="time"
                      value={deposit.time}
                      onChange={(e) => setDeposit((d) => ({ ...d, time: e.target.value }))}
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Ciudad
                    </label>
                    <input
                      type="text"
                      value={deposit.city}
                      onChange={(e) => setDeposit((d) => ({ ...d, city: e.target.value }))}
                      placeholder="Ej. Cochabamba"
                      className={INPUT_BASE_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      N.º de comprobante *
                    </label>
                    <input
                      type="text"
                      value={deposit.receiptNumber}
                      onChange={(e) => setDeposit((d) => ({ ...d, receiptNumber: e.target.value }))}
                      placeholder="Ej. 1003202608274137978"
                      className={`${INPUT_BASE_CLASS} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Monto depositado (Bs) *
                    </label>
                    <input
                      type="text"
                      value={deposit.amount}
                      onChange={(e) => setDeposit((d) => ({ ...d, amount: e.target.value }))}
                      placeholder="Ej. 1680"
                      className={`${INPUT_BASE_CLASS} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#102A54] mb-1">
                      Capítulo (bloqueado a tu capítulo) *
                    </label>
                    <select
                      value={deposit.chapterId || userChapterId}
                      onChange={(e) => setDeposit((d) => ({ ...d, chapterId: e.target.value }))}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-[#F8FAFD] text-sm text-[#102A54] font-medium outline-none"
                    >
                      <option value={userChapterId}>{lockedChapterA6Label}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#102A54] mb-1">
                    Responsable del depósito *
                  </label>
                  <input
                    type="text"
                    value={deposit.responsibleName}
                    onChange={(e) => setDeposit((d) => ({ ...d, responsibleName: e.target.value }))}
                    placeholder="Ej. Nombre completo del responsable"
                    className={INPUT_BASE_CLASS}
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8FAFD] p-4 space-y-1 text-xs text-slate-700">
                  <p>
                    <strong className="text-[#102A54]">Concepto automático en A-6:</strong>{' '}
                    <span className="font-mono-num font-semibold">
                      Derecho por Elevación x #{candidates.length}
                    </span>
                  </p>
                  <p className="text-slate-500">
                    La columna <strong>ELEVACION</strong> se marcará automáticamente con «x» para
                    los {candidates.length} hermano(s) listados; las demás columnas permanecerán
                    vacías.
                  </p>
                </div>
              </div>

              {/* Receipt Image Uploader */}
              <div className="lg:col-span-5 space-y-3">
                <label className="block text-xs font-semibold text-[#102A54]">
                  Papeleta de depósito («Colar papeleta de depósito aquí»)
                </label>

                <div className="border-2 border-dashed border-slate-300 rounded-2xl p-5 bg-[#F8FAFD] flex flex-col items-center justify-center text-center min-h-[240px] space-y-3">
                  {deposit.receiptImageBase64 ? (
                    <>
                      <img
                        src={deposit.receiptImageBase64}
                        alt="Vista previa de papeleta de depósito"
                        className="max-h-48 w-auto rounded-lg border border-slate-200 object-contain shadow-xs"
                      />
                      <p className="text-xs text-slate-600 truncate max-w-full">
                        {deposit.receiptImageName || 'Comprobante cargado'}
                      </p>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A54] text-white text-xs font-semibold cursor-pointer hover:bg-[#0B1F3F]">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Cambiar imagen</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleReceiptUpload}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDeposit((d) => ({
                              ...d,
                              receiptImageBase64: undefined,
                              receiptImageMime: undefined,
                              receiptImageName: undefined,
                            }))
                          }
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-white"
                        >
                          Quitar
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="w-12 h-12 rounded-xl bg-white border border-slate-200 text-[#102A54] grid place-items-center">
                        <ImageIcon className="w-5 h-5" />
                      </span>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#102A54]">
                          Adjunta la fotografía o captura del comprobante
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Formatos PNG, JPG o WEBP. Se incrustará directamente en el recuadro de
                          papeleta del Excel A-6.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Seleccionar comprobante</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleReceiptUpload}
                          className="hidden"
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: INFORME DE EXAMEN DE INSTRUCCIÓN + FIRMA */}
        {step === 5 && (
          <div className="space-y-7">
            <div>
              <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
                5. Informe de Examen de Instrucción y Firma
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Registra los tres módulos de instrucción (marca manualmente quién asistió), busca al
                instructor o expositor desde la base oficial de tu capítulo, ingresa las
                calificaciones de 0 a 100 y agrega tu firma.
              </p>
            </div>

            {/* 3 Instruction Modules */}
            <div className="space-y-4">
              {(
                [
                  { key: 'normativa', title: 'Módulo I — Normativa y Premiaciones' },
                  { key: 'historia', title: 'Módulo II — Historia' },
                  { key: 'ritual', title: 'Módulo III — Ritual' },
                ] as const
              ).map(({ key, title }) => {
                const mod = modules[key];
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFD]/70 p-4 sm:p-5 space-y-4"
                  >
                    <h3 className="text-sm font-bold text-[#102A54]">{title}</h3>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Fecha de instrucción *
                        </label>
                        <input
                          type="date"
                          value={mod.date || ''}
                          onChange={(e) => {
                            const nextDate = e.target.value;
                            const parts = parseIsoParts(nextDate);
                            setModules((prev) => ({
                              ...prev,
                              [key]: {
                                ...prev[key],
                                date: nextDate,
                                day: parts?.day || '',
                                month: parts?.month || '',
                                year: parts?.year || prev[key].year || currentYear,
                              },
                            }));
                          }}
                          className={INPUT_BASE_CLASS}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Hora *
                        </label>
                        <input
                          type="time"
                          value={mod.time}
                          onChange={(e) =>
                            setModules((prev) => ({
                              ...prev,
                              [key]: { ...prev[key], time: e.target.value },
                            }))
                          }
                          className={INPUT_BASE_CLASS}
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Instructor / Expositor *
                        </label>
                        <InstructorAutocompleteInput
                          value={mod.instructorName}
                          onChange={(nextVal) =>
                            setModules((prev) => ({
                              ...prev,
                              [key]: { ...prev[key], instructorName: nextVal },
                            }))
                          }
                          options={instructorOptions}
                          placeholder="Escribir o elegir de la base..."
                          ariaLabel={`Instructor o expositor de ${title}`}
                        />
                      </div>
                    </div>

                    {/* Manual Attendance Checkboxes (unchecked by default) */}
                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-[#102A54]">
                        Asistencia al módulo (selecciona manualmente a quienes asistieron):
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {candidates.map((c, idx) => {
                          const checked = mod.attendeeIds.includes(c.id);
                          const display =
                            [c.nombres, c.apellidoPaterno, c.apellidoMaterno]
                              .filter(Boolean)
                              .join(' ') || `Hermano #${idx + 1}`;
                          return (
                            <label
                              key={c.id}
                              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#102A54]/5 border-[#102A54]/40 text-[#102A54] font-semibold'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleModuleAttendee(key, c.id)}
                                className="w-4 h-4 accent-[#102A54]"
                              />
                              <span className="truncate">{display}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Nota opcional de recuperación en capítulo hermano (dejar vacío si no aplica)
                      </label>
                      <input
                        type="text"
                        value={mod.absentSisterChapter || ''}
                        onChange={(e) =>
                          setModules((prev) => ({
                            ...prev,
                            [key]: { ...prev[key], absentSisterChapter: e.target.value },
                          }))
                        }
                        placeholder="Ej. Mariscal de Ayacucho"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400/70 outline-none focus:border-[#102A54]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Knowledge Exam Details */}
            <div className="rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#102A54]">Examen de Conocimientos</h3>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Fecha del examen *
                  </label>
                  <input
                    type="date"
                    value={exam.date || ''}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      const parts = parseIsoParts(nextDate);
                      setExam((prev) => ({
                        ...prev,
                        date: nextDate,
                        day: parts?.day || '',
                        month: parts?.month || '',
                        year: parts?.year || prev.year || currentYear,
                      }));
                    }}
                    className={INPUT_BASE_CLASS}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Hora *
                  </label>
                  <input
                    type="time"
                    value={exam.time}
                    onChange={(e) => setExam((prev) => ({ ...prev, time: e.target.value }))}
                    className={INPUT_BASE_CLASS}
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Encargado del examen *
                  </label>
                  <InstructorAutocompleteInput
                    value={exam.examinerName}
                    onChange={(nextVal) =>
                      setExam((prev) => ({ ...prev, examinerName: nextVal }))
                    }
                    options={instructorOptions}
                    placeholder="Escribir o elegir de la base..."
                    ariaLabel="Encargado del Examen de Conocimientos"
                  />
                </div>
              </div>
            </div>

            {/* Final Grades Table (0-100 manual only) */}
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-bold text-[#102A54]">
                  Calificaciones del Examen (0 a 100) *
                </h3>
                <p className="text-xs text-slate-500">
                  Las notas deben ingresarse manualmente para cada candidato (nunca se rellenan
                  automáticamente).
                </p>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFD] border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4 font-semibold w-12">N.º</th>
                      <th className="py-2.5 px-4 font-semibold">Hermano candidato</th>
                      <th className="py-2.5 px-4 font-semibold w-44">Nota (0 – 100)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {candidates.map((c, idx) => (
                      <tr key={c.id} className="bg-white">
                        <td className="py-2.5 px-4 font-mono-num text-xs text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-800">
                          {[c.nombres, c.apellidoPaterno, c.apellidoMaterno]
                            .filter(Boolean)
                            .join(' ') || `Hermano #${idx + 1}`}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              value={c.examScore}
                              onChange={(e) =>
                                updateCandidate(idx, { examScore: e.target.value })
                              }
                              placeholder="0 - 100"
                              className="w-24 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400/70 text-sm font-mono-num outline-none focus:border-[#102A54]"
                            />
                            <span className="text-xs text-slate-500 font-mono-num">/ 100</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Signature Pad & Upload + Locked Signer Identity */}
            <div className="rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#102A54]">
                    Firma del responsable del informe *
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dibuja tu firma directamente o sube una imagen de tu firma (PNG/JPG/WEBP).
                  </p>
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 p-1 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setSignatureMode('draw')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      signatureMode === 'draw'
                        ? 'bg-[#102A54] text-white'
                        : 'text-slate-600 hover:text-[#102A54]'
                    }`}
                  >
                    Dibujar firma
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignatureMode('upload')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      signatureMode === 'upload'
                        ? 'bg-[#102A54] text-white'
                        : 'text-slate-600 hover:text-[#102A54]'
                    }`}
                  >
                    Subir imagen
                  </button>
                </div>
              </div>

              {signatureMode === 'draw' ? (
                <div className="space-y-2.5">
                  <div className="border border-slate-300 rounded-xl bg-white overflow-hidden">
                    <canvas
                      ref={canvasRef}
                      width={640}
                      height={180}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerLeave={handlePointerUp}
                      className="w-full h-40 touch-none cursor-crosshair block"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      {hasDrawnSignature && signatureDataUrl
                        ? 'Firma capturada lista para incrustarse en el informe.'
                        : 'Traza tu firma dentro del recuadro blanco.'}
                    </span>
                    <button
                      type="button"
                      onClick={clearCanvasSignature}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Limpiar firma</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 bg-[#F8FAFD] flex flex-col items-center justify-center text-center space-y-3">
                  {signatureDataUrl ? (
                    <>
                      <img
                        src={signatureDataUrl}
                        alt="Vista previa de firma"
                        className="max-h-28 object-contain bg-white border border-slate-200 rounded-lg px-4 py-2"
                      />
                      <p className="text-xs text-slate-600">
                        {signatureFileName || 'Firma cargada'}
                      </p>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A54] text-white text-xs font-semibold cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Cambiar firma</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleSignatureUpload}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={clearCanvasSignature}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-white"
                        >
                          Quitar
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-slate-600">
                        Sube una imagen clara de tu firma sobre fondo blanco o transparente.
                      </p>
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#102A54] text-white text-xs font-semibold cursor-pointer hover:bg-[#0B1F3F]">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Seleccionar imagen de firma</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleSignatureUpload}
                          className="hidden"
                        />
                      </label>
                    </>
                  )}
                </div>
              )}

              {/* Locked Signer Identification */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F8FAFD] border border-slate-200 rounded-xl p-3.5 text-xs">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                    Firmante bloqueado (sesión)
                  </span>
                  <strong className="text-[#102A54] font-semibold">{lockedSignerName}</strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                    Cargo institucional
                  </span>
                  <strong className="text-[#102A54] font-semibold">{lockedSignerRole}</strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                    Capítulo
                  </span>
                  <strong className="text-[#102A54] font-semibold">{lockedChapterName}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: FINAL REVIEW & GENERATION */}
        {step === 6 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
                6. Revisión final antes de generar los documentos
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Verifica cada sección. Puedes pulsar «Editar» en cualquiera de ellas sin perder
                ningún dato ya ingresado.
              </p>
            </div>

            {validationIssues.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Completa {validationIssues.length} campo(s) pendiente(s) antes de generar:
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-red-800">
                  {validationIssues.map((issue, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-3">
                      <span>• {issue.message}</span>
                      <button
                        type="button"
                        onClick={() => setStep(issue.step)}
                        className="font-semibold underline text-red-900 hover:text-red-700 shrink-0"
                      >
                        Ir al paso {issue.step}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {generationError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 font-medium"
              >
                {generationError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Summary 1: General */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                    Datos generales
                  </h3>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#102A54] hover:underline"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Editar</span>
                  </button>
                </div>
                <dl className="text-xs space-y-1 text-slate-600">
                  <div>
                    <dt className="inline font-semibold text-slate-800">Capítulo: </dt>
                    <dd className="inline">{lockedChapterName}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-800">Gestión: </dt>
                    <dd className="inline font-mono-num">
                      {gestionTerm}-{gestionYear}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-800">Candidatos: </dt>
                    <dd className="inline font-mono-num">
                      {candidates.length} hermano(s) → {form10Count} archivo(s) Formulario 10
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-800">PCC: </dt>
                    <dd className="inline">{pccNameOverride || chapterMeta.defaultPccName}</dd>
                  </div>
                </dl>
              </div>

              {/* Summary 2: Deposit A-6 */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                    Control de Depósitos (A-6)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#102A54] hover:underline"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Editar</span>
                  </button>
                </div>
                <dl className="text-xs space-y-1 text-slate-600">
                  <div>
                    <dt className="inline font-semibold text-slate-800">Comprobante: </dt>
                    <dd className="inline font-mono-num">
                      {deposit.receiptNumber || 'Sin número'} · Bs {deposit.amount || '0'}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-800">Fecha y ciudad: </dt>
                    <dd className="inline">
                      {deposit.date || '—'} {deposit.time} · {deposit.city || 'Cochabamba'}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-800">Concepto: </dt>
                    <dd className="inline font-mono-num">
                      Derecho por Elevación x #{candidates.length}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-slate-800">Papeleta adjunta: </dt>
                    <dd className="inline">
                      {deposit.receiptImageBase64
                        ? deposit.receiptImageName || 'Imagen cargada'
                        : 'Sin imagen adjunta (recuadro vacío)'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Summary 3: Candidates & Form 10 */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-2 md:col-span-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#102A54] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>Candidatos, Formulario 10 y Calificaciones</span>
                  </h3>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#102A54] hover:underline"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Nombres</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#102A54] hover:underline"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Form. 10</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(5)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#102A54] hover:underline"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Informe y notas</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3 font-semibold">#</th>
                        <th className="py-2 pr-3 font-semibold">Nombre completo</th>
                        <th className="py-2 pr-3 font-semibold">Nacimiento</th>
                        <th className="py-2 pr-3 font-semibold">Iniciación</th>
                        <th className="py-2 pr-3 font-semibold">Elevación</th>
                        <th className="py-2 pr-3 font-semibold">Tutor</th>
                        <th className="py-2 font-semibold text-right">Nota</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {candidates.map((c, idx) => (
                        <tr key={c.id}>
                          <td className="py-2 pr-3 font-mono-num text-slate-500">{idx + 1}</td>
                          <td className="py-2 pr-3 font-medium text-slate-800">
                            {[c.nombres, c.apellidoPaterno, c.apellidoMaterno]
                              .filter(Boolean)
                              .join(' ') || '—'}
                          </td>
                          <td className="py-2 pr-3 font-mono-num text-slate-600">
                            {formatDateMMDDYYYYPreview(c.birthDate)}
                          </td>
                          <td className="py-2 pr-3 font-mono-num text-slate-600">
                            {formatDateMMDDYYYYPreview(c.initiationDate)}
                          </td>
                          <td className="py-2 pr-3 font-mono-num text-slate-600">
                            {formatDateMMDDYYYYPreview(c.elevationDate)}
                          </td>
                          <td className="py-2 pr-3 text-slate-600">{c.parentFullName || '—'}</td>
                          <td className="py-2 font-mono-num font-semibold text-[#102A54] text-right">
                            {c.examScore !== '' ? `${c.examScore}/100` : 'Pendiente'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Summary 4: Instruction Report & Signature */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-2 md:col-span-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                    Informe de Examen de Instrucción y Firma
                  </h3>
                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#102A54] hover:underline"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Editar</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600">
                  <div>
                    <strong className="block text-slate-800">Normativa y Premiaciones</strong>
                    <span>
                      {modules.normativa.day || '—'} de{' '}
                      {getSpanishMonthLabel(modules.normativa.month)} ·{' '}
                      {modules.normativa.attendeeIds.length}/{candidates.length} asistente(s)
                    </span>
                  </div>
                  <div>
                    <strong className="block text-slate-800">Historia</strong>
                    <span>
                      {modules.historia.day || '—'} de {getSpanishMonthLabel(modules.historia.month)}{' '}
                      · {modules.historia.attendeeIds.length}/{candidates.length} asistente(s)
                    </span>
                  </div>
                  <div>
                    <strong className="block text-slate-800">Ritual</strong>
                    <span>
                      {modules.ritual.day || '—'} de {getSpanishMonthLabel(modules.ritual.month)} ·{' '}
                      {modules.ritual.attendeeIds.length}/{candidates.length} asistente(s)
                    </span>
                  </div>
                  <div>
                    <strong className="block text-slate-800">Examen y Firmante</strong>
                    <span>
                      {exam.day || '—'} de {getSpanishMonthLabel(exam.month)} · {lockedSignerName}{' '}
                      ({lockedSignerRole})
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Wizard Footer Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-slate-200">
          <button
            type="button"
            onClick={() => {
              if (step === 1) {
                setMode('landing');
              } else {
                setStep((prev) => (prev - 1) as WizardStep);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{step === 1 ? 'Volver a portada' : 'Paso anterior'}</span>
          </button>

          {step < 6 ? (
            <button
              type="button"
              onClick={() => setStep((prev) => (prev + 1) as WizardStep)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold transition-colors"
            >
              <span>Continuar al paso {step + 1}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={generating || validationIssues.length > 0}
              onClick={handleGenerateDocuments}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#102A54] hover:bg-[#0B1F3F] text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generando documentos oficiales...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-[#E6C55B]" />
                  <span>Generar y descargar documentos</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
