import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Loader2,
  Plus,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import {
  OFFICIAL_CHAPTER_METADATA,
  canAccessBalotajePapers,
  type BalotajeGenerationResponse,
  type ForasteroInput,
  type ForasteroMasonicRef,
  type ForasteroPersonalRef,
  type StoredForasteroRecord,
} from '../../types/portal';
import {
  deleteForasteroApi,
  exportForasterosExcelApi,
  fetchBalotajeContextApi,
  generateBalotajePapersApi,
  loadForasteroWithMediaApi,
  saveForasteroApi,
  type BalotajeContextResponse,
} from '../../services/apiClient';
import { calculateExactAge } from '../../utils/memberSelectors';

const BALOTAJE_CAROUSEL_IMAGES: Array<{ src: string; alt: string }> = [
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.30.13_PM_adf1ab80.jpeg',
    alt: 'Integrantes de la Orden DeMolay Cochabamba en reunión capitular',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.34.17_PM_80f50804.jpeg',
    alt: 'Actividad fraternal de DeMolay Cochabamba',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-02_at_3.24.23_PM_f3c94573.jpeg',
    alt: 'Ceremonia oficial en templo de DeMolay Cochabamba',
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-01_at_9.34.17_PM__1__a6f8f175.jpeg',
    alt: 'Oficialidad y hermanos de DeMolay Cochabamba',
  },
];

const OFFICIAL_CHAPTERS_LIST = Object.values(OFFICIAL_CHAPTER_METADATA);

function formatTodayMmDdYyyy(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

function formatDateDdMmYyyy(iso?: string): string {
  if (!iso) return '—';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function formatBalotajeLongEs(iso?: string): string {
  if (!iso) return '—';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const months = [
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
  const monthIdx = Number(m[2]) - 1;
  return `${Number(m[3])} de ${months[monthIdx] || m[2]} de ${m[1]}`;
}

function downloadBase64File(base64: string, fileName: string, mimeType: string) {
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
  a.remove();
  URL.revokeObjectURL(url);
}

function createEmptyPersonalRef(idx: number): ForasteroPersonalRef {
  return {
    id: `pref-${Date.now()}-${idx}`,
    nombres: '',
    apellidoPaterno: '',
    apellidoMaterno: '',
    phone: '',
    relationType: 'Conocido',
    otherRelationText: '',
  };
}

function createEmptyMasonicRef(idx: number): ForasteroMasonicRef {
  return {
    id: `mref-${Date.now()}-${idx}`,
    nombres: '',
    apellidoPaterno: '',
    apellidoMaterno: '',
    phone: '',
    lodgeName: '',
  };
}

function createEmptyForastero(defaultChapterLabel: string): ForasteroInput {
  return {
    primerNombre: '',
    segundoNombre: '',
    apellidoPaterno: '',
    apellidoMaterno: '',
    birthDate: '',
    birthPlace: 'Cercado, Cochabamba',
    ciNumber: '',
    ciComplement: 'CB',
    educationType: 'colegio',
    schoolName: '',
    schoolGrade: '',
    universityName: '',
    universityCareer: '',
    universitySemester: '',
    address: '',
    phone: '',
    mobile: '',
    email: '',
    sponsor: {
      type: 'demolay',
      fullName: '',
      phone: '',
      email: '',
      chapterOrLodge: defaultChapterLabel,
      memberIdNumber: '',
    },
    father: {
      fullName: '',
      address: '',
      email: '',
      phone: '',
      isMason: false,
      lodgeName: '',
      isSeniorDeMolay: false,
      seniorChapterId: '',
      seniorDemolayId: '',
    },
    mother: {
      fullName: '',
      address: '',
      email: '',
      phone: '',
    },
    personalRefs: [createEmptyPersonalRef(1)],
    masonicRefs: [],
  };
}

/**
 * Procesa cualquier fotografía cargada en un cuadrado exacto 1:1 (450x450 px)
 * con fondo rojo institucional (#D61F26), evitando deformación del rostro.
 */
async function processPhotoToSquareRedBg(
  dataUrl: string,
  fitMode: 'cover' | 'contain',
  verticalOffsetPct = 35
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 450;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('No se pudo inicializar el procesador de imagen.'));
        return;
      }

      // Fondo rojo institucional 3x3
      ctx.fillStyle = '#D61F26';
      ctx.fillRect(0, 0, size, size);

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;

      if (fitMode === 'cover') {
        const scale = Math.max(size / srcW, size / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const dx = (size - drawW) / 2;
        const maxShiftY = size - drawH; // <= 0
        const dy = maxShiftY * (Math.max(0, Math.min(100, verticalOffsetPct)) / 100);
        ctx.drawImage(img, dx, dy, drawW, drawH);
      } else {
        const padding = 10;
        const inner = size - padding * 2;
        const scale = Math.min(inner / srcW, inner / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const dx = (size - drawW) / 2;
        const dy = (size - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);
      }

      resolve(canvas.toDataURL('image/jpeg', 0.92));
    };
    img.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    img.src = dataUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

interface PhotoEditState {
  rawDataUrl: string;
  fitMode: 'cover' | 'contain';
  verticalOffsetPct: number;
}

export function BalotajePapersView() {
  const { currentUser, isDemoMode, showToast } = usePortal();
  const isAllowed = canAccessBalotajePapers(currentUser);

  const [mode, setMode] = useState<'landing' | 'wizard' | 'completed'>('landing');
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [carouselIdx, setCarouselIdx] = useState(0);

  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState('');
  const [contextData, setContextData] = useState<BalotajeContextResponse | null>(null);
  const [savedForasteros, setSavedForasteros] = useState<StoredForasteroRecord[]>([]);

  // Wizard state
  const [balotajeDate, setBalotajeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [candidateCount, setCandidateCount] = useState(1);
  const [forasteros, setForasteros] = useState<ForasteroInput[]>(() => [
    createEmptyForastero(OFFICIAL_CHAPTER_METADATA['cap-primax-75003'].fullName),
  ]);
  const [activeCandidateIdx, setActiveCandidateIdx] = useState(0);

  // Track whether parent addresses were manually touched per candidate index
  const [fatherAddrTouched, setFatherAddrTouched] = useState<Record<number, boolean>>({});
  const [motherAddrTouched, setMotherAddrTouched] = useState<Record<number, boolean>>({});
  const [photoEditByIdx, setPhotoEditByIdx] = useState<Record<number, PhotoEditState>>({});
  const [sponsorQueryByIdx, setSponsorQueryByIdx] = useState<Record<number, string>>({});
  const [sponsorDropdownOpen, setSponsorDropdownOpen] = useState(false);

  const [savingCandidateIdx, setSavingCandidateIdx] = useState<number | null>(null);
  const [loadingForasteroId, setLoadingForasteroId] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState('');
  const [generatedResult, setGeneratedResult] = useState<BalotajeGenerationResponse | null>(null);

  // Automatic smooth carousel advance every 4.5 seconds
  useEffect(() => {
    const timer = window.setInterval(() => {
      setCarouselIdx((prev) => (prev + 1) % BALOTAJE_CAROUSEL_IMAGES.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, []);

  const authParams = useMemo(
    () => ({
      isDemo: isDemoMode,
      demoRole: isDemoMode ? currentUser?.role : undefined,
      demoChapterId: isDemoMode ? currentUser?.activeChapterId : undefined,
      demoDisplayName: isDemoMode ? currentUser?.displayName : undefined,
    }),
    [isDemoMode, currentUser?.role, currentUser?.activeChapterId, currentUser?.displayName]
  );

  const loadContext = async () => {
    if (!isAllowed || !currentUser) return;
    setContextLoading(true);
    setContextError('');
    try {
      const resp = await fetchBalotajeContextApi(authParams);
      if (!resp.ok) {
        setContextError(resp.error || 'No se pudo cargar el contexto del módulo de Balotaje.');
        return;
      }
      setContextData(resp);
      setSavedForasteros(resp.savedForasteros || []);
      const defaultChapterFullName = resp.chapter?.fullName || '';
      setForasteros((prev) =>
        prev.map((item) => ({
          ...item,
          sponsor:
            item.sponsor.type === 'demolay' && !item.sponsor.chapterOrLodge
              ? { ...item.sponsor, chapterOrLodge: defaultChapterFullName }
              : item.sponsor,
        }))
      );
    } catch {
      setContextError('Error de comunicación al cargar los datos de Balotaje.');
    } finally {
      setContextLoading(false);
    }
  };

  useEffect(() => {
    void loadContext();
  }, [isAllowed, currentUser?.uid, currentUser?.role, currentUser?.activeChapterId, isDemoMode]);

  const chapterFullName =
    contextData?.chapter?.fullName ||
    (currentUser?.activeChapterId
      ? OFFICIAL_CHAPTER_METADATA[currentUser.activeChapterId]?.fullName
      : '') ||
    'Capítulo DeMolay';

  const officialSponsors = contextData?.officialSponsors || [];

  const handleCandidateCountChange = (nextCount: number) => {
    const safe = Math.max(1, Math.min(36, Math.floor(nextCount) || 1));
    setCandidateCount(safe);
    setForasteros((prev) => {
      if (safe === prev.length) return prev;
      if (safe < prev.length) {
        return prev.slice(0, safe);
      }
      const next = [...prev];
      while (next.length < safe) {
        next.push(createEmptyForastero(chapterFullName));
      }
      return next;
    });
    setActiveCandidateIdx((prev) => Math.min(prev, safe - 1));
  };

  const updateForastero = (idx: number, updater: (prev: ForasteroInput) => ForasteroInput) => {
    setForasteros((prev) => prev.map((item, i) => (i === idx ? updater(item) : item)));
  };

  const handleLoadSavedForasteroIntoSlot = async (
    forasteroId: string,
    targetSlot?: number,
    jumpToStep2 = false
  ) => {
    setLoadingForasteroId(forasteroId);
    try {
      const resp = await loadForasteroWithMediaApi({
        forasteroId,
        ...authParams,
      });
      if (!resp.ok || !resp.record) {
        showToast(resp.error || 'No se pudo cargar el registro del forastero.', 'error');
        return;
      }
      const r = resp.record;
      const hydrated: ForasteroInput = {
        id: r.id,
        primerNombre: r.primerNombre,
        segundoNombre: r.segundoNombre || '',
        apellidoPaterno: r.apellidoPaterno,
        apellidoMaterno: r.apellidoMaterno,
        birthDate: r.birthDate,
        birthPlace: r.birthPlace || 'Cercado, Cochabamba',
        ciNumber: r.ciNumber,
        ciComplement: r.ciComplement || 'CB',
        educationType: r.educationType,
        schoolName: r.schoolName || '',
        schoolGrade: r.schoolGrade || '',
        universityName: r.universityName || '',
        universityCareer: r.universityCareer || '',
        universitySemester: r.universitySemester || '',
        address: r.address,
        phone: r.phone || '',
        mobile: r.mobile,
        email: r.email || '',
        photo3x3Base64: resp.photo3x3Base64,
        photo3x3FileName: resp.photo3x3Base64 ? `${r.fullName}_3x3.jpg` : undefined,
        sponsor: { ...r.sponsor },
        father: { ...r.father },
        mother: { ...r.mother },
        personalRefs:
          r.personalRefs && r.personalRefs.length > 0
            ? r.personalRefs
            : [createEmptyPersonalRef(1)],
        masonicRefs: r.masonicRefs || [],
        ciAnversoBase64: resp.ciAnversoBase64,
        ciAnversoFileName: resp.ciAnversoBase64 ? `${r.fullName}_CI_Anverso.jpg` : undefined,
        ciReversoBase64: resp.ciReversoBase64,
        ciReversoFileName: resp.ciReversoBase64 ? `${r.fullName}_CI_Reverso.jpg` : undefined,
      };

      if (typeof targetSlot === 'number') {
        setForasteros((prev) => prev.map((item, i) => (i === targetSlot ? hydrated : item)));
        setFatherAddrTouched((prev) => ({ ...prev, [targetSlot]: Boolean(hydrated.father.address) }));
        setMotherAddrTouched((prev) => ({ ...prev, [targetSlot]: Boolean(hydrated.mother.address) }));
        setSponsorQueryByIdx((prev) => ({ ...prev, [targetSlot]: hydrated.sponsor.fullName }));
        setActiveCandidateIdx(targetSlot);
      } else {
        // Put in first empty slot or append a new slot
        const existingIdx = forasteros.findIndex((f) => f.id === hydrated.id);
        if (existingIdx >= 0) {
          setForasteros((prev) => prev.map((item, i) => (i === existingIdx ? hydrated : item)));
          setActiveCandidateIdx(existingIdx);
        } else {
          const emptyIdx = forasteros.findIndex(
            (f) => !f.primerNombre.trim() && !f.apellidoPaterno.trim() && !f.ciNumber.trim()
          );
          if (emptyIdx >= 0) {
            setForasteros((prev) => prev.map((item, i) => (i === emptyIdx ? hydrated : item)));
            setActiveCandidateIdx(emptyIdx);
            setFatherAddrTouched((prev) => ({ ...prev, [emptyIdx]: Boolean(hydrated.father.address) }));
            setMotherAddrTouched((prev) => ({ ...prev, [emptyIdx]: Boolean(hydrated.mother.address) }));
            setSponsorQueryByIdx((prev) => ({ ...prev, [emptyIdx]: hydrated.sponsor.fullName }));
          } else {
            const newIdx = forasteros.length;
            setForasteros((prev) => [...prev, hydrated]);
            setCandidateCount(newIdx + 1);
            setActiveCandidateIdx(newIdx);
            setFatherAddrTouched((prev) => ({ ...prev, [newIdx]: Boolean(hydrated.father.address) }));
            setMotherAddrTouched((prev) => ({ ...prev, [newIdx]: Boolean(hydrated.mother.address) }));
            setSponsorQueryByIdx((prev) => ({ ...prev, [newIdx]: hydrated.sponsor.fullName }));
          }
        }
      }

      if (r.balotajeDate) {
        setBalotajeDate(r.balotajeDate);
      }

      if (jumpToStep2) {
        setMode('wizard');
        setWizardStep(2);
      }
      showToast(`Forastero «${r.fullName}» cargado desde la base independiente.`, 'success');
    } catch {
      showToast('No se pudo recuperar el registro del forastero.', 'error');
    } finally {
      setLoadingForasteroId(null);
    }
  };

  const handleSaveForasteroDraft = async (idx: number) => {
    const candidate = forasteros[idx];
    if (!candidate) return;
    setSavingCandidateIdx(idx);
    try {
      const resp = await saveForasteroApi({
        forastero: candidate,
        ...authParams,
      });
      if (!resp.ok || !resp.forastero) {
        showToast(resp.error || 'Completa los campos mínimos antes de guardar.', 'error');
        return;
      }
      setSavedForasteros(resp.savedForasteros || []);
      updateForastero(idx, (prev) => ({ ...prev, id: resp.forastero!.id }));
      showToast(`Forastero «${resp.forastero.fullName}» guardado en la Base de Forasteros.`, 'success');
    } catch {
      showToast('Error al guardar el borrador del forastero.', 'error');
    } finally {
      setSavingCandidateIdx(null);
    }
  };

  const handleDeleteSavedForastero = async (record: StoredForasteroRecord) => {
    try {
      const resp = await deleteForasteroApi({
        forasteroId: record.id,
        ...authParams,
      });
      if (!resp.ok) {
        showToast(resp.error || 'No se pudo eliminar el registro.', 'error');
        return;
      }
      setSavedForasteros(resp.savedForasteros || []);
      showToast(`Registro de «${record.fullName}» eliminado de la base de forasteros.`, 'info');
    } catch {
      showToast('No se pudo eliminar el registro.', 'error');
    }
  };

  const handleExportForasterosExcel = async () => {
    setExportingExcel(true);
    try {
      const resp = await exportForasterosExcelApi(authParams);
      if (!resp.ok || !resp.base64 || !resp.fileName || !resp.mimeType) {
        showToast(resp.error || 'No se pudo exportar la base de forasteros.', 'error');
        return;
      }
      downloadBase64File(resp.base64, resp.fileName, resp.mimeType);
      showToast('Base de Datos de Forasteros exportada en Excel (.xlsx).', 'success');
    } catch {
      showToast('Error al exportar el archivo Excel de forasteros.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  const handlePhotoUpload = async (idx: number, file: File | null) => {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      showToast('La fotografía no debe superar los 6 MB.', 'error');
      return;
    }
    try {
      const rawDataUrl = await readFileAsDataUrl(file);
      const processed = await processPhotoToSquareRedBg(rawDataUrl, 'cover', 30);
      setPhotoEditByIdx((prev) => ({
        ...prev,
        [idx]: { rawDataUrl, fitMode: 'cover', verticalOffsetPct: 30 },
      }));
      updateForastero(idx, (prev) => ({
        ...prev,
        photo3x3Base64: processed,
        photo3x3FileName: file.name,
      }));
      showToast('Fotografía ajustada a formato 3×3 (1:1) con fondo rojo.', 'success');
    } catch {
      showToast('No se pudo procesar la fotografía seleccionada.', 'error');
    }
  };

  const handleReprocessPhoto = async (
    idx: number,
    nextFit: 'cover' | 'contain',
    nextOffset: number
  ) => {
    const state = photoEditByIdx[idx];
    if (!state) return;
    try {
      const processed = await processPhotoToSquareRedBg(state.rawDataUrl, nextFit, nextOffset);
      setPhotoEditByIdx((prev) => ({
        ...prev,
        [idx]: { ...state, fitMode: nextFit, verticalOffsetPct: nextOffset },
      }));
      updateForastero(idx, (prev) => ({
        ...prev,
        photo3x3Base64: processed,
      }));
    } catch {
      // ignore transient canvas errors
    }
  };

  const handleCiUpload = async (idx: number, side: 'anverso' | 'reverso', file: File | null) => {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      showToast('La imagen de Cédula de Identidad no debe superar los 6 MB.', 'error');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      updateForastero(idx, (prev) =>
        side === 'anverso'
          ? { ...prev, ciAnversoBase64: dataUrl, ciAnversoFileName: file.name }
          : { ...prev, ciReversoBase64: dataUrl, ciReversoFileName: file.name }
      );
    } catch {
      showToast('No se pudo leer la imagen de la Cédula de Identidad.', 'error');
    }
  };

  // Validate all candidates before generation
  const validationIssues = useMemo(() => {
    const issues: Array<{ candidateIdx?: number; message: string }> = [];
    if (!balotajeDate) {
      issues.push({ message: 'Indica la fecha oficial del balotaje en el Paso 1.' });
    }
    forasteros.forEach((f, idx) => {
      const label =
        [f.primerNombre, f.apellidoPaterno].filter(Boolean).join(' ').trim() ||
        `Forastero #${idx + 1}`;
      if (!f.primerNombre.trim() || !f.apellidoPaterno.trim() || !f.apellidoMaterno.trim()) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Completa primer nombre, apellido paterno y apellido materno.`,
        });
      }
      if (!f.birthDate) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Registra la fecha de nacimiento.`,
        });
      }
      if (!f.ciNumber.trim()) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Registra el número de Cédula de Identidad.`,
        });
      }
      if (f.educationType === 'colegio' && (!f.schoolName.trim() || !f.schoolGrade.trim())) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Completa nombre del colegio y curso.`,
        });
      }
      if (
        f.educationType === 'universidad' &&
        (!f.universityName.trim() || !f.universityCareer.trim() || !f.universitySemester.trim())
      ) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Completa universidad, carrera y semestre.`,
        });
      }
      if (!f.address.trim() || !f.mobile.trim()) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Completa dirección de domicilio y celular.`,
        });
      }
      if (!f.photo3x3Base64) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Adjunta la fotografía 3×3 fondo rojo.`,
        });
      }
      if (!f.sponsor.fullName.trim()) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Selecciona o registra el nombre del padrino.`,
        });
      }
      const validPersonalRefs = f.personalRefs.filter(
        (r) => r.nombres.trim() || r.apellidoPaterno.trim()
      );
      if (validPersonalRefs.length < 1) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Registra al menos 1 referencia personal adulta.`,
        });
      }
      if (!f.ciAnversoBase64 || !f.ciReversoBase64) {
        issues.push({
          candidateIdx: idx,
          message: `${label}: Adjunta ambas caras de la Cédula de Identidad (anverso y reverso).`,
        });
      }
    });
    return issues;
  }, [balotajeDate, forasteros]);

  const handleGenerateDocuments = async () => {
    if (validationIssues.length > 0) {
      setGenerationError(validationIssues[0].message);
      return;
    }
    setGenerating(true);
    setGenerationError('');
    try {
      const resp = await generateBalotajePapersApi({
        balotajeDate,
        forasteros,
        ...authParams,
      });
      if (!resp.ok || !resp.files) {
        setGenerationError(resp.error || 'No se pudieron generar los documentos de balotaje.');
        return;
      }
      setGeneratedResult(resp);
      if (resp.savedForasteros) {
        setSavedForasteros(resp.savedForasteros);
      }
      setMode('completed');
      showToast('Paquete oficial de Papeles para el Balotaje generado correctamente.', 'success');
    } catch {
      setGenerationError('Error de conexión al generar los documentos de balotaje.');
    } finally {
      setGenerating(false);
    }
  };

  const handleResetToLanding = () => {
    setMode('landing');
    setWizardStep(1);
    setGeneratedResult(null);
    setGenerationError('');
    setCandidateCount(1);
    setForasteros([createEmptyForastero(chapterFullName)]);
    setActiveCandidateIdx(0);
    setFatherAddrTouched({});
    setMotherAddrTouched({});
    setPhotoEditByIdx({});
    setSponsorQueryByIdx({});
  };

  if (!isAllowed) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-red-50 text-[#c8102e] grid place-items-center mx-auto">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h1 className="font-serif-display text-2xl font-bold text-[#102A54]">
          Acceso restringido al módulo de Balotaje
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          El módulo <strong>Papeles para el Balotaje</strong> está reservado exclusivamente para el
          Maestre Consejero, Escriba, Consejo Consultivo y Presidente del Consejo Consultivo de cada
          capítulo.
        </p>
      </section>
    );
  }

  const activeCandidate = forasteros[activeCandidateIdx] || forasteros[0];
  const activeAge = calculateExactAge(activeCandidate?.birthDate);
  const activeSponsorQuery = sponsorQueryByIdx[activeCandidateIdx] ?? activeCandidate?.sponsor.fullName ?? '';
  const filteredSponsors = useMemo(() => {
    const q = activeSponsorQuery.trim().toLowerCase();
    if (!q) return officialSponsors.slice(0, 12);
    return officialSponsors
      .filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          (m.demolayCard || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [officialSponsors, activeSponsorQuery]);

  // Pagination preview for A-8 (max 6 per page)
  const a8Pages = useMemo(() => {
    const pages: ForasteroInput[][] = [];
    for (let i = 0; i < forasteros.length; i += 6) {
      pages.push(forasteros.slice(i, i + 6));
    }
    return pages;
  }, [forasteros]);

  // -------------------------------------------------------------------------
  // LANDING VIEW
  // -------------------------------------------------------------------------
  if (mode === 'landing') {
    return (
      <div className="space-y-8">
        {/* Hero with Automatic 4-Image Carousel */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-[#0D2347] text-white shadow-lg">
          <div className="relative h-[360px] sm:h-[430px] w-full overflow-hidden">
            {BALOTAJE_CAROUSEL_IMAGES.map((img, idx) => (
              <img
                key={img.src}
                src={img.src}
                alt={img.alt}
                className={`absolute inset-0 w-full h-full object-cover object-center transition-all duration-1000 ease-in-out ${
                  idx === carouselIdx ? 'opacity-100 scale-100' : 'opacity-0 scale-105 pointer-events-none'
                }`}
              />
            ))}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(9,26,54,0.52) 0%, rgba(13,35,71,0.78) 60%, rgba(9,26,54,0.95) 100%)',
              }}
            />

            <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-6 py-10 max-w-3xl mx-auto">
              <span className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] font-semibold text-[#F2D872] mb-3">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{chapterFullName}</span>
              </span>
              <h1 className="font-serif-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
                Papeles para el Balotaje
              </h1>
              <p className="mt-3 text-sm sm:text-base text-slate-200 max-w-xl leading-relaxed">
                Prepara la Hoja de Filiación (A-7), el Cuadro de Filiación (A-8) y las Fotocopias de
                Cédula de Identidad con respaldo independiente de forasteros para la posterior
                iniciación.
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMode('wizard');
                    setWizardStep(1);
                  }}
                  disabled={contextLoading}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#0D2347] font-bold text-sm shadow-lg transition-all cursor-pointer disabled:opacity-60"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Comienza a hacer los papeles</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Subtle carousel progress indicators */}
              <div className="mt-7 flex items-center gap-2" aria-hidden="true">
                {BALOTAJE_CAROUSEL_IMAGES.map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-full transition-all duration-500 ${
                      idx === carouselIdx ? 'w-8 bg-[#F2D872]' : 'w-2 bg-white/40'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {contextError && (
          <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-sm text-red-800 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{contextError}</span>
          </div>
        )}

        {/* Independent Forasteros Database Quick-Access Panel */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#102A54] text-[#F2D872] grid place-items-center shrink-0">
                <Database className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-serif-display text-lg font-bold text-[#102A54]">
                  Base de Datos Independiente de Forasteros (Pre-Iniciación)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Almacena únicamente postulantes en proceso de balotaje o pendientes de iniciación.
                  No se mezclan con la base oficial de hermanos del capítulo.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportForasterosExcel}
                disabled={exportingExcel || savedForasteros.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#102A54] disabled:opacity-50"
              >
                {exportingExcel ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                )}
                <span>Descargar Excel de Forasteros (.xlsx)</span>
              </button>
            </div>
          </div>

          {savedForasteros.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aún no hay forasteros guardados en este capítulo. Al guardar o generar papeles de
              balotaje, quedarán respaldados automáticamente aquí para reutilizarlos en la iniciación.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4 font-semibold">Nombre completo</th>
                    <th className="py-3 px-4 font-semibold">C.I.</th>
                    <th className="py-3 px-4 font-semibold">Edad</th>
                    <th className="py-3 px-4 font-semibold">Estudios</th>
                    <th className="py-3 px-4 font-semibold">Fecha Balotaje</th>
                    <th className="py-3 px-4 font-semibold">Adjuntos</th>
                    <th className="py-3 px-4 font-semibold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {savedForasteros.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-[#102A54]">{rec.fullName}</td>
                      <td className="py-3 px-4 font-mono-num text-slate-700">{rec.ciFormatted}</td>
                      <td className="py-3 px-4 text-slate-700">
                        {rec.calculatedAge !== null ? `${rec.calculatedAge} años` : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {rec.educationType === 'colegio'
                          ? `${rec.schoolName || '—'} (${rec.schoolGrade || '—'})`
                          : `${rec.universityName || '—'} · ${rec.universityCareer || '—'}`}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {formatDateDdMmYyyy(rec.balotajeDate)}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600">
                        {[
                          rec.hasPhoto3x3 ? 'Foto 3×3' : null,
                          rec.hasCiAnverso && rec.hasCiReverso ? 'CI completo' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Pendiente'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => handleLoadSavedForasteroIntoSlot(rec.id, undefined, true)}
                          disabled={loadingForasteroId === rec.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#102A54] hover:bg-[#193B72] text-white font-semibold"
                        >
                          {loadingForasteroId === rec.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FileText className="w-3.5 h-3.5" />
                          )}
                          <span>Cargar / Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedForastero(rec)}
                          title="Eliminar forastero"
                          className="inline-flex items-center p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // COMPLETED VIEW
  // -------------------------------------------------------------------------
  if (mode === 'completed' && generatedResult) {
    const a7Zip = generatedResult.files?.find((f) => f.docType === 'a7_zip');
    const a8Docx = generatedResult.files?.find((f) => f.docType === 'a8_docx');
    const ciPdf = generatedResult.files?.find((f) => f.docType === 'ci_pdf');

    return (
      <section className="max-w-3xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-7 sm:p-8 bg-gradient-to-br from-[#0D2347] to-[#173A72] text-white">
          <div className="flex items-start gap-4">
            <span className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-emerald-300 grid place-items-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </span>
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#F2D872] font-semibold">
                Documentos Oficiales Listos
              </p>
              <h1 className="font-serif-display text-2xl sm:text-3xl font-bold mt-1">
                Papeles para el Balotaje generados
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 mt-1.5">
                {generatedResult.chapterName} · {generatedResult.totalForasteros}{' '}
                {generatedResult.totalForasteros === 1 ? 'forastero procesado' : 'forasteros procesados'} ·
                Respaldados automáticamente en la Base de Datos Independiente de Forasteros.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-4">
          {[
            {
              file: a7Zip,
              title: 'Hojas de Filiación A-7 (ZIP con Word editables)',
              subtitle:
                'Incluye un documento Word editable por cada forastero con fotografía 3×3 y Cédula de Identidad.',
              icon: FileArchive,
            },
            {
              file: a8Docx,
              title: 'Cuadro de Filiación A-8 (Word editable)',
              subtitle:
                'Formato oficial paginado automáticamente (máximo 6 forasteros por página) listo para firma.',
              icon: FileText,
            },
            {
              file: ciPdf,
              title: 'Fotocopia de Cédula de Identidad (PDF)',
              subtitle:
                'Una página por forastero en tamaño Carta con anverso arriba y reverso abajo sin recortes.',
              icon: CreditCard,
            },
          ].map(({ file, title, subtitle, icon: Icon }) =>
            file ? (
              <div
                key={file.key}
                className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span className="w-10 h-10 rounded-xl bg-[#102A54] text-[#F2D872] grid place-items-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#102A54]">{title}</h3>
                    <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
                    <p className="text-[11px] font-mono-num text-slate-500 mt-1 truncate">
                      {file.fileName} · {(file.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadBase64File(file.base64, file.fileName, file.mimeType)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white text-xs font-semibold shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar</span>
                </button>
              </div>
            ) : null
          )}

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleExportForasterosExcel}
              disabled={exportingExcel}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#102A54]"
            >
              {exportingExcel ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              )}
              <span>Exportar Base de Forasteros (.xlsx)</span>
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('wizard');
                  setWizardStep(2);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Volver a editar
              </button>
              <button
                type="button"
                onClick={handleResetToLanding}
                className="px-6 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white text-xs font-bold"
              >
                Finalizar
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // -------------------------------------------------------------------------
  // WIZARD VIEW (Steps 1, 2, 3)
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      {/* Header + Stepper */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => setMode('landing')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#102A54] mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al inicio del módulo</span>
          </button>
          <h1 className="font-serif-display text-2xl font-bold text-[#102A54]">
            Papeles para el Balotaje
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {chapterFullName} · Localidad: Cochabamba, Bolivia
          </p>
        </div>

        <div className="flex items-center gap-2">
          {[
            { num: 1 as const, label: '1. Configuración' },
            { num: 2 as const, label: '2. Hojas A-7 y CI' },
            { num: 3 as const, label: '3. Cuadro A-8 y Generar' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setWizardStep(s.num)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                wizardStep === s.num
                  ? 'bg-[#102A54] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* STEP 1: Cantidad de forasteros + Fecha del balotaje */}
      {wizardStep === 1 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
              Paso 1 · Datos generales del Balotaje
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Define cuántos forasteros ingresarán al balotaje y la fecha oficial de la sesión. Esta
              fecha se aplicará automáticamente al Cuadro de Filiación (A-8).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2">
              <label htmlFor="balotajeCount" className="block text-xs font-bold text-[#102A54]">
                Cantidad de forasteros (1 a 36)
              </label>
              <input
                id="balotajeCount"
                type="number"
                min={1}
                max={36}
                value={candidateCount}
                onChange={(e) => handleCandidateCountChange(Number(e.target.value))}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
              />
              <p className="text-[11px] text-slate-500">
                Si registras más de 6 forasteros, el Cuadro de Filiación (A-8) generará
                automáticamente páginas adicionales limpias de hasta 6 tarjetas por hoja.
              </p>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2">
              <label htmlFor="balotajeDateInput" className="block text-xs font-bold text-[#102A54]">
                Fecha del Balotaje *
              </label>
              <div className="relative">
                <input
                  id="balotajeDateInput"
                  type="date"
                  value={balotajeDate}
                  onChange={(e) => setBalotajeDate(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Fecha formateada para el A-8: <strong>{formatBalotajeLongEs(balotajeDate)}</strong>
              </p>
            </div>
          </div>

          {savedForasteros.length > 0 && (
            <div className="p-4 rounded-2xl border border-blue-100 bg-blue-50/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#102A54]">
                  Cargar forasteros guardados previamente en este capítulo ({savedForasteros.length})
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {savedForasteros.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => handleLoadSavedForasteroIntoSlot(rec.id)}
                    disabled={loadingForasteroId === rec.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#102A54] text-xs font-medium text-[#102A54]"
                  >
                    {loadingForasteroId === rec.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5 text-[#9A7418]" />
                    )}
                    <span>{rec.fullName}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setWizardStep(2)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white text-xs font-bold"
            >
              <span>Continuar al Formulario A-7</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: Formulario A-7 + Foto 3x3 + CI Anverso/Reverso */}
      {wizardStep === 2 && activeCandidate && (
        <div className="space-y-5">
          {/* Candidate Tabs Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {forasteros.map((f, idx) => {
                const label =
                  [f.primerNombre, f.apellidoPaterno].filter(Boolean).join(' ').trim() ||
                  `Forastero #${idx + 1}`;
                const isComplete =
                  Boolean(f.primerNombre.trim()) &&
                  Boolean(f.apellidoPaterno.trim()) &&
                  Boolean(f.apellidoMaterno.trim()) &&
                  Boolean(f.birthDate) &&
                  Boolean(f.ciNumber.trim()) &&
                  Boolean(f.photo3x3Base64) &&
                  Boolean(f.ciAnversoBase64) &&
                  Boolean(f.ciReversoBase64) &&
                  Boolean(f.sponsor.fullName.trim());
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveCandidateIdx(idx);
                      setSponsorDropdownOpen(false);
                    }}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      idx === activeCandidateIdx
                        ? 'bg-[#102A54] text-white border-[#102A54]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isComplete ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
              {forasteros.length < 36 && (
                <button
                  type="button"
                  onClick={() => handleCandidateCountChange(forasteros.length + 1)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-600 hover:border-[#102A54] hover:text-[#102A54]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleSaveForasteroDraft(activeCandidateIdx)}
              disabled={savingCandidateIdx === activeCandidateIdx}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold"
            >
              {savingCandidateIdx === activeCandidateIdx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Guardar borrador en Base de Forasteros</span>
            </button>
          </div>

          {/* Automatic Official Header Banner */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span>
                <strong className="text-[#102A54]">Fecha de solicitud (auto):</strong>{' '}
                <span className="font-mono-num">{formatTodayMmDdYyyy()}</span>
              </span>
              <span>
                <strong className="text-[#102A54]">Capítulo:</strong> {chapterFullName}
              </span>
              <span>
                <strong className="text-[#102A54]">Localidad:</strong> Cochabamba, Bolivia
              </span>
            </div>

            {savedForasteros.length > 0 && (
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-semibold text-slate-500">
                  Cargar guardado en este espacio:
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      void handleLoadSavedForasteroIntoSlot(e.target.value, activeCandidateIdx);
                    }
                  }}
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-[#102A54]"
                >
                  <option value="">Seleccionar forastero...</option>
                  {savedForasteros.map((rec) => (
                    <option key={rec.id} value={rec.id}>
                      {rec.fullName} ({rec.ciFormatted})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Section 1: Datos Personales + Foto 3x3 */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <h3 className="font-serif-display text-lg font-bold text-[#102A54] border-b border-slate-100 pb-2.5">
              1. Datos Personales y Fotografía 3×3 (Forastero #{activeCandidateIdx + 1})
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Personal fields */}
              <div className="lg:col-span-8 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Primer nombre *
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.primerNombre}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          primerNombre: e.target.value,
                        }))
                      }
                      placeholder="Ej. Alejandro"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Segundo nombre (opcional)
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.segundoNombre}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          segundoNombre: e.target.value,
                        }))
                      }
                      placeholder="Ej. Andrés"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Apellido paterno *
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.apellidoPaterno}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          apellidoPaterno: e.target.value,
                        }))
                      }
                      placeholder="Ej. Bazoaldo"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Apellido materno *
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.apellidoMaterno}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          apellidoMaterno: e.target.value,
                        }))
                      }
                      placeholder="Ej. Rojas"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Fecha de nacimiento *
                      {activeAge !== null && (
                        <span className="ml-2 text-[#9A7418] font-bold">({activeAge} años)</span>
                      )}
                    </label>
                    <input
                      type="date"
                      value={activeCandidate.birthDate}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          birthDate: e.target.value,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Lugar de nacimiento
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.birthPlace}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          birthPlace: e.target.value,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cédula de Identidad (número) *
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.ciNumber}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          ciNumber: e.target.value,
                        }))
                      }
                      placeholder="Ej. 12345678"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Extensión / Compl.
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.ciComplement}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          ciComplement: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="CB"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm uppercase"
                    />
                  </div>
                </div>

                {/* Colegio vs Universidad */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="text-xs font-bold text-[#102A54] inline-flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4" />
                      <span>Estudios actuales *</span>
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name={`edu-${activeCandidateIdx}`}
                        checked={activeCandidate.educationType === 'colegio'}
                        onChange={() =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            educationType: 'colegio',
                          }))
                        }
                      />
                      <span>Colegio</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name={`edu-${activeCandidateIdx}`}
                        checked={activeCandidate.educationType === 'universidad'}
                        onChange={() =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            educationType: 'universidad',
                          }))
                        }
                      />
                      <span>Universidad</span>
                    </label>
                  </div>

                  {activeCandidate.educationType === 'colegio' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nombre del colegio *
                        </label>
                        <input
                          type="text"
                          value={activeCandidate.schoolName}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              schoolName: e.target.value,
                            }))
                          }
                          placeholder="Ej. Colegio La Salle"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Curso *
                        </label>
                        <input
                          type="text"
                          value={activeCandidate.schoolGrade}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              schoolGrade: e.target.value,
                            }))
                          }
                          placeholder="Ej. 5to de Secundaria"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Universidad *
                        </label>
                        <input
                          type="text"
                          value={activeCandidate.universityName}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              universityName: e.target.value,
                            }))
                          }
                          placeholder="Ej. UMSS / UCB"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Carrera *
                        </label>
                        <input
                          type="text"
                          value={activeCandidate.universityCareer}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              universityCareer: e.target.value,
                            }))
                          }
                          placeholder="Ej. Ingeniería de Sistemas"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Semestre *
                        </label>
                        <input
                          type="text"
                          value={activeCandidate.universitySemester}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              universitySemester: e.target.value,
                            }))
                          }
                          placeholder="Ej. 3er Semestre"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Contacto */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dirección de domicilio *
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.address}
                      onChange={(e) => {
                        const nextAddr = e.target.value;
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          address: nextAddr,
                          father: fatherAddrTouched[activeCandidateIdx]
                            ? p.father
                            : { ...p.father, address: nextAddr },
                          mother: motherAddrTouched[activeCandidateIdx]
                            ? p.mother
                            : { ...p.mother, address: nextAddr },
                        }));
                      }}
                      placeholder="Ej. Av. América N.º 450, Zona Norte"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Número de celular *
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.mobile}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          mobile: e.target.value,
                        }))
                      }
                      placeholder="Ej. 71400000"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Teléfono fijo (opcional)
                    </label>
                    <input
                      type="text"
                      value={activeCandidate.phone}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          phone: e.target.value,
                        }))
                      }
                      placeholder="Ej. 4420000"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      value={activeCandidate.email}
                      onChange={(e) =>
                        updateForastero(activeCandidateIdx, (p) => ({
                          ...p,
                          email: e.target.value,
                        }))
                      }
                      placeholder="correo@ejemplo.com"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Photo 3x3 Red Background Column */}
              <div className="lg:col-span-4 flex flex-col items-center p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="text-center">
                  <span className="text-xs font-bold text-[#102A54] inline-flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-[#c8102e]" />
                    <span>Foto actual 3×3 fondo rojo *</span>
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Se ajusta automáticamente a proporción 1:1 y se reutiliza en A-7 y A-8.
                  </p>
                </div>

                <div className="w-44 h-44 rounded-xl border-2 border-[#c8102e]/30 bg-[#D61F26] overflow-hidden shadow-xs grid place-items-center">
                  {activeCandidate.photo3x3Base64 ? (
                    <img
                      src={activeCandidate.photo3x3Base64}
                      alt="Vista previa foto 3x3"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center text-white/90 px-3">
                      <Camera className="w-7 h-7 mx-auto mb-1.5 opacity-80" />
                      <span className="text-[11px] font-semibold block">3×3 Fondo Rojo</span>
                    </div>
                  )}
                </div>

                <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>
                    {activeCandidate.photo3x3Base64 ? 'Cambiar fotografía' : 'Subir fotografía'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handlePhotoUpload(activeCandidateIdx, e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                </label>

                {photoEditByIdx[activeCandidateIdx] && (
                  <div className="w-full pt-2 border-t border-slate-200 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleReprocessPhoto(
                            activeCandidateIdx,
                            'cover',
                            photoEditByIdx[activeCandidateIdx].verticalOffsetPct
                          )
                        }
                        className={`flex-1 py-1.5 rounded-lg font-semibold border ${
                          photoEditByIdx[activeCandidateIdx].fitMode === 'cover'
                            ? 'bg-[#102A54] text-white border-[#102A54]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        Recorte 1:1
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleReprocessPhoto(
                            activeCandidateIdx,
                            'contain',
                            photoEditByIdx[activeCandidateIdx].verticalOffsetPct
                          )
                        }
                        className={`flex-1 py-1.5 rounded-lg font-semibold border ${
                          photoEditByIdx[activeCandidateIdx].fitMode === 'contain'
                            ? 'bg-[#102A54] text-white border-[#102A54]'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        Encaje completo
                      </button>
                    </div>
                    {photoEditByIdx[activeCandidateIdx].fitMode === 'cover' && (
                      <div>
                        <label className="block text-slate-600 mb-1">
                          Encuadre vertical del rostro
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={photoEditByIdx[activeCandidateIdx].verticalOffsetPct}
                          onChange={(e) =>
                            void handleReprocessPhoto(
                              activeCandidateIdx,
                              'cover',
                              Number(e.target.value)
                            )
                          }
                          className="w-full accent-[#102A54]"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Section 2: Padrino */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
              <h3 className="font-serif-display text-lg font-bold text-[#102A54]">
                2. Datos del Padrino *
              </h3>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name={`sponsor-type-${activeCandidateIdx}`}
                    checked={activeCandidate.sponsor.type === 'demolay'}
                    onChange={() =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        sponsor: {
                          ...p.sponsor,
                          type: 'demolay',
                          chapterOrLodge: p.sponsor.chapterOrLodge || chapterFullName,
                        },
                      }))
                    }
                  />
                  <span>DeMolay (Base del Capítulo)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name={`sponsor-type-${activeCandidateIdx}`}
                    checked={activeCandidate.sponsor.type === 'mason'}
                    onChange={() =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        sponsor: {
                          ...p.sponsor,
                          type: 'mason',
                          memberUid: undefined,
                          chapterOrLodge: '',
                        },
                      }))
                    }
                  />
                  <span>Masón</span>
                </label>
              </div>
            </div>

            {activeCandidate.sponsor.type === 'demolay' && (
              <div className="relative">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Buscar hermano padrino en la base oficial del capítulo
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={activeSponsorQuery}
                    onFocus={() => setSponsorDropdownOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSponsorQueryByIdx((prev) => ({ ...prev, [activeCandidateIdx]: val }));
                      setSponsorDropdownOpen(true);
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        sponsor: { ...p.sponsor, fullName: val },
                      }));
                    }}
                    placeholder="Escribe el nombre o ID DeMolay Card del padrino..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                {sponsorDropdownOpen && filteredSponsors.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100">
                    {filteredSponsors.map((sp) => (
                      <button
                        key={sp.uid}
                        type="button"
                        onClick={() => {
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            sponsor: {
                              type: 'demolay',
                              memberUid: sp.uid,
                              fullName: sp.displayName,
                              phone: sp.phone || p.sponsor.phone,
                              email: sp.email || p.sponsor.email,
                              chapterOrLodge: sp.chapterName || chapterFullName,
                              memberIdNumber: sp.demolayCard || '',
                            },
                          }));
                          setSponsorQueryByIdx((prev) => ({
                            ...prev,
                            [activeCandidateIdx]: sp.displayName,
                          }));
                          setSponsorDropdownOpen(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-semibold text-[#102A54]">{sp.displayName}</span>
                        <span className="font-mono-num text-slate-500">
                          ID: {sp.demolayCard || '—'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre completo del padrino *
                </label>
                <input
                  type="text"
                  value={activeCandidate.sponsor.fullName}
                  onChange={(e) =>
                    updateForastero(activeCandidateIdx, (p) => ({
                      ...p,
                      sponsor: { ...p.sponsor, fullName: e.target.value },
                    }))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Teléfono / Celular
                </label>
                <input
                  type="text"
                  value={activeCandidate.sponsor.phone}
                  onChange={(e) =>
                    updateForastero(activeCandidateIdx, (p) => ({
                      ...p,
                      sponsor: { ...p.sponsor, phone: e.target.value },
                    }))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  value={activeCandidate.sponsor.email}
                  onChange={(e) =>
                    updateForastero(activeCandidateIdx, (p) => ({
                      ...p,
                      sponsor: { ...p.sponsor, email: e.target.value },
                    }))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {activeCandidate.sponsor.type === 'demolay' ? 'Capítulo' : 'Logia'}
                </label>
                <input
                  type="text"
                  value={activeCandidate.sponsor.chapterOrLodge}
                  onChange={(e) =>
                    updateForastero(activeCandidateIdx, (p) => ({
                      ...p,
                      sponsor: { ...p.sponsor, chapterOrLodge: e.target.value },
                    }))
                  }
                  placeholder={
                    activeCandidate.sponsor.type === 'demolay'
                      ? chapterFullName
                      : 'Ej. R.L.S. Tunari N.º 6'
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {activeCandidate.sponsor.type === 'demolay' ? 'ID DeMolay' : 'ID / Registro'}
                </label>
                <input
                  type="text"
                  value={activeCandidate.sponsor.memberIdNumber}
                  onChange={(e) =>
                    updateForastero(activeCandidateIdx, (p) => ({
                      ...p,
                      sponsor: { ...p.sponsor, memberIdNumber: e.target.value },
                    }))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                />
              </div>
            </div>
          </section>

          {/* Section 3: Referencias Familiares */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <h3 className="font-serif-display text-lg font-bold text-[#102A54] border-b border-slate-100 pb-2.5">
              3. Referencias Familiares
            </h3>

            {/* Padre */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                Datos del Padre o Tutor
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    value={activeCandidate.father.fullName}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        father: { ...p.father, fullName: e.target.value },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dirección (sugerida automáticamente del postulante)
                  </label>
                  <input
                    type="text"
                    value={activeCandidate.father.address}
                    onChange={(e) => {
                      setFatherAddrTouched((prev) => ({ ...prev, [activeCandidateIdx]: true }));
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        father: { ...p.father, address: e.target.value },
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={activeCandidate.father.email}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        father: { ...p.father, email: e.target.value },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Teléfono / Celular
                  </label>
                  <input
                    type="text"
                    value={activeCandidate.father.phone || ''}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        father: { ...p.father, phone: e.target.value },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#102A54] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeCandidate.father.isMason}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        father: { ...p.father, isMason: e.target.checked },
                      }))
                    }
                  />
                  <span>¿Es Masón?</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#102A54] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeCandidate.father.isSeniorDeMolay}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        father: { ...p.father, isSeniorDeMolay: e.target.checked },
                      }))
                    }
                  />
                  <span>¿Es Senior DeMolay?</span>
                </label>
              </div>

              {(activeCandidate.father.isMason || activeCandidate.father.isSeniorDeMolay) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {activeCandidate.father.isMason && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Logia del padre
                      </label>
                      <input
                        type="text"
                        value={activeCandidate.father.lodgeName}
                        onChange={(e) =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            father: { ...p.father, lodgeName: e.target.value },
                          }))
                        }
                        placeholder="Ej. R.L.S. Tunari N.º 6"
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                      />
                    </div>
                  )}
                  {activeCandidate.father.isSeniorDeMolay && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Capítulo (Senior DeMolay)
                        </label>
                        <select
                          value={activeCandidate.father.seniorChapterId}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              father: { ...p.father, seniorChapterId: e.target.value },
                            }))
                          }
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                        >
                          <option value="">Seleccionar capítulo...</option>
                          {OFFICIAL_CHAPTERS_LIST.map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              {ch.shortName} (N.º {ch.number})
                            </option>
                          ))}
                          <option value="otro">Otro capítulo</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          ID DeMolay del padre
                        </label>
                        <input
                          type="text"
                          value={activeCandidate.father.seniorDemolayId}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              father: { ...p.father, seniorDemolayId: e.target.value },
                            }))
                          }
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono-num"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Madre */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#102A54]">
                Datos de la Madre
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    value={activeCandidate.mother.fullName}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        mother: { ...p.mother, fullName: e.target.value },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dirección (sugerida automáticamente del postulante)
                  </label>
                  <input
                    type="text"
                    value={activeCandidate.mother.address}
                    onChange={(e) => {
                      setMotherAddrTouched((prev) => ({ ...prev, [activeCandidateIdx]: true }));
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        mother: { ...p.mother, address: e.target.value },
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={activeCandidate.mother.email}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        mother: { ...p.mother, email: e.target.value },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Teléfono / Celular
                  </label>
                  <input
                    type="text"
                    value={activeCandidate.mother.phone}
                    onChange={(e) =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        mother: { ...p.mother, phone: e.target.value },
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: Referencias Personales (1-3) + Masónicas (Opcional) */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div>
                  <h3 className="font-serif-display text-lg font-bold text-[#102A54]">
                    4. Referencias Personales Adultas (1 a 3 obligatorias) *
                  </h3>
                  <p className="text-xs text-slate-500">
                    Personas adultas no familiares que conozcan al postulante.
                  </p>
                </div>
                {activeCandidate.personalRefs.length < 3 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        personalRefs: [
                          ...p.personalRefs,
                          createEmptyPersonalRef(p.personalRefs.length + 1),
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#102A54]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar referencia</span>
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {activeCandidate.personalRefs.map((ref, rIdx) => (
                  <div
                    key={ref.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
                  >
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Nombres *
                      </label>
                      <input
                        type="text"
                        value={ref.nombres}
                        onChange={(e) =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            personalRefs: p.personalRefs.map((item, i) =>
                              i === rIdx ? { ...item, nombres: e.target.value } : item
                            ),
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Ap. paterno *
                      </label>
                      <input
                        type="text"
                        value={ref.apellidoPaterno}
                        onChange={(e) =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            personalRefs: p.personalRefs.map((item, i) =>
                              i === rIdx ? { ...item, apellidoPaterno: e.target.value } : item
                            ),
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Ap. materno
                      </label>
                      <input
                        type="text"
                        value={ref.apellidoMaterno}
                        onChange={(e) =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            personalRefs: p.personalRefs.map((item, i) =>
                              i === rIdx ? { ...item, apellidoMaterno: e.target.value } : item
                            ),
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Teléfono
                      </label>
                      <input
                        type="text"
                        value={ref.phone}
                        onChange={(e) =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            personalRefs: p.personalRefs.map((item, i) =>
                              i === rIdx ? { ...item, phone: e.target.value } : item
                            ),
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Relación
                      </label>
                      <select
                        value={ref.relationType}
                        onChange={(e) =>
                          updateForastero(activeCandidateIdx, (p) => ({
                            ...p,
                            personalRefs: p.personalRefs.map((item, i) =>
                              i === rIdx
                                ? {
                                    ...item,
                                    relationType: e.target.value as ForasteroPersonalRef['relationType'],
                                  }
                                : item
                            ),
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      >
                        <option value="Conocido">Conocido</option>
                        <option value="Amigo">Amigo</option>
                        <option value="Otra relación">Otra relación</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {ref.relationType === 'Otra relación' ? (
                        <input
                          type="text"
                          value={ref.otherRelationText}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              personalRefs: p.personalRefs.map((item, i) =>
                                i === rIdx ? { ...item, otherRelationText: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="Especificar..."
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      ) : (
                        <span className="flex-1" />
                      )}
                      {activeCandidate.personalRefs.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              personalRefs: p.personalRefs.filter((_, i) => i !== rIdx),
                            }))
                          }
                          className="h-9 px-2.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:bg-red-50"
                          title="Quitar referencia"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Referencias Masónicas (Opcional) */}
            <div className="space-y-3.5 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-serif-display text-base font-bold text-[#102A54]">
                    Referencias Masónicas (opcional)
                  </h4>
                  <p className="text-xs text-slate-500">
                    Si el postulante cuenta con referencias masónicas, puedes agregarlas aquí.
                  </p>
                </div>
                {activeCandidate.masonicRefs.length < 6 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateForastero(activeCandidateIdx, (p) => ({
                        ...p,
                        masonicRefs: [
                          ...p.masonicRefs,
                          createEmptyMasonicRef(p.masonicRefs.length + 1),
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#102A54]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar referencia masónica</span>
                  </button>
                )}
              </div>

              {activeCandidate.masonicRefs.length > 0 && (
                <div className="space-y-2.5">
                  {activeCandidate.masonicRefs.map((mref, mIdx) => (
                    <div
                      key={mref.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
                    >
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Nombres
                        </label>
                        <input
                          type="text"
                          value={mref.nombres}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              masonicRefs: p.masonicRefs.map((item, i) =>
                                i === mIdx ? { ...item, nombres: e.target.value } : item
                              ),
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Ap. paterno
                        </label>
                        <input
                          type="text"
                          value={mref.apellidoPaterno}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              masonicRefs: p.masonicRefs.map((item, i) =>
                                i === mIdx ? { ...item, apellidoPaterno: e.target.value } : item
                              ),
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Ap. materno
                        </label>
                        <input
                          type="text"
                          value={mref.apellidoMaterno}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              masonicRefs: p.masonicRefs.map((item, i) =>
                                i === mIdx ? { ...item, apellidoMaterno: e.target.value } : item
                              ),
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Teléfono
                        </label>
                        <input
                          type="text"
                          value={mref.phone}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              masonicRefs: p.masonicRefs.map((item, i) =>
                                i === mIdx ? { ...item, phone: e.target.value } : item
                              ),
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Logia
                        </label>
                        <input
                          type="text"
                          value={mref.lodgeName}
                          onChange={(e) =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              masonicRefs: p.masonicRefs.map((item, i) =>
                                i === mIdx ? { ...item, lodgeName: e.target.value } : item
                              ),
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            updateForastero(activeCandidateIdx, (p) => ({
                              ...p,
                              masonicRefs: p.masonicRefs.filter((_, i) => i !== mIdx),
                            }))
                          }
                          className="h-9 px-3 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Section 5: Cédula de Identidad (Anverso y Reverso) */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="font-serif-display text-lg font-bold text-[#102A54]">
                5. Cédula de Identidad — Anverso y Reverso *
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Se insertan automáticamente en la página 2 de la Hoja de Filiación A-7 y en el PDF
                consolidado de Fotocopias de Cédula de Identidad (sin recortar ni distorsionar).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {(
                [
                  {
                    side: 'anverso' as const,
                    title: 'CI — Anverso (Frente)',
                    base64: activeCandidate.ciAnversoBase64,
                    fileName: activeCandidate.ciAnversoFileName,
                  },
                  {
                    side: 'reverso' as const,
                    title: 'CI — Reverso (Dorso)',
                    base64: activeCandidate.ciReversoBase64,
                    fileName: activeCandidate.ciReversoFileName,
                  },
                ] as const
              ).map((slot) => (
                <div
                  key={slot.side}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#102A54]">{slot.title}</span>
                    {slot.base64 && (
                      <span className="text-[11px] font-semibold text-emerald-700">Cargado</span>
                    )}
                  </div>

                  <div className="h-44 rounded-xl border border-dashed border-slate-300 bg-white overflow-hidden grid place-items-center p-2">
                    {slot.base64 ? (
                      <img
                        src={slot.base64}
                        alt={slot.title}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <div className="text-center text-slate-400">
                        <CreditCard className="w-7 h-7 mx-auto mb-1" />
                        <span className="text-xs">Sin imagen cargada</span>
                      </div>
                    )}
                  </div>

                  <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#102A54] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{slot.base64 ? 'Reemplazar imagen' : `Subir ${slot.title}`}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleCiUpload(
                          activeCandidateIdx,
                          slot.side,
                          e.target.files?.[0] || null
                        );
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              ))}
            </div>
          </section>

          {/* Footer navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setWizardStep(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver al Paso 1</span>
            </button>

            <div className="flex items-center gap-2.5">
              {activeCandidateIdx < forasteros.length - 1 && (
                <button
                  type="button"
                  onClick={() => setActiveCandidateIdx((prev) => prev + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#102A54] text-[#102A54] text-xs font-semibold hover:bg-slate-50"
                >
                  <span>Siguiente forastero</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setWizardStep(3)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white text-xs font-bold"
              >
                <span>Revisar Cuadro A-8 y Generar</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Preview A-8 & Generate */}
      {wizardStep === 3 && (
        <section className="space-y-6">
          {validationIssues.length > 0 && (
            <div className="p-5 rounded-2xl border border-red-200 bg-red-50 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-red-900">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Completa los siguientes requisitos antes de generar ({validationIssues.length})
                </span>
              </div>
              <ul className="space-y-1 text-xs text-red-800 list-disc pl-5">
                {validationIssues.map((issue, idx) => (
                  <li key={idx}>
                    {issue.message}{' '}
                    {typeof issue.candidateIdx === 'number' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveCandidateIdx(issue.candidateIdx!);
                          setWizardStep(2);
                        }}
                        className="underline font-semibold ml-1"
                      >
                        Corregir →
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {generationError && (
            <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-xs font-semibold text-red-800">
              {generationError}
            </div>
          )}

          {/* Live A-8 Cuadro de Filiación Preview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-serif-display text-xl font-bold text-[#102A54]">
                  Vista Previa · Cuadro de Filiación (A-8)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {forasteros.length} {forasteros.length === 1 ? 'forastero' : 'forasteros'} ·{' '}
                  {a8Pages.length} {a8Pages.length === 1 ? 'página' : 'páginas'} (máximo 6 por
                  hoja) · Balotaje: {formatBalotajeLongEs(balotajeDate)}
                </p>
              </div>
            </div>

            <div className="space-y-6">
              {a8Pages.map((pageItems, pageIdx) => (
                <div
                  key={pageIdx}
                  className="p-5 rounded-2xl border border-slate-200 bg-[#FCFDFE] space-y-4"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                    <span>Página {pageIdx + 1} de {a8Pages.length}</span>
                    <span>Cochabamba, {formatBalotajeLongEs(new Date().toISOString().slice(0, 10))}</span>
                  </div>

                  <div className="py-2 px-4 rounded-lg bg-[#FCEFD2] border border-[#E6C55B]/50 text-center">
                    <strong className="text-xs sm:text-sm tracking-wider uppercase text-[#102A54]">
                      CUADRO DE FILIACIÓN — {chapterFullName}
                    </strong>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {pageItems.map((cand, cIdx) => {
                      const surnames = `${cand.apellidoPaterno} ${cand.apellidoMaterno}`
                        .trim()
                        .toUpperCase();
                      const names = `${cand.primerNombre} ${cand.segundoNombre}`
                        .trim()
                        .toUpperCase();
                      const age = calculateExactAge(cand.birthDate);
                      return (
                        <div
                          key={cIdx}
                          className="p-3.5 rounded-xl border border-slate-300 bg-white flex gap-3.5 items-start"
                        >
                          <div className="w-20 h-20 rounded-lg border border-slate-300 bg-[#D61F26] overflow-hidden shrink-0">
                            {cand.photo3x3Base64 ? (
                              <img
                                src={cand.photo3x3Base64}
                                alt={names}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full grid place-items-center text-[10px] text-white/80">
                                Sin foto
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 text-[11px] leading-snug space-y-0.5 text-slate-800">
                            <p className="font-bold text-[#102A54] truncate">
                              {surnames || 'APELLIDOS'}
                            </p>
                            <p className="font-semibold text-slate-900 truncate">
                              {names || 'NOMBRES'}
                            </p>
                            <p>
                              <strong>Nac.:</strong> {formatDateDdMmYyyy(cand.birthDate)}
                              {age !== null ? ` (${age} años)` : ''}
                            </p>
                            <p className="truncate">
                              <strong>
                                {cand.educationType === 'colegio' ? 'Colegio:' : 'Universidad:'}
                              </strong>{' '}
                              {cand.educationType === 'colegio'
                                ? cand.schoolName || '—'
                                : cand.universityName || '—'}
                            </p>
                            <p className="truncate">
                              <strong>
                                {cand.educationType === 'colegio' ? 'Curso:' : 'Carrera / Sem.:'}
                              </strong>{' '}
                              {cand.educationType === 'colegio'
                                ? cand.schoolGrade || '—'
                                : `${cand.universityCareer || '—'} · ${cand.universitySemester || '—'}`}
                            </p>
                            <p className="text-[#102A54]">
                              <strong>Balotaje:</strong> {formatDateDdMmYyyy(balotajeDate)}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setWizardStep(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver a formularios</span>
              </button>

              <button
                type="button"
                onClick={handleGenerateDocuments}
                disabled={generating || validationIssues.length > 0}
                className="inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generando A-7, A-8 y PDF de CI...</span>
                  </>
                ) : (
                  <>
                    <Building2 className="w-4 h-4 text-[#F2D872]" />
                    <span>Generar documentos de Balotaje</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
