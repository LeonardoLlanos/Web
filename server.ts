import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  OFFICIAL_CHAPTERS,
  parseIsoDateStrict,
  generateAllElevationDocuments,
  type ElevationAuthContext,
  type ElevationCandidate,
  type ElevationModuleData,
  type ValidatedElevationRequest,
} from './server/elevationDocuments';
import {
  calculateExactAge,
  deleteChapterForastero,
  formatForasteroCI,
  formatForasteroFullName,
  generateForasterosExcelBuffer,
  getChapterForasteroEntity,
  getChapterForasteroWithMedia,
  listChapterForasteros,
  patchForasteroInitiationTrace,
  syncForasteroFromInitiation,
  toForasteroPublicView,
  upsertChapterForastero,
  type ForasteroMediaPayload,
  type StoredForasteroMasonicRef,
  type StoredForasteroPersonalRef,
} from './server/forasterosStore';
import {
  generateAllBalotajeDocuments,
  type BalotajeCandidateWithMedia,
} from './server/balotajeDocuments';
import {
  generateOfficialChapterExcelWorkbook,
  splitMemberNameDetailed,
  type ChapterDbMemberEntry,
} from './server/chapterDatabaseExcel';
import {
  appendInitiationHistory,
  detectChapterMemberDuplicate,
  getChapterInitiationDraft,
  listChapterInitiationHistory,
  readInitiationReceiptImage,
  saveChapterInitiationDraft,
  updateInitiationHistoryCandidateStatus,
  type InitiationCandidatePayload,
} from './server/initiationStore';
import {
  generateAllInitiationDocuments,
  type ValidatedInitiationRequest,
} from './server/initiationDocuments';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const PRIMAX_CHAPTER_ID = 'cap-primax-75003';

// Load public Firebase config safely (never expose private keys)
let firebaseApiKey = '';
let firebaseProjectId = '';
let firestoreDatabaseId = '(default)';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
      apiKey?: string;
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    firebaseApiKey = typeof raw.apiKey === 'string' ? raw.apiKey : '';
    firebaseProjectId = typeof raw.projectId === 'string' ? raw.projectId : '';
    firestoreDatabaseId =
      typeof raw.firestoreDatabaseId === 'string' && raw.firestoreDatabaseId
        ? raw.firestoreDatabaseId
        : '(default)';
  }
} catch {
  firebaseApiKey = '';
}

type RoleId =
  | 'admin_tecnico'
  | 'admin_departamental'
  | 'maestre_consejero_departamental'
  | 'escriba_departamental'
  | 'maestre_consejero'
  | 'escriba'
  | 'tesorero'
  | 'consejo_consultivo'
  | 'presidente_consejo_consultivo'
  | 'miembro';

interface RoleCapabilitySpec {
  label: string;
  scope: 'departamental' | 'capitular' | 'personal';
  canViewAllChapters: boolean;
  canManageChapters: boolean;
  canApproveRequests: boolean;
  canManageFees: boolean;
  canManageAttendance: boolean;
  canManageDegrees: boolean;
  canViewMinorPII: boolean;
  canExportBackup: boolean;
  canCreateDepartmentalEvents: boolean;
}

const ROLE_CAPABILITIES: Record<RoleId, RoleCapabilitySpec> = {
  admin_tecnico: {
    label: 'Administrador Técnico',
    scope: 'departamental',
    canViewAllChapters: true,
    canManageChapters: true,
    canApproveRequests: true,
    canManageFees: true,
    canManageAttendance: true,
    canManageDegrees: true,
    canViewMinorPII: true,
    canExportBackup: true,
    canCreateDepartmentalEvents: true,
  },
  admin_departamental: {
    label: 'Administración Departamental',
    scope: 'departamental',
    canViewAllChapters: true,
    canManageChapters: true,
    canApproveRequests: true,
    canManageFees: false,
    canManageAttendance: false,
    canManageDegrees: true,
    canViewMinorPII: true,
    canExportBackup: true,
    canCreateDepartmentalEvents: true,
  },
  maestre_consejero_departamental: {
    label: 'Maestre Consejero Departamental',
    scope: 'departamental',
    canViewAllChapters: true,
    canManageChapters: false,
    canApproveRequests: true,
    canManageFees: false,
    canManageAttendance: true,
    canManageDegrees: false,
    canViewMinorPII: false,
    canExportBackup: true,
    canCreateDepartmentalEvents: true,
  },
  escriba_departamental: {
    label: 'Escriba Departamental',
    scope: 'departamental',
    canViewAllChapters: true,
    canManageChapters: true,
    canApproveRequests: true,
    canManageFees: false,
    canManageAttendance: true,
    canManageDegrees: true,
    canViewMinorPII: true,
    canExportBackup: true,
    canCreateDepartmentalEvents: true,
  },
  maestre_consejero: {
    label: 'Maestre Consejero',
    scope: 'capitular',
    canViewAllChapters: false,
    canManageChapters: false,
    canApproveRequests: true,
    canManageFees: false,
    canManageAttendance: true,
    canManageDegrees: false,
    canViewMinorPII: false,
    canExportBackup: false,
    canCreateDepartmentalEvents: false,
  },
  escriba: {
    label: 'Escriba',
    scope: 'capitular',
    canViewAllChapters: false,
    canManageChapters: false,
    canApproveRequests: true,
    canManageFees: false,
    canManageAttendance: true,
    canManageDegrees: true,
    canViewMinorPII: true,
    canExportBackup: true,
    canCreateDepartmentalEvents: false,
  },
  tesorero: {
    label: 'Tesorero',
    scope: 'capitular',
    canViewAllChapters: false,
    canManageChapters: false,
    canApproveRequests: true,
    canManageFees: true,
    canManageAttendance: false,
    canManageDegrees: false,
    canViewMinorPII: false,
    canExportBackup: true,
    canCreateDepartmentalEvents: false,
  },
  consejo_consultivo: {
    label: 'Consejo Consultivo',
    scope: 'capitular',
    canViewAllChapters: false,
    canManageChapters: false,
    canApproveRequests: true,
    canManageFees: true,
    canManageAttendance: true,
    canManageDegrees: true,
    canViewMinorPII: true,
    canExportBackup: true,
    canCreateDepartmentalEvents: false,
  },
  presidente_consejo_consultivo: {
    label: 'Presidente del Consejo Consultivo',
    scope: 'capitular',
    canViewAllChapters: false,
    canManageChapters: false,
    canApproveRequests: true,
    canManageFees: true,
    canManageAttendance: true,
    canManageDegrees: true,
    canViewMinorPII: true,
    canExportBackup: true,
    canCreateDepartmentalEvents: false,
  },
  miembro: {
    label: 'Miembro',
    scope: 'personal',
    canViewAllChapters: false,
    canManageChapters: false,
    canApproveRequests: false,
    canManageFees: false,
    canManageAttendance: false,
    canManageDegrees: false,
    canViewMinorPII: false,
    canExportBackup: false,
    canCreateDepartmentalEvents: false,
  },
};

const PRIMAX_FEE_MANAGER_ROLES = new Set<RoleId>([
  'maestre_consejero',
  'escriba',
  'tesorero',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
  'admin_tecnico',
]);

function canRoleManagePrimaxFees(role: RoleId, activeChapterId?: string): boolean {
  return activeChapterId === PRIMAX_CHAPTER_ID && PRIMAX_FEE_MANAGER_ROLES.has(role);
}

const ELEVATION_ALLOWED_ROLES = new Set<RoleId>([
  'maestre_consejero',
  'escriba',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
]);

function canRoleAccessElevationPapers(role: RoleId, activeChapterId?: string): boolean {
  return Boolean(
    activeChapterId &&
      activeChapterId in OFFICIAL_CHAPTERS &&
      ELEVATION_ALLOWED_ROLES.has(role)
  );
}

// ---------------------------------------------------------------------------
// Secure DeMolay Card Credential Store & Official Primax II-2026 Registry
// (scrypt + HMAC-SHA256, zero plaintext passwords on disk, persisted auth state)
// ---------------------------------------------------------------------------
type MajorityClassification = 'mayoria_de_edad' | 'menor_activo' | 'por_revisar';
type ActivityState = 'activo' | 'historico' | 'inactivo';

interface CardMemberProfile {
  uid: string;
  demolayCard: string;
  displayName: string;
  initials: string;
  role: RoleId;
  titleLabel: string;
  activeChapterId: string;
  degree: 'Iniciático' | 'Grado DeMolay' | 'Consejero Adulto';
  directoryKind: 'hermano' | 'consejo' | 'departamental';
  isMinor: boolean;
  status: 'activo' | 'licencia' | 'mayoria';
  majorityStatus?: MajorityClassification;
  activityState?: ActivityState;
  initiationDate?: string;
  elevationDate?: string;
  publicEmail?: string;
}

interface StoredCardCredential {
  cardKey: string;
  profile: CardMemberProfile;
  birthDateOriginal?: string;
  passwordSalt: string;
  passwordHashHex: string;
  mustChangePassword: boolean;
  updatedAt: string;
}

interface PersistedAuthOverride {
  passwordSalt: string;
  passwordHashHex: string;
  mustChangePassword: boolean;
  updatedAt: string;
}

interface PersistedClassificationOverride {
  majorityStatus: MajorityClassification;
  activityState: ActivityState;
  status: 'activo' | 'licencia' | 'mayoria';
  updatedAt: string;
}

interface PersistedMemberFieldOverride {
  publicEmail?: string;
  phone?: string;
  address?: string;
  ciNumber?: string;
  updatedAt: string;
}

interface PrimaxDatabaseFile {
  schemaVersion?: number;
  sourceDocument?: string;
  chapterId: string;
  chapterName: string;
  currentGestionId: string;
  presidentContact: {
    presidentName: string;
    presidentUid?: string;
    presidentDemolayCard?: string;
    presidentWhatsApp: string;
  };
  stats?: Record<string, number>;
  members: Array<
    CardMemberProfile & {
      initialPasswordSalt: string;
      initialPasswordHashHex: string;
      mustChangePasswordDefault?: boolean;
      privateSource?: {
        birthDateOriginal?: string;
        regular2026Type?: string | null;
      };
    }
  >;
  officerships: Array<{
    id: string;
    chapterId: string;
    gestionId: string;
    bodyType: 'oficialidad' | 'consejo_consultivo' | 'departamental';
    position: string;
    holderName: string;
    holderUid?: string | null;
    demolayCard?: string | null;
    accountPending?: boolean;
    status: 'vigente' | 'historica';
  }>;
  gestiones: Array<{
    id: string;
    label: string;
    chapterId: string;
    startDate: string;
    endDate: string;
    status: 'vigente' | 'cerrada' | 'planificada';
    maestreConsejero?: string;
    escriba?: string;
    presidenteConsejo?: string;
    summaryNote?: string;
  }>;
  pendingValidation: Array<{
    reason: string;
    fullName: string;
    demolayCard?: string;
    position?: string;
    note: string;
  }>;
}

const DATA_DIR = path.resolve(__dirname, 'data');
const PRIMAX_DB_FILE = process.env.PRIMAX_DB_PATH
  ? path.resolve(process.env.PRIMAX_DB_PATH)
  : path.resolve(DATA_DIR, 'primax-cochabamba-319-ii-2026.json');
const AUTH_STATE_FILE = path.resolve(DATA_DIR, 'primax-auth-state.json');
const CLASSIFICATION_STATE_FILE = path.resolve(DATA_DIR, 'primax-classification-state.json');
const MEMBER_FIELD_OVERRIDES_FILE = path.resolve(DATA_DIR, 'chapter-db-overrides.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12h
const RATE_LIMIT_MAX_ATTEMPTS = 5;
const RATE_LIMIT_LOCKOUT_MS = 15 * 60 * 1000; // 15 min

const cardCredentials = new Map<string, StoredCardCredential>();
const revokedTokenIds = new Set<string>();
const loginAttempts = new Map<string, { attempts: number; lockedUntil: number; lastAttemptAt: number }>();

let primaxCatalog: {
  presidentContact: { presidentName: string; presidentWhatsApp: string };
  officerships: PrimaxDatabaseFile['officerships'];
  gestiones: PrimaxDatabaseFile['gestiones'];
  pendingValidation: PrimaxDatabaseFile['pendingValidation'];
  stats: Record<string, number>;
} = {
  presidentContact: {
    presidentName: 'Rodolfo Raul Teran Aiza',
    presidentWhatsApp: '+591 79723172',
  },
  officerships: [],
  gestiones: [],
  pendingValidation: [],
  stats: {},
};

function normalizeCardNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Normalización consistente aplicada EXCLUSIVAMENTE a la contraseña inicial temporal
 * (Apellido materno + día de nacimiento) mientras mustChangePassword === true:
 * - elimina espacios externos e internos y signos de puntuación
 * - elimina tildes/diacríticos (incluyendo ñ -> n)
 * - ignora mayúsculas/minúsculas
 * - acepta día con o sin cero inicial (ej. 05 o 5)
 */
function normalizeInitialPasswordInput(raw: string): string {
  const ascii = raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const match = ascii.match(/^([a-z]+?)0([1-9])$/);
  return match ? `${match[1]}${match[2]}` : ascii;
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPasswordScrypt(password: string, saltHex: string, expectedHashHex: string): boolean {
  const actual = Buffer.from(hashPasswordScrypt(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function verifyCredentialPassword(record: StoredCardCredential, candidatePassword: string): boolean {
  if (record.mustChangePassword) {
    const normalizedCandidate = normalizeInitialPasswordInput(candidatePassword);
    if (!normalizedCandidate) return false;
    return verifyPasswordScrypt(normalizedCandidate, record.passwordSalt, record.passwordHashHex);
  }
  return verifyPasswordScrypt(candidatePassword, record.passwordSalt, record.passwordHashHex);
}

function readJsonMap<T>(filePath: string): Record<string, T> {
  try {
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

function writeJsonMap<T>(filePath: string, data: Record<string, T>): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function persistAuthOverride(cardKey: string, record: StoredCardCredential): void {
  const current = readJsonMap<PersistedAuthOverride>(AUTH_STATE_FILE);
  current[cardKey] = {
    passwordSalt: record.passwordSalt,
    passwordHashHex: record.passwordHashHex,
    mustChangePassword: record.mustChangePassword,
    updatedAt: record.updatedAt,
  };
  writeJsonMap(AUTH_STATE_FILE, current);
}

function persistClassificationOverride(uid: string, override: PersistedClassificationOverride): void {
  const current = readJsonMap<PersistedClassificationOverride>(CLASSIFICATION_STATE_FILE);
  current[uid] = override;
  writeJsonMap(CLASSIFICATION_STATE_FILE, current);
}

interface PersistedIncorporatedMember {
  uid: string;
  chapterId: string;
  sourceForasteroId: string;
  demolayCard: string; // Empty unless an official ID was explicitly provided (never invented)
  primerNombre: string;
  segundoNombre: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fullName: string;
  initials: string;
  birthDate: string; // YYYY-MM-DD
  initiationDate: string; // YYYY-MM-DD
  ciNumber: string;
  ciComplement: string;
  address: string;
  phone: string;
  publicEmail: string;
  degree: 'Iniciático' | 'Grado DeMolay';
  directoryKind: 'hermano';
  majorityStatus: MajorityClassification;
  activityState: ActivityState;
  status: 'activo' | 'licencia' | 'mayoria';
  titleLabel: string;
  incorporatedAt: string;
  incorporatedByUid: string;
  incorporatedByName: string;
  updatedAt: string;
}

const INCORPORATED_MEMBERS_KEY = '__incorporatedMembers__';

function readMemberFieldOverrides(): Record<string, PersistedMemberFieldOverride> {
  const raw = readJsonMap<unknown>(MEMBER_FIELD_OVERRIDES_FILE);
  const out: Record<string, PersistedMemberFieldOverride> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key === INCORPORATED_MEMBERS_KEY) continue;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      out[key] = val as PersistedMemberFieldOverride;
    }
  }
  return out;
}

function readIncorporatedMembers(chapterId?: string): PersistedIncorporatedMember[] {
  const raw = readJsonMap<unknown>(MEMBER_FIELD_OVERRIDES_FILE);
  const list = Array.isArray(raw[INCORPORATED_MEMBERS_KEY])
    ? (raw[INCORPORATED_MEMBERS_KEY] as PersistedIncorporatedMember[])
    : [];
  if (!chapterId) return list;
  return list.filter((m) => m.chapterId === chapterId);
}

function persistIncorporatedMember(member: PersistedIncorporatedMember): void {
  const raw = readJsonMap<unknown>(MEMBER_FIELD_OVERRIDES_FILE);
  const list = Array.isArray(raw[INCORPORATED_MEMBERS_KEY])
    ? ([...(raw[INCORPORATED_MEMBERS_KEY] as PersistedIncorporatedMember[])] as PersistedIncorporatedMember[])
    : [];
  const idx = list.findIndex((m) => m.uid === member.uid && m.chapterId === member.chapterId);
  if (idx >= 0) {
    list[idx] = member;
  } else {
    list.push(member);
  }
  raw[INCORPORATED_MEMBERS_KEY] = list;
  writeJsonMap(MEMBER_FIELD_OVERRIDES_FILE, raw);
}

function persistMemberFieldOverride(uid: string, patch: Partial<PersistedMemberFieldOverride>): void {
  const raw = readJsonMap<unknown>(MEMBER_FIELD_OVERRIDES_FILE);
  const prev =
    raw[uid] && typeof raw[uid] === 'object' && !Array.isArray(raw[uid])
      ? (raw[uid] as PersistedMemberFieldOverride)
      : {};
  raw[uid] = {
    ...prev,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  writeJsonMap(MEMBER_FIELD_OVERRIDES_FILE, raw);
}

/**
 * Carga la base de datos oficial validada de Primax «Cochabamba 319» N.º 75003 (Gestión II-2026)
 * junto con los cambios de contraseña y clasificaciones administrativas persistidas en disco.
 */
function loadPrimaxDatabase(): number {
  if (!fs.existsSync(PRIMAX_DB_FILE)) return 0;

  try {
    const raw = JSON.parse(fs.readFileSync(PRIMAX_DB_FILE, 'utf-8')) as PrimaxDatabaseFile;
    if (!raw || !Array.isArray(raw.members)) return 0;

    const authOverrides = readJsonMap<PersistedAuthOverride>(AUTH_STATE_FILE);
    const classOverrides = readJsonMap<PersistedClassificationOverride>(CLASSIFICATION_STATE_FILE);

    primaxCatalog = {
      presidentContact: {
        presidentName: raw.presidentContact?.presidentName || 'Rodolfo Raul Teran Aiza',
        presidentWhatsApp: raw.presidentContact?.presidentWhatsApp || '+591 79723172',
      },
      officerships: Array.isArray(raw.officerships) ? raw.officerships : [],
      gestiones: Array.isArray(raw.gestiones) ? raw.gestiones : [],
      pendingValidation: Array.isArray(raw.pendingValidation) ? raw.pendingValidation : [],
      stats: raw.stats && typeof raw.stats === 'object' ? raw.stats : {},
    };

    let loaded = 0;
    for (const m of raw.members) {
      if (!m.demolayCard || !m.displayName || !m.initialPasswordSalt || !m.initialPasswordHashHex) {
        continue;
      }
      const cardKey = normalizeCardNumber(m.demolayCard);
      const authOv = authOverrides[cardKey];
      const classOv = classOverrides[m.uid];

      const sanitizedProfile: CardMemberProfile = {
        uid: m.uid,
        demolayCard: cardKey,
        displayName: m.displayName,
        initials: m.initials,
        role: m.role in ROLE_CAPABILITIES ? m.role : 'miembro',
        titleLabel: m.titleLabel,
        activeChapterId: PRIMAX_CHAPTER_ID,
        degree: m.degree || 'Grado DeMolay',
        directoryKind: m.directoryKind || 'hermano',
        isMinor: Boolean(m.isMinor),
        status: classOv?.status || m.status || 'activo',
        majorityStatus: classOv?.majorityStatus || m.majorityStatus || 'mayoria_de_edad',
        activityState: classOv?.activityState || m.activityState || 'historico',
        initiationDate: m.initiationDate || undefined,
        elevationDate: m.elevationDate || undefined,
        publicEmail: m.publicEmail || undefined,
      };

      cardCredentials.set(cardKey, {
        cardKey,
        profile: sanitizedProfile,
        birthDateOriginal: m.privateSource?.birthDateOriginal || undefined,
        passwordSalt: authOv?.passwordSalt || m.initialPasswordSalt,
        passwordHashHex: authOv?.passwordHashHex || m.initialPasswordHashHex,
        mustChangePassword:
          authOv !== undefined ? Boolean(authOv.mustChangePassword) : Boolean(m.mustChangePasswordDefault ?? true),
        updatedAt: authOv?.updatedAt || new Date().toISOString(),
      });
      loaded += 1;
    }

    return loaded;
  } catch {
    return 0;
  }
}

const loadedPrimaxCount = loadPrimaxDatabase();
console.log(`[Primax DB] Registros validados cargados para autenticación DeMolay Card: ${loadedPrimaxCount}`);

const PRIMAX_CLASSIFICATION_EDITORS = new Set<RoleId>([
  'maestre_consejero',
  'escriba',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
  'escriba_departamental',
  'admin_tecnico',
]);

interface CardSessionPayload {
  jti: string;
  cardKey: string;
  uid: string;
  role: RoleId;
  activeChapterId: string;
  exp: number;
}

function signCardSessionToken(payload: CardSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `dmc.${encoded}.${sig}`;
}

function verifyCardSessionToken(token: string): CardSessionPayload | null {
  if (!token.startsWith('dmc.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const actualBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as CardSessionPayload;
    if (!parsed.jti || !parsed.cardKey || !parsed.exp || Date.now() > parsed.exp) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;
    if (!cardCredentials.has(parsed.cardKey)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getRateLimitKey(req: Request, cardKey: string): string {
  const ip = req.ip || req.socket.remoteAddress || 'local';
  return `${ip}::${cardKey}`;
}

function checkRateLimit(key: string): { blocked: boolean; retryAfterMinutes: number } {
  const entry = loginAttempts.get(key);
  if (!entry) return { blocked: false, retryAfterMinutes: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return {
      blocked: true,
      retryAfterMinutes: Math.max(1, Math.ceil((entry.lockedUntil - now) / 60000)),
    };
  }
  if (now - entry.lastAttemptAt > RATE_LIMIT_LOCKOUT_MS) {
    loginAttempts.delete(key);
  }
  return { blocked: false, retryAfterMinutes: 0 };
}

function recordFailedAttempt(key: string): { locked: boolean; remainingAttempts: number } {
  const now = Date.now();
  const prev = loginAttempts.get(key);
  const nextAttempts =
    prev && now - prev.lastAttemptAt <= RATE_LIMIT_LOCKOUT_MS ? prev.attempts + 1 : 1;
  const locked = nextAttempts >= RATE_LIMIT_MAX_ATTEMPTS;
  loginAttempts.set(key, {
    attempts: nextAttempts,
    lockedUntil: locked ? now + RATE_LIMIT_LOCKOUT_MS : 0,
    lastAttemptAt: now,
  });
  return { locked, remainingAttempts: Math.max(0, RATE_LIMIT_MAX_ATTEMPTS - nextAttempts) };
}

function detectMagicMime(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  if (!firebaseApiKey || !idToken || idToken.length > 4096) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId || !u.email) return null;
    return {
      uid: u.localId,
      email: u.email,
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

async function verifyAnyBearerToken(
  req: Request
): Promise<
  | { kind: 'card'; session: CardSessionPayload }
  | { kind: 'firebase'; uid: string; email: string; emailVerified: boolean }
  | null
> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;

  const cardSession = verifyCardSessionToken(token);
  if (cardSession) {
    return { kind: 'card', session: cardSession };
  }

  const fb = await verifyFirebaseIdToken(token);
  if (fb) {
    return { kind: 'firebase', uid: fb.uid, email: fb.email, emailVerified: fb.emailVerified };
  }
  return null;
}

async function fetchFirestoreUserProfile(
  uid: string,
  idToken: string
): Promise<{ role: RoleId; activeChapterId: string; displayName: string } | null> {
  if (!firebaseProjectId || !uid || !idToken) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/users/${encodeURIComponent(
      uid
    )}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return null;
    const doc = (await resp.json()) as {
      fields?: Record<string, { stringValue?: string }>;
    };
    const roleVal = doc.fields?.role?.stringValue;
    const chapterVal = doc.fields?.activeChapterId?.stringValue;
    const nameVal = doc.fields?.displayName?.stringValue;
    if (!roleVal || !(roleVal in ROLE_CAPABILITIES) || !chapterVal) return null;
    return {
      role: roleVal as RoleId,
      activeChapterId: chapterVal,
      displayName: nameVal || 'Oficial Capitular',
    };
  } catch {
    return null;
  }
}

async function resolveElevationAuthContext(
  req: Request,
  body: Record<string, unknown>
): Promise<
  | { ok: true; ctx: ElevationAuthContext }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.authorization || '';
  const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = rawToken ? await verifyAnyBearerToken(req) : null;

  let uid = '';
  let displayName = '';
  let role: RoleId | null = null;
  let chapterId = '';

  if (verified?.kind === 'card') {
    const rec = cardCredentials.get(verified.session.cardKey);
    if (!rec) {
      return { ok: false, status: 401, error: 'Sesión institucional no válida.' };
    }
    uid = rec.profile.uid;
    displayName = rec.profile.displayName;
    role = rec.profile.role;
    chapterId = rec.profile.activeChapterId;
  } else if (verified?.kind === 'firebase') {
    const fsUser = await fetchFirestoreUserProfile(verified.uid, rawToken);
    if (!fsUser) {
      return {
        ok: false,
        status: 403,
        error: 'No se pudo verificar tu rol y capítulo institucional en el servidor.',
      };
    }
    uid = verified.uid;
    displayName = fsUser.displayName;
    role = fsUser.role;
    chapterId = fsUser.activeChapterId;
  } else if (body.isDemo === true) {
    const demoRole = typeof body.demoRole === 'string' ? body.demoRole : '';
    const demoChapterId = typeof body.demoChapterId === 'string' ? body.demoChapterId : '';
    const demoDisplayName =
      typeof body.demoDisplayName === 'string' && body.demoDisplayName.trim().length >= 2
        ? body.demoDisplayName.trim().slice(0, 100)
        : 'Oficial Capitular';
    if (!(demoRole in ROLE_CAPABILITIES)) {
      return { ok: false, status: 403, error: 'Perfil de demostración no válido.' };
    }
    uid = `demo-${demoRole}`;
    displayName = demoDisplayName;
    role = demoRole as RoleId;
    chapterId = demoChapterId;
  } else {
    return {
      ok: false,
      status: 401,
      error: 'Autenticación requerida para acceder a Papeles para la Elevación.',
    };
  }

  if (!role || !canRoleAccessElevationPapers(role, chapterId)) {
    return {
      ok: false,
      status: 403,
      error:
        'Solo el Maestre Consejero, Escriba, Consejo Consultivo y Presidente del Consejo Consultivo de un capítulo oficial pueden utilizar el módulo «Papeles para la Elevación».',
    };
  }

  const chapter = OFFICIAL_CHAPTERS[chapterId];
  let pccName =
    chapterId === PRIMAX_CHAPTER_ID
      ? primaxCatalog.presidentContact.presidentName
      : chapter.defaultPccName;

  if (
    chapterId !== PRIMAX_CHAPTER_ID &&
    typeof body.pccNameOverride === 'string' &&
    body.pccNameOverride.trim().length >= 3
  ) {
    pccName = body.pccNameOverride.trim().slice(0, 120);
  }

  return {
    ok: true,
    ctx: {
      uid,
      displayName,
      role,
      roleLabel: ROLE_CAPABILITIES[role].label,
      chapterId,
      chapter,
      pccName,
    },
  };
}

function decodeElevationImageBase64(
  raw: unknown,
  label: string
): { ok: true; buffer: Buffer; ext: 'png' | 'jpeg' } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: `La imagen de ${label} está vacía.` };
  }
  const cleanB64 = raw.includes(',') ? raw.split(',')[1] || '' : raw;
  const buffer = Buffer.from(cleanB64, 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    return { ok: false, error: `La imagen de ${label} debe pesar máximo 4 MB.` };
  }
  const magic = detectMagicMime(buffer);
  if (magic !== 'image/png' && magic !== 'image/jpeg') {
    return {
      ok: false,
      error: `La imagen de ${label} debe ser un archivo PNG o JPG válido.`,
    };
  }
  return { ok: true, buffer, ext: magic === 'image/png' ? 'png' : 'jpeg' };
}

function cleanTextField(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function validateElevationPayload(
  body: Record<string, unknown>,
  authCtx: ElevationAuthContext
):
  | { ok: true; data: ValidatedElevationRequest }
  | { ok: false; status: number; error: string } {
  const gestionTerm = body.gestionTerm === 'I' || body.gestionTerm === 'II' ? body.gestionTerm : null;
  const gestionYearNum = Number(body.gestionYear);
  if (!gestionTerm || !Number.isInteger(gestionYearNum) || gestionYearNum < 2000 || gestionYearNum > 2100) {
    return { ok: false, status: 400, error: 'Indica una gestión válida (I o II) y un año válido.' };
  }

  if (!Array.isArray(body.candidates) || body.candidates.length < 1 || body.candidates.length > 40) {
    return {
      ok: false,
      status: 400,
      error: 'Debes registrar entre 1 y 40 hermanos candidatos para la elevación.',
    };
  }

  const candidates: ElevationCandidate[] = [];
  const candidateIdSet = new Set<string>();

  for (let i = 0; i < body.candidates.length; i += 1) {
    const raw = (body.candidates[i] || {}) as Record<string, unknown>;
    const idxLabel = `Candidato #${i + 1}`;
    const id = cleanTextField(raw.id, 60) || `cand-${i + 1}`;
    if (candidateIdSet.has(id)) {
      return { ok: false, status: 400, error: `Identificador duplicado en ${idxLabel}.` };
    }
    candidateIdSet.add(id);

    const nombres = cleanTextField(raw.nombres, 90);
    const apellidoPaterno = cleanTextField(raw.apellidoPaterno, 70);
    const apellidoMaterno = cleanTextField(raw.apellidoMaterno, 70);
    if (!nombres || !apellidoPaterno || !apellidoMaterno) {
      return {
        ok: false,
        status: 400,
        error: `${idxLabel}: Nombres, Apellido paterno y Apellido materno son obligatorios.`,
      };
    }

    const birthDate = cleanTextField(raw.birthDate, 20);
    if (!parseIsoDateStrict(birthDate)) {
      return { ok: false, status: 400, error: `${idxLabel}: Fecha de nacimiento inválida.` };
    }
    const exactAge = calculateExactAge(birthDate);
    if (exactAge === null || exactAge > 21) {
      return {
        ok: false,
        status: 400,
        error: `${idxLabel}: El candidato supera la edad máxima reglamentaria (21 años) para ser elevado.`,
      };
    }

    const memberUid = cleanTextField(raw.memberUid, 80) || undefined;
    const demolayCard = cleanTextField(raw.demolayCard, 32) || undefined;
    let initiationDate = cleanTextField(raw.initiationDate, 20);
    if (authCtx.chapterId === PRIMAX_CHAPTER_ID && (memberUid || demolayCard)) {
      const dbMatch = Array.from(cardCredentials.values()).find(
        (c) =>
          c.profile.activeChapterId === authCtx.chapterId &&
          ((memberUid && c.profile.uid === memberUid) ||
            (demolayCard && c.cardKey === normalizeCardNumber(demolayCard)))
      );
      if (dbMatch?.profile.initiationDate && parseIsoDateStrict(dbMatch.profile.initiationDate)) {
        initiationDate = dbMatch.profile.initiationDate;
      }
    }
    if (!parseIsoDateStrict(initiationDate)) {
      return { ok: false, status: 400, error: `${idxLabel}: Fecha del Grado Iniciático inválida.` };
    }

    const elevationDate = cleanTextField(raw.elevationDate, 20);
    if (!parseIsoDateStrict(elevationDate)) {
      return { ok: false, status: 400, error: `${idxLabel}: Fecha de Elevación inválida.` };
    }

    const rawScore = raw.examScore;
    if (rawScore === '' || rawScore === null || rawScore === undefined) {
      return {
        ok: false,
        status: 400,
        error: `${idxLabel}: Debes ingresar manualmente la nota final del examen (0 a 100).`,
      };
    }
    const examScore = Number(rawScore);
    if (!Number.isFinite(examScore) || examScore < 0 || examScore > 100) {
      return {
        ok: false,
        status: 400,
        error: `${idxLabel}: La nota del examen debe estar entre 0 y 100.`,
      };
    }

    candidates.push({
      id,
      memberUid,
      demolayCard,
      nombres,
      apellidoPaterno,
      apellidoMaterno,
      mailingAddress: cleanTextField(raw.mailingAddress, 140),
      location: cleanTextField(raw.location, 120),
      email: cleanTextField(raw.email, 120),
      parentFullName: cleanTextField(raw.parentFullName, 120),
      parentIsSeniorDeMolay: Boolean(raw.parentIsSeniorDeMolay),
      parentMailingAddress: cleanTextField(raw.parentMailingAddress, 140),
      parentLocation: cleanTextField(raw.parentLocation, 120),
      parentEmail: cleanTextField(raw.parentEmail, 120),
      parentPhone: cleanTextField(raw.parentPhone, 40),
      birthDate,
      initiationDate,
      elevationDate,
      examScore: Math.round(examScore),
    });
  }

  const rawDep = (body.deposit || {}) as Record<string, unknown>;
  const depositChapterId = cleanTextField(rawDep.chapterId, 60) || authCtx.chapterId;
  if (depositChapterId !== authCtx.chapterId) {
    return {
      ok: false,
      status: 403,
      error:
        'No tienes autorización para generar Control de Depósitos (A-6) para otro capítulo distinto al tuyo.',
    };
  }
  const depositDate = cleanTextField(rawDep.date, 20);
  if (!parseIsoDateStrict(depositDate)) {
    return { ok: false, status: 400, error: 'La fecha del depósito en el Formulario A-6 es inválida.' };
  }
  const depositTime = cleanTextField(rawDep.time, 30);
  const depositCity = cleanTextField(rawDep.city, 60) || 'Cochabamba';
  const receiptNumber = cleanTextField(rawDep.receiptNumber, 60);
  const amount = cleanTextField(rawDep.amount, 40);
  const responsibleName = cleanTextField(rawDep.responsibleName, 120) || authCtx.displayName;

  if (!depositTime || !receiptNumber || !amount) {
    return {
      ok: false,
      status: 400,
      error: 'Completa la hora, número de recibo/comprobante y monto depositado en el Formulario A-6.',
    };
  }

  let receiptImageBuffer: Buffer | undefined;
  let receiptImageExt: 'png' | 'jpeg' | undefined;
  if (typeof rawDep.receiptImageBase64 === 'string' && rawDep.receiptImageBase64.trim()) {
    const decoded = decodeElevationImageBase64(rawDep.receiptImageBase64, 'comprobante de depósito');
    if (!decoded.ok) {
      return { ok: false, status: 400, error: decoded.error };
    }
    receiptImageBuffer = decoded.buffer;
    receiptImageExt = decoded.ext;
  }

  const SPANISH_MONTH_INDEX: Record<string, number> = {
    enero: 1,
    febrero: 2,
    marzo: 3,
    abril: 4,
    mayo: 5,
    junio: 6,
    julio: 7,
    agosto: 8,
    septiembre: 9,
    setiembre: 9,
    octubre: 10,
    noviembre: 11,
    diciembre: 12,
  };
  const parseMonthNumber = (rawVal: unknown): number => {
    if (typeof rawVal === 'number' && Number.isInteger(rawVal)) return rawVal;
    if (typeof rawVal === 'string') {
      const trimmed = rawVal.trim().toLowerCase();
      if (/^\d{1,2}$/.test(trimmed)) return Number(trimmed);
      if (trimmed in SPANISH_MONTH_INDEX) return SPANISH_MONTH_INDEX[trimmed];
    }
    return NaN;
  };

  const rawModules = (body.modules || {}) as Record<string, unknown>;
  const parseModule = (
    key: 'normativa' | 'historia' | 'ritual',
    label: string
  ): { ok: true; data: ElevationModuleData } | { ok: false; error: string } => {
    const m = (rawModules[key] || {}) as Record<string, unknown>;
    const isoDateField = cleanTextField(m.date, 20);
    let day = Number(m.day);
    let month = parseMonthNumber(m.month);
    let year = Number(m.year);
    if (isoDateField && parseIsoDateStrict(isoDateField)) {
      const parts = isoDateField.split('-');
      year = Number(parts[0]);
      month = Number(parts[1]);
      day = Number(parts[2]);
    }
    const isoCheck = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
      day
    ).padStart(2, '0')}`;
    if (!Number.isInteger(day) || !Number.isInteger(month) || !Number.isInteger(year) || !parseIsoDateStrict(isoCheck)) {
      return { ok: false, error: `Fecha inválida en el módulo «${label}».` };
    }
    const time = cleanTextField(m.time, 30);
    const instructorName = cleanTextField(m.instructorName, 120);
    if (!time || !instructorName) {
      return { ok: false, error: `Completa la hora y el instructor en el módulo «${label}».` };
    }
    const rawAttendees = Array.isArray(m.attendeeIds) ? m.attendeeIds : [];
    const attendeeIds = Array.from(
      new Set(
        rawAttendees
          .filter((x): x is string => typeof x === 'string')
          .filter((x) => candidateIdSet.has(x))
      )
    );
    return {
      ok: true,
      data: {
        day,
        month,
        year,
        time,
        instructorName,
        attendeeIds,
        absentSisterChapter: cleanTextField(m.absentSisterChapter, 120) || undefined,
      },
    };
  };

  const modNormativa = parseModule('normativa', 'Normativa y Premiaciones');
  if (!modNormativa.ok) return { ok: false, status: 400, error: modNormativa.error };
  const modHistoria = parseModule('historia', 'Historia');
  if (!modHistoria.ok) return { ok: false, status: 400, error: modHistoria.error };
  const modRitual = parseModule('ritual', 'Ritual');
  if (!modRitual.ok) return { ok: false, status: 400, error: modRitual.error };

  const rawExam = (body.exam || {}) as Record<string, unknown>;
  const examIsoField = cleanTextField(rawExam.date, 20);
  let examDay = Number(rawExam.day);
  let examMonth = parseMonthNumber(rawExam.month);
  let examYear = Number(rawExam.year);
  if (examIsoField && parseIsoDateStrict(examIsoField)) {
    const parts = examIsoField.split('-');
    examYear = Number(parts[0]);
    examMonth = Number(parts[1]);
    examDay = Number(parts[2]);
  }
  const examIso = `${String(examYear).padStart(4, '0')}-${String(examMonth).padStart(2, '0')}-${String(
    examDay
  ).padStart(2, '0')}`;
  if (
    !Number.isInteger(examDay) ||
    !Number.isInteger(examMonth) ||
    !Number.isInteger(examYear) ||
    !parseIsoDateStrict(examIso)
  ) {
    return { ok: false, status: 400, error: 'La fecha del Examen de Conocimientos es inválida.' };
  }
  const examTime = cleanTextField(rawExam.time, 30);
  const examinerName = cleanTextField(rawExam.examinerName, 120);
  if (!examTime || !examinerName) {
    return {
      ok: false,
      status: 400,
      error: 'Completa la hora y el nombre del examinador del Examen de Conocimientos.',
    };
  }

  let signatureImageBuffer: Buffer | undefined;
  let signatureImageExt: 'png' | 'jpeg' | undefined;
  if (typeof body.signatureImageBase64 === 'string' && body.signatureImageBase64.trim()) {
    const decodedSig = decodeElevationImageBase64(body.signatureImageBase64, 'firma digital');
    if (!decodedSig.ok) {
      return { ok: false, status: 400, error: decodedSig.error };
    }
    signatureImageBuffer = decodedSig.buffer;
    signatureImageExt = decodedSig.ext;
  }

  return {
    ok: true,
    data: {
      gestionTerm,
      gestionYear: gestionYearNum,
      candidates,
      deposit: {
        date: depositDate,
        time: depositTime,
        city: depositCity,
        receiptNumber,
        amount,
        chapterId: authCtx.chapterId,
        responsibleName,
        receiptImageBuffer,
        receiptImageExt,
      },
      modules: {
        normativa: modNormativa.data,
        historia: modHistoria.data,
        ritual: modRitual.data,
      },
      exam: {
        day: examDay,
        month: examMonth,
        year: examYear,
        time: examTime,
        examinerName,
      },
      signatureImageBuffer,
      signatureImageExt,
    },
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '30mb' }));

  const uploadsEventsDir = path.resolve(__dirname, 'public', 'uploads', 'events');
  fs.mkdirSync(uploadsEventsDir, { recursive: true });
  app.use('/uploads', express.static(path.resolve(__dirname, 'public', 'uploads')));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'portal-demolay-cochabamba', timestamp: new Date().toISOString() });
  });

  // -------------------------------------------------------------------------
  // DeMolay Card Authentication + Mandatory First-Login Password Change
  // -------------------------------------------------------------------------
  app.post('/api/auth/card-login', (req: Request, res: Response) => {
    const { demolayCard, password } = req.body as {
      demolayCard?: unknown;
      password?: unknown;
    };

    if (typeof demolayCard !== 'string' || typeof password !== 'string') {
      res.status(400).json({ ok: false, error: 'Ingresa tu ID de DeMolay Card y contraseña.' });
      return;
    }

    const cardKey = normalizeCardNumber(demolayCard);
    if (cardKey.length < 3 || cardKey.length > 32 || password.trim().length < 3 || password.length > 128) {
      res.status(400).json({ ok: false, error: 'Verifica el formato de tu ID de DeMolay Card y contraseña.' });
      return;
    }

    const rlKey = getRateLimitKey(req, cardKey);
    const rlStatus = checkRateLimit(rlKey);
    if (rlStatus.blocked) {
      res.status(429).json({
        ok: false,
        locked: true,
        retryAfterMinutes: rlStatus.retryAfterMinutes,
        error: `Demasiados intentos fallidos. Intenta nuevamente en ${rlStatus.retryAfterMinutes} minuto(s).`,
      });
      return;
    }

    const record = cardCredentials.get(cardKey);
    if (!record || !verifyCredentialPassword(record, password)) {
      const failState = recordFailedAttempt(rlKey);
      if (failState.locked) {
        res.status(429).json({
          ok: false,
          locked: true,
          retryAfterMinutes: 15,
          error: 'Cuenta temporalmente bloqueada por múltiples intentos fallidos. Intenta en 15 minutos.',
        });
        return;
      }
      res.status(401).json({
        ok: false,
        error: 'ID de DeMolay Card o contraseña incorrectos. Si tu registro está pendiente de validación, contacta a la Escribanía.',
      });
      return;
    }

    loginAttempts.delete(rlKey);
    const token = signCardSessionToken({
      jti: crypto.randomBytes(16).toString('hex'),
      cardKey: record.cardKey,
      uid: record.profile.uid,
      role: record.profile.role,
      activeChapterId: record.profile.activeChapterId,
      exp: Date.now() + SESSION_TTL_MS,
    });

    res.json({
      ok: true,
      token,
      mustChangePassword: record.mustChangePassword,
      user: {
        ...record.profile,
        mustChangePassword: record.mustChangePassword,
      },
    });
  });

  app.post('/api/auth/change-password', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = verifyCardSessionToken(token);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Sesión no válida o expirada.' });
      return;
    }

    const { currentPassword, newPassword } = req.body as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ ok: false, error: 'Debes completar tu contraseña actual y la nueva contraseña.' });
      return;
    }

    const record = cardCredentials.get(session.cardKey);
    if (!record) {
      res.status(404).json({ ok: false, error: 'Registro de credencial no encontrado.' });
      return;
    }

    if (!verifyCredentialPassword(record, currentPassword)) {
      res.status(401).json({ ok: false, error: 'La contraseña actual ingresada es incorrecta.' });
      return;
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'La nueva contraseña debe tener al menos 8 caracteres.',
      });
      return;
    }

    const isSameAsInitial =
      record.mustChangePassword &&
      normalizeInitialPasswordInput(newPassword) === normalizeInitialPasswordInput(currentPassword);
    if (newPassword === currentPassword || isSameAsInitial) {
      res.status(400).json({
        ok: false,
        error: 'La nueva contraseña debe ser diferente a la contraseña inicial temporal.',
      });
      return;
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    record.passwordSalt = newSalt;
    record.passwordHashHex = hashPasswordScrypt(newPassword, newSalt);
    record.mustChangePassword = false;
    record.updatedAt = new Date().toISOString();
    persistAuthOverride(record.cardKey, record);

    res.json({
      ok: true,
      mustChangePassword: false,
      user: {
        ...record.profile,
        mustChangePassword: false,
      },
    });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = verifyCardSessionToken(token);
    if (!session) {
      res.status(401).json({ valid: false, error: 'Sesión no válida.' });
      return;
    }
    const record = cardCredentials.get(session.cardKey);
    if (!record) {
      res.status(401).json({ valid: false, error: 'Credencial no encontrada.' });
      return;
    }
    res.json({
      valid: true,
      mustChangePassword: record.mustChangePassword,
      user: {
        ...record.profile,
        mustChangePassword: record.mustChangePassword,
      },
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = verifyCardSessionToken(token);
    if (session) {
      revokedTokenIds.add(session.jti);
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Official Primax «Cochabamba 319» Bootstrap & Administrative Classification
  // (Strict PII stripping & strict Primax-only WhatsApp visibility isolation)
  // -------------------------------------------------------------------------
  app.get('/api/primax/bootstrap', async (req: Request, res: Response) => {
    const verified = await verifyAnyBearerToken(req);
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida para consultar el padrón oficial.' });
      return;
    }

    let callerRole: RoleId = 'miembro';
    let callerChapterId = '';
    if (verified.kind === 'card') {
      const rec = cardCredentials.get(verified.session.cardKey);
      callerRole = rec?.profile.role || verified.session.role;
      callerChapterId = rec?.profile.activeChapterId || verified.session.activeChapterId;
    } else if (verified.email.toLowerCase() === 'llanos.leo.aya@gmail.com' && verified.emailVerified) {
      callerRole = 'admin_tecnico';
      callerChapterId = PRIMAX_CHAPTER_ID;
    }

    const canSeePrimaxWhatsApp =
      callerChapterId === PRIMAX_CHAPTER_ID || callerRole === 'admin_tecnico';
    const canSeePendingValidation = PRIMAX_CLASSIFICATION_EDITORS.has(callerRole);

    const fieldOverrides = readMemberFieldOverrides();
    const baseMembers: CardMemberProfile[] = Array.from(cardCredentials.values()).map((c) => {
      const ov = fieldOverrides[c.profile.uid];
      return {
        ...c.profile,
        publicEmail: ov?.publicEmail !== undefined ? ov.publicEmail : c.profile.publicEmail,
      };
    });
    const incorporatedPrimax: CardMemberProfile[] = readIncorporatedMembers(PRIMAX_CHAPTER_ID).map(
      (inc) => {
        const age = calculateExactAge(inc.birthDate);
        return {
          uid: inc.uid,
          demolayCard: inc.demolayCard || '',
          displayName: inc.fullName,
          initials: inc.initials,
          role: 'miembro',
          titleLabel: inc.titleLabel,
          activeChapterId: inc.chapterId,
          degree: inc.degree,
          directoryKind: 'hermano',
          isMinor: age !== null ? age < 21 : true,
          status: inc.status,
          majorityStatus: inc.majorityStatus,
          activityState: inc.activityState,
          initiationDate: inc.initiationDate,
          publicEmail: inc.publicEmail,
        };
      }
    );
    const sanitizedMembers: CardMemberProfile[] = [...baseMembers, ...incorporatedPrimax];

    // Los 45 hermanos sin datos completos en fuente aparecen en «Hermanos y Tíos»
    // sin etiquetas de advertencia, conservando la bandera interna isUnverifiedRecord
    // y sin inventar IDs ni fechas faltantes.
    const unverifiedDirectoryMembers = primaxCatalog.pendingValidation.map((p, idx) => {
      const words = p.fullName.trim().split(/\s+/).filter(Boolean);
      const initials =
        words.length >= 2
          ? `${words[0][0] || ''}${words[words.length - 1][0] || ''}`.toUpperCase()
          : (words[0]?.slice(0, 2) || 'DM').toUpperCase();
      return {
        uid: `dir-supp-${idx + 1}`,
        demolayCard: p.demolayCard || undefined,
        displayName: p.fullName,
        initials,
        role: 'miembro' as RoleId,
        titleLabel: p.position || 'Miembro Capitular · Primax «Cochabamba 319»',
        activeChapterId: PRIMAX_CHAPTER_ID,
        degree: 'Grado DeMolay' as const,
        directoryKind: 'hermano' as const,
        isMinor: false,
        status: 'activo' as const,
        activityState: 'activo' as const,
        isUnverifiedRecord: true,
      };
    });

    res.json({
      ok: true,
      chapterId: PRIMAX_CHAPTER_ID,
      presidentContact: {
        presidentName: primaxCatalog.presidentContact.presidentName,
        presidentWhatsApp: canSeePrimaxWhatsApp ? primaxCatalog.presidentContact.presidentWhatsApp : '',
      },
      members: sanitizedMembers,
      unverifiedDirectoryMembers,
      officerships: primaxCatalog.officerships,
      gestiones: primaxCatalog.gestiones,
      pendingValidation: canSeePendingValidation ? primaxCatalog.pendingValidation : [],
      stats: primaxCatalog.stats,
    });
  });

  app.patch('/api/primax/members/:uid/classification', async (req: Request, res: Response) => {
    const verified = await verifyAnyBearerToken(req);
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida para actualizar clasificaciones.' });
      return;
    }

    let callerRole: RoleId = 'miembro';
    let callerChapterId = '';
    if (verified.kind === 'card') {
      const rec = cardCredentials.get(verified.session.cardKey);
      callerRole = rec?.profile.role || verified.session.role;
      callerChapterId = rec?.profile.activeChapterId || verified.session.activeChapterId;
    } else if (verified.email.toLowerCase() === 'llanos.leo.aya@gmail.com' && verified.emailVerified) {
      callerRole = 'admin_tecnico';
      callerChapterId = PRIMAX_CHAPTER_ID;
    }

    const isAuthorized =
      PRIMAX_CLASSIFICATION_EDITORS.has(callerRole) &&
      (callerChapterId === PRIMAX_CHAPTER_ID || ROLE_CAPABILITIES[callerRole].canViewAllChapters);

    if (!isAuthorized) {
      res.status(403).json({
        ok: false,
        error: 'No tienes autorización para modificar la clasificación administrativa de miembros.',
      });
      return;
    }

    const targetUid = String(req.params.uid || '').trim();
    const targetRecord = Array.from(cardCredentials.values()).find((c) => c.profile.uid === targetUid);
    if (!targetRecord) {
      res.status(404).json({ ok: false, error: 'Miembro no encontrado en el padrón oficial.' });
      return;
    }

    const { majorityStatus, activityState } = req.body as {
      majorityStatus?: unknown;
      activityState?: unknown;
    };

    const allowedMajority = new Set<MajorityClassification>(['mayoria_de_edad', 'menor_activo', 'por_revisar']);
    const allowedActivity = new Set<ActivityState>(['activo', 'historico', 'inactivo']);

    if (
      (majorityStatus !== undefined &&
        (typeof majorityStatus !== 'string' || !allowedMajority.has(majorityStatus as MajorityClassification))) ||
      (activityState !== undefined &&
        (typeof activityState !== 'string' || !allowedActivity.has(activityState as ActivityState)))
    ) {
      res.status(400).json({ ok: false, error: 'Valores de clasificación administrativa inválidos.' });
      return;
    }

    const nextMajority =
      (majorityStatus as MajorityClassification | undefined) ||
      targetRecord.profile.majorityStatus ||
      'mayoria_de_edad';
    const nextActivity =
      (activityState as ActivityState | undefined) ||
      targetRecord.profile.activityState ||
      'historico';
    const nextCompatStatus: 'activo' | 'licencia' | 'mayoria' =
      nextActivity === 'activo' ? 'activo' : 'mayoria';

    targetRecord.profile.majorityStatus = nextMajority;
    targetRecord.profile.activityState = nextActivity;
    targetRecord.profile.status = nextCompatStatus;

    persistClassificationOverride(targetRecord.profile.uid, {
      majorityStatus: nextMajority,
      activityState: nextActivity,
      status: nextCompatStatus,
      updatedAt: new Date().toISOString(),
    });

    res.json({
      ok: true,
      member: { ...targetRecord.profile },
    });
  });

  // Validate Firebase or Card session token on backend
  app.post('/api/auth/verify-session', async (req: Request, res: Response) => {
    const verified = await verifyAnyBearerToken(req);
    if (!verified) {
      res.status(401).json({ valid: false, error: 'Sesión no válida o expirada.' });
      return;
    }
    res.json({ valid: true, user: verified });
  });

  // Server-side RBAC matrix, chapter isolation, departmental event restriction & Primax fee check
  app.post('/api/permissions/verify', async (req: Request, res: Response) => {
    const {
      role,
      actionChapterId,
      memberActiveChapterId,
      section,
      actionType,
      eventScope,
      isDemo,
    } = req.body as {
      role?: string;
      actionChapterId?: string;
      memberActiveChapterId?: string;
      section?: string;
      actionType?: 'access_section' | 'create_event' | 'generate_fees';
      eventScope?: 'capitular' | 'departamental';
      isDemo?: boolean;
    };

    let effectiveRole: string | undefined = role;
    let effectiveChapter: string | undefined = memberActiveChapterId;

    if (!isDemo) {
      const verified = await verifyAnyBearerToken(req);
      if (!verified) {
        res.status(401).json({ allowed: false, reason: 'Autenticación requerida en el servidor.' });
        return;
      }
      if (verified.kind === 'card') {
        const rec = cardCredentials.get(verified.session.cardKey);
        effectiveRole = rec?.profile.role || verified.session.role;
        effectiveChapter = rec?.profile.activeChapterId || verified.session.activeChapterId;
      }
    }

    if (typeof effectiveRole !== 'string' || !(effectiveRole in ROLE_CAPABILITIES)) {
      res.status(400).json({ allowed: false, reason: 'Rol institucional no reconocido.' });
      return;
    }

    const typedRole = effectiveRole as RoleId;
    const caps = ROLE_CAPABILITIES[typedRole];
    const isPrimax = effectiveChapter === PRIMAX_CHAPTER_ID;
    const canManageFeesEffective = canRoleManagePrimaxFees(typedRole, effectiveChapter);

    if (section === 'cuotas' && !isPrimax) {
      res.status(403).json({
        allowed: false,
        capabilities: { ...caps, canAccessMyFees: false, canManageFees: false },
        reason:
          'El apartado «Mis cuotas» está restringido exclusivamente a miembros de Primax «Cochabamba 319» N.º 75003.',
      });
      return;
    }

    if (
      (section === 'papeles_elevacion' ||
        section === 'papeles_balotaje' ||
        section === 'papeles_iniciacion' ||
        section === 'base_datos') &&
      !canRoleAccessElevationPapers(typedRole, effectiveChapter)
    ) {
      res.status(403).json({
        allowed: false,
        capabilities: { ...caps, canAccessMyFees: isPrimax, canManageFees: canManageFeesEffective },
        reason:
          'Este módulo está habilitado exclusivamente para Maestre Consejero, Escriba, Consejo Consultivo y Presidente del Consejo Consultivo dentro de su propio capítulo.',
      });
      return;
    }

    if (actionType === 'create_event') {
      if (eventScope === 'departamental' && !caps.canCreateDepartmentalEvents) {
        res.status(403).json({
          allowed: false,
          capabilities: { ...caps, canAccessMyFees: isPrimax, canManageFees: canManageFeesEffective },
          reason:
            'Tu cargo capitular solo puede crear y administrar actividades dentro de tu propio capítulo.',
        });
        return;
      }
      if (
        !caps.canViewAllChapters &&
        actionChapterId &&
        effectiveChapter &&
        actionChapterId !== effectiveChapter
      ) {
        res.status(403).json({
          allowed: false,
          capabilities: { ...caps, canAccessMyFees: isPrimax, canManageFees: canManageFeesEffective },
          reason: 'No puedes crear actividades para otro capítulo distinto al tuyo.',
        });
        return;
      }
    }

    if (actionType === 'generate_fees') {
      if (actionChapterId !== PRIMAX_CHAPTER_ID || !canManageFeesEffective) {
        res.status(403).json({
          allowed: false,
          capabilities: { ...caps, canAccessMyFees: isPrimax, canManageFees: canManageFeesEffective },
          reason:
            'La generación de cuotas solo está autorizada para cargos habilitados dentro de Primax «Cochabamba 319» N.º 75003.',
        });
        return;
      }
    }

    const chapterMatch =
      !actionChapterId ||
      caps.canViewAllChapters ||
      (typeof effectiveChapter === 'string' && effectiveChapter === actionChapterId);

    res.json({
      allowed: chapterMatch,
      capabilities: { ...caps, canAccessMyFees: isPrimax, canManageFees: canManageFeesEffective },
      reason: chapterMatch
        ? 'Acceso autorizado conforme a rol y capítulo.'
        : 'Acceso denegado: el registro pertenece a otro capítulo.',
    });
  });

  // Server-side validation for Primax «Cochabamba 319» automatic batch fee generation
  app.post('/api/fees/generate-batch-validate', async (req: Request, res: Response) => {
    const {
      role,
      memberActiveChapterId,
      targetChapterId,
      concept,
      kind,
      amountBs,
      dueDate,
      isDemo,
    } = req.body as {
      role?: string;
      memberActiveChapterId?: string;
      targetChapterId?: string;
      concept?: unknown;
      kind?: unknown;
      amountBs?: unknown;
      dueDate?: unknown;
      isDemo?: boolean;
    };

    let effectiveRole: string | undefined = role;
    let effectiveChapter: string | undefined = memberActiveChapterId;

    if (!isDemo) {
      const verified = await verifyAnyBearerToken(req);
      if (!verified) {
        res.status(401).json({ allowed: false, error: 'Autenticación requerida en el servidor.' });
        return;
      }
      if (verified.kind === 'card') {
        const rec = cardCredentials.get(verified.session.cardKey);
        effectiveRole = rec?.profile.role || verified.session.role;
        effectiveChapter = rec?.profile.activeChapterId || verified.session.activeChapterId;
      }
    }

    if (typeof effectiveRole !== 'string' || !(effectiveRole in ROLE_CAPABILITIES)) {
      res.status(400).json({ allowed: false, error: 'Rol no reconocido.' });
      return;
    }

    if (
      targetChapterId !== PRIMAX_CHAPTER_ID ||
      !canRoleManagePrimaxFees(effectiveRole as RoleId, effectiveChapter)
    ) {
      res.status(403).json({
        allowed: false,
        error:
          'Solo Maestre Consejero, Escriba, Consejo Consultivo, Presidente del Consejo Consultivo, Tesorero o Admin Técnico de Primax «Cochabamba 319» pueden generar cuotas automáticamente.',
      });
      return;
    }

    if (
      typeof concept !== 'string' ||
      concept.trim().length < 3 ||
      concept.trim().length > 140 ||
      (kind !== 'cuota' && kind !== 'aporte') ||
      typeof amountBs !== 'number' ||
      Number.isNaN(amountBs) ||
      amountBs <= 0 ||
      amountBs > 50000 ||
      typeof dueDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)
    ) {
      res.status(400).json({ allowed: false, error: 'Parámetros de generación de cuotas inválidos.' });
      return;
    }

    res.json({
      allowed: true,
      normalizedConcept: concept.trim(),
      targetChapterId: PRIMAX_CHAPTER_ID,
    });
  });

  // Upload and persist reference image for Agenda / Meetings (PNG, JPG, WEBP <= 3 MB)
  app.post('/api/events/upload-image', async (req: Request, res: Response) => {
    const { fileName, mimeType, base64Data, isDemo } = req.body as {
      fileName?: unknown;
      mimeType?: unknown;
      base64Data?: unknown;
      isDemo?: unknown;
    };

    if (!isDemo) {
      const verified = await verifyAnyBearerToken(req);
      if (!verified) {
        res.status(401).json({ valid: false, error: 'Autenticación requerida para subir imágenes.' });
        return;
      }
    }

    if (typeof fileName !== 'string' || typeof mimeType !== 'string' || typeof base64Data !== 'string') {
      res.status(400).json({ valid: false, error: 'Datos de imagen inválidos.' });
      return;
    }

    const cleanOriginal = path.basename(fileName).trim();
    const ext = path.extname(cleanOriginal).toLowerCase();
    const allowedExt = new Set(['.png', '.jpg', '.jpeg', '.webp']);
    const allowedMime = new Set(['image/png', 'image/jpeg', 'image/webp']);

    if (!allowedExt.has(ext) || !allowedMime.has(mimeType)) {
      res.status(400).json({ valid: false, error: 'Solo se permiten imágenes PNG, JPG o WEBP.' });
      return;
    }

    const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] || '' : base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');

    if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
      res.status(400).json({ valid: false, error: 'La imagen debe pesar máximo 3 MB.' });
      return;
    }

    const magicMime = detectMagicMime(buffer);
    if (!magicMime || !['image/png', 'image/jpeg', 'image/webp'].includes(magicMime)) {
      res.status(400).json({ valid: false, error: 'El archivo no corresponde a una imagen válida.' });
      return;
    }

    const safeExt = magicMime === 'image/png' ? '.png' : magicMime === 'image/webp' ? '.webp' : '.jpg';
    const generatedName = `evt-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
    const targetPath = path.resolve(uploadsEventsDir, generatedName);
    if (!targetPath.startsWith(uploadsEventsDir + path.sep)) {
      res.status(400).json({ valid: false, error: 'Ruta de destino inválida.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.json({
      valid: true,
      imageUrl: `/uploads/events/${generatedName}`,
      imageName: cleanOriginal.slice(0, 120),
    });
  });

  // Server-side attachment validation (extension + MIME + magic bytes + size + SHA-256)
  app.post('/api/attachments/validate', (req: Request, res: Response) => {
    const { fileName, mimeType, base64Data } = req.body as {
      fileName?: unknown;
      mimeType?: unknown;
      base64Data?: unknown;
    };

    if (typeof fileName !== 'string' || typeof mimeType !== 'string' || typeof base64Data !== 'string') {
      res.status(400).json({ valid: false, error: 'Formato de archivo inválido.' });
      return;
    }

    const cleanName = path.basename(fileName).trim();
    const ext = path.extname(cleanName).toLowerCase();
    const allowedExt = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp']);
    const allowedMime = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);

    if (!allowedExt.has(ext) || !allowedMime.has(mimeType)) {
      res.status(400).json({
        valid: false,
        error: 'Solo se permiten respaldos PDF, PNG, JPG o WEBP.',
      });
      return;
    }

    const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] || '' : base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');

    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({
        valid: false,
        error: 'El archivo debe pesar entre 1 byte y 2 MB.',
      });
      return;
    }

    const magicMime = detectMagicMime(buffer);
    if (!magicMime || (magicMime !== mimeType && !(magicMime === 'image/jpeg' && mimeType === 'image/jpg'))) {
      res.status(400).json({
        valid: false,
        error: 'La firma binaria del archivo no coincide con su tipo declarado.',
      });
      return;
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    res.json({
      valid: true,
      fileName: cleanName.slice(0, 120),
      verifiedMime: magicMime,
      sizeBytes: buffer.length,
      sha256,
    });
  });

  // Institutional backup generator (JSON/CSV)
  app.post('/api/backups/export', async (req: Request, res: Response) => {
    const { role, format, scopeLabel, payload, isDemo } = req.body as {
      role?: string;
      format?: 'json' | 'csv';
      scopeLabel?: string;
      payload?: Record<string, unknown>;
      isDemo?: boolean;
    };

    if (!isDemo) {
      const verified = await verifyAnyBearerToken(req);
      if (!verified) {
        res.status(401).json({ error: 'Se requiere sesión verificada para exportar respaldos.' });
        return;
      }
    }

    if (typeof role !== 'string' || !(role in ROLE_CAPABILITIES) || !ROLE_CAPABILITIES[role as RoleId].canExportBackup) {
      res.status(403).json({ error: 'Tu perfil no tiene autorización para generar copias de seguridad.' });
      return;
    }

    const generatedAt = new Date().toISOString();
    const safeScope = typeof scopeLabel === 'string' ? scopeLabel.slice(0, 80) : 'cochabamba';

    if (format === 'csv') {
      const rows: string[] = ['categoria,capitulo,gestion,detalle,estado'];
      const collections = payload || {};
      for (const [key, list] of Object.entries(collections)) {
        if (Array.isArray(list)) {
          for (const item of list.slice(0, 500)) {
            const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            const chap = String(rec.chapterId ?? rec.activeChapterId ?? '').replace(/"/g, '""');
            const gest = String(rec.gestionId ?? '').replace(/"/g, '""');
            const det = String(rec.title ?? rec.concept ?? rec.displayName ?? rec.type ?? rec.eventTitle ?? '').replace(/"/g, '""');
            const st = String(rec.status ?? '').replace(/"/g, '""');
            rows.push(`"${key}","${chap}","${gest}","${det}","${st}"`);
          }
        }
      }
      const csvContent = rows.join('\n');
      const checksum = crypto.createHash('sha256').update(csvContent).digest('hex').slice(0, 16);
      res.json({
        fileName: `respaldo-demolay-${safeScope.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedAt.slice(0, 10)}.csv`,
        mimeType: 'text/csv;charset=utf-8',
        checksum,
        generatedAt,
        content: csvContent,
      });
      return;
    }

    const exportEnvelope = {
      institution: 'DeMolay Cochabamba',
      environment: isDemo ? 'DEMOSTRACION' : 'PRODUCCION',
      scope: safeScope,
      generatedAt,
      generatedByRole: role,
      data: payload || {},
    };
    const jsonContent = JSON.stringify(exportEnvelope, null, 2);
    const checksum = crypto.createHash('sha256').update(jsonContent).digest('hex').slice(0, 16);

    res.json({
      fileName: `respaldo-demolay-${safeScope.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedAt.slice(0, 10)}.json`,
      mimeType: 'application/json;charset=utf-8',
      checksum,
      generatedAt,
      content: jsonContent,
    });
  });

  // -------------------------------------------------------------------------
  // Módulo «Papeles para la Elevación» (strictly isolated per role & chapter)
  // -------------------------------------------------------------------------
  app.post('/api/elevation-papers/context', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;

    const pendingCards = new Set(
      primaxCatalog.pendingValidation
        .map((p) => (p.demolayCard ? normalizeCardNumber(p.demolayCard) : ''))
        .filter(Boolean)
    );
    const pendingNames = new Set(
      primaxCatalog.pendingValidation
        .map((p) =>
          p.fullName
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ')
        )
        .filter(Boolean)
    );
    const isPendingValidation = (c: StoredCardCredential): boolean => {
      if (pendingCards.has(c.cardKey)) return true;
      const normName = c.profile.displayName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
      return pendingNames.has(normName);
    };

    const validatedChapterCreds =
      ctx.chapterId === PRIMAX_CHAPTER_ID
        ? Array.from(cardCredentials.values()).filter(
            (c) => c.profile.activeChapterId === ctx.chapterId && !isPendingValidation(c)
          )
        : [];

    // Candidatos a elevación: únicamente hermanos SIN fecha de elevación registrada, debidamente validados,
    // Y con edad exacta actual <= 21 años calculada dinámicamente desde su fecha de nacimiento
    const nowRef = new Date();
    const chapterMembers = validatedChapterCreds
      .filter((c) => {
        if (c.profile.directoryKind !== 'hermano') return false;
        if (c.profile.elevationDate && c.profile.elevationDate.trim()) return false;
        const age = calculateExactAge(c.birthDateOriginal, nowRef);
        return age !== null && age <= 21;
      })
      .map((c) => ({
        uid: c.profile.uid,
        demolayCard: c.profile.demolayCard,
        displayName: c.profile.displayName,
        degree: c.profile.degree,
        activityState: c.profile.activityState,
        initiationDate: c.profile.initiationDate || '',
        elevationDate: '',
        birthDate: c.birthDateOriginal || '',
      }));

    // Instructores / Expositores / Examinadores: todos los miembros validados del capítulo (activos, tíos e históricos validados), excluyendo pendientes de validación
    const chapterInstructors = validatedChapterCreds.map((c) => ({
      uid: c.profile.uid,
      demolayCard: c.profile.demolayCard,
      displayName: c.profile.displayName,
      degree: c.profile.degree,
      directoryKind: c.profile.directoryKind,
      activityState: c.profile.activityState,
    }));

    res.json({
      ok: true,
      chapter: ctx.chapter,
      pccName: ctx.pccName,
      signer: {
        uid: ctx.uid,
        displayName: ctx.displayName,
        role: ctx.role,
        roleLabel: ctx.roleLabel,
        chapterId: ctx.chapterId,
        chapterName: ctx.chapter.fullName,
      },
      chapterMembers,
      chapterInstructors,
    });
  });

  app.post('/api/elevation-papers/generate', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }

    const validated = validateElevationPayload(body, authResult.ctx);
    if (!validated.ok) {
      res.status(validated.status).json({ ok: false, error: validated.error });
      return;
    }

    try {
      const generated = await generateAllElevationDocuments(validated.data, authResult.ctx);
      res.json({
        ok: true,
        generatedAt: new Date().toISOString(),
        chapterId: authResult.ctx.chapterId,
        chapterName: authResult.ctx.chapter.fullName,
        chapterNumber: authResult.ctx.chapter.number,
        totalCandidates: validated.data.candidates.length,
        a10Count: generated.files.filter((f) => f.docType === 'a10').length,
        files: generated.files.map((f) => ({
          key: f.key,
          docType: f.docType,
          fileName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.buffer.length,
          base64: f.buffer.toString('base64'),
        })),
        zipBundle: {
          fileName: generated.zipBundle.fileName,
          mimeType: generated.zipBundle.mimeType,
          sizeBytes: generated.zipBundle.buffer.length,
          base64: generated.zipBundle.buffer.toString('base64'),
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Ocurrió un error al generar los documentos de elevación.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // -------------------------------------------------------------------------
  // Módulo «Papeles para el Balotaje» & Base de Datos Independiente de Forasteros
  // (Strict 4-role + chapter isolation; NEVER mixed with official members DB)
  // -------------------------------------------------------------------------
  const parseAndValidateForasteroPayload = (
    raw: Record<string, unknown>,
    indexLabel: string,
    defaultChapterLabel: string,
    requireMedia: boolean
  ):
    | {
        ok: true;
        input: Parameters<typeof upsertChapterForastero>[1];
        media: ForasteroMediaPayload;
      }
    | { ok: false; error: string } => {
    const id = cleanTextField(raw.id, 80) || undefined;
    const primerNombre = cleanTextField(raw.primerNombre, 60);
    const segundoNombre = cleanTextField(raw.segundoNombre, 60);
    const apellidoPaterno = cleanTextField(raw.apellidoPaterno, 60);
    const apellidoMaterno = cleanTextField(raw.apellidoMaterno, 60);
    if (!primerNombre || !apellidoPaterno || !apellidoMaterno) {
      return {
        ok: false,
        error: `${indexLabel}: Primer nombre, Apellido paterno y Apellido materno son obligatorios.`,
      };
    }

    const birthDate = cleanTextField(raw.birthDate, 20);
    if (!parseIsoDateStrict(birthDate)) {
      return { ok: false, error: `${indexLabel}: Fecha de nacimiento inválida.` };
    }
    const birthPlace = cleanTextField(raw.birthPlace, 120) || 'Cercado, Cochabamba';
    const ciNumber = cleanTextField(raw.ciNumber, 30);
    const ciComplement = cleanTextField(raw.ciComplement, 12).toUpperCase() || 'CB';
    if (!ciNumber) {
      return { ok: false, error: `${indexLabel}: El número de Cédula de Identidad es obligatorio.` };
    }

    const educationType = raw.educationType === 'universidad' ? 'universidad' : 'colegio';
    const schoolName = cleanTextField(raw.schoolName, 120);
    const schoolGrade = cleanTextField(raw.schoolGrade, 60);
    const universityName = cleanTextField(raw.universityName, 120);
    const universityCareer = cleanTextField(raw.universityCareer, 100);
    const universitySemester = cleanTextField(raw.universitySemester, 60);
    if (educationType === 'colegio' && (!schoolName || !schoolGrade)) {
      return {
        ok: false,
        error: `${indexLabel}: Completa el nombre del colegio y el curso.`,
      };
    }
    if (educationType === 'universidad' && (!universityName || !universityCareer || !universitySemester)) {
      return {
        ok: false,
        error: `${indexLabel}: Completa universidad, carrera y semestre.`,
      };
    }

    const address = cleanTextField(raw.address, 160);
    const phone = cleanTextField(raw.phone, 40);
    const mobile = cleanTextField(raw.mobile, 40);
    const email = cleanTextField(raw.email, 120);
    if (!address || !mobile) {
      return {
        ok: false,
        error: `${indexLabel}: Dirección de domicilio y número de celular son obligatorios.`,
      };
    }

    const rawSponsor = (raw.sponsor || {}) as Record<string, unknown>;
    const sponsorType = rawSponsor.type === 'mason' ? 'mason' : 'demolay';
    const sponsorFullName = cleanTextField(rawSponsor.fullName, 120);
    if (!sponsorFullName) {
      return { ok: false, error: `${indexLabel}: Indica el nombre completo del padrino.` };
    }
    const sponsor = {
      type: sponsorType as 'demolay' | 'mason',
      memberUid: cleanTextField(rawSponsor.memberUid, 80) || undefined,
      fullName: sponsorFullName,
      phone: cleanTextField(rawSponsor.phone, 40),
      email: cleanTextField(rawSponsor.email, 120),
      chapterOrLodge:
        cleanTextField(rawSponsor.chapterOrLodge, 120) ||
        (sponsorType === 'demolay' ? defaultChapterLabel : ''),
      memberIdNumber: cleanTextField(rawSponsor.memberIdNumber, 40),
    };

    const rawFather = (raw.father || {}) as Record<string, unknown>;
    const father = {
      fullName: cleanTextField(rawFather.fullName, 120),
      address: cleanTextField(rawFather.address, 160),
      email: cleanTextField(rawFather.email, 120),
      phone: cleanTextField(rawFather.phone, 40),
      isMason: Boolean(rawFather.isMason),
      lodgeName: cleanTextField(rawFather.lodgeName, 120),
      isSeniorDeMolay: Boolean(rawFather.isSeniorDeMolay),
      seniorChapterId: cleanTextField(rawFather.seniorChapterId, 60),
      seniorDemolayId: cleanTextField(rawFather.seniorDemolayId, 40),
    };

    const rawMother = (raw.mother || {}) as Record<string, unknown>;
    const mother = {
      fullName: cleanTextField(rawMother.fullName, 120),
      address: cleanTextField(rawMother.address, 160),
      email: cleanTextField(rawMother.email, 120),
      phone: cleanTextField(rawMother.phone, 40),
    };

    const rawPersonalRefs = Array.isArray(raw.personalRefs) ? raw.personalRefs : [];
    const personalRefs: StoredForasteroPersonalRef[] = rawPersonalRefs
      .slice(0, 3)
      .map((item, idx) => {
        const r = (item || {}) as Record<string, unknown>;
        const rel =
          r.relationType === 'Amigo' || r.relationType === 'Otra relación'
            ? r.relationType
            : 'Conocido';
        return {
          id: cleanTextField(r.id, 40) || `pref-${idx + 1}`,
          nombres: cleanTextField(r.nombres, 80),
          apellidoPaterno: cleanTextField(r.apellidoPaterno, 60),
          apellidoMaterno: cleanTextField(r.apellidoMaterno, 60),
          phone: cleanTextField(r.phone, 40),
          relationType: rel as 'Conocido' | 'Amigo' | 'Otra relación',
          otherRelationText: cleanTextField(r.otherRelationText, 80),
        };
      })
      .filter((r) => r.nombres || r.apellidoPaterno || r.apellidoMaterno);

    if (requireMedia && personalRefs.length < 1) {
      return {
        ok: false,
        error: `${indexLabel}: Debes registrar al menos 1 referencia personal adulta (máximo 3).`,
      };
    }

    const rawMasonicRefs = Array.isArray(raw.masonicRefs) ? raw.masonicRefs : [];
    const masonicRefs: StoredForasteroMasonicRef[] = rawMasonicRefs
      .slice(0, 6)
      .map((item, idx) => {
        const r = (item || {}) as Record<string, unknown>;
        return {
          id: cleanTextField(r.id, 40) || `mref-${idx + 1}`,
          nombres: cleanTextField(r.nombres, 80),
          apellidoPaterno: cleanTextField(r.apellidoPaterno, 60),
          apellidoMaterno: cleanTextField(r.apellidoMaterno, 60),
          phone: cleanTextField(r.phone, 40),
          lodgeName: cleanTextField(r.lodgeName, 120),
        };
      })
      .filter((r) => r.nombres || r.apellidoPaterno || r.apellidoMaterno || r.lodgeName);

    const media: ForasteroMediaPayload = {};
    if (typeof raw.photo3x3Base64 === 'string' && raw.photo3x3Base64.trim()) {
      const dec = decodeElevationImageBase64(raw.photo3x3Base64, `${indexLabel} (foto 3x3)`);
      if (!dec.ok) return { ok: false, error: dec.error };
      media.photo3x3Buffer = dec.buffer;
      media.photo3x3Ext = dec.ext;
    }
    if (typeof raw.ciAnversoBase64 === 'string' && raw.ciAnversoBase64.trim()) {
      const dec = decodeElevationImageBase64(raw.ciAnversoBase64, `${indexLabel} (CI anverso)`);
      if (!dec.ok) return { ok: false, error: dec.error };
      media.ciAnversoBuffer = dec.buffer;
      media.ciAnversoExt = dec.ext;
    }
    if (typeof raw.ciReversoBase64 === 'string' && raw.ciReversoBase64.trim()) {
      const dec = decodeElevationImageBase64(raw.ciReversoBase64, `${indexLabel} (CI reverso)`);
      if (!dec.ok) return { ok: false, error: dec.error };
      media.ciReversoBuffer = dec.buffer;
      media.ciReversoExt = dec.ext;
    }

    return {
      ok: true,
      input: {
        id,
        requestDate: new Date().toISOString().slice(0, 10),
        status: 'en_balotaje',
        primerNombre,
        segundoNombre,
        apellidoPaterno,
        apellidoMaterno,
        birthDate,
        birthPlace,
        ciNumber,
        ciComplement,
        educationType,
        schoolName,
        schoolGrade,
        universityName,
        universityCareer,
        universitySemester,
        address,
        phone,
        mobile,
        email,
        sponsor,
        father,
        mother,
        personalRefs,
        masonicRefs,
      },
      media,
    };
  };

  app.post('/api/balotaje/context', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;

    const fieldOverrides = readMemberFieldOverrides();
    const officialSponsors =
      ctx.chapterId === PRIMAX_CHAPTER_ID
        ? Array.from(cardCredentials.values())
            .filter((c) => c.profile.activeChapterId === ctx.chapterId)
            .map((c) => {
              const ov = fieldOverrides[c.profile.uid];
              return {
                uid: c.profile.uid,
                demolayCard: c.profile.demolayCard,
                displayName: c.profile.displayName,
                email: ov?.publicEmail ?? c.profile.publicEmail ?? '',
                phone: ov?.phone ?? '',
                chapterName: ctx.chapter.fullName,
                directoryKind: c.profile.directoryKind,
              };
            })
        : [];

    res.json({
      ok: true,
      chapter: ctx.chapter,
      signer: {
        uid: ctx.uid,
        displayName: ctx.displayName,
        role: ctx.role,
        roleLabel: ctx.roleLabel,
        chapterId: ctx.chapterId,
        chapterName: ctx.chapter.fullName,
      },
      officialSponsors,
      savedForasteros: listChapterForasteros(ctx.chapterId),
    });
  });

  app.post('/api/balotaje/forasteros/list', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== authResult.ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: no puedes consultar la base de forasteros de otro capítulo.',
      });
      return;
    }
    res.json({
      ok: true,
      chapterId: authResult.ctx.chapterId,
      forasteros: listChapterForasteros(authResult.ctx.chapterId),
    });
  });

  app.post('/api/balotaje/forasteros/get', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const forasteroId = cleanTextField(body.forasteroId, 80);
    if (!forasteroId) {
      res.status(400).json({ ok: false, error: 'Identificador de forastero requerido.' });
      return;
    }
    const found = getChapterForasteroWithMedia(authResult.ctx.chapterId, forasteroId);
    if (!found) {
      res.status(404).json({ ok: false, error: 'Forastero no encontrado en tu capítulo.' });
      return;
    }
    res.json({ ok: true, ...found });
  });

  app.post('/api/balotaje/forasteros/save', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const rawForastero = (body.forastero || {}) as Record<string, unknown>;
    const parsed = parseAndValidateForasteroPayload(
      rawForastero,
      'Forastero',
      authResult.ctx.chapter.fullName,
      false
    );
    if (!parsed.ok) {
      res.status(400).json({ ok: false, error: parsed.error });
      return;
    }
    const saved = upsertChapterForastero(authResult.ctx.chapterId, parsed.input, parsed.media);
    res.json({
      ok: true,
      forastero: toForasteroPublicView(saved.entity),
      savedForasteros: listChapterForasteros(authResult.ctx.chapterId),
    });
  });

  app.post('/api/balotaje/forasteros/delete', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const forasteroId = cleanTextField(body.forasteroId, 80);
    if (!forasteroId) {
      res.status(400).json({ ok: false, error: 'Identificador de forastero requerido.' });
      return;
    }
    const deleted = deleteChapterForastero(authResult.ctx.chapterId, forasteroId);
    if (!deleted) {
      res.status(404).json({ ok: false, error: 'Forastero no encontrado en tu capítulo.' });
      return;
    }
    res.json({
      ok: true,
      savedForasteros: listChapterForasteros(authResult.ctx.chapterId),
    });
  });

  app.post('/api/balotaje/forasteros/export-xlsx', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    try {
      const excel = await generateForasterosExcelBuffer(authResult.ctx.chapterId);
      res.json({
        ok: true,
        fileName: excel.fileName,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: excel.buffer.length,
        base64: excel.buffer.toString('base64'),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'No se pudo exportar la base de forasteros.',
      });
    }
  });

  app.post('/api/balotaje/generate', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;

    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: no puedes generar papeles de balotaje para otro capítulo.',
      });
      return;
    }

    const balotajeDate = cleanTextField(body.balotajeDate, 20);
    if (!parseIsoDateStrict(balotajeDate)) {
      res.status(400).json({ ok: false, error: 'Indica una fecha de balotaje válida.' });
      return;
    }

    if (!Array.isArray(body.forasteros) || body.forasteros.length < 1 || body.forasteros.length > 36) {
      res.status(400).json({
        ok: false,
        error: 'Debes registrar entre 1 y 36 forasteros para el balotaje.',
      });
      return;
    }

    const prepared: BalotajeCandidateWithMedia[] = [];
    for (let i = 0; i < body.forasteros.length; i += 1) {
      const raw = (body.forasteros[i] || {}) as Record<string, unknown>;
      const parsed = parseAndValidateForasteroPayload(
        raw,
        `Forastero #${i + 1}`,
        ctx.chapter.fullName,
        true
      );
      if (!parsed.ok) {
        res.status(400).json({ ok: false, error: parsed.error });
        return;
      }

      const saved = upsertChapterForastero(
        ctx.chapterId,
        {
          ...parsed.input,
          balotajeDate,
          status: 'en_balotaje',
        },
        parsed.media
      );

      if (!saved.resolvedMedia.photo3x3Buffer) {
        res.status(400).json({
          ok: false,
          error: `Forastero #${i + 1}: Debes adjuntar la fotografía 3x3 fondo rojo.`,
        });
        return;
      }
      if (!saved.resolvedMedia.ciAnversoBuffer || !saved.resolvedMedia.ciReversoBuffer) {
        res.status(400).json({
          ok: false,
          error: `Forastero #${i + 1}: Debes adjuntar tanto el anverso como el reverso de la Cédula de Identidad.`,
        });
        return;
      }

      prepared.push({
        entity: saved.entity,
        media: saved.resolvedMedia,
      });
    }

    try {
      const files = await generateAllBalotajeDocuments(prepared, ctx.chapterId, balotajeDate);
      res.json({
        ok: true,
        generatedAt: new Date().toISOString(),
        chapterId: ctx.chapterId,
        chapterName: ctx.chapter.fullName,
        chapterNumber: ctx.chapter.number,
        totalForasteros: prepared.length,
        savedForasteros: listChapterForasteros(ctx.chapterId),
        files: files.map((f) => ({
          key: f.key,
          docType: f.docType,
          fileName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.buffer.length,
          base64: f.buffer.toString('base64'),
        })),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al generar los documentos de balotaje.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Módulo «Base de Datos» (Live chapter database + dynamic official Excel)
  // (Strict 4-role + chapter isolation)
  // -------------------------------------------------------------------------
  const buildLiveChapterDatabaseRows = (chapterId: string): ChapterDbMemberEntry[] => {
    const overrides = readMemberFieldOverrides();
    const now = new Date();
    const baseRows: ChapterDbMemberEntry[] =
      chapterId === PRIMAX_CHAPTER_ID
        ? Array.from(cardCredentials.values())
            .filter((c) => c.profile.activeChapterId === chapterId)
            .map((c) => {
              const ov = overrides[c.profile.uid];
              const parts = splitMemberNameDetailed(c.profile.displayName);
              const birthIso = c.birthDateOriginal || '';
              return {
                uid: c.profile.uid,
                demolayCard: c.profile.demolayCard,
                fullName: c.profile.displayName,
                paterno: parts.paterno,
                materno: parts.materno,
                nombre1: parts.nombre1,
                nombre2: parts.nombre2,
                nombre3: parts.nombre3,
                birthDate: birthIso,
                age: calculateExactAge(birthIso, now),
                initiationDate: c.profile.initiationDate || '',
                elevationDate: c.profile.elevationDate || '',
                degree: c.profile.degree,
                directoryKind: c.profile.directoryKind,
                majorityStatus: c.profile.majorityStatus || 'mayoria_de_edad',
                activityState: c.profile.activityState || 'historico',
                titleLabel: c.profile.titleLabel,
                publicEmail:
                  ov?.publicEmail !== undefined ? ov.publicEmail : c.profile.publicEmail || '',
                phone: ov?.phone || '',
                ciNumber: ov?.ciNumber || '',
                address: ov?.address || '',
              };
            })
        : [];

    const incorporatedRows: ChapterDbMemberEntry[] = readIncorporatedMembers(chapterId).map(
      (inc) => {
        const ov = overrides[inc.uid];
        const nameParts = inc.segundoNombre.trim().split(/\s+/).filter(Boolean);
        return {
          uid: inc.uid,
          demolayCard: inc.demolayCard || '',
          fullName: inc.fullName,
          paterno: inc.apellidoPaterno,
          materno: inc.apellidoMaterno,
          nombre1: inc.primerNombre,
          nombre2: nameParts[0] || '',
          nombre3: nameParts.slice(1).join(' '),
          birthDate: inc.birthDate,
          age: calculateExactAge(inc.birthDate, now),
          initiationDate: inc.initiationDate,
          elevationDate: '',
          degree: inc.degree,
          directoryKind: 'hermano',
          majorityStatus: inc.majorityStatus,
          activityState: inc.activityState,
          titleLabel: inc.titleLabel,
          publicEmail: ov?.publicEmail !== undefined ? ov.publicEmail : inc.publicEmail || '',
          phone: ov?.phone !== undefined ? ov.phone : inc.phone || '',
          ciNumber:
            ov?.ciNumber !== undefined
              ? ov.ciNumber
              : formatForasteroCI(inc.ciNumber, inc.ciComplement),
          address: ov?.address !== undefined ? ov.address : inc.address || '',
        };
      }
    );

    return [...baseRows, ...incorporatedRows].sort((a, b) =>
      a.fullName.localeCompare(b.fullName, 'es', { sensitivity: 'base' })
    );
  };

  // -------------------------------------------------------------------------
  // Módulo «Papeles para la Iniciación» (Web V.6)
  // Exclusivo para: Maestres Consejeros, Escribas, Consejo Consultivo y PCC
  // Aislamiento estricto por capítulo y reutilización real de BD de Forasteros + BD Oficial
  // -------------------------------------------------------------------------
  const parseInitiationCandidateRow = (
    raw: Record<string, unknown>,
    indexLabel: string,
    defaultInitiationDate: string,
    strictRequired: boolean
  ): { ok: true; candidate: InitiationCandidatePayload } | { ok: false; error: string } => {
    const id = cleanTextField(raw.id, 80) || `init-cand-${Date.now()}`;
    const forasteroId = cleanTextField(raw.forasteroId, 80) || undefined;
    const nombres = cleanTextField(raw.nombres, 100);
    const apellidoPaterno = cleanTextField(raw.apellidoPaterno, 60);
    const apellidoMaterno = cleanTextField(raw.apellidoMaterno, 60);
    const ciNumber = cleanTextField(raw.ciNumber, 32);
    const ciComplement = cleanTextField(raw.ciComplement, 12).toUpperCase() || 'CB';
    const birthDate = cleanTextField(raw.birthDate, 20);
    const initiationDate = cleanTextField(raw.initiationDate, 20) || defaultInitiationDate;
    const mailingAddress = cleanTextField(raw.mailingAddress, 180);
    const location = cleanTextField(raw.location, 120) || 'Cercado, Cochabamba, 0000';
    const email = cleanTextField(raw.email, 120);
    const parentFullName = cleanTextField(raw.parentFullName, 120);
    const parentMailingAddress = cleanTextField(raw.parentMailingAddress, 180);
    const parentLocation = cleanTextField(raw.parentLocation, 120) || 'Cercado, Cochabamba, 0000';
    const parentEmail = cleanTextField(raw.parentEmail, 120);
    const parentPhone = cleanTextField(raw.parentPhone, 40);
    const parentIsSeniorDeMolay = Boolean(raw.parentIsSeniorDeMolay);
    const sponsorFullName = cleanTextField(raw.sponsorFullName || raw.sponsorName, 120);
    const sponsorMemberUid = cleanTextField(raw.sponsorMemberUid, 80) || undefined;
    const sponsorDemolayId = cleanTextField(raw.sponsorDemolayId, 40);

    if (strictRequired) {
      if (!nombres || !apellidoPaterno || !apellidoMaterno) {
        return {
          ok: false,
          error: `${indexLabel}: Nombres, Apellido paterno y Apellido materno son obligatorios.`,
        };
      }
      if (!birthDate || !parseIsoDateStrict(birthDate)) {
        return {
          ok: false,
          error: `${indexLabel}: Fecha de nacimiento inválida (formato requerido AAAA-MM-DD).`,
        };
      }
      if (!initiationDate || !parseIsoDateStrict(initiationDate)) {
        return {
          ok: false,
          error: `${indexLabel}: Fecha de iniciación inválida.`,
        };
      }
      if (!mailingAddress) {
        return {
          ok: false,
          error: `${indexLabel}: La dirección del iniciático es obligatoria.`,
        };
      }
      if (!parentFullName) {
        return {
          ok: false,
          error: `${indexLabel}: El nombre completo del padre es obligatorio.`,
        };
      }
      if (!ciNumber) {
        return {
          ok: false,
          error: `${indexLabel}: El número de Carnet de Identidad es obligatorio para la Planilla de Asegurados.`,
        };
      }
    }

    return {
      ok: true,
      candidate: {
        id,
        forasteroId,
        nombres,
        apellidoPaterno,
        apellidoMaterno,
        ciNumber,
        ciComplement,
        birthDate,
        initiationDate,
        mailingAddress,
        location,
        email,
        parentFullName,
        parentMailingAddress: parentMailingAddress || mailingAddress,
        parentLocation,
        parentEmail,
        parentPhone,
        parentIsSeniorDeMolay,
        sponsorFullName,
        sponsorMemberUid,
        sponsorDemolayId,
      },
    };
  };

  app.post('/api/initiation/context', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;
    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: solo puedes trabajar procesos de iniciación de tu propio capítulo.',
      });
      return;
    }

    const liveMembers = buildLiveChapterDatabaseRows(ctx.chapterId);
    const officialSponsors = liveMembers.map((m) => ({
      uid: m.uid,
      demolayCard: m.demolayCard || '',
      displayName: m.fullName,
      email: m.publicEmail || '',
      phone: m.phone || '',
      chapterName: ctx.chapter.fullName,
      directoryKind: m.directoryKind,
      degree: m.degree,
    }));

    const { draft, receiptImageBase64 } = getChapterInitiationDraft(ctx.chapterId);
    const savedForasteros = listChapterForasteros(ctx.chapterId);
    const history = listChapterInitiationHistory(ctx.chapterId);

    res.json({
      ok: true,
      chapter: ctx.chapter,
      signer: {
        uid: ctx.uid,
        displayName: ctx.displayName,
        role: ctx.role,
        roleLabel: ctx.roleLabel,
        chapterId: ctx.chapterId,
        chapterName: ctx.chapter.fullName,
      },
      defaultResponsibleName: ctx.pccName || ctx.displayName,
      officialSponsors,
      savedForasteros,
      draft,
      receiptImageBase64,
      history,
    });
  });

  app.post('/api/initiation/draft/save', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;
    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: no puedes guardar borradores de iniciación de otro capítulo.',
      });
      return;
    }

    const initiationDate = cleanTextField(body.initiationDate, 20);
    const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];
    const parsedCandidates: InitiationCandidatePayload[] = [];
    for (let i = 0; i < Math.min(rawCandidates.length, 36); i += 1) {
      const r = parseInitiationCandidateRow(
        (rawCandidates[i] || {}) as Record<string, unknown>,
        `Iniciático #${i + 1}`,
        initiationDate,
        false
      );
      if (r.ok) {
        // Persist edits into existing forastero DB if candidate has basic name data (never marks initiated)
        if (r.candidate.nombres && r.candidate.apellidoPaterno) {
          const synced = syncForasteroFromInitiation(ctx.chapterId, {
            ...r.candidate,
            markDocsGenerated: false,
          });
          r.candidate.forasteroId = synced.id;
        }
        parsedCandidates.push(r.candidate);
      }
    }

    const rawDeposit = (body.deposit || {}) as Record<string, unknown>;
    const depositChapterId = cleanTextField(rawDeposit.chapterId, 60);
    const safeDepositChapterId =
      depositChapterId && depositChapterId in OFFICIAL_CHAPTERS ? depositChapterId : ctx.chapterId;

    let receiptMedia: { buffer: Buffer; ext: 'png' | 'jpeg' } | undefined;
    if (typeof rawDeposit.receiptImageBase64 === 'string' && rawDeposit.receiptImageBase64.trim()) {
      const dec = decodeElevationImageBase64(
        rawDeposit.receiptImageBase64,
        'Comprobante de depósito (A-6)'
      );
      if (!dec.ok) {
        res.status(400).json({ ok: false, error: dec.error });
        return;
      }
      receiptMedia = { buffer: dec.buffer, ext: dec.ext };
    }

    const savedDraft = saveChapterInitiationDraft(
      ctx.chapterId,
      {
        initiationDate,
        candidates: parsedCandidates,
        deposit: {
          date: cleanTextField(rawDeposit.date, 20),
          time: cleanTextField(rawDeposit.time, 20),
          city: cleanTextField(rawDeposit.city, 60) || 'Cochabamba',
          receiptNumber: cleanTextField(rawDeposit.receiptNumber, 80),
          amount: cleanTextField(rawDeposit.amount, 40),
          chapterId: safeDepositChapterId,
          responsibleName: cleanTextField(rawDeposit.responsibleName, 120),
          receiptFileName: cleanTextField(rawDeposit.receiptFileName, 120) || undefined,
        },
        updatedByUid: ctx.uid,
        updatedByName: ctx.displayName,
      },
      receiptMedia
    );

    res.json({
      ok: true,
      draft: savedDraft,
      savedForasteros: listChapterForasteros(ctx.chapterId),
    });
  });

  app.post('/api/initiation/generate', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;
    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: no puedes generar papeles de iniciación para otro capítulo.',
      });
      return;
    }

    const initiationDate = cleanTextField(body.initiationDate, 20);
    if (!parseIsoDateStrict(initiationDate)) {
      res.status(400).json({
        ok: false,
        error: 'Indica una fecha de iniciación válida antes de generar los documentos.',
      });
      return;
    }

    if (!Array.isArray(body.candidates) || body.candidates.length < 1 || body.candidates.length > 36) {
      res.status(400).json({
        ok: false,
        error: 'Debes registrar entre 1 y 36 iniciáticos para generar la documentación.',
      });
      return;
    }

    const candidates: InitiationCandidatePayload[] = [];
    for (let i = 0; i < body.candidates.length; i += 1) {
      const parsed = parseInitiationCandidateRow(
        (body.candidates[i] || {}) as Record<string, unknown>,
        `Iniciático #${i + 1}`,
        initiationDate,
        true
      );
      if (!parsed.ok) {
        res.status(400).json({ ok: false, error: parsed.error });
        return;
      }
      candidates.push(parsed.candidate);
    }

    const rawDeposit = (body.deposit || {}) as Record<string, unknown>;
    const depositDate = cleanTextField(rawDeposit.date, 20);
    const depositTime = cleanTextField(rawDeposit.time, 20);
    const depositCity = cleanTextField(rawDeposit.city, 60) || 'Cochabamba';
    const depositReceiptNumber = cleanTextField(rawDeposit.receiptNumber, 80);
    const depositAmount = cleanTextField(rawDeposit.amount, 40);
    const depositResponsibleName = cleanTextField(rawDeposit.responsibleName, 120);
    const reqDepositChapterId = cleanTextField(rawDeposit.chapterId, 60);
    const depositChapterId =
      reqDepositChapterId && reqDepositChapterId in OFFICIAL_CHAPTERS
        ? reqDepositChapterId
        : ctx.chapterId;

    if (!parseIsoDateStrict(depositDate)) {
      res.status(400).json({ ok: false, error: 'Indica una fecha de depósito válida para el A-6.' });
      return;
    }
    if (!depositTime || !depositReceiptNumber || !depositAmount || !depositResponsibleName) {
      res.status(400).json({
        ok: false,
        error: 'Completa hora, número de comprobante, monto y responsable para el Control de Depósitos A-6.',
      });
      return;
    }

    let receiptImageBuffer: Buffer | undefined;
    let receiptImageExt: 'png' | 'jpeg' | undefined;
    let receiptMediaToPersist: { buffer: Buffer; ext: 'png' | 'jpeg' } | undefined;

    if (typeof rawDeposit.receiptImageBase64 === 'string' && rawDeposit.receiptImageBase64.trim()) {
      const dec = decodeElevationImageBase64(
        rawDeposit.receiptImageBase64,
        'Comprobante de depósito (A-6)'
      );
      if (!dec.ok) {
        res.status(400).json({ ok: false, error: dec.error });
        return;
      }
      receiptImageBuffer = dec.buffer;
      receiptImageExt = dec.ext;
      receiptMediaToPersist = { buffer: dec.buffer, ext: dec.ext };
    } else {
      // Reuse previously saved draft receipt image if present
      const existingDraft = getChapterInitiationDraft(ctx.chapterId).draft;
      if (existingDraft?.deposit.receiptImageFile) {
        const storedBuf = readInitiationReceiptImage(
          ctx.chapterId,
          existingDraft.deposit.receiptImageFile
        );
        if (storedBuf) {
          receiptImageBuffer = storedBuf;
          receiptImageExt = existingDraft.deposit.receiptImageExt || 'jpeg';
        }
      }
    }

    if (!receiptImageBuffer) {
      res.status(400).json({
        ok: false,
        error: 'Debes adjuntar la imagen del comprobante de depósito para colocarla en el formulario A-6.',
      });
      return;
    }

    try {
      const validatedReq: ValidatedInitiationRequest = {
        initiationDate,
        candidates,
        deposit: {
          date: depositDate,
          time: depositTime,
          city: depositCity,
          receiptNumber: depositReceiptNumber,
          amount: depositAmount,
          chapterId: depositChapterId,
          responsibleName: depositResponsibleName,
          receiptImageBuffer,
          receiptImageExt,
        },
      };

      const { files, zipBundle } = await generateAllInitiationDocuments(validatedReq, ctx);

      // Sync every candidate back into the chapter's forasteros DB (NEVER auto-converts to official member!)
      const syncedCandidates: InitiationCandidatePayload[] = [];
      const historyCandidates = [];
      for (const cand of candidates) {
        const entity = syncForasteroFromInitiation(ctx.chapterId, {
          ...cand,
          markDocsGenerated: true,
        });
        syncedCandidates.push({ ...cand, forasteroId: entity.id });
        historyCandidates.push({
          forasteroId: entity.id,
          fullName: formatForasteroFullName(entity),
          ciNumber: formatForasteroCI(entity.ciNumber, entity.ciComplement),
          birthDate: entity.birthDate,
          initiationDate: cand.initiationDate || initiationDate,
          verifiedStatus:
            entity.status === 'iniciado_verificado'
              ? ('iniciado_verificado' as const)
              : ('pendiente' as const),
          incorporatedMemberUid: entity.initiationProcess?.incorporatedMemberUid,
        });
      }

      const historyEntry = appendInitiationHistory({
        chapterId: ctx.chapterId,
        generatedByUid: ctx.uid,
        generatedByName: ctx.displayName,
        initiationDate,
        depositChapterId,
        depositReceiptNumber,
        depositAmount,
        totalCandidates: syncedCandidates.length,
        generatedFiles: files.map((f) => ({
          key: f.key,
          docType: f.docType,
          fileName: f.fileName,
          sizeBytes: f.buffer.length,
        })),
        candidates: historyCandidates,
      });

      // Persist updated draft with synced forastero IDs & receipt image for resume capability
      saveChapterInitiationDraft(
        ctx.chapterId,
        {
          initiationDate,
          candidates: syncedCandidates,
          deposit: {
            date: depositDate,
            time: depositTime,
            city: depositCity,
            receiptNumber: depositReceiptNumber,
            amount: depositAmount,
            chapterId: depositChapterId,
            responsibleName: depositResponsibleName,
            receiptFileName: cleanTextField(rawDeposit.receiptFileName, 120) || undefined,
          },
          updatedByUid: ctx.uid,
          updatedByName: ctx.displayName,
        },
        receiptMediaToPersist
      );

      // Link processId on synced forasteros
      for (const cand of syncedCandidates) {
        if (cand.forasteroId) {
          syncForasteroFromInitiation(ctx.chapterId, {
            ...cand,
            processId: historyEntry.id,
            markDocsGenerated: true,
          });
        }
      }

      res.json({
        ok: true,
        processId: historyEntry.id,
        generatedAt: historyEntry.generatedAt,
        chapterId: ctx.chapterId,
        chapterName: ctx.chapter.fullName,
        chapterNumber: ctx.chapter.number,
        totalCandidates: syncedCandidates.length,
        a10Count: files.filter((f) => f.docType === 'a10').length,
        savedForasteros: listChapterForasteros(ctx.chapterId),
        history: listChapterInitiationHistory(ctx.chapterId),
        files: files.map((f) => ({
          key: f.key,
          docType: f.docType,
          fileName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.buffer.length,
          base64: f.buffer.toString('base64'),
        })),
        zipBundle: {
          fileName: zipBundle.fileName,
          mimeType: zipBundle.mimeType,
          sizeBytes: zipBundle.buffer.length,
          base64: zipBundle.buffer.toString('base64'),
        },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al generar los documentos de iniciación.',
      });
    }
  });

  app.post('/api/initiation/verify-member', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;

    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: no puedes verificar ni incorporar miembros en otro capítulo.',
      });
      return;
    }

    const forasteroId = cleanTextField(body.forasteroId, 80);
    const decision = body.decision === 'no_iniciado' ? 'no_iniciado' : body.decision === 'iniciado' ? 'iniciado' : '';
    if (!forasteroId || !decision) {
      res.status(400).json({
        ok: false,
        error: 'Indica el registro del forastero y la decisión de verificación (iniciado o no_iniciado).',
      });
      return;
    }

    // Condition 1 (§6.1): Must exist in the user's own chapter forasteros DB
    const forastero = getChapterForasteroEntity(ctx.chapterId, forasteroId);
    if (!forastero) {
      res.status(404).json({
        ok: false,
        error: 'No se encontró el registro de forastero dentro de tu capítulo.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const notes = cleanTextField(body.notes, 300);

    // Case A: Candidate did NOT receive initiation (§6.4) -> keep in forasteros DB only!
    if (decision === 'no_iniciado') {
      if (forastero.initiationProcess?.incorporatedMemberUid) {
        res.status(409).json({
          ok: false,
          error: 'Esta persona ya fue incorporada previamente a la base de datos general del capítulo.',
        });
        return;
      }
      const updated = patchForasteroInitiationTrace(ctx.chapterId, forasteroId, 'no_iniciado', {
        verifiedInitiated: false,
        verifiedAt: nowIso,
        verifiedByUid: ctx.uid,
        verifiedByName: ctx.displayName,
        verificationNotes: notes || 'No recibió la iniciación; se conserva en base de forasteros.',
      });
      updateInitiationHistoryCandidateStatus(ctx.chapterId, forasteroId, 'no_iniciado');
      res.json({
        ok: true,
        decision: 'no_iniciado',
        forastero: updated ? toForasteroPublicView(updated) : null,
        savedForasteros: listChapterForasteros(ctx.chapterId),
        history: listChapterInitiationHistory(ctx.chapterId),
      });
      return;
    }

    // Case B: Candidate RECEIVED initiation -> enforce ALL 5 conditions of §6.1
    // Condition 2: Initiation documentation must have been completed
    if (!forastero.initiationProcess?.docsGeneratedAt) {
      res.status(400).json({
        ok: false,
        error:
          'Condición pendiente: primero debe haberse completado y generado la documentación de iniciación de esta persona.',
      });
      return;
    }
    // Condition 3: Explicit confirmation that initiation was actually received
    if (body.confirmReceivedInitiation !== true) {
      res.status(400).json({
        ok: false,
        error:
          'Debes confirmar expresamente que la persona recibió efectivamente el Grado Iniciático.',
      });
      return;
    }
    // Condition 4: Explicit confirmation that personal data & CI were reviewed + valid fields
    if (
      body.confirmDataReviewed !== true ||
      !forastero.primerNombre ||
      !forastero.apellidoPaterno ||
      !forastero.ciNumber ||
      !parseIsoDateStrict(forastero.birthDate)
    ) {
      res.status(400).json({
        ok: false,
        error:
          'Debes confirmar la revisión de datos personales e identificación (nombre completo, CI y fecha de nacimiento válidos).',
      });
      return;
    }
    // Condition 5: Explicit confirmation of target chapter
    if (body.confirmChapterConfirmed !== true) {
      res.status(400).json({
        ok: false,
        error: `Debes confirmar la incorporación exclusivamente al capítulo ${ctx.chapter.fullName}.`,
      });
      return;
    }

    const initiationDate =
      cleanTextField(body.initiationDate, 20) ||
      forastero.initiationProcess?.initiationDate ||
      '';
    if (!parseIsoDateStrict(initiationDate)) {
      res.status(400).json({
        ok: false,
        error: 'Indica una fecha de iniciación válida para registrar en la base de datos general.',
      });
      return;
    }

    // Optional official DeMolay ID (ONLY if officially assigned; never invented!)
    const assignedDemolayId = cleanTextField(body.assignedDemolayId, 32).replace(/\s+/g, '');

    // Prevent idempotent re-incorporation of same forastero
    if (forastero.initiationProcess?.incorporatedMemberUid) {
      res.json({
        ok: true,
        alreadyIncorporated: true,
        memberUid: forastero.initiationProcess.incorporatedMemberUid,
        forastero: toForasteroPublicView(forastero),
        savedForasteros: listChapterForasteros(ctx.chapterId),
        history: listChapterInitiationHistory(ctx.chapterId),
      });
      return;
    }

    const fullName = formatForasteroFullName(forastero);

    // Duplicate check against ALL existing general chapter members (§6.3)
    const existingChapterMembers = buildLiveChapterDatabaseRows(ctx.chapterId);
    const dupCheck = detectChapterMemberDuplicate(
      {
        fullName,
        birthDate: forastero.birthDate,
        ciNumber: formatForasteroCI(forastero.ciNumber, forastero.ciComplement),
        assignedDemolayId: assignedDemolayId || undefined,
      },
      existingChapterMembers.map((m) => ({
        uid: m.uid,
        demolayCard: m.demolayCard,
        fullName: m.fullName,
        birthDate: m.birthDate,
        ciNumber: m.ciNumber,
      }))
    );

    if (dupCheck.hasConflict) {
      // Do NOT duplicate or overwrite — flag for manual review (§6.3)
      patchForasteroInitiationTrace(ctx.chapterId, forasteroId, forastero.status, {
        duplicateReviewFlag: true,
        duplicateReviewNote: dupCheck.reason,
        verifiedAt: nowIso,
        verifiedByUid: ctx.uid,
        verifiedByName: ctx.displayName,
      });
      updateInitiationHistoryCandidateStatus(ctx.chapterId, forasteroId, 'revision_duplicado');
      res.status(409).json({
        ok: false,
        duplicateConflict: true,
        matchType: dupCheck.matchType,
        matchedMemberUid: dupCheck.matchedMemberUid,
        matchedMemberName: dupCheck.matchedMemberName,
        error: dupCheck.reason,
        savedForasteros: listChapterForasteros(ctx.chapterId),
        history: listChapterInitiationHistory(ctx.chapterId),
      });
      return;
    }

    // Incorporate verified new member into the chapter's general database (reusing chapter-db-overrides.json)
    const words = fullName.split(/\s+/).filter(Boolean);
    const initials =
      words.length >= 2
        ? `${words[0][0] || ''}${words[words.length - 1][0] || ''}`.toUpperCase()
        : (words[0]?.slice(0, 2) || 'DM').toUpperCase();
    const age = calculateExactAge(forastero.birthDate);
    const newMemberUid = `inc-${ctx.chapter.number}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const newMember: PersistedIncorporatedMember = {
      uid: newMemberUid,
      chapterId: ctx.chapterId,
      sourceForasteroId: forastero.id,
      demolayCard: assignedDemolayId, // Empty if not yet officially assigned — NEVER invented
      primerNombre: forastero.primerNombre,
      segundoNombre: forastero.segundoNombre,
      apellidoPaterno: forastero.apellidoPaterno,
      apellidoMaterno: forastero.apellidoMaterno,
      fullName,
      initials,
      birthDate: forastero.birthDate,
      initiationDate,
      ciNumber: forastero.ciNumber,
      ciComplement: forastero.ciComplement || 'CB',
      address: forastero.address,
      phone: forastero.mobile || forastero.phone || '',
      publicEmail: forastero.email || '',
      degree: 'Iniciático',
      directoryKind: 'hermano',
      majorityStatus: age !== null && age >= 21 ? 'mayoria_de_edad' : 'menor_activo',
      activityState: 'activo',
      status: 'activo',
      titleLabel: `Hermano Iniciático · ${ctx.chapter.shortName}`,
      incorporatedAt: nowIso,
      incorporatedByUid: ctx.uid,
      incorporatedByName: ctx.displayName,
      updatedAt: nowIso,
    };

    persistIncorporatedMember(newMember);

    // Keep original forastero record intact with full traceability link (§6.3)
    const updatedForastero = patchForasteroInitiationTrace(
      ctx.chapterId,
      forasteroId,
      'iniciado_verificado',
      {
        initiationDate,
        verifiedInitiated: true,
        verifiedAt: nowIso,
        verifiedByUid: ctx.uid,
        verifiedByName: ctx.displayName,
        verificationNotes: notes || 'Iniciación verificada e incorporada a la Base de Datos general.',
        assignedDemolayId: assignedDemolayId || undefined,
        incorporatedMemberUid: newMemberUid,
        incorporatedAt: nowIso,
        duplicateReviewFlag: false,
        duplicateReviewNote: undefined,
      }
    );
    updateInitiationHistoryCandidateStatus(
      ctx.chapterId,
      forasteroId,
      'iniciado_verificado',
      newMemberUid
    );

    const incorporatedRow = buildLiveChapterDatabaseRows(ctx.chapterId).find(
      (m) => m.uid === newMemberUid
    );
    res.json({
      ok: true,
      decision: 'iniciado',
      memberUid: newMemberUid,
      incorporatedMember: incorporatedRow,
      member: incorporatedRow,
      forastero: updatedForastero ? toForasteroPublicView(updatedForastero) : null,
      savedForasteros: listChapterForasteros(ctx.chapterId),
      history: listChapterInitiationHistory(ctx.chapterId),
    });
  });

  app.post('/api/chapter-database/summary', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;
    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: solo puedes consultar la Base de Datos de tu propio capítulo.',
      });
      return;
    }

    const chapterMembers = buildLiveChapterDatabaseRows(ctx.chapterId);
    const chapterOfficerships =
      ctx.chapterId === PRIMAX_CHAPTER_ID ? primaxCatalog.officerships : [];
    const chapterGestiones = ctx.chapterId === PRIMAX_CHAPTER_ID ? primaxCatalog.gestiones : [];
    const chapterForasteros = listChapterForasteros(ctx.chapterId);

    res.json({
      ok: true,
      chapter: ctx.chapter,
      stats: {
        totalMembers: chapterMembers.length,
        activeMembers: chapterMembers.filter((m) => m.activityState === 'activo').length,
        advisorsCount: chapterMembers.filter((m) => m.directoryKind === 'consejo').length,
        historicalCount: chapterMembers.filter((m) => m.activityState !== 'activo').length,
        officershipsCount: chapterOfficerships.filter(
          (o) => o.gestionId === '2026-II' || o.status === 'vigente'
        ).length,
        forasterosCount: chapterForasteros.length,
      },
      members: chapterMembers,
      officerships: chapterOfficerships,
      gestiones: chapterGestiones,
      forasteros: chapterForasteros,
    });
  });

  app.patch('/api/chapter-database/member/:uid', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;
    const targetUid = cleanTextField(req.params.uid, 80);
    const targetRecord = Array.from(cardCredentials.values()).find(
      (c) => c.profile.uid === targetUid && c.profile.activeChapterId === ctx.chapterId
    );
    const targetIncorporated = !targetRecord
      ? readIncorporatedMembers(ctx.chapterId).find((m) => m.uid === targetUid)
      : undefined;
    if (!targetRecord && !targetIncorporated) {
      res.status(404).json({
        ok: false,
        error: 'Miembro no encontrado dentro de la base de datos oficial de tu capítulo.',
      });
      return;
    }

    const fieldPatch: Partial<PersistedMemberFieldOverride> = {};
    if (typeof body.publicEmail === 'string') {
      fieldPatch.publicEmail = cleanTextField(body.publicEmail, 120);
      if (targetRecord) targetRecord.profile.publicEmail = fieldPatch.publicEmail;
    }
    if (typeof body.phone === 'string') {
      fieldPatch.phone = cleanTextField(body.phone, 40);
    }
    if (typeof body.address === 'string') {
      fieldPatch.address = cleanTextField(body.address, 160);
    }
    if (typeof body.ciNumber === 'string') {
      fieldPatch.ciNumber = cleanTextField(body.ciNumber, 35);
    }
    if (Object.keys(fieldPatch).length > 0) {
      persistMemberFieldOverride(targetUid, fieldPatch);
    }

    const allowedMajority = new Set<MajorityClassification>([
      'mayoria_de_edad',
      'menor_activo',
      'por_revisar',
    ]);
    const allowedActivity = new Set<ActivityState>(['activo', 'historico', 'inactivo']);
    if (
      (typeof body.majorityStatus === 'string' &&
        allowedMajority.has(body.majorityStatus as MajorityClassification)) ||
      (typeof body.activityState === 'string' &&
        allowedActivity.has(body.activityState as ActivityState))
    ) {
      const baseMajority =
        targetRecord?.profile.majorityStatus ||
        targetIncorporated?.majorityStatus ||
        'mayoria_de_edad';
      const baseActivity =
        targetRecord?.profile.activityState ||
        targetIncorporated?.activityState ||
        'historico';
      const nextMajority =
        typeof body.majorityStatus === 'string' &&
        allowedMajority.has(body.majorityStatus as MajorityClassification)
          ? (body.majorityStatus as MajorityClassification)
          : baseMajority;
      const nextActivity =
        typeof body.activityState === 'string' &&
        allowedActivity.has(body.activityState as ActivityState)
          ? (body.activityState as ActivityState)
          : baseActivity;
      const nextStatus: 'activo' | 'licencia' | 'mayoria' =
        nextActivity === 'activo' ? 'activo' : 'mayoria';
      if (targetRecord) {
        targetRecord.profile.majorityStatus = nextMajority;
        targetRecord.profile.activityState = nextActivity;
        targetRecord.profile.status = nextStatus;
      }
      persistClassificationOverride(targetUid, {
        majorityStatus: nextMajority,
        activityState: nextActivity,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      });
    }

    const updatedRow = buildLiveChapterDatabaseRows(ctx.chapterId).find((m) => m.uid === targetUid);
    res.json({ ok: true, member: updatedRow });
  });

  app.post('/api/chapter-database/export-xlsx', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const authResult = await resolveElevationAuthContext(req, body);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const { ctx } = authResult;
    const requestedChapterId = cleanTextField(body.chapterId, 60);
    if (requestedChapterId && requestedChapterId !== ctx.chapterId) {
      res.status(403).json({
        ok: false,
        error: 'Acceso denegado: no puedes descargar la Base de Datos de otro capítulo.',
      });
      return;
    }

    try {
      const members = buildLiveChapterDatabaseRows(ctx.chapterId);
      const officerships =
        ctx.chapterId === PRIMAX_CHAPTER_ID ? primaxCatalog.officerships : [];
      const gestiones = ctx.chapterId === PRIMAX_CHAPTER_ID ? primaxCatalog.gestiones : [];
      const excel = await generateOfficialChapterExcelWorkbook({
        chapterId: ctx.chapterId,
        members,
        officerships,
        gestiones,
      });

      res.json({
        ok: true,
        fileName: excel.fileName,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: excel.buffer.length,
        base64: excel.buffer.toString('base64'),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo generar el archivo Excel de la Base de Datos.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal DeMolay Cochabamba escuchando en http://0.0.0.0:${PORT}`);
  });
}

startServer();
