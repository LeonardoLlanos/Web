import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { OFFICIAL_CHAPTERS } from './elevationDocuments';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const FORASTEROS_DB_FILE = path.resolve(DATA_DIR, 'forasteros-db.json');
const FORASTEROS_MEDIA_DIR = path.resolve(DATA_DIR, 'forasteros-media');

export interface StoredForasteroSponsor {
  type: 'demolay' | 'mason';
  memberUid?: string;
  fullName: string;
  phone: string;
  email: string;
  chapterOrLodge: string;
  memberIdNumber: string;
}

export interface StoredForasteroFather {
  fullName: string;
  address: string;
  email: string;
  phone?: string;
  isMason: boolean;
  lodgeName: string;
  isSeniorDeMolay: boolean;
  seniorChapterId: string;
  seniorDemolayId: string;
}

export interface StoredForasteroMother {
  fullName: string;
  address: string;
  email: string;
  phone: string;
}

export interface StoredForasteroPersonalRef {
  id: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  phone: string;
  relationType: 'Conocido' | 'Amigo' | 'Otra relación';
  otherRelationText: string;
}

export interface StoredForasteroMasonicRef {
  id: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  phone: string;
  lodgeName: string;
}

export type ForasteroLifecycleStatus =
  | 'en_balotaje'
  | 'pendiente_iniciacion'
  | 'documentacion_iniciacion'
  | 'iniciado_verificado'
  | 'no_iniciado';

export interface ForasteroInitiationTrace {
  initiationDate?: string; // YYYY-MM-DD
  location?: string; // e.g. Cercado, Cochabamba, 0000
  parentLocation?: string;
  docsGeneratedAt?: string;
  lastProcessId?: string;
  verifiedInitiated?: boolean;
  verifiedAt?: string;
  verifiedByUid?: string;
  verifiedByName?: string;
  verificationNotes?: string;
  assignedDemolayId?: string;
  incorporatedMemberUid?: string;
  incorporatedAt?: string;
  duplicateReviewFlag?: boolean;
  duplicateReviewNote?: string;
}

export interface PersistedForasteroEntity {
  id: string;
  chapterId: string;
  requestDate: string; // YYYY-MM-DD
  balotajeDate?: string; // YYYY-MM-DD
  status: ForasteroLifecycleStatus;
  primerNombre: string;
  segundoNombre: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  birthDate: string; // YYYY-MM-DD
  birthPlace: string;
  ciNumber: string;
  ciComplement: string;
  educationType: 'colegio' | 'universidad';
  schoolName: string;
  schoolGrade: string;
  universityName: string;
  universityCareer: string;
  universitySemester: string;
  address: string;
  phone: string;
  mobile: string;
  email: string;
  sponsor: StoredForasteroSponsor;
  father: StoredForasteroFather;
  mother: StoredForasteroMother;
  personalRefs: StoredForasteroPersonalRef[];
  masonicRefs: StoredForasteroMasonicRef[];
  initiationProcess?: ForasteroInitiationTrace;
  photo3x3File?: string;
  photo3x3Ext?: 'png' | 'jpeg';
  ciAnversoFile?: string;
  ciAnversoExt?: 'png' | 'jpeg';
  ciReversoFile?: string;
  ciReversoExt?: 'png' | 'jpeg';
  createdAt: string;
  updatedAt: string;
}

export interface ForasteroMediaPayload {
  photo3x3Buffer?: Buffer;
  photo3x3Ext?: 'png' | 'jpeg';
  ciAnversoBuffer?: Buffer;
  ciAnversoExt?: 'png' | 'jpeg';
  ciReversoBuffer?: Buffer;
  ciReversoExt?: 'png' | 'jpeg';
}

export interface ForasteroPublicView {
  id: string;
  chapterId: string;
  requestDate: string;
  balotajeDate?: string;
  status: ForasteroLifecycleStatus;
  primerNombre: string;
  segundoNombre: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fullName: string;
  birthDate: string;
  birthPlace: string;
  ciNumber: string;
  ciComplement: string;
  ciFormatted: string;
  calculatedAge: number | null;
  educationType: 'colegio' | 'universidad';
  schoolName: string;
  schoolGrade: string;
  universityName: string;
  universityCareer: string;
  universitySemester: string;
  address: string;
  phone: string;
  mobile: string;
  email: string;
  sponsor: StoredForasteroSponsor;
  father: StoredForasteroFather;
  mother: StoredForasteroMother;
  personalRefs: StoredForasteroPersonalRef[];
  masonicRefs: StoredForasteroMasonicRef[];
  initiationProcess?: ForasteroInitiationTrace;
  hasPhoto3x3: boolean;
  hasCiAnverso: boolean;
  hasCiReverso: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ForasterosDbFile {
  schemaVersion: 1;
  updatedAt: string;
  records: PersistedForasteroEntity[];
}

export function calculateExactAge(birthDateIso?: string, referenceDate = new Date()): number | null {
  if (!birthDateIso) return null;
  const m = birthDateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  const refY = referenceDate.getFullYear();
  const refM = referenceDate.getMonth() + 1;
  const refD = referenceDate.getDate();
  let age = refY - year;
  if (refM < month || (refM === month && refD < day)) {
    age -= 1;
  }
  return age;
}

export function formatForasteroFullName(rec: {
  primerNombre: string;
  segundoNombre?: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
}): string {
  return [rec.primerNombre, rec.segundoNombre || '', rec.apellidoPaterno, rec.apellidoMaterno]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export function formatForasteroCI(ciNumber: string, ciComplement?: string): string {
  const num = ciNumber.trim();
  const comp = (ciComplement || '').trim().toUpperCase();
  if (!num) return '';
  return comp ? `${num} ${comp}` : num;
}

function normalizeKeyText(val: string): string {
  return val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function readDbFile(): ForasterosDbFile {
  try {
    if (!fs.existsSync(FORASTEROS_DB_FILE)) {
      return { schemaVersion: 1, updatedAt: new Date().toISOString(), records: [] };
    }
    const raw = JSON.parse(fs.readFileSync(FORASTEROS_DB_FILE, 'utf-8')) as Partial<ForasterosDbFile>;
    return {
      schemaVersion: 1,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      records: Array.isArray(raw.records) ? raw.records : [],
    };
  } catch {
    return { schemaVersion: 1, updatedAt: new Date().toISOString(), records: [] };
  }
}

function writeDbFile(db: ForasterosDbFile): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db.updatedAt = new Date().toISOString();
  fs.writeFileSync(FORASTEROS_DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

function safeChapterMediaDir(chapterId: string): string {
  const safeChapter = chapterId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeChapter || !(safeChapter in OFFICIAL_CHAPTERS)) {
    throw new Error('Capítulo inválido para almacenamiento de archivos de forasteros.');
  }
  const target = path.resolve(FORASTEROS_MEDIA_DIR, safeChapter);
  if (!target.startsWith(FORASTEROS_MEDIA_DIR + path.sep)) {
    throw new Error('Ruta de capítulo fuera del directorio permitido.');
  }
  fs.mkdirSync(target, { recursive: true });
  return target;
}

function saveMediaBuffer(
  chapterId: string,
  forasteroId: string,
  slot: 'photo3x3' | 'ci_anverso' | 'ci_reverso',
  buffer: Buffer,
  ext: 'png' | 'jpeg'
): string {
  const dir = safeChapterMediaDir(chapterId);
  const safeId = forasteroId.replace(/[^a-zA-Z0-9_-]/g, '');
  const fileExt = ext === 'png' ? 'png' : 'jpg';
  const fileName = `${safeId}_${slot}.${fileExt}`;
  const fullPath = path.resolve(dir, fileName);
  if (!fullPath.startsWith(dir + path.sep)) {
    throw new Error('Ruta de archivo de forastero inválida.');
  }
  fs.writeFileSync(fullPath, buffer);
  return fileName;
}

export function readForasteroMediaBuffer(
  chapterId: string,
  fileName?: string
): Buffer | undefined {
  if (!fileName) return undefined;
  try {
    const dir = safeChapterMediaDir(chapterId);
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

export function toForasteroPublicView(rec: PersistedForasteroEntity): ForasteroPublicView {
  return {
    id: rec.id,
    chapterId: rec.chapterId,
    requestDate: rec.requestDate,
    balotajeDate: rec.balotajeDate,
    status: rec.status,
    primerNombre: rec.primerNombre,
    segundoNombre: rec.segundoNombre,
    apellidoPaterno: rec.apellidoPaterno,
    apellidoMaterno: rec.apellidoMaterno,
    fullName: formatForasteroFullName(rec),
    birthDate: rec.birthDate,
    birthPlace: rec.birthPlace,
    ciNumber: rec.ciNumber,
    ciComplement: rec.ciComplement,
    ciFormatted: formatForasteroCI(rec.ciNumber, rec.ciComplement),
    calculatedAge: calculateExactAge(rec.birthDate),
    educationType: rec.educationType,
    schoolName: rec.schoolName,
    schoolGrade: rec.schoolGrade,
    universityName: rec.universityName,
    universityCareer: rec.universityCareer,
    universitySemester: rec.universitySemester,
    address: rec.address,
    phone: rec.phone,
    mobile: rec.mobile,
    email: rec.email,
    sponsor: rec.sponsor,
    father: rec.father,
    mother: rec.mother,
    personalRefs: rec.personalRefs,
    masonicRefs: rec.masonicRefs,
    initiationProcess: rec.initiationProcess,
    hasPhoto3x3: Boolean(rec.photo3x3File && readForasteroMediaBuffer(rec.chapterId, rec.photo3x3File)),
    hasCiAnverso: Boolean(rec.ciAnversoFile && readForasteroMediaBuffer(rec.chapterId, rec.ciAnversoFile)),
    hasCiReverso: Boolean(rec.ciReversoFile && readForasteroMediaBuffer(rec.chapterId, rec.ciReversoFile)),
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

export function listChapterForasteros(chapterId: string): ForasteroPublicView[] {
  const db = readDbFile();
  return db.records
    .filter((r) => r.chapterId === chapterId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(toForasteroPublicView);
}

export function getChapterForasteroWithMedia(
  chapterId: string,
  forasteroId: string
): {
  record: ForasteroPublicView;
  photo3x3Base64?: string;
  ciAnversoBase64?: string;
  ciReversoBase64?: string;
} | null {
  const db = readDbFile();
  const found = db.records.find((r) => r.chapterId === chapterId && r.id === forasteroId);
  if (!found) return null;

  const photoBuf = readForasteroMediaBuffer(chapterId, found.photo3x3File);
  const anversoBuf = readForasteroMediaBuffer(chapterId, found.ciAnversoFile);
  const reversoBuf = readForasteroMediaBuffer(chapterId, found.ciReversoFile);

  const toDataUrl = (buf?: Buffer, ext?: 'png' | 'jpeg') => {
    if (!buf) return undefined;
    const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
    return `data:${mime};base64,${buf.toString('base64')}`;
  };

  return {
    record: toForasteroPublicView(found),
    photo3x3Base64: toDataUrl(photoBuf, found.photo3x3Ext),
    ciAnversoBase64: toDataUrl(anversoBuf, found.ciAnversoExt),
    ciReversoBase64: toDataUrl(reversoBuf, found.ciReversoExt),
  };
}

export function upsertChapterForastero(
  chapterId: string,
  input: Omit<
    PersistedForasteroEntity,
    | 'id'
    | 'chapterId'
    | 'createdAt'
    | 'updatedAt'
    | 'photo3x3File'
    | 'photo3x3Ext'
    | 'ciAnversoFile'
    | 'ciAnversoExt'
    | 'ciReversoFile'
    | 'ciReversoExt'
  > & { id?: string },
  media: ForasteroMediaPayload
): { entity: PersistedForasteroEntity; resolvedMedia: ForasteroMediaPayload } {
  const db = readDbFile();
  const nowIso = new Date().toISOString();

  const normCi = normalizeKeyText(formatForasteroCI(input.ciNumber, input.ciComplement));
  const normName = normalizeKeyText(formatForasteroFullName(input));

  // Deduplication strictly within the same chapter by explicit id, normalized CI, or (fullName + birthDate)
  let existingIdx = -1;
  if (input.id) {
    existingIdx = db.records.findIndex((r) => r.chapterId === chapterId && r.id === input.id);
  }
  if (existingIdx < 0 && normCi) {
    existingIdx = db.records.findIndex(
      (r) =>
        r.chapterId === chapterId &&
        normalizeKeyText(formatForasteroCI(r.ciNumber, r.ciComplement)) === normCi
    );
  }
  if (existingIdx < 0 && normName && input.birthDate) {
    existingIdx = db.records.findIndex(
      (r) =>
        r.chapterId === chapterId &&
        normalizeKeyText(formatForasteroFullName(r)) === normName &&
        r.birthDate === input.birthDate
    );
  }

  const prev = existingIdx >= 0 ? db.records[existingIdx] : null;
  const id = prev?.id || `for-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  let photo3x3File = prev?.photo3x3File;
  let photo3x3Ext = prev?.photo3x3Ext;
  let ciAnversoFile = prev?.ciAnversoFile;
  let ciAnversoExt = prev?.ciAnversoExt;
  let ciReversoFile = prev?.ciReversoFile;
  let ciReversoExt = prev?.ciReversoExt;

  if (media.photo3x3Buffer && media.photo3x3Ext) {
    photo3x3File = saveMediaBuffer(chapterId, id, 'photo3x3', media.photo3x3Buffer, media.photo3x3Ext);
    photo3x3Ext = media.photo3x3Ext;
  }
  if (media.ciAnversoBuffer && media.ciAnversoExt) {
    ciAnversoFile = saveMediaBuffer(
      chapterId,
      id,
      'ci_anverso',
      media.ciAnversoBuffer,
      media.ciAnversoExt
    );
    ciAnversoExt = media.ciAnversoExt;
  }
  if (media.ciReversoBuffer && media.ciReversoExt) {
    ciReversoFile = saveMediaBuffer(
      chapterId,
      id,
      'ci_reverso',
      media.ciReversoBuffer,
      media.ciReversoExt
    );
    ciReversoExt = media.ciReversoExt;
  }

  const entity: PersistedForasteroEntity = {
    id,
    chapterId,
    requestDate: input.requestDate || prev?.requestDate || nowIso.slice(0, 10),
    balotajeDate: input.balotajeDate || prev?.balotajeDate,
    status: input.status || prev?.status || 'en_balotaje',
    primerNombre: input.primerNombre,
    segundoNombre: input.segundoNombre,
    apellidoPaterno: input.apellidoPaterno,
    apellidoMaterno: input.apellidoMaterno,
    birthDate: input.birthDate,
    birthPlace: input.birthPlace,
    ciNumber: input.ciNumber,
    ciComplement: input.ciComplement,
    educationType: input.educationType,
    schoolName: input.schoolName,
    schoolGrade: input.schoolGrade,
    universityName: input.universityName,
    universityCareer: input.universityCareer,
    universitySemester: input.universitySemester,
    address: input.address,
    phone: input.phone,
    mobile: input.mobile,
    email: input.email,
    sponsor: input.sponsor,
    father: input.father,
    mother: input.mother,
    personalRefs: input.personalRefs,
    masonicRefs: input.masonicRefs,
    initiationProcess: input.initiationProcess ?? prev?.initiationProcess,
    photo3x3File,
    photo3x3Ext,
    ciAnversoFile,
    ciAnversoExt,
    ciReversoFile,
    ciReversoExt,
    createdAt: prev?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (existingIdx >= 0) {
    db.records[existingIdx] = entity;
  } else {
    db.records.push(entity);
  }
  writeDbFile(db);

  return {
    entity,
    resolvedMedia: {
      photo3x3Buffer: media.photo3x3Buffer || readForasteroMediaBuffer(chapterId, photo3x3File),
      photo3x3Ext: media.photo3x3Ext || photo3x3Ext,
      ciAnversoBuffer: media.ciAnversoBuffer || readForasteroMediaBuffer(chapterId, ciAnversoFile),
      ciAnversoExt: media.ciAnversoExt || ciAnversoExt,
      ciReversoBuffer: media.ciReversoBuffer || readForasteroMediaBuffer(chapterId, ciReversoFile),
      ciReversoExt: media.ciReversoExt || ciReversoExt,
    },
  };
}

export function deleteChapterForastero(chapterId: string, forasteroId: string): boolean {
  const db = readDbFile();
  const idx = db.records.findIndex((r) => r.chapterId === chapterId && r.id === forasteroId);
  if (idx < 0) return false;
  const [removed] = db.records.splice(idx, 1);
  writeDbFile(db);

  // Clean up media files cleanly
  const files = [removed.photo3x3File, removed.ciAnversoFile, removed.ciReversoFile].filter(
    Boolean
  ) as string[];
  try {
    const dir = safeChapterMediaDir(chapterId);
    for (const f of files) {
      const target = path.resolve(dir, path.basename(f));
      if (target.startsWith(dir + path.sep) && fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
  } catch {
    // Ignore cleanup errors
  }
  return true;
}

export interface InitiationForasteroSyncInput {
  forasteroId?: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  ciNumber: string;
  ciComplement?: string;
  birthDate: string; // YYYY-MM-DD
  mailingAddress: string;
  location: string;
  email: string;
  parentFullName: string;
  parentMailingAddress: string;
  parentLocation: string;
  parentEmail: string;
  parentPhone: string;
  parentIsSeniorDeMolay: boolean;
  initiationDate: string; // YYYY-MM-DD
  sponsorFullName: string;
  sponsorMemberUid?: string;
  sponsorDemolayId: string;
  processId?: string;
  markDocsGenerated?: boolean;
}

function splitNombresPair(nombres: string): { primerNombre: string; segundoNombre: string } {
  const parts = nombres.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  return {
    primerNombre: parts[0] || '',
    segundoNombre: parts.slice(1).join(' '),
  };
}

/**
 * Reuses and updates an existing forastero record (or creates a new one if manually entered
 * without a prior Balotaje record) strictly within the user's chapter, preventing duplicates
 * and preserving all previously stored Balotaje fields & media.
 */
export function syncForasteroFromInitiation(
  chapterId: string,
  input: InitiationForasteroSyncInput
): PersistedForasteroEntity {
  const db = readDbFile();
  const nowIso = new Date().toISOString();
  const { primerNombre, segundoNombre } = splitNombresPair(input.nombres);
  const ciNumberClean = input.ciNumber.trim();
  const ciCompClean = (input.ciComplement || '').trim().toUpperCase();
  const normCiNum = normalizeKeyText(ciNumberClean.replace(/[^0-9a-zA-Z]/g, ''));
  const normFull = normalizeKeyText(
    formatForasteroFullName({
      primerNombre,
      segundoNombre,
      apellidoPaterno: input.apellidoPaterno,
      apellidoMaterno: input.apellidoMaterno,
    })
  );

  let existingIdx = -1;
  if (input.forasteroId) {
    existingIdx = db.records.findIndex(
      (r) => r.chapterId === chapterId && r.id === input.forasteroId
    );
  }
  if (existingIdx < 0 && normCiNum) {
    existingIdx = db.records.findIndex(
      (r) =>
        r.chapterId === chapterId &&
        normalizeKeyText((r.ciNumber || '').replace(/[^0-9a-zA-Z]/g, '')) === normCiNum
    );
  }
  if (existingIdx < 0 && normFull && input.birthDate) {
    existingIdx = db.records.findIndex(
      (r) =>
        r.chapterId === chapterId &&
        normalizeKeyText(formatForasteroFullName(r)) === normFull &&
        r.birthDate === input.birthDate
    );
  }

  const prev = existingIdx >= 0 ? db.records[existingIdx] : null;
  const id = prev?.id || `for-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const chapterName = OFFICIAL_CHAPTERS[chapterId]?.fullName || chapterId;

  const prevStatus = prev?.status;
  // Never automatically convert a forastero into 'iniciado_verificado' during document generation!
  const nextStatus: ForasteroLifecycleStatus =
    prevStatus === 'iniciado_verificado'
      ? 'iniciado_verificado'
      : input.markDocsGenerated
      ? 'documentacion_iniciacion'
      : prevStatus || 'pendiente_iniciacion';

  const entity: PersistedForasteroEntity = {
    id,
    chapterId,
    requestDate: prev?.requestDate || nowIso.slice(0, 10),
    balotajeDate: prev?.balotajeDate,
    status: nextStatus,
    primerNombre: primerNombre || prev?.primerNombre || '',
    segundoNombre: segundoNombre || (primerNombre ? '' : prev?.segundoNombre || ''),
    apellidoPaterno: input.apellidoPaterno.trim() || prev?.apellidoPaterno || '',
    apellidoMaterno: input.apellidoMaterno.trim() || prev?.apellidoMaterno || '',
    birthDate: input.birthDate || prev?.birthDate || '',
    birthPlace: prev?.birthPlace || 'Cercado, Cochabamba',
    ciNumber: ciNumberClean || prev?.ciNumber || '',
    ciComplement: ciCompClean || prev?.ciComplement || 'CB',
    educationType: prev?.educationType || 'colegio',
    schoolName: prev?.schoolName || '',
    schoolGrade: prev?.schoolGrade || '',
    universityName: prev?.universityName || '',
    universityCareer: prev?.universityCareer || '',
    universitySemester: prev?.universitySemester || '',
    address: input.mailingAddress.trim() || prev?.address || '',
    phone: prev?.phone || '',
    mobile: prev?.mobile || '',
    email: input.email.trim() || prev?.email || '',
    sponsor: {
      type: prev?.sponsor?.type || 'demolay',
      memberUid: input.sponsorMemberUid || prev?.sponsor?.memberUid,
      fullName: input.sponsorFullName.trim() || prev?.sponsor?.fullName || '',
      phone: prev?.sponsor?.phone || '',
      email: prev?.sponsor?.email || '',
      chapterOrLodge: prev?.sponsor?.chapterOrLodge || chapterName,
      memberIdNumber: input.sponsorDemolayId.trim() || prev?.sponsor?.memberIdNumber || '',
    },
    father: {
      fullName: input.parentFullName.trim() || prev?.father?.fullName || '',
      address: input.parentMailingAddress.trim() || prev?.father?.address || '',
      email: input.parentEmail.trim() || prev?.father?.email || '',
      phone: input.parentPhone.trim() || prev?.father?.phone || '',
      isMason: prev?.father?.isMason ?? false,
      lodgeName: prev?.father?.lodgeName || '',
      isSeniorDeMolay: input.parentIsSeniorDeMolay,
      seniorChapterId: prev?.father?.seniorChapterId || '',
      seniorDemolayId: prev?.father?.seniorDemolayId || '',
    },
    mother: prev?.mother || { fullName: '', address: '', email: '', phone: '' },
    personalRefs: prev?.personalRefs || [],
    masonicRefs: prev?.masonicRefs || [],
    initiationProcess: {
      ...(prev?.initiationProcess || {}),
      initiationDate: input.initiationDate || prev?.initiationProcess?.initiationDate,
      location: input.location.trim() || prev?.initiationProcess?.location || 'Cercado, Cochabamba, 0000',
      parentLocation:
        input.parentLocation.trim() ||
        prev?.initiationProcess?.parentLocation ||
        'Cercado, Cochabamba, 0000',
      lastProcessId: input.processId || prev?.initiationProcess?.lastProcessId,
      docsGeneratedAt: input.markDocsGenerated
        ? nowIso
        : prev?.initiationProcess?.docsGeneratedAt,
    },
    photo3x3File: prev?.photo3x3File,
    photo3x3Ext: prev?.photo3x3Ext,
    ciAnversoFile: prev?.ciAnversoFile,
    ciAnversoExt: prev?.ciAnversoExt,
    ciReversoFile: prev?.ciReversoFile,
    ciReversoExt: prev?.ciReversoExt,
    createdAt: prev?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (existingIdx >= 0) {
    db.records[existingIdx] = entity;
  } else {
    db.records.push(entity);
  }
  writeDbFile(db);
  return entity;
}

export function getChapterForasteroEntity(
  chapterId: string,
  forasteroId: string
): PersistedForasteroEntity | null {
  const db = readDbFile();
  return db.records.find((r) => r.chapterId === chapterId && r.id === forasteroId) || null;
}

export function patchForasteroInitiationTrace(
  chapterId: string,
  forasteroId: string,
  status: ForasteroLifecycleStatus,
  tracePatch: Partial<ForasteroInitiationTrace>
): PersistedForasteroEntity | null {
  const db = readDbFile();
  const idx = db.records.findIndex((r) => r.chapterId === chapterId && r.id === forasteroId);
  if (idx < 0) return null;
  const prev = db.records[idx];
  const updated: PersistedForasteroEntity = {
    ...prev,
    status,
    initiationProcess: {
      ...(prev.initiationProcess || {}),
      ...tracePatch,
    },
    updatedAt: new Date().toISOString(),
  };
  db.records[idx] = updated;
  writeDbFile(db);
  return updated;
}

export async function generateForasterosExcelBuffer(chapterId: string): Promise<{
  buffer: Buffer;
  fileName: string;
}> {
  const chapter = OFFICIAL_CHAPTERS[chapterId];
  const chapterLabel = chapter?.shortName || chapterId;
  const rows = listChapterForasteros(chapterId);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portal DeMolay Cochabamba';
  wb.created = new Date();

  const ws = wb.addWorksheet('Base de Datos Forasteros', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  ws.mergeCells('A1:AD1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `BASE DE DATOS DE FORASTEROS (PRE-INICIACIÓN) — ${chapter?.fullName || chapterLabel}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102A54' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:AD2');
  const subCell = ws.getCell('A2');
  subCell.value = `Registro independiente para procesos de Balotaje e Iniciación · No constituye membresía oficial del capítulo · Generado el ${new Date().toISOString().slice(0, 10)}`;
  subCell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF334155' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(2).height = 18;

  const headers = [
    'N°',
    'Primer Nombre',
    'Segundo Nombre',
    'Apellido Paterno',
    'Apellido Materno',
    'Nombre Completo',
    'Fecha de Nacimiento',
    'Edad Actual',
    'Lugar de Nacimiento',
    'N° Cédula Identidad',
    'Complemento/Exp.',
    'CI Completa',
    'Nivel Educativo',
    'Colegio / Universidad',
    'Curso / Carrera y Semestre',
    'Dirección',
    'Teléfono',
    'Celular',
    'Correo Electrónico',
    'Padrino Tipo',
    'Padrino Nombre',
    'Padrino Capítulo/Logia',
    'Padrino ID',
    'Padre Nombre',
    'Padre Masón / Senior',
    'Madre Nombre',
    'Madre Teléfono',
    'Fecha Solicitud',
    'Fecha Balotaje',
    'Estado',
  ];

  const headerRow = ws.getRow(3);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  rows.forEach((f, idx) => {
    const eduInstitution = f.educationType === 'universidad' ? f.universityName : f.schoolName;
    const eduDetail =
      f.educationType === 'universidad'
        ? [f.universityCareer, f.universitySemester].filter(Boolean).join(' — ')
        : f.schoolGrade;
    const fatherFlags = [
      f.father.isMason ? `Masón (${f.father.lodgeName || 'Logia'})` : '',
      f.father.isSeniorDeMolay
        ? `Senior DeMolay (${OFFICIAL_CHAPTERS[f.father.seniorChapterId]?.shortName || f.father.seniorChapterId} #${f.father.seniorDemolayId || 'S/N'})`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const row = ws.addRow([
      idx + 1,
      f.primerNombre,
      f.segundoNombre,
      f.apellidoPaterno,
      f.apellidoMaterno,
      f.fullName,
      f.birthDate,
      f.calculatedAge !== null ? `${f.calculatedAge} años` : '',
      f.birthPlace,
      f.ciNumber,
      f.ciComplement,
      f.ciFormatted,
      f.educationType === 'universidad' ? 'Universidad' : 'Colegio',
      eduInstitution,
      eduDetail,
      f.address,
      f.phone,
      f.mobile,
      f.email,
      f.sponsor.type === 'demolay' ? 'DeMolay' : 'Masón',
      f.sponsor.fullName,
      f.sponsor.chapterOrLodge,
      f.sponsor.memberIdNumber,
      f.father.fullName,
      fatherFlags || 'No',
      f.mother.fullName,
      f.mother.phone,
      f.requestDate,
      f.balotajeDate || '',
      f.status === 'en_balotaje'
        ? 'En Balotaje'
        : f.status === 'documentacion_iniciacion'
        ? 'Documentación de Iniciación'
        : f.status === 'iniciado_verificado'
        ? 'Iniciado (Verificado)'
        : f.status === 'no_iniciado'
        ? 'No Iniciado'
        : 'Pendiente Iniciación',
    ]);
    row.height = 20;
    const fillColor = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
    row.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillColor } };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : i === 5 || i === 13 || i === 15 ? 28 : 18;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  const safeChap = (chapter?.number || chapterId).replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    buffer: Buffer.from(arrayBuffer),
    fileName: `BaseDeDatos-Forasteros-Capitulo-${safeChap}.xlsx`,
  };
}
