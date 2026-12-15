import { auth } from '../lib/firebase';
import type {
  ActivityState,
  BalotajeGenerationPayload,
  BalotajeGenerationResponse,
  ChapterDatabaseMemberRow,
  ChapterDatabaseSummaryResponse,
  ElevationGenerationPayload,
  ElevationGenerationResponse,
  ForasteroInput,
  Gestion,
  InitiationCandidateInput,
  InitiationContextResponse,
  InitiationDepositInfo,
  InitiationDraftRecord,
  InitiationGenerationResponse,
  MajorityClassification,
  MemberUser,
  Officership,
  PendingValidationRecord,
  RoleId,
  StoredForasteroRecord,
  VerifyInitiationMemberResponse,
} from '../types/portal';

// Token de sesión de DeMolay Card conservado únicamente en memoria (nunca en localStorage/sessionStorage)
let inMemoryCardSessionToken: string | null = null;

export function setCardSessionToken(token: string | null) {
  inMemoryCardSessionToken = token;
}

export function getCardSessionToken(): string | null {
  return inMemoryCardSessionToken;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  if (inMemoryCardSessionToken) {
    return { Authorization: `Bearer ${inMemoryCardSessionToken}` };
  }
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

export interface CardLoginResult {
  ok: boolean;
  token?: string;
  user?: MemberUser;
  mustChangePassword?: boolean;
  locked?: boolean;
  retryAfterMinutes?: number;
  error?: string;
}

export async function loginWithDeMolayCardApi(
  demolayCard: string,
  password: string
): Promise<CardLoginResult> {
  const resp = await fetch('/api/auth/card-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ demolayCard, password }),
  });
  return (await resp.json()) as CardLoginResult;
}

export async function changeCardPasswordApi(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; user?: MemberUser; mustChangePassword?: boolean; error?: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };
  const resp = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers,
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return (await resp.json()) as {
    ok: boolean;
    user?: MemberUser;
    mustChangePassword?: boolean;
    error?: string;
  };
}

export async function logoutCardSessionApi(): Promise<void> {
  if (!inMemoryCardSessionToken) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${inMemoryCardSessionToken}`,
      },
    });
  } catch {
    // Ignore network failures on logout
  } finally {
    inMemoryCardSessionToken = null;
  }
}

export interface PrimaxBootstrapResponse {
  ok: boolean;
  chapterId?: string;
  presidentContact?: {
    presidentName: string;
    presidentWhatsApp: string;
  };
  members?: MemberUser[];
  unverifiedDirectoryMembers?: MemberUser[];
  officerships?: Officership[];
  gestiones?: Gestion[];
  pendingValidation?: PendingValidationRecord[];
  stats?: Record<string, number>;
  error?: string;
}

export async function fetchPrimaxBootstrapApi(): Promise<PrimaxBootstrapResponse> {
  const headers: Record<string, string> = {
    ...(await getAuthHeader()),
  };
  const resp = await fetch('/api/primax/bootstrap', {
    method: 'GET',
    headers,
  });
  return (await resp.json()) as PrimaxBootstrapResponse;
}

export async function updateMemberClassificationApi(
  uid: string,
  payload: { majorityStatus?: MajorityClassification; activityState?: ActivityState }
): Promise<{ ok: boolean; member?: MemberUser; error?: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthHeader()),
  };
  const resp = await fetch(`/api/primax/members/${encodeURIComponent(uid)}/classification`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return (await resp.json()) as { ok: boolean; member?: MemberUser; error?: string };
}

export interface AttachmentValidationResult {
  valid: boolean;
  fileName?: string;
  verifiedMime?: string;
  sizeBytes?: number;
  sha256?: string;
  error?: string;
}

export async function validateAttachmentOnServer(file: File): Promise<AttachmentValidationResult> {
  if (file.size > 2 * 1024 * 1024) {
    return { valid: false, error: 'El archivo excede el límite máximo de 2 MB.' };
  }
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });

  const resp = await fetch('/api/attachments/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      base64Data,
    }),
  });
  return (await resp.json()) as AttachmentValidationResult;
}

export interface EventImageUploadResult {
  valid: boolean;
  imageUrl?: string;
  imageName?: string;
  error?: string;
}

export async function uploadEventReferenceImage(
  file: File,
  isDemo: boolean
): Promise<EventImageUploadResult> {
  if (file.size > 3 * 1024 * 1024) {
    return { valid: false, error: 'La imagen excede el límite máximo de 3 MB.' };
  }
  const allowedMimes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedMimes.includes(file.type)) {
    return { valid: false, error: 'Solo se permiten imágenes PNG, JPG o WEBP.' };
  }

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(isDemo ? {} : await getAuthHeader()),
  };

  const resp = await fetch('/api/events/upload-image', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      base64Data,
      isDemo,
    }),
  });
  return (await resp.json()) as EventImageUploadResult;
}

export async function verifyRoleOnServer(params: {
  role: string;
  actionChapterId?: string;
  memberActiveChapterId?: string;
  section?: string;
  actionType?: 'access_section' | 'create_event' | 'generate_fees';
  eventScope?: 'capitular' | 'departamental';
  isDemo: boolean;
}): Promise<{ allowed: boolean; reason: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/permissions/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as { allowed: boolean; reason: string };
}

export async function validateAutomaticFeeBatchOnServer(params: {
  role: string;
  memberActiveChapterId: string;
  targetChapterId: string;
  concept: string;
  kind: 'cuota' | 'aporte';
  amountBs: number;
  dueDate: string;
  isDemo: boolean;
}): Promise<{ allowed: boolean; normalizedConcept?: string; error?: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/fees/generate-batch-validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as { allowed: boolean; normalizedConcept?: string; error?: string };
}

export async function exportBackupFromServer(params: {
  role: string;
  format: 'json' | 'csv';
  scopeLabel: string;
  payload: Record<string, unknown>;
  isDemo: boolean;
}): Promise<{
  fileName?: string;
  mimeType?: string;
  checksum?: string;
  generatedAt?: string;
  content?: string;
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/backups/export', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as {
    fileName?: string;
    mimeType?: string;
    checksum?: string;
    generatedAt?: string;
    content?: string;
    error?: string;
  };
}

export interface ElevationContextResponse {
  ok: boolean;
  chapter?: {
    id: string;
    shortName: string;
    fullName: string;
    number: string;
    a6Label: string;
    city: string;
    state: string;
    defaultPccName: string;
  };
  pccName?: string;
  signer?: {
    uid: string;
    displayName: string;
    role: RoleId;
    roleLabel: string;
    chapterId: string;
    chapterName: string;
  };
  chapterMembers?: Array<{
    uid: string;
    demolayCard?: string;
    displayName: string;
    degree: string;
    activityState?: string;
    initiationDate: string;
    elevationDate?: string;
    birthDate?: string;
  }>;
  chapterInstructors?: Array<{
    uid: string;
    demolayCard?: string;
    displayName: string;
    degree: string;
    directoryKind: 'hermano' | 'consejo' | 'departamental';
    activityState?: string;
  }>;
  error?: string;
}

export async function fetchElevationContextApi(params: {
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
  pccNameOverride?: string;
}): Promise<ElevationContextResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/elevation-papers/context', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as ElevationContextResponse;
}

export async function generateElevationPapersApi(
  payload: ElevationGenerationPayload
): Promise<ElevationGenerationResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(payload.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/elevation-papers/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return (await resp.json()) as ElevationGenerationResponse;
}

// ---------------------------------------------------------------------------
// Módulo «Papeles para el Balotaje» & Base de Datos Independiente de Forasteros
// ---------------------------------------------------------------------------
export interface BalotajeContextResponse {
  ok: boolean;
  chapter?: {
    id: string;
    shortName: string;
    fullName: string;
    number: string;
    a6Label: string;
    city: string;
    state: string;
    defaultPccName: string;
  };
  signer?: {
    uid: string;
    displayName: string;
    role: RoleId;
    roleLabel: string;
    chapterId: string;
    chapterName: string;
  };
  officialSponsors?: Array<{
    uid: string;
    demolayCard?: string;
    displayName: string;
    email: string;
    phone: string;
    chapterName: string;
    directoryKind: 'hermano' | 'consejo' | 'departamental';
  }>;
  savedForasteros?: StoredForasteroRecord[];
  error?: string;
}

export async function fetchBalotajeContextApi(params: {
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<BalotajeContextResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/balotaje/context', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as BalotajeContextResponse;
}

export async function loadForasteroWithMediaApi(params: {
  forasteroId: string;
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<{
  ok: boolean;
  record?: StoredForasteroRecord;
  photo3x3Base64?: string;
  ciAnversoBase64?: string;
  ciReversoBase64?: string;
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/balotaje/forasteros/get', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as {
    ok: boolean;
    record?: StoredForasteroRecord;
    photo3x3Base64?: string;
    ciAnversoBase64?: string;
    ciReversoBase64?: string;
    error?: string;
  };
}

export async function saveForasteroApi(params: {
  forastero: ForasteroInput;
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<{
  ok: boolean;
  forastero?: StoredForasteroRecord;
  savedForasteros?: StoredForasteroRecord[];
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/balotaje/forasteros/save', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as {
    ok: boolean;
    forastero?: StoredForasteroRecord;
    savedForasteros?: StoredForasteroRecord[];
    error?: string;
  };
}

export async function deleteForasteroApi(params: {
  forasteroId: string;
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<{
  ok: boolean;
  savedForasteros?: StoredForasteroRecord[];
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/balotaje/forasteros/delete', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as {
    ok: boolean;
    savedForasteros?: StoredForasteroRecord[];
    error?: string;
  };
}

export async function exportForasterosExcelApi(params: {
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<{
  ok: boolean;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  base64?: string;
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/balotaje/forasteros/export-xlsx', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as {
    ok: boolean;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    base64?: string;
    error?: string;
  };
}

export async function generateBalotajePapersApi(
  payload: BalotajeGenerationPayload
): Promise<BalotajeGenerationResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(payload.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/balotaje/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return (await resp.json()) as BalotajeGenerationResponse;
}

// ---------------------------------------------------------------------------
// Módulo «Base de Datos» del Capítulo
// ---------------------------------------------------------------------------
export async function fetchChapterDatabaseSummaryApi(params: {
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<ChapterDatabaseSummaryResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/chapter-database/summary', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as ChapterDatabaseSummaryResponse;
}

export async function updateChapterDatabaseMemberApi(params: {
  uid: string;
  patch: {
    publicEmail?: string;
    phone?: string;
    address?: string;
    ciNumber?: string;
    majorityStatus?: MajorityClassification;
    activityState?: ActivityState;
  };
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<{
  ok: boolean;
  member?: ChapterDatabaseMemberRow;
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch(`/api/chapter-database/member/${encodeURIComponent(params.uid)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      ...params.patch,
      isDemo: params.isDemo,
      demoRole: params.demoRole,
      demoChapterId: params.demoChapterId,
      demoDisplayName: params.demoDisplayName,
    }),
  });
  return (await resp.json()) as {
    ok: boolean;
    member?: ChapterDatabaseMemberRow;
    error?: string;
  };
}

export async function exportChapterDatabaseExcelApi(params: {
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<{
  ok: boolean;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  base64?: string;
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/chapter-database/export-xlsx', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as {
    ok: boolean;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    base64?: string;
    error?: string;
  };
}

// ---------------------------------------------------------------------------
// Módulo «Papeles para la Iniciación»
// ---------------------------------------------------------------------------
export async function fetchInitiationContextApi(params: {
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<InitiationContextResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/initiation/context', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as InitiationContextResponse;
}

export async function saveInitiationDraftApi(params: {
  initiationDate: string;
  candidates: InitiationCandidateInput[];
  deposit: InitiationDepositInfo;
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<{
  ok: boolean;
  draft?: InitiationDraftRecord;
  savedForasteros?: StoredForasteroRecord[];
  error?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/initiation/draft/save', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as {
    ok: boolean;
    draft?: InitiationDraftRecord;
    savedForasteros?: StoredForasteroRecord[];
    error?: string;
  };
}

export async function generateInitiationPapersApi(params: {
  initiationDate: string;
  candidates: InitiationCandidateInput[];
  deposit: InitiationDepositInfo;
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<InitiationGenerationResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/initiation/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as InitiationGenerationResponse;
}

export async function verifyInitiationMemberApi(params: {
  forasteroId: string;
  decision: 'iniciado' | 'no_iniciado';
  confirmReceivedInitiation?: boolean;
  confirmDataReviewed?: boolean;
  confirmChapterConfirmed?: boolean;
  initiationDate?: string;
  assignedDemolayId?: string;
  notes?: string;
  isDemo: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}): Promise<VerifyInitiationMemberResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.isDemo ? {} : await getAuthHeader()),
  };
  const resp = await fetch('/api/initiation/verify-member', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await resp.json()) as VerifyInitiationMemberResponse;
}



