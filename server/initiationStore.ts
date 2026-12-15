import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { OFFICIAL_CHAPTERS } from './elevationDocuments';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const INITIATION_STORE_FILE = path.resolve(DATA_DIR, 'initiation-processes.json');
const INITIATION_MEDIA_DIR = path.resolve(DATA_DIR, 'initiation-media');

export interface InitiationCandidatePayload {
  id: string;
  forasteroId?: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  ciNumber: string;
  ciComplement?: string;
  birthDate: string; // YYYY-MM-DD
  initiationDate: string; // YYYY-MM-DD
  mailingAddress: string;
  location: string; // default: Cercado, Cochabamba, 0000
  email: string;
  parentFullName: string;
  parentMailingAddress: string;
  parentLocation: string; // default: Cercado, Cochabamba, 0000
  parentEmail: string;
  parentPhone: string;
  parentIsSeniorDeMolay: boolean;
  sponsorFullName: string;
  sponsorMemberUid?: string;
  sponsorDemolayId: string;
}

export interface InitiationDepositDraft {
  date: string; // YYYY-MM-DD
  time: string;
  city: string;
  receiptNumber: string;
  amount: string;
  chapterId: string;
  responsibleName: string;
  receiptFileName?: string;
  receiptImageFile?: string;
  receiptImageExt?: 'png' | 'jpeg';
}

export interface PersistedInitiationDraft {
  chapterId: string;
  initiationDate: string; // YYYY-MM-DD
  candidates: InitiationCandidatePayload[];
  deposit: InitiationDepositDraft;
  updatedAt: string;
  updatedByUid: string;
  updatedByName: string;
}

export interface InitiationHistoryCandidateRef {
  forasteroId: string;
  fullName: string;
  ciNumber: string;
  birthDate: string;
  initiationDate: string;
  verifiedStatus: 'pendiente' | 'iniciado_verificado' | 'no_iniciado' | 'revision_duplicado';
  incorporatedMemberUid?: string;
}

export interface PersistedInitiationHistoryRecord {
  id: string;
  chapterId: string;
  generatedAt: string;
  generatedByUid: string;
  generatedByName: string;
  initiationDate: string;
  depositChapterId: string;
  depositReceiptNumber: string;
  depositAmount: string;
  totalCandidates: number;
  generatedFiles: Array<{
    key: string;
    docType: 'a10' | 'a13' | 'a6';
    fileName: string;
    sizeBytes: number;
  }>;
  candidates: InitiationHistoryCandidateRef[];
}

interface InitiationStoreFile {
  schemaVersion: 1;
  updatedAt: string;
  drafts: Record<string, PersistedInitiationDraft>; // keyed by chapterId
  history: PersistedInitiationHistoryRecord[];
}

function readStore(): InitiationStoreFile {
  try {
    if (!fs.existsSync(INITIATION_STORE_FILE)) {
      return {
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        drafts: {},
        history: [],
      };
    }
    const raw = JSON.parse(fs.readFileSync(INITIATION_STORE_FILE, 'utf-8')) as Partial<InitiationStoreFile>;
    return {
      schemaVersion: 1,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      drafts: raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {},
      history: Array.isArray(raw.history) ? raw.history : [],
    };
  } catch {
    return {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      drafts: {},
      history: [],
    };
  }
}

function writeStore(store: InitiationStoreFile): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  store.updatedAt = new Date().toISOString();
  fs.writeFileSync(INITIATION_STORE_FILE, JSON.stringify(store, null, 2), 'utf-8');
}

function safeInitiationChapterMediaDir(chapterId: string): string {
  const safeChapter = chapterId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeChapter || !(safeChapter in OFFICIAL_CHAPTERS)) {
    throw new Error('Capítulo inválido para almacenamiento de archivos de iniciación.');
  }
  const target = path.resolve(INITIATION_MEDIA_DIR, safeChapter);
  if (!target.startsWith(INITIATION_MEDIA_DIR + path.sep)) {
    throw new Error('Ruta fuera del directorio permitido.');
  }
  fs.mkdirSync(target, { recursive: true });
  return target;
}

export function saveInitiationReceiptImage(
  chapterId: string,
  buffer: Buffer,
  ext: 'png' | 'jpeg'
): string {
  const dir = safeInitiationChapterMediaDir(chapterId);
  const fileName = `deposit_receipt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${
    ext === 'png' ? 'png' : 'jpg'
  }`;
  const fullPath = path.resolve(dir, fileName);
  if (!fullPath.startsWith(dir + path.sep)) {
    throw new Error('Ruta de archivo de comprobante inválida.');
  }
  fs.writeFileSync(fullPath, buffer);
  return fileName;
}

export function readInitiationReceiptImage(
  chapterId: string,
  fileName?: string
): Buffer | undefined {
  if (!fileName) return undefined;
  try {
    const dir = safeInitiationChapterMediaDir(chapterId);
    const clean = path.basename(fileName);
    const fullPath = path.resolve(dir, clean);
    if (!fullPath.startsWith(dir + path.sep) || !fs.existsSync(fullPath)) {
      return undefined;
    }
    return fs.readFileSync(fullPath);
  } catch {
    return undefined;
  }
}

export function getChapterInitiationDraft(chapterId: string): {
  draft: PersistedInitiationDraft | null;
  receiptImageBase64?: string;
} {
  const store = readStore();
  const draft = store.drafts[chapterId] || null;
  if (!draft) return { draft: null };

  let receiptImageBase64: string | undefined;
  if (draft.deposit.receiptImageFile) {
    const buf = readInitiationReceiptImage(chapterId, draft.deposit.receiptImageFile);
    if (buf) {
      const mime = draft.deposit.receiptImageExt === 'png' ? 'image/png' : 'image/jpeg';
      receiptImageBase64 = `data:${mime};base64,${buf.toString('base64')}`;
    }
  }

  return { draft, receiptImageBase64 };
}

export function saveChapterInitiationDraft(
  chapterId: string,
  draft: Omit<PersistedInitiationDraft, 'chapterId' | 'updatedAt'>,
  receiptMedia?: { buffer: Buffer; ext: 'png' | 'jpeg' }
): PersistedInitiationDraft {
  const store = readStore();
  const prev = store.drafts[chapterId];

  let receiptImageFile = draft.deposit.receiptImageFile || prev?.deposit.receiptImageFile;
  let receiptImageExt = draft.deposit.receiptImageExt || prev?.deposit.receiptImageExt;

  if (receiptMedia) {
    receiptImageFile = saveInitiationReceiptImage(chapterId, receiptMedia.buffer, receiptMedia.ext);
    receiptImageExt = receiptMedia.ext;
  }

  const next: PersistedInitiationDraft = {
    chapterId,
    initiationDate: draft.initiationDate,
    candidates: draft.candidates,
    deposit: {
      ...draft.deposit,
      receiptImageFile,
      receiptImageExt,
    },
    updatedByUid: draft.updatedByUid,
    updatedByName: draft.updatedByName,
    updatedAt: new Date().toISOString(),
  };

  store.drafts[chapterId] = next;
  writeStore(store);
  return next;
}

export function appendInitiationHistory(
  entry: Omit<PersistedInitiationHistoryRecord, 'id' | 'generatedAt'>
): PersistedInitiationHistoryRecord {
  const store = readStore();
  const record: PersistedInitiationHistoryRecord = {
    ...entry,
    id: `init-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    generatedAt: new Date().toISOString(),
  };
  store.history.unshift(record);
  // Keep latest 100 entries per store to keep JSON lean while retaining full audit trail
  if (store.history.length > 200) {
    store.history = store.history.slice(0, 200);
  }
  writeStore(store);
  return record;
}

export function listChapterInitiationHistory(chapterId: string): PersistedInitiationHistoryRecord[] {
  const store = readStore();
  return store.history.filter((h) => h.chapterId === chapterId);
}

export function updateInitiationHistoryCandidateStatus(
  chapterId: string,
  forasteroId: string,
  verifiedStatus: InitiationHistoryCandidateRef['verifiedStatus'],
  incorporatedMemberUid?: string
): void {
  const store = readStore();
  let changed = false;
  for (const h of store.history) {
    if (h.chapterId !== chapterId) continue;
    for (const c of h.candidates) {
      if (c.forasteroId === forasteroId) {
        c.verifiedStatus = verifiedStatus;
        if (incorporatedMemberUid) c.incorporatedMemberUid = incorporatedMemberUid;
        changed = true;
      }
    }
  }
  if (changed) {
    writeStore(store);
  }
}

export function normalizeCompareText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export interface DuplicateCheckResult {
  hasConflict: boolean;
  matchType?: 'demolay_card' | 'ci_number' | 'exact_name_dob' | 'similar_name';
  matchedMemberUid?: string;
  matchedMemberName?: string;
  reason?: string;
}

export interface ExistingChapterMemberComparable {
  uid: string;
  demolayCard?: string;
  fullName: string;
  birthDate?: string;
  ciNumber?: string;
}

/**
 * Checks whether a forastero candidate already exists or has a doubtful match in the
 * chapter's general member database to strictly prevent duplicate or overwritten records (§6.3).
 */
export function detectChapterMemberDuplicate(
  candidate: {
    fullName: string;
    birthDate: string;
    ciNumber: string;
    assignedDemolayId?: string;
  },
  existingMembers: ExistingChapterMemberComparable[]
): DuplicateCheckResult {
  const cleanCard = (candidate.assignedDemolayId || '').replace(/\D+/g, '');
  const cleanCi = (candidate.ciNumber || '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase();
  const cleanName = normalizeCompareText(candidate.fullName);

  for (const m of existingMembers) {
    const mCard = (m.demolayCard || '').replace(/\D+/g, '');
    if (cleanCard && mCard && cleanCard === mCard) {
      return {
        hasConflict: true,
        matchType: 'demolay_card',
        matchedMemberUid: m.uid,
        matchedMemberName: m.fullName,
        reason: `Ya existe un miembro registrado con el ID DeMolay ${cleanCard} (${m.fullName}). Caso reservado para revisión manual.`,
      };
    }

    const mCi = (m.ciNumber || '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase();
    if (cleanCi && mCi && cleanCi === mCi) {
      return {
        hasConflict: true,
        matchType: 'ci_number',
        matchedMemberUid: m.uid,
        matchedMemberName: m.fullName,
        reason: `Ya existe un miembro registrado con el mismo Carnet de Identidad (${m.fullName}). No se duplicó ni sobrescribió el registro.`,
      };
    }

    const mName = normalizeCompareText(m.fullName);
    if (cleanName && mName && cleanName === mName) {
      if (candidate.birthDate && m.birthDate && candidate.birthDate === m.birthDate) {
        return {
          hasConflict: true,
          matchType: 'exact_name_dob',
          matchedMemberUid: m.uid,
          matchedMemberName: m.fullName,
          reason: `Coincidencia exacta de nombre completo y fecha de nacimiento con ${m.fullName}. Caso reservado para revisión.`,
        };
      }
      return {
        hasConflict: true,
        matchType: 'similar_name',
        matchedMemberUid: m.uid,
        matchedMemberName: m.fullName,
        reason: `Coincidencia dudosa: ya existe un registro con el mismo nombre (${m.fullName}). No se sobrescribió; requiere revisión manual.`,
      };
    }
  }

  return { hasConflict: false };
}
