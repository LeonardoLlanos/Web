import ExcelJS from 'exceljs';
import { OFFICIAL_CHAPTERS, type OfficialChapterSpec } from './elevationDocuments';
import { calculateExactAge } from './forasterosStore';

export interface ChapterDbMemberEntry {
  uid: string;
  demolayCard: string;
  fullName: string;
  paterno: string;
  materno: string;
  nombre1: string;
  nombre2: string;
  nombre3: string;
  birthDate: string; // YYYY-MM-DD or ''
  age: number | null;
  initiationDate: string;
  elevationDate: string;
  degree: string;
  directoryKind: 'hermano' | 'consejo' | 'departamental';
  majorityStatus: 'mayoria_de_edad' | 'menor_activo' | 'por_revisar';
  activityState: 'activo' | 'historico' | 'inactivo';
  titleLabel: string;
  publicEmail: string;
  phone?: string;
  ciNumber?: string;
  address?: string;
  regular2026Type?: string | null;
}

export interface ChapterDbOfficershipEntry {
  id: string;
  chapterId: string;
  gestionId: string;
  bodyType: 'oficialidad' | 'consejo_consultivo' | 'departamental';
  position: string;
  holderName: string;
  holderUid?: string | null;
  demolayCard?: string | null;
  status: 'vigente' | 'historica';
}

export interface ChapterDbGestionEntry {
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

const SPANISH_MONTH_UPPER = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
];

export function splitMemberNameDetailed(fullName: string): {
  paterno: string;
  materno: string;
  nombre1: string;
  nombre2: string;
  nombre3: string;
} {
  const tokens = fullName.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (tokens.length === 0) {
    return { paterno: '', materno: '', nombre1: '', nombre2: '', nombre3: '' };
  }
  if (tokens.length === 1) {
    return { paterno: '', materno: '', nombre1: tokens[0], nombre2: '', nombre3: '' };
  }
  if (tokens.length === 2) {
    return { paterno: tokens[1], materno: '', nombre1: tokens[0], nombre2: '', nombre3: '' };
  }
  const particles = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'santa']);
  const groups: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let chunk = tokens[i];
    while (i + 1 < tokens.length && particles.has(tokens[i].toLowerCase())) {
      i += 1;
      chunk += ' ' + tokens[i];
    }
    groups.push(chunk);
    i += 1;
  }
  if (groups.length === 2) {
    return { paterno: groups[1], materno: '', nombre1: groups[0], nombre2: '', nombre3: '' };
  }
  const materno = groups[groups.length - 1] || '';
  const paterno = groups[groups.length - 2] || '';
  const given = groups.slice(0, groups.length - 2);
  return {
    paterno,
    materno,
    nombre1: given[0] || '',
    nombre2: given[1] || '',
    nombre3: given.slice(2).join(' ') || '',
  };
}

function parseIsoYMD(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

function formatMDA(iso?: string): string {
  const p = parseIsoYMD(iso);
  if (!p) return '';
  return `${p.month}/${p.day}/${p.year}`;
}

function formatMajorityDateMDA(birthIso?: string): string {
  const p = parseIsoYMD(birthIso);
  if (!p) return '';
  return `${p.month}/${p.day}/${p.year + 21}`;
}

function styleHeaderRow(row: ExcelJS.Row, bgHex: string, textHex = 'FFFFFFFF') {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: textHex } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgHex } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
      bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
      left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
      right: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    };
  });
}

function styleDataRow(row: ExcelJS.Row, bgHex: string) {
  row.height = 20;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgHex } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    };
  });
}

/**
 * Genera el libro Excel oficial multi-hoja (.xlsx) directamente desde el estado vivo
 * de la base de datos del capítulo, respetando el formato y orden de columnas del
 * documento oficial `BASE DE DATOS - PRIMAX CBBA 319.pdf` (7 hojas).
 */
export async function generateOfficialChapterExcelWorkbook(params: {
  chapterId: string;
  members: ChapterDbMemberEntry[];
  officerships: ChapterDbOfficershipEntry[];
  gestiones: ChapterDbGestionEntry[];
}): Promise<{ buffer: Buffer; fileName: string }> {
  const chapter: OfficialChapterSpec = OFFICIAL_CHAPTERS[params.chapterId] || {
    id: params.chapterId,
    shortName: params.chapterId,
    fullName: params.chapterId,
    number: '',
    a6Label: params.chapterId,
    city: 'Cochabamba',
    state: 'Bolivia',
    defaultPccName: '',
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portal Institucional DeMolay Cochabamba';
  wb.created = new Date();
  wb.modified = new Date();

  const now = new Date();
  const brothers = params.members.filter((m) => m.directoryKind !== 'consejo');
  const advisors = params.members.filter((m) => m.directoryKind === 'consejo');

  // ---------------------------------------------------------------------------
  // HOJA 1: MIEMBROS (Blue theme #5B9BD5 / #DDEBF7 + Salmon #F8CBAD when age >= 21)
  // ---------------------------------------------------------------------------
  const wsMembers = wb.addWorksheet('Miembros', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const memberHeaders = [
    'ID',
    'NOMBRE COMPLETO (NOMBRES Y APELLIDOS)',
    'NOMBRE COMPLETO (APELLIDOS Y NOMBRES)',
    'PATERNO',
    'MATERNO',
    'NOMBRE 1',
    'NOMBRE 2',
    'NOMBRE 3',
    'FECHA DE NACIMIENTO (M/D/A)',
    'NACIMIENTO (MES)',
    'NACIMIENTO (DIA)',
    'NACIMIENTO (AÑO)',
    'EDAD (AÑOS)',
    'MAYORIA DE EDAD (M/D/A)',
    'CEDULA IDENTIDAD',
    'CELULAR',
    'INICIACION (M/D/A)',
    'ELEVACION (M/D/A)',
    'GRADO',
    'ESTADO ACTIVIDAD',
    'CLASIFICACIÓN MAYORÍA',
    'CORREO ELECTRONICO',
    'DOMICILIO',
  ];
  const mHeaderRow = wsMembers.addRow(memberHeaders);
  styleHeaderRow(mHeaderRow, 'FF5B9BD5');

  brothers.forEach((m, idx) => {
    const bParts = parseIsoYMD(m.birthDate);
    const liveAge = m.age ?? calculateExactAge(m.birthDate, now);
    const surnamesFirst = [
      [m.paterno, m.materno].filter(Boolean).join(' '),
      [m.nombre1, m.nombre2, m.nombre3].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', ');

    const row = wsMembers.addRow([
      m.demolayCard || '',
      m.fullName,
      surnamesFirst,
      m.paterno,
      m.materno,
      m.nombre1,
      m.nombre2,
      m.nombre3,
      formatMDA(m.birthDate),
      bParts ? SPANISH_MONTH_UPPER[bParts.month - 1] : '',
      bParts ? bParts.day : '',
      bParts ? bParts.year : '',
      liveAge !== null ? liveAge : '',
      formatMajorityDateMDA(m.birthDate),
      m.ciNumber || '',
      m.phone || '',
      formatMDA(m.initiationDate),
      formatMDA(m.elevationDate),
      m.degree || '',
      m.activityState === 'activo'
        ? 'Activo'
        : m.activityState === 'inactivo'
        ? 'Inactivo'
        : 'Histórico',
      m.majorityStatus === 'menor_activo'
        ? 'Menor activo'
        : m.majorityStatus === 'por_revisar'
        ? 'Por revisar'
        : 'Mayoría de edad',
      m.publicEmail || '',
      m.address || '',
    ]);
    styleDataRow(row, idx % 2 === 0 ? 'FFDDEBF7' : 'FFFFFFFF');

    // Highlight age >= 21 in salmon (#F8CBAD) matching the official Primax workbook
    if (liveAge !== null && liveAge >= 21) {
      const ageCell = row.getCell(13);
      ageCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8CBAD' } };
      ageCell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });

  wsMembers.columns.forEach((col, i) => {
    col.width =
      i === 0 ? 11 : i === 1 || i === 2 ? 32 : i === 21 || i === 22 ? 28 : i >= 9 && i <= 12 ? 14 : 18;
  });

  // ---------------------------------------------------------------------------
  // HOJA 2: CONSEJO CONSULTIVO (Green theme #70AD47 / #E2EFDA)
  // ---------------------------------------------------------------------------
  const wsCouncil = wb.addWorksheet('Consejo Consultivo', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const councilHeaders = [
    'Nº',
    'ID',
    'PATERNO',
    'MATERNO',
    'NOMBRE 1',
    'NOMBRE 2',
    'NOMBRE 3',
    'NOMBRE COMPLETO',
    'FECHA DE NACIMIENTO (M/D/A)',
    'NACIMIENTO (MES)',
    'NACIMIENTO (DIA)',
    'NACIMIENTO (AÑO)',
    'EDAD (AÑOS)',
    'CEDULA IDENTIDAD',
    'CELULAR',
    'CORREO ELECTRONICO',
    'DOMICILIO',
    'CARGO / ROL',
  ];
  styleHeaderRow(wsCouncil.addRow(councilHeaders), 'FF70AD47');

  advisors.forEach((a, idx) => {
    const bParts = parseIsoYMD(a.birthDate);
    const liveAge = a.age ?? calculateExactAge(a.birthDate, now);
    const row = wsCouncil.addRow([
      idx + 1,
      a.demolayCard || '',
      a.paterno,
      a.materno,
      a.nombre1,
      a.nombre2,
      a.nombre3,
      a.fullName,
      formatMDA(a.birthDate),
      bParts ? SPANISH_MONTH_UPPER[bParts.month - 1] : '',
      bParts ? bParts.day : '',
      bParts ? bParts.year : '',
      liveAge !== null ? liveAge : '',
      a.ciNumber || '',
      a.phone || '',
      a.publicEmail || '',
      a.address || '',
      a.titleLabel || '',
    ]);
    styleDataRow(row, idx % 2 === 0 ? 'FFE2EFDA' : 'FFFFFFFF');
  });
  wsCouncil.columns.forEach((col, i) => {
    col.width = i === 0 ? 6 : i === 7 || i === 15 || i === 16 ? 28 : 16;
  });

  // ---------------------------------------------------------------------------
  // HOJA 3: HISTÓRICO DE AUTORIDADES (Crimson header banner matching official PDF)
  // ---------------------------------------------------------------------------
  const wsHist = wb.addWorksheet('Histórico Autoridades', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  wsHist.mergeCells('A1:F1');
  const hTitle = wsHist.getCell('A1');
  hTitle.value = `Capítulo ${chapter.shortName} Nº ${chapter.number}`;
  hTitle.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF991B1B' } };
  hTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  wsHist.getRow(1).height = 26;

  wsHist.mergeCells('A2:F2');
  const hSub = wsHist.getCell('A2');
  hSub.value =
    chapter.id === 'cap-primax-75003'
      ? 'Fundado el 12 de Febrero 1997 - Instalado el 29 de Mayo 1997'
      : `${chapter.fullName} — Registro Histórico de Gestiones`;
  hSub.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  hSub.alignment = { vertical: 'middle', horizontal: 'center' };
  wsHist.getRow(2).height = 18;

  styleHeaderRow(
    wsHist.addRow([
      'Nº',
      'Gestión',
      'Maestres Consejeros',
      'Presidentes de Consejo Consultivo',
      'Escriba',
      'Estado',
    ]),
    'FF002060'
  );

  params.gestiones.forEach((g, idx) => {
    const row = wsHist.addRow([
      params.gestiones.length - idx,
      g.label,
      g.maestreConsejero || '',
      g.presidenteConsejo || '',
      g.escriba || '',
      g.status === 'vigente' ? 'Vigente' : 'Cerrada',
    ]);
    styleDataRow(row, idx % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF');
  });
  wsHist.columns.forEach((col, i) => {
    col.width = i === 0 ? 7 : i === 1 ? 18 : i === 5 ? 14 : 32;
  });

  // ---------------------------------------------------------------------------
  // HOJA 4: REGULARES (Navy #002060 header, yellow DM Card / green Consultor)
  // ---------------------------------------------------------------------------
  const wsReg = wb.addWorksheet('Regulares', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  styleHeaderRow(wsReg.addRow(['NOMBRE COMPLETO', 'ID', '2026', 'CLASIFICACIÓN']), 'FF002060');

  const activeMembers = params.members.filter((m) => m.activityState === 'activo');
  let dmCardCount = 0;
  let consultorCount = 0;

  activeMembers.forEach((m, idx) => {
    const isConsultor = m.directoryKind === 'consejo';
    if (isConsultor) consultorCount += 1;
    else dmCardCount += 1;
    const tag = isConsultor ? 'Consultor' : 'DM Card';
    const row = wsReg.addRow([
      m.fullName,
      m.demolayCard || '',
      tag,
      m.majorityStatus === 'menor_activo' ? 'Menor activo' : 'Mayoría de edad',
    ]);
    styleDataRow(row, idx % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF');
    const tagCell = row.getCell(3);
    tagCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isConsultor ? 'FFE2EFDA' : 'FFFFF2CC' },
    };
    tagCell.alignment = { vertical: 'middle', horizontal: 'center' };
    tagCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  });

  const tot1 = wsReg.addRow(['TOTAL DM Card', '', dmCardCount, '']);
  const tot2 = wsReg.addRow(['TOTAL Consultores', '', consultorCount, '']);
  const tot3 = wsReg.addRow(['TOTAL Regulares', '', dmCardCount + consultorCount, '']);
  [tot1, tot2, tot3].forEach((r) => {
    styleDataRow(r, 'FFE2E8F0');
    r.eachCell((c) => {
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF002060' } };
    });
  });
  wsReg.columns = [{ width: 34 }, { width: 14 }, { width: 16 }, { width: 20 }];

  // ---------------------------------------------------------------------------
  // HOJA 5: OFICIALIDAD (Navy #002060 header)
  // ---------------------------------------------------------------------------
  const wsOff = wb.addWorksheet('Oficialidad', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  styleHeaderRow(
    wsOff.addRow(['OFICIALIDAD', 'II-2026', 'ID DEMOLAY', 'CUERPO']),
    'FF002060'
  );
  const currentOfficers = params.officerships.filter(
    (o) => o.gestionId === '2026-II' || o.status === 'vigente'
  );
  currentOfficers.forEach((o, idx) => {
    const row = wsOff.addRow([
      o.position,
      o.holderName,
      o.demolayCard || '',
      o.bodyType === 'consejo_consultivo' ? 'Consejo Consultivo' : 'Oficialidad Capitular',
    ]);
    styleDataRow(row, idx % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF');
  });
  const offTot = wsOff.addRow(['TOTAL OFICIALES', currentOfficers.length, '', '']);
  styleDataRow(offTot, 'FFE2E8F0');
  offTot.eachCell((c) => {
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF002060' } };
  });
  wsOff.columns = [{ width: 28 }, { width: 34 }, { width: 14 }, { width: 22 }];

  // ---------------------------------------------------------------------------
  // HOJA 6: ASISTENCIA (Navy #002060 header)
  // ---------------------------------------------------------------------------
  const wsAtt = wb.addWorksheet('Asistencia', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  styleHeaderRow(wsAtt.addRow(['NOMBRE COMPLETO', 'II-2026', 'CONDICIÓN']), 'FF002060');
  activeMembers.forEach((m, idx) => {
    const row = wsAtt.addRow([
      m.fullName,
      'Activo',
      m.directoryKind === 'consejo' ? 'Consejo Consultivo' : 'Hermano DeMolay',
    ]);
    styleDataRow(row, idx % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF');
  });
  const attTot = wsAtt.addRow(['TOTAL ASISTENTES POR GESTIÓN', activeMembers.length, '']);
  styleDataRow(attTot, 'FFE2E8F0');
  attTot.eachCell((c) => {
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF002060' } };
  });
  wsAtt.columns = [{ width: 34 }, { width: 16 }, { width: 24 }];

  // ---------------------------------------------------------------------------
  // HOJA 7: CUMPLEAÑOS (Blue #4472C4 header, sorted chronologically by month/day)
  // ---------------------------------------------------------------------------
  const wsBday = wb.addWorksheet('Cumpleaños', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  styleHeaderRow(
    wsBday.addRow([
      'Nº',
      'NOMBRE COMPLETO',
      'NACIMIENTO (MES)',
      'NACIMIENTO (DIA)',
      'NACIMIENTO (AÑO)',
      'MIEMBRO',
    ]),
    'FF4472C4'
  );
  const withBirth = params.members
    .map((m) => ({ m, parts: parseIsoYMD(m.birthDate) }))
    .filter((x): x is { m: ChapterDbMemberEntry; parts: { year: number; month: number; day: number } } =>
      Boolean(x.parts)
    )
    .sort((a, b) => a.parts.month - b.parts.month || a.parts.day - b.parts.day);

  withBirth.forEach(({ m, parts }, idx) => {
    const row = wsBday.addRow([
      idx + 1,
      m.fullName,
      SPANISH_MONTH_UPPER[parts.month - 1],
      parts.day,
      parts.year,
      m.directoryKind === 'consejo' ? 'Tío / Consultor' : m.activityState === 'activo' ? 'Activo' : 'Histórico',
    ]);
    styleDataRow(row, idx % 2 === 0 ? 'FFD9E1F2' : 'FFFFFFFF');
  });
  wsBday.columns = [
    { width: 6 },
    { width: 34 },
    { width: 18 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  const arrayBuffer = await wb.xlsx.writeBuffer();
  const safeNum = (chapter.number || chapter.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const today = new Date().toISOString().slice(0, 10);
  return {
    buffer: Buffer.from(arrayBuffer),
    fileName: `BASE_DE_DATOS_${safeNum}_${today}.xlsx`,
  };
}
