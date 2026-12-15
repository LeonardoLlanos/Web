export type RoleId =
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

export type PortalSection =
  | 'inicio'
  | 'agenda'
  | 'cuotas'
  | 'asistencia'
  | 'ceremonias'
  | 'papeles_elevacion'
  | 'papeles_balotaje'
  | 'papeles_iniciacion'
  | 'base_datos'
  | 'directorio'
  | 'solicitudes'
  | 'grados';

export const PRIMAX_CHAPTER_ID = 'cap-primax-75003';
export const PRIMAX_CHAPTER_SHORT_NAME = 'Primax «Cochabamba 319»';
export const PRIMAX_CHAPTER_FULL_NAME = 'Capítulo DeMolay Primax «Cochabamba 319» N.º 75003';

export interface OfficialChapterMetadata {
  id: string;
  shortName: string;
  fullName: string;
  number: string;
  a6Label: string;
  city: string;
  state: string;
  defaultPccName: string;
}

export const OFFICIAL_CHAPTER_METADATA: Record<string, OfficialChapterMetadata> = {
  'cap-primax-75003': {
    id: 'cap-primax-75003',
    shortName: 'Primax «Cochabamba 319»',
    fullName: 'Capítulo DeMolay Primax «Cochabamba 319» N.º 75003',
    number: '75003',
    a6Label: '"Primax Cochabamba 319" N° 75003',
    city: 'Cochabamba',
    state: 'Bolivia',
    defaultPccName: 'Rodolfo Raul Teran Aiza',
  },
  'cap-mariscal-75022': {
    id: 'cap-mariscal-75022',
    shortName: 'Mariscal de Ayacucho',
    fullName: 'Capítulo DeMolay Mariscal de Ayacucho N.º 75022',
    number: '75022',
    a6Label: '"Mariscal de Ayacucho" N° 75022',
    city: 'Cochabamba',
    state: 'Bolivia',
    defaultPccName: 'Tío Alberto Guzmán',
  },
  'cap-fenix-75027': {
    id: 'cap-fenix-75027',
    shortName: 'Fénix',
    fullName: 'Capítulo DeMolay Fénix N.º 75027',
    number: '75027',
    a6Label: '"Fénix" N° 75027',
    city: 'Cochabamba',
    state: 'Bolivia',
    defaultPccName: 'Tío Eduardo Rocha',
  },
  'cap-sol-tunari-75029': {
    id: 'cap-sol-tunari-75029',
    shortName: 'Sol del Tunari',
    fullName: 'Capítulo DeMolay Sol del Tunari N.º 75029',
    number: '75029',
    a6Label: '"Sol del Tunari" N° 75029',
    city: 'Cochabamba',
    state: 'Bolivia',
    defaultPccName: 'Tío Fernando Quiroga',
  },
};

export const ELEVATION_PAPERS_ALLOWED_ROLES: RoleId[] = [
  'maestre_consejero',
  'escriba',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
];

export const CHAPTER_ADMIN_MODULE_ROLES: RoleId[] = ELEVATION_PAPERS_ALLOWED_ROLES;

export function canAccessElevationPapers(
  user?: { activeChapterId?: string; role?: RoleId } | null
): boolean {
  if (!user || !user.role || !user.activeChapterId) return false;
  if (!(user.activeChapterId in OFFICIAL_CHAPTER_METADATA)) return false;
  return ELEVATION_PAPERS_ALLOWED_ROLES.includes(user.role);
}

export function canAccessBalotajePapers(
  user?: { activeChapterId?: string; role?: RoleId } | null
): boolean {
  return canAccessElevationPapers(user);
}

export function canAccessInitiationPapers(
  user?: { activeChapterId?: string; role?: RoleId } | null
): boolean {
  return canAccessElevationPapers(user);
}

export function canAccessChapterDatabase(
  user?: { activeChapterId?: string; role?: RoleId } | null
): boolean {
  return canAccessElevationPapers(user);
}

/**
 * Perfiles visibles en los selectores de usuario / demostración.
 * - Se retiró «Administración Departamental» (admin_departamental).
 * - Se retiró «Tesorero» (tesorero) del selector de perfiles, conservando sus permisos
 *   en ROLE_DEFINITIONS y en el backend/Firestore para cuando sea asignado internamente.
 */
export const SELECTABLE_PROFILE_ROLE_IDS: RoleId[] = [
  'miembro',
  'maestre_consejero',
  'escriba',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
  'maestre_consejero_departamental',
  'escriba_departamental',
  'admin_tecnico',
];

export const PRIMAX_FEE_MANAGER_ROLES: RoleId[] = [
  'maestre_consejero',
  'escriba',
  'tesorero',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
  'admin_tecnico',
];

export function canAccessMyFees(user?: { activeChapterId?: string } | null): boolean {
  return user?.activeChapterId === PRIMAX_CHAPTER_ID;
}

export function canManageChapterFees(
  user?: { activeChapterId?: string; role?: RoleId } | null
): boolean {
  if (!user || user.activeChapterId !== PRIMAX_CHAPTER_ID) return false;
  return Boolean(user.role && PRIMAX_FEE_MANAGER_ROLES.includes(user.role));
}

export function canCreateDepartmentalEvents(roleDef?: RoleDefinition | null): boolean {
  return roleDef?.scope === 'departamental';
}

export function isChapterExecutiveOfficer(role?: RoleId | null): boolean {
  return role === 'maestre_consejero' || role === 'escriba';
}

export interface RoleDefinition {
  id: RoleId;
  code: string;
  name: string;
  category: 'DEPARTAMENTAL' | 'OFICIALIDAD' | 'CONSEJO CONSULTIVO' | 'MEMBRESÍA';
  scope: 'departamental' | 'capitular' | 'personal';
  summary: string;
  permissions: string[];
  isLicenseRecipient?: boolean;
  capabilities: {
    canViewAllChapters: boolean;
    canManageChapters: boolean;
    canApproveRequests: boolean;
    canManageFees: boolean;
    canManageAttendance: boolean;
    canManageDegrees: boolean;
    canViewMinorPII: boolean;
    canExportBackup: boolean;
  };
}

export const ROLE_DEFINITIONS: Record<RoleId, RoleDefinition> = {
  miembro: {
    id: 'miembro',
    code: 'MB',
    name: 'Miembro',
    category: 'MEMBRESÍA',
    scope: 'personal',
    summary:
      'Consulta su información capitular, cuotas, asistencia, grados, ceremonias habilitadas y presenta solicitudes de licencia.',
    permissions: [
      'Ver sus cuotas, vencimientos y comprobantes personales',
      'Consultar su porcentaje e historial de asistencia',
      'Ver sus grados recibidos y progreso institucional',
      'Confirmar participación y ver indicaciones según su grado',
      'Generar solicitudes de licencia firmadas digitalmente',
    ],
    capabilities: {
      canViewAllChapters: false,
      canManageChapters: false,
      canApproveRequests: false,
      canManageFees: false,
      canManageAttendance: false,
      canManageDegrees: false,
      canViewMinorPII: false,
      canExportBackup: false,
    },
  },
  maestre_consejero: {
    id: 'maestre_consejero',
    code: 'MC',
    name: 'Maestre Consejero',
    category: 'OFICIALIDAD',
    scope: 'capitular',
    summary:
      'Dirige la gestión de su capítulo, convoca actividades capitulares, administra cuotas en Primax «Cochabamba 319» y revisa solicitudes.',
    permissions: [
      'Dirigir la gestión capitular vigente y programar actividades de su propio capítulo',
      'Validar ceremonias, actividades administrativas y asignaciones de oficiales',
      'Generar cuotas individuales y automáticas en Primax «Cochabamba 319»',
      'Consultar su grado y progreso, además de estadísticas capitulares',
    ],
    capabilities: {
      canViewAllChapters: false,
      canManageChapters: false,
      canApproveRequests: true,
      canManageFees: false,
      canManageAttendance: true,
      canManageDegrees: false,
      canViewMinorPII: false,
      canExportBackup: false,
    },
  },
  escriba: {
    id: 'escriba',
    code: 'ES',
    name: 'Escriba',
    category: 'OFICIALIDAD',
    scope: 'capitular',
    summary:
      'Administra el padrón capitular de miembros, asistencias, actas, grados, actividades de su capítulo y cuotas en Primax «Cochabamba 319».',
    permissions: [
      'Administrar el padrón capitular y programar actividades de su propio capítulo',
      'Registrar asistencias, justificaciones y actas capitulares',
      'Registrar avances de grado y consultar su propio progreso',
      'Generar cuotas individuales y automáticas en Primax «Cochabamba 319»',
      'Exportar copias de seguridad capitulares y consultar fichas protegidas',
    ],
    capabilities: {
      canViewAllChapters: false,
      canManageChapters: false,
      canApproveRequests: true,
      canManageFees: false,
      canManageAttendance: true,
      canManageDegrees: true,
      canViewMinorPII: true,
      canExportBackup: true,
    },
  },
  tesorero: {
    id: 'tesorero',
    code: 'TS',
    name: 'Tesorero',
    category: 'OFICIALIDAD',
    scope: 'capitular',
    summary:
      'Gestiona cuotas ordinarias, aportes extraordinarios, verificación de comprobantes y recibos capitulares.',
    permissions: [
      'Generar cuotas mensuales y aportes dentro de su capítulo',
      'Verificar pagos reportados y emitir números de recibo',
      'Exportar reportes financieros de tesorería capitular',
    ],
    capabilities: {
      canViewAllChapters: false,
      canManageChapters: false,
      canApproveRequests: true,
      canManageFees: true,
      canManageAttendance: false,
      canManageDegrees: false,
      canViewMinorPII: false,
      canExportBackup: true,
    },
  },
  consejo_consultivo: {
    id: 'consejo_consultivo',
    code: 'CC',
    name: 'Consejo Consultivo',
    category: 'CONSEJO CONSULTIVO',
    scope: 'capitular',
    summary:
      'Supervisa la vida capitular, protege a menores de edad, aprueba actas, grados, cuotas y cierres de gestión.',
    permissions: [
      'Aprobar operaciones sensibles, actas y cierres de gestión',
      'Supervisar información protegida de menores y tutores del capítulo',
      'Aprobar registros de grado y solicitudes capitulares',
      'Generar y auditar cuotas en Primax «Cochabamba 319»',
    ],
    capabilities: {
      canViewAllChapters: false,
      canManageChapters: false,
      canApproveRequests: true,
      canManageFees: true,
      canManageAttendance: true,
      canManageDegrees: true,
      canViewMinorPII: true,
      canExportBackup: true,
    },
  },
  presidente_consejo_consultivo: {
    id: 'presidente_consejo_consultivo',
    code: 'PCC',
    name: 'Presidente del Consejo Consultivo',
    category: 'CONSEJO CONSULTIVO',
    scope: 'capitular',
    summary:
      'Preside el Consejo Consultivo del capítulo, recibe las solicitudes de licencia de sus miembros y supervisa la gestión capitular.',
    permissions: [
      'Destinatario formal de las solicitudes de licencia emitidas en su capítulo',
      'Mismas vistas y atribuciones de supervisión que el Consejo Consultivo',
      'Supervisar información protegida de menores, grados y cierres de gestión',
      'Generar y auditar cuotas en Primax «Cochabamba 319»',
    ],
    isLicenseRecipient: true,
    capabilities: {
      canViewAllChapters: false,
      canManageChapters: false,
      canApproveRequests: true,
      canManageFees: true,
      canManageAttendance: true,
      canManageDegrees: true,
      canViewMinorPII: true,
      canExportBackup: true,
    },
  },
  maestre_consejero_departamental: {
    id: 'maestre_consejero_departamental',
    code: 'MCD',
    name: 'Maestre Consejero Departamental',
    category: 'DEPARTAMENTAL',
    scope: 'departamental',
    summary:
      'Coordina las actividades departamentales, supervisa la información autorizada de los capítulos y orienta la gestión juvenil.',
    permissions: [
      'Supervisar indicadores, agendas y actividades de los capítulos del departamento',
      'Convocar y coordinar eventos e iniciativas departamentales',
      'Revisar solicitudes y consultar su propio grado y progreso',
    ],
    capabilities: {
      canViewAllChapters: true,
      canManageChapters: false,
      canApproveRequests: true,
      canManageFees: false,
      canManageAttendance: true,
      canManageDegrees: false,
      canViewMinorPII: false,
      canExportBackup: true,
    },
  },
  escriba_departamental: {
    id: 'escriba_departamental',
    code: 'ESD',
    name: 'Escriba Departamental',
    category: 'DEPARTAMENTAL',
    scope: 'departamental',
    summary:
      'Administra registros, documentación oficial, trámites, grados y seguimiento administrativo a nivel departamental.',
    permissions: [
      'Gestionar registros, documentación oficial y trámites departamentales',
      'Administrar calendarios, asistencias y registros de grados autorizados',
      'Consultar fichas protegidas bajo protocolo de privacidad y generar respaldos',
    ],
    capabilities: {
      canViewAllChapters: true,
      canManageChapters: true,
      canApproveRequests: true,
      canManageFees: false,
      canManageAttendance: true,
      canManageDegrees: true,
      canViewMinorPII: true,
      canExportBackup: true,
    },
  },
  admin_departamental: {
    id: 'admin_departamental',
    code: 'GD',
    name: 'Administración Departamental',
    category: 'DEPARTAMENTAL',
    scope: 'departamental',
    summary:
      'Perfil heredado no visible en selectores de usuario.',
    permissions: [
      'Supervisión departamental heredada',
    ],
    capabilities: {
      canViewAllChapters: true,
      canManageChapters: true,
      canApproveRequests: true,
      canManageFees: false,
      canManageAttendance: false,
      canManageDegrees: true,
      canViewMinorPII: true,
      canExportBackup: true,
    },
  },
  admin_tecnico: {
    id: 'admin_tecnico',
    code: 'AT',
    name: 'Administrador Técnico',
    category: 'DEPARTAMENTAL',
    scope: 'departamental',
    summary:
      'Control técnico integral de seguridad, roles, integridad de datos, auditoría y copias de seguridad.',
    permissions: [
      'Acceso completo de supervisión técnica y configuración RBAC',
      'Auditoría de registros inmutables y control de sesiones',
      'Ejecución de copias de seguridad completas y verificación de integridad',
      'Soporte técnico a los cuatro capítulos del departamento',
    ],
    capabilities: {
      canViewAllChapters: true,
      canManageChapters: true,
      canApproveRequests: true,
      canManageFees: true,
      canManageAttendance: true,
      canManageDegrees: true,
      canViewMinorPII: true,
      canExportBackup: true,
    },
  },
};

export const ACTIVITY_CATEGORY_LABELS: Record<AgendaEvent['category'], string> = {
  administrativa: 'Administrativa',
  recaudacion_fondos: 'Recaudación de fondos',
  ceremonia: 'Ceremonia',
  filantropia: 'Filantropía',
  instruccion: 'Instrucción',
  reunion: 'Administrativa',
  intercapitular: 'Intercapitular',
};

export interface Chapter {
  id: string;
  name: string;
  number: string;
  city: string;
  temple: string;
  status: 'activo' | 'en_formacion' | 'historico';
  minAttendancePct: number;
  monthlyFeeBs: number;
  presidentName?: string;
  presidentWhatsApp?: string;
}

export interface Gestion {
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
}

export type MajorityClassification = 'mayoria_de_edad' | 'menor_activo' | 'por_revisar';
export type ActivityState = 'activo' | 'historico' | 'inactivo';

export interface MemberUser {
  uid: string;
  displayName: string;
  initials: string;
  role: RoleId;
  titleLabel?: string;
  demolayCard?: string;
  mustChangePassword?: boolean;
  activeChapterId: string;
  degree: 'Iniciático' | 'Grado DeMolay' | 'Consejero Adulto';
  directoryKind: 'hermano' | 'consejo' | 'departamental';
  isMinor: boolean;
  status: 'activo' | 'licencia' | 'mayoria';
  /** Clasificación administrativa de mayoría de edad, independiente del estado de actividad y sin alterar fechas de nacimiento */
  majorityStatus?: MajorityClassification;
  /** Estado de actividad del miembro, independiente de la clasificación de mayoría de edad */
  activityState?: ActivityState;
  initiationDate?: string;
  elevationDate?: string;
  publicEmail?: string;
  /** Separación interna para registros visibles en directorio pero aún no confirmados para procesos sensibles */
  isUnverifiedRecord?: boolean;
  privateContact?: {
    email: string;
    phone?: string;
    ciNumber?: string;
    birthDate?: string;
    address?: string;
    guardianName?: string;
    guardianPhone?: string;
  };
}

export interface PendingValidationRecord {
  reason: string;
  fullName: string;
  demolayCard?: string;
  position?: string;
  note: string;
}

/**
 * Estructura preparada para importar la base de datos oficial de
 * Primax «Cochabamba 319» (Gestión II-2026) y mapear su hoja «Oficialidad»
 * sin inventar nombres ni cargos definitivos por adelantado.
 */
export interface PrimaxOfficershipImportRow {
  demolayCard: string;
  fullName: string;
  maternalSurname: string;
  birthDay: number;
  gestion: 'II-2026' | string;
  oficialidadCargo:
    | 'Maestre Consejero'
    | 'Escriba'
    | 'Tesorero'
    | 'Presidente del Consejo Consultivo'
    | 'Consejo Consultivo'
    | 'Miembro'
    | string;
  degree: MemberUser['degree'];
  isMinor?: boolean;
  whatsappPhone?: string;
}

export function mapPrimaxCargoToRoleId(cargo: string): RoleId {
  const normalized = cargo.trim().toLowerCase();
  if (normalized.includes('maestre consejero')) return 'maestre_consejero';
  if (normalized.includes('escriba')) return 'escriba';
  if (normalized.includes('tesorero')) return 'tesorero';
  if (normalized.includes('presidente') && normalized.includes('consejo')) {
    return 'presidente_consejo_consultivo';
  }
  if (normalized.includes('consejo')) return 'consejo_consultivo';
  return 'miembro';
}

export interface Officership {
  id: string;
  chapterId: string;
  gestionId: string;
  bodyType: 'oficialidad' | 'consejo_consultivo' | 'departamental';
  position: string;
  holderName: string;
  holderUid?: string;
  demolayCard?: string;
  accountPending?: boolean;
  status: 'vigente' | 'historica';
}

export interface AgendaEvent {
  id: string;
  chapterId: string;
  gestionId: string;
  scope: 'capitular' | 'departamental';
  category:
    | 'reunion'
    | 'administrativa'
    | 'instruccion'
    | 'ceremonia'
    | 'filantropia'
    | 'recaudacion_fondos'
    | 'intercapitular';
  title: string;
  date: string;
  time: string;
  location: string;
  locationLat?: number;
  locationLng?: number;
  locationPlaceId?: string;
  minDegree: 'Todos' | 'Iniciático' | 'Grado DeMolay';
  indications?: string;
  authorizedMaterials?: string;
  imageUrl?: string;
  imageName?: string;
  status: 'proxima' | 'programada' | 'realizada' | 'cancelada';
  myConfirmation?: 'confirmada' | 'excusa' | 'pendiente';
  assignedFunction?: string;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  memberName?: string;
  chapterId: string;
  gestionId: string;
  eventTitle: string;
  activityType: 'reunion' | 'instruccion' | 'actividad' | 'ceremonia';
  date: string;
  location?: string;
  status: 'presente' | 'ausente' | 'justificada' | 'confirmada';
  justificationNote?: string;
}

export interface FeeRecord {
  id: string;
  memberId: string;
  memberName?: string;
  chapterId: string;
  gestionId: string;
  concept: string;
  kind: 'cuota' | 'aporte';
  amountBs: number;
  dueDate: string;
  paidDate?: string;
  receiptNumber?: string;
  status: 'pendiente' | 'en_verificacion' | 'pagada';
}

export interface DegreeProgress {
  id: string;
  memberId: string;
  chapterId: string;
  gestionId: string;
  degreeOrder: number;
  degreeName: string;
  receivedDate?: string;
  status: 'completado' | 'vigente' | 'en_progreso';
  requirementsSummary?: string;
}

export interface RequestHistoryEntry {
  date: string;
  actor: string;
  action: string;
}

export interface InstitutionalRequest {
  id: string;
  trackingNumber: string;
  memberId: string;
  memberName: string;
  chapterId: string;
  gestionId: string;
  type: string;
  detail: string;
  assignedRole: string;
  status: 'en_revision' | 'aprobada' | 'rechazada' | 'entregada';
  observations?: string;
  attachmentName?: string;
  attachmentHash?: string;
  activityDate?: string;
  presidentName?: string;
  signedAt?: string;
  submittedDate: string;
  history?: RequestHistoryEntry[];
}

export interface CommunicationMinute {
  id: string;
  chapterId: string;
  gestionId: string;
  kind: 'comunicado' | 'acta' | 'reconocimiento';
  scope: 'capitular' | 'departamental';
  title: string;
  summary: string;
  authorName: string;
  publishedDate: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  chapterId: string;
  action: string;
  targetCollection: string;
  targetId?: string;
  summary: string;
  createdAt: string;
}

export interface ElevationCandidateInput {
  id: string;
  memberUid?: string;
  demolayCard?: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  mailingAddress: string;
  location: string;
  email: string;
  parentFullName: string;
  parentIsSeniorDeMolay: boolean;
  parentMailingAddress: string;
  parentLocation: string;
  parentEmail: string;
  parentPhone: string;
  birthDate: string;
  initiationDate: string;
  initiationDateFromDb: boolean;
  elevationDate: string;
  examScore: string;
}

export interface ElevationModuleInfo {
  date?: string;
  day: string;
  month: string;
  year: string;
  time: string;
  instructorName: string;
  attendeeIds: string[];
  absentSisterChapter?: string;
}

export interface ElevationExamInfo {
  date?: string;
  day: string;
  month: string;
  year: string;
  time: string;
  examinerName: string;
}

export interface ElevationDepositInfo {
  date: string;
  time: string;
  city: string;
  receiptNumber: string;
  amount: string;
  chapterId: string;
  responsibleName: string;
  receiptImageBase64?: string;
  receiptImageName?: string;
  receiptImageMime?: string;
}

export interface ElevationGenerationPayload {
  gestionTerm: 'I' | 'II';
  gestionYear: string;
  pccNameOverride?: string;
  candidates: ElevationCandidateInput[];
  deposit: ElevationDepositInfo;
  modules: {
    normativa: ElevationModuleInfo;
    historia: ElevationModuleInfo;
    ritual: ElevationModuleInfo;
  };
  exam: ElevationExamInfo;
  signatureImageBase64?: string;
  signatureImageMime?: string;
  isDemo?: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}

export interface GeneratedElevationFile {
  key: string;
  docType: 'a10' | 'a6' | 'informe';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

export interface ElevationGenerationResponse {
  ok: boolean;
  generatedAt?: string;
  chapterId?: string;
  chapterName?: string;
  chapterNumber?: string;
  totalCandidates?: number;
  a10Count?: number;
  files?: GeneratedElevationFile[];
  zipBundle?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    base64: string;
  };
  error?: string;
}

// ---------------------------------------------------------------------------
// Módulo «Papeles para el Balotaje» & Base de Datos Independiente de Forasteros
// ---------------------------------------------------------------------------
export interface ForasteroSponsorInfo {
  type: 'demolay' | 'mason';
  memberUid?: string;
  fullName: string;
  phone: string;
  email: string;
  chapterOrLodge: string;
  memberIdNumber: string;
}

export interface ForasteroFatherRef {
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

export interface ForasteroMotherRef {
  fullName: string;
  address: string;
  email: string;
  phone: string;
}

export interface ForasteroPersonalRef {
  id: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  phone: string;
  relationType: 'Conocido' | 'Amigo' | 'Otra relación';
  otherRelationText: string;
}

export interface ForasteroMasonicRef {
  id: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  phone: string;
  lodgeName: string;
}

export interface ForasteroInput {
  id?: string;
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
  photo3x3Base64?: string;
  photo3x3FileName?: string;
  sponsor: ForasteroSponsorInfo;
  father: ForasteroFatherRef;
  mother: ForasteroMotherRef;
  personalRefs: ForasteroPersonalRef[];
  masonicRefs: ForasteroMasonicRef[];
  ciAnversoBase64?: string;
  ciAnversoFileName?: string;
  ciReversoBase64?: string;
  ciReversoFileName?: string;
}

export type ForasteroLifecycleStatus =
  | 'en_balotaje'
  | 'pendiente_iniciacion'
  | 'documentacion_iniciacion'
  | 'iniciado_verificado'
  | 'no_iniciado';

export interface ForasteroInitiationTrace {
  processId?: string;
  initiationDate?: string;
  docsGeneratedAt?: string;
  verifiedInitiated?: boolean;
  verifiedAt?: string;
  verifiedByUid?: string;
  verifiedByName?: string;
  verificationNotes?: string;
  incorporatedMemberUid?: string;
  assignedDemolayId?: string;
  duplicateReviewFlag?: boolean;
  duplicateReviewNote?: string;
}

export interface StoredForasteroRecord extends Omit<
  ForasteroInput,
  'photo3x3Base64' | 'ciAnversoBase64' | 'ciReversoBase64'
> {
  id: string;
  chapterId: string;
  requestDate: string;
  balotajeDate?: string;
  status: ForasteroLifecycleStatus;
  fullName: string;
  ciFormatted: string;
  calculatedAge: number | null;
  hasPhoto3x3: boolean;
  hasCiAnverso: boolean;
  hasCiReverso: boolean;
  initiationProcess?: ForasteroInitiationTrace;
  createdAt: string;
  updatedAt: string;
}

export interface BalotajeGenerationPayload {
  balotajeDate: string;
  forasteros: ForasteroInput[];
  isDemo?: boolean;
  demoRole?: RoleId;
  demoChapterId?: string;
  demoDisplayName?: string;
}

export interface GeneratedBalotajeFile {
  key: string;
  docType: 'a7_zip' | 'a8_docx' | 'ci_pdf';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

export interface BalotajeGenerationResponse {
  ok: boolean;
  generatedAt?: string;
  chapterId?: string;
  chapterName?: string;
  chapterNumber?: string;
  totalForasteros?: number;
  savedForasteros?: StoredForasteroRecord[];
  files?: GeneratedBalotajeFile[];
  error?: string;
}

export interface ChapterDatabaseMemberRow {
  uid: string;
  demolayCard: string;
  fullName: string;
  paterno: string;
  materno: string;
  nombre1: string;
  nombre2: string;
  nombre3: string;
  birthDate: string;
  age: number | null;
  initiationDate: string;
  elevationDate: string;
  degree: string;
  directoryKind: 'hermano' | 'consejo' | 'departamental';
  majorityStatus: MajorityClassification;
  activityState: ActivityState;
  titleLabel: string;
  publicEmail: string;
  phone?: string;
  ciNumber?: string;
  address?: string;
  isUnverifiedRecord?: boolean;
}

export interface ChapterDatabaseSummaryResponse {
  ok: boolean;
  chapter?: OfficialChapterMetadata;
  stats?: {
    totalMembers: number;
    activeMembers: number;
    advisorsCount: number;
    historicalCount: number;
    officershipsCount: number;
    forasterosCount: number;
  };
  members?: ChapterDatabaseMemberRow[];
  officerships?: Officership[];
  gestiones?: Gestion[];
  forasteros?: StoredForasteroRecord[];
  error?: string;
}

// ---------------------------------------------------------------------------
// Módulo «Papeles para la Iniciación» (A-10 + A-13 + A-6 + Verificación Post-Iniciación)
// ---------------------------------------------------------------------------
export interface InitiationCandidateInput {
  id: string;
  forasteroId?: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  ciNumber: string;
  ciComplement?: string;
  birthDate: string; // YYYY-MM-DD
  initiationDate?: string; // YYYY-MM-DD
  mailingAddress: string;
  location: string;
  email: string;
  parentFullName: string;
  parentIsSeniorDeMolay: boolean;
  parentMailingAddress: string;
  parentLocation: string;
  parentEmail: string;
  parentPhone: string;
  sponsorMemberUid?: string;
  sponsorFullName: string;
  sponsorDemolayId: string;
}

export interface InitiationDepositInfo {
  date: string;
  time: string;
  city: string;
  receiptNumber: string;
  amount: string;
  chapterId: string;
  responsibleName: string;
  receiptImageBase64?: string;
  receiptFileName?: string;
  receiptImageFile?: string;
}

export interface InitiationDraftRecord {
  chapterId: string;
  initiationDate: string;
  candidates: InitiationCandidateInput[];
  deposit: InitiationDepositInfo;
  updatedAt: string;
  updatedByUid: string;
  updatedByName: string;
}

export interface InitiationHistoryCandidateSummary {
  forasteroId: string;
  fullName: string;
  ciNumber: string;
  birthDate: string;
  initiationDate: string;
  verifiedStatus: 'pendiente' | 'iniciado_verificado' | 'no_iniciado' | 'revision_duplicado';
  incorporatedMemberUid?: string;
}

export interface InitiationHistoryRecord {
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
  candidates: InitiationHistoryCandidateSummary[];
}

export interface InitiationOfficialSponsor {
  uid: string;
  demolayCard?: string;
  displayName: string;
  email: string;
  phone: string;
  chapterName: string;
  directoryKind: 'hermano' | 'consejo' | 'departamental';
  degree?: string;
}

export interface InitiationContextResponse {
  ok: boolean;
  chapter?: OfficialChapterMetadata;
  signer?: {
    uid: string;
    displayName: string;
    role: RoleId;
    roleLabel: string;
    chapterId: string;
    chapterName: string;
  };
  defaultResponsibleName?: string;
  officialSponsors?: InitiationOfficialSponsor[];
  savedForasteros?: StoredForasteroRecord[];
  draft?: InitiationDraftRecord | null;
  receiptImageBase64?: string;
  history?: InitiationHistoryRecord[];
  error?: string;
}

export interface GeneratedInitiationFile {
  key: string;
  docType: 'a10' | 'a13' | 'a6';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

export interface InitiationGenerationResponse {
  ok: boolean;
  processId?: string;
  generatedAt?: string;
  chapterId?: string;
  chapterName?: string;
  chapterNumber?: string;
  totalCandidates?: number;
  a10Count?: number;
  savedForasteros?: StoredForasteroRecord[];
  history?: InitiationHistoryRecord[];
  files?: GeneratedInitiationFile[];
  zipBundle?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    base64: string;
  };
  error?: string;
}

export interface VerifyInitiationMemberResponse {
  ok: boolean;
  decision?: 'iniciado' | 'no_iniciado';
  alreadyIncorporated?: boolean;
  duplicateConflict?: boolean;
  matchType?: string;
  matchedMemberUid?: string;
  matchedMemberName?: string;
  memberUid?: string;
  incorporatedMember?: ChapterDatabaseMemberRow;
  forastero?: StoredForasteroRecord | null;
  savedForasteros?: StoredForasteroRecord[];
  history?: InitiationHistoryRecord[];
  error?: string;
}



