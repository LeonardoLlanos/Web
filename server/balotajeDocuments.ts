import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  PageBreak,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import { OFFICIAL_CHAPTERS, type OfficialChapterSpec } from './elevationDocuments';
import {
  calculateExactAge,
  formatForasteroCI,
  formatForasteroFullName,
  type ForasteroMediaPayload,
  type PersistedForasteroEntity,
} from './forasterosStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Exact original logos extracted directly from the reference A-7 PDF
const A7_ASSETS_DIR = path.resolve(ROOT_DIR, 'data', 'templates', 'a7-assets');
const A7_LOGO_LEFT_PATH = path.resolve(A7_ASSETS_DIR, 'logo_left.png');
const A7_LOGO_RIGHT_PATH = path.resolve(A7_ASSETS_DIR, 'logo_right.png');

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

const SPANISH_WEEKDAYS = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

export interface BalotajeCandidateWithMedia {
  entity: PersistedForasteroEntity;
  media: ForasteroMediaPayload;
}

export interface GeneratedBalotajeOutputFile {
  key: string;
  docType: 'a7_zip' | 'a8_docx' | 'ci_pdf';
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

function loadAssetBuffer(filePath: string): Buffer | null {
  try {
    if (fs.existsSync(filePath)) return fs.readFileSync(filePath);
  } catch {
    return null;
  }
  return null;
}

function formatDateMMDDYYYY(iso?: string): string {
  if (!iso) return '';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[2]}/${m[3]}/${m[1]}`;
}

function formatDateDDMMYYYYHyphen(iso?: string): string {
  if (!iso) return '';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function formatSpanishDateLong(date: Date): string {
  const day = date.getDate();
  const month = SPANISH_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  return `${day} de ${month} de ${year}`;
}

function formatSpanishWeekdayDate(iso: string): string {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(year, month - 1, day);
  const weekday = SPANISH_WEEKDAYS[dt.getDay()] || '';
  const monthName = SPANISH_MONTHS[month - 1] || '';
  return `${weekday} ${day} de ${monthName} de ${year}`;
}

function sanitizeFilenameSegment(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '');
}

/** Reads JPEG/PNG pixel dimensions so embedded CI photos keep exact aspect ratio */
function getImageDimensions(buf: Buffer, ext?: 'png' | 'jpeg'): { width: number; height: number } {
  try {
    if (ext === 'png' || (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50)) {
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }
    // JPEG SOF0 / SOF2 parser
    if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buf[offset + 1];
        if (
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2 ||
          marker === 0xc3 ||
          marker === 0xc5 ||
          marker === 0xc9
        ) {
          const height = buf.readUInt16BE(offset + 5);
          const width = buf.readUInt16BE(offset + 7);
          if (width > 0 && height > 0) return { width, height };
          break;
        }
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) {
          offset += 2;
        } else {
          const segLen = buf.readUInt16BE(offset + 2);
          if (segLen < 2) break;
          offset += 2 + segLen;
        }
      }
    }
  } catch {
    // Fallback below
  }
  return { width: 340, height: 215 };
}

function fitDimensionsPreservingAspect(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number
): { width: number; height: number } {
  const scale = Math.min(maxW / Math.max(1, srcW), maxH / Math.max(1, srcH));
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

// ---------------------------------------------------------------------------
// Exact Visual Tokens from Forensic Inspection of Reference PDFs
// ---------------------------------------------------------------------------
const A7_FONT = 'Gill Sans MT';
const A7_TEXT_BLACK = '000000';
const A7_VALUE_RED = 'C00000'; // Exact PDF 0.753 0 0 rg
const A7_SHADE_GRAY = 'D9D9D9'; // Exact PDF 0.851 g
const A7_SIZE_11PT = 22; // 11pt in half-points (exact 11.16 Tf)
const A7_SIZE_14PT = 28; // 14pt in half-points (exact 14.04 Tf)

const A8_FONT_SERIF = 'Calisto MT';
const A8_FONT_CARD = 'Gill Sans MT';
const A8_BANNER_CREAM = 'FFF2CC'; // Exact PDF 1 0.949 0.8 rg
const A8_SIZE_11PT = 22; // 11pt in half-points (exact 11.04 Tf)

const BLACK_BORDER = { style: BorderStyle.SINGLE, size: 4, color: '000000' } as const;
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } as const;

const ALL_BLACK_BORDERS = {
  top: BLACK_BORDER,
  bottom: BLACK_BORDER,
  left: BLACK_BORDER,
  right: BLACK_BORDER,
};

const A7_CELL_MARGINS = { top: 10, bottom: 10, left: 72, right: 60 };

function getChapterA7Label(chapter: OfficialChapterSpec): string {
  if (chapter.id === 'cap-primax-75003') {
    return `Primax “Cochabamba 319” Nº${chapter.number}`;
  }
  return `“${chapter.shortName}” Nº${chapter.number}`;
}

function getChapterA8BannerTitle(chapter: OfficialChapterSpec): string {
  if (chapter.id === 'cap-primax-75003') {
    return `CAPITULO “PRIMAX COCHABAMBA 319” Nº ${chapter.number}`;
  }
  return `CAPITULO “${chapter.shortName.toUpperCase()}” Nº ${chapter.number}`;
}

function getChapterA8InlineName(chapter: OfficialChapterSpec): string {
  if (chapter.id === 'cap-primax-75003') {
    return `PRIMAX COCHABAMBA 319 Nº ${chapter.number}`;
  }
  return `${chapter.shortName.toUpperCase()} Nº ${chapter.number}`;
}

// ---------------------------------------------------------------------------
// A-7 Exact Unified Table Grid Engine (Exact Twip Positions from PDF)
// ---------------------------------------------------------------------------
// Every unique X stop measured directly from A-7 PDF (33.9pt .. 763.2pt),
// converted to exact twips from table left (0 .. 14586 twips).
const A7_X_STOPS_TW = [
  0, // 33.9pt  (Table Left)
  850, // 76.4pt
  1274, // 97.6pt
  1426, // 105.2pt
  1576, // 112.7pt
  1800, // 123.9pt
  2254, // 146.6pt
  2354, // 151.6pt
  2830, // 175.4pt
  3032, // 185.5pt
  4414, // 254.6pt
  4486, // 258.2pt
  4544, // 261.1pt
  5100, // 288.9pt
  5250, // 296.4pt
  5388, // 303.3pt
  5862, // 327.0pt (also R18 328.1pt)
  6122, // 340.0pt
  6252, // 346.5pt
  6518, // 359.8pt
  7088, // 388.3pt
  7850, // 426.4pt
  8592, // 463.5pt (also R3/R4/R11 465.0pt)
  8722, // 470.0pt
  8866, // 477.2pt
  8988, // 483.3pt
  10372, // 552.5pt (also R36 554.7pt)
  10494, // 558.6pt
  11682, // 618.0pt
  11906, // 629.2pt
  12050, // 636.4pt
  12368, // 652.3pt
  12612, // 664.5pt (also R25 662.7pt)
  12792, // 673.5pt (Left edge of 3x3 Photo cell)
  14586, // 763.2pt (Table Right)
] as const;

const A7_GRID_COL_WIDTHS: number[] = A7_X_STOPS_TW.slice(1).map(
  (x, i) => x - A7_X_STOPS_TW[i]
);

function a7StopIndex(xTw: number): number {
  const idx = A7_X_STOPS_TW.indexOf(xTw as (typeof A7_X_STOPS_TW)[number]);
  if (idx < 0) {
    throw new Error(`Invalid A-7 grid stop: ${xTw}`);
  }
  return idx;
}

function a7Span(startTw: number, endTw: number): { columnSpan: number; widthTw: number } {
  const sIdx = a7StopIndex(startTw);
  const eIdx = a7StopIndex(endTw);
  if (eIdx <= sIdx) {
    throw new Error(`Invalid A-7 cell range: ${startTw}..${endTw}`);
  }
  return {
    columnSpan: eIdx - sIdx,
    widthTw: endTw - startTw,
  };
}

function a7Run(
  text: string,
  opts?: { bold?: boolean; size?: number; color?: string }
): TextRun {
  return new TextRun({
    text,
    font: A7_FONT,
    size: opts?.size ?? A7_SIZE_11PT,
    bold: opts?.bold ?? false,
    color: opts?.color ?? A7_TEXT_BLACK,
  });
}

function a7Paragraph(
  children: Array<TextRun | ImageRun>,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT
): Paragraph {
  return new Paragraph({
    alignment,
    spacing: { before: 0, after: 0, line: 230 },
    children,
  });
}

function a7Cell(
  startTw: number,
  endTw: number,
  paragraphs: Paragraph[],
  opts?: {
    rowSpan?: number;
    fill?: string;
    verticalAlign?: 'top' | 'center' | 'bottom';
    margins?: { top: number; bottom: number; left: number; right: number };
  }
): TableCell {
  const { columnSpan, widthTw } = a7Span(startTw, endTw);
  return new TableCell({
    columnSpan,
    rowSpan: opts?.rowSpan,
    width: { size: widthTw, type: WidthType.DXA },
    verticalAlign: opts?.verticalAlign ?? VerticalAlign.TOP,
    borders: ALL_BLACK_BORDERS,
    shading: opts?.fill
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill }
      : undefined,
    margins: opts?.margins ?? A7_CELL_MARGINS,
    children: paragraphs,
  });
}

function a7FieldCell(
  startTw: number,
  endTw: number,
  label: string,
  value: string,
  opts?: {
    rowSpan?: number;
    fill?: string;
    verticalAlign?: 'top' | 'center' | 'bottom';
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
  }
): TableCell {
  const runs: TextRun[] = [];
  if (label) runs.push(a7Run(label));
  if (value) runs.push(a7Run(value, { color: A7_VALUE_RED }));
  if (runs.length === 0) runs.push(a7Run(''));
  return a7Cell(startTw, endTw, [a7Paragraph(runs, opts?.alignment)], {
    rowSpan: opts?.rowSpan,
    fill: opts?.fill,
    verticalAlign: opts?.verticalAlign,
  });
}

function a7SectionBannerRow(title: string, heightTw = 258): TableRow {
  return new TableRow({
    height: { value: heightTw, rule: HeightRule.ATLEAST },
    cantSplit: true,
    children: [
      a7Cell(
        0,
        14586,
        [a7Paragraph([a7Run(title, { bold: true })], AlignmentType.CENTER)],
        {
          fill: A7_SHADE_GRAY,
          verticalAlign: VerticalAlign.CENTER,
        }
      ),
    ],
  });
}

/**
 * Genera el documento editable Word (.docx) del Formulario A-7 — Hoja de Filiación
 * con FIDELIDAD ABSOLUTA al PDF oficial de referencia:
 * - Orientación Horizontal Carta (11" x 8.5")
 * - Fuente Gill Sans MT (14pt títulos / 11pt campos y encabezados)
 * - Etiquetas negro (#000000), datos completados rojo oscuro (#C00000), bandas gris (#D9D9D9)
 * - Logotipos originales extraídos directamente del PDF de referencia
 * - Tabla única unificada de 36 filas con los anchos exactos en twips de cada celda
 * - Página 2: Cédula de Identidad (Anverso y Reverso) sin encabezados inventados ni distorsión.
 */
export async function generateSingleA7Docx(
  item: BalotajeCandidateWithMedia,
  chapter: OfficialChapterSpec
): Promise<{ fileName: string; buffer: Buffer }> {
  const { entity, media } = item;
  const fullName = formatForasteroFullName(entity);
  const ciFormatted = formatForasteroCI(entity.ciNumber, entity.ciComplement);
  const todayIso = new Date().toISOString().slice(0, 10);
  const requestDateFormatted = formatDateMMDDYYYY(entity.requestDate || todayIso);
  const birthDateFormatted = formatDateMMDDYYYY(entity.birthDate);

  const logoLeftBuf = loadAssetBuffer(A7_LOGO_LEFT_PATH);
  const logoRightBuf = loadAssetBuffer(A7_LOGO_RIGHT_PATH);

  const isColegio = entity.educationType !== 'universidad';
  const cursoCarreraText = isColegio
    ? entity.schoolGrade || ''
    : [entity.universityCareer, entity.universitySemester].filter(Boolean).join(' - ');

  const isSponsorMason = entity.sponsor.type === 'mason';
  const isSponsorDeMolay = entity.sponsor.type === 'demolay';

  const seniorChapterLabel = entity.father.seniorChapterId
    ? OFFICIAL_CHAPTERS[entity.father.seniorChapterId]
      ? getChapterA7Label(OFFICIAL_CHAPTERS[entity.father.seniorChapterId])
      : entity.father.seniorChapterId
    : '';
  const fatherSeniorChapterValue = entity.father.isSeniorDeMolay
    ? [
        seniorChapterLabel,
        entity.father.seniorDemolayId ? `ID: ${entity.father.seniorDemolayId}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  // Top header paragraph: DeMolay-Bolivia centered + exact original logos anchored to page corners
  const topHeaderRuns: Array<TextRun | ImageRun> = [];
  if (logoLeftBuf) {
    // Placed at exact upper-left above Row 1 (249x90 -> 96x35 px, zero overlap with HOJA DE FILIACIÓN)
    topHeaderRuns.push(
      new ImageRun({
        data: logoLeftBuf,
        transformation: { width: 96, height: 35 },
        type: 'png',
        floating: {
          horizontalPosition: {
            relative: HorizontalPositionRelativeFrom.PAGE,
            offset: 360680, // 28.4 pt
          },
          verticalPosition: {
            relative: VerticalPositionRelativeFrom.PAGE,
            offset: 76200, // 6 pt
          },
          wrap: {
            type: TextWrappingType.NONE,
          },
        },
      })
    );
  }
  topHeaderRuns.push(a7Run('DeMolay-Bolivia', { bold: true, size: A7_SIZE_14PT }));
  if (logoRightBuf) {
    // Placed at exact upper-right matching PDF (138x129 -> 54x50 px at x=717pt, y=5pt)
    topHeaderRuns.push(
      new ImageRun({
        data: logoRightBuf,
        transformation: { width: 54, height: 50 },
        type: 'png',
        floating: {
          horizontalPosition: {
            relative: HorizontalPositionRelativeFrom.PAGE,
            offset: 9105900, // 717 pt
          },
          verticalPosition: {
            relative: VerticalPositionRelativeFrom.PAGE,
            offset: 63500, // 5 pt
          },
          wrap: {
            type: TextWrappingType.NONE,
          },
        },
      })
    );
  }

  // Personal references: strictly 3 rows matching R21-R23
  const personalRefsPadded = [...entity.personalRefs.slice(0, 3)];
  while (personalRefsPadded.length < 3) {
    personalRefsPadded.push({
      id: `empty-pref-${personalRefsPadded.length}`,
      nombres: '',
      apellidoPaterno: '',
      apellidoMaterno: '',
      phone: '',
      relationType: 'Conocido',
      otherRelationText: '',
    });
  }

  // Masonic references: strictly 3 rows matching R26-R28 (or all provided if > 3)
  const masonicRefsList = [...entity.masonicRefs];
  while (masonicRefsList.length < 3) {
    masonicRefsList.push({
      id: `empty-mref-${masonicRefsList.length}`,
      nombres: '',
      apellidoPaterno: '',
      apellidoMaterno: '',
      phone: '',
      lodgeName: '',
    });
  }

  // Photo 3x3 cell spanning R4..R10 (exact width 1794 twips = 89.7pt, image 110x110 px = 82.5pt)
  const photoCell = a7Cell(
    12792,
    14586,
    media.photo3x3Buffer
      ? [
          a7Paragraph(
            [
              new ImageRun({
                data: media.photo3x3Buffer,
                transformation: { width: 110, height: 110 },
                type: media.photo3x3Ext === 'png' ? 'png' : 'jpg',
              }),
            ],
            AlignmentType.CENTER
          ),
        ]
      : [a7Paragraph([a7Run('')], AlignmentType.CENTER)],
    {
      rowSpan: 7,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 20, bottom: 20, left: 20, right: 20 },
    }
  );

  const tableRows: TableRow[] = [
    // R1: HOJA DE FILIACIÓN + Fecha de Solicitud | Capítulo | Localidad
    new TableRow({
      height: { value: 580, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7Cell(
          0,
          4544,
          [
            a7Paragraph(
              [a7Run('HOJA DE FILIACIÓN', { bold: true, size: A7_SIZE_14PT })],
              AlignmentType.CENTER
            ),
            a7Paragraph(
              [
                a7Run('Fecha de Solicitud: '),
                a7Run(requestDateFormatted, { color: A7_VALUE_RED }),
              ],
              AlignmentType.CENTER
            ),
          ],
          { verticalAlign: VerticalAlign.BOTTOM }
        ),
        a7FieldCell(4544, 10494, 'Capítulo:  ', getChapterA7Label(chapter)),
        a7FieldCell(10494, 14586, 'Localidad: ', 'Cochabamba, Bolivia'),
      ],
    }),

    // R2: DATOS PERSONALES
    a7SectionBannerRow('DATOS PERSONALES', 258),

    // R3: 1º Nombre | 2º Nombre | Ap. Paterno | Ap. Materno
    new TableRow({
      height: { value: 266, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 4414, '1º Nombre: ', entity.primerNombre),
        a7FieldCell(4414, 8592, '2º Nombre: ', entity.segundoNombre),
        a7FieldCell(8592, 11682, 'Ap. Paterno: ', entity.apellidoPaterno),
        a7FieldCell(11682, 14586, 'Ap. Materno: ', entity.apellidoMaterno),
      ],
    }),

    // R4: Fecha Nacim. | Lugar Nacim. | C.I. | Foto 3x3 (rowSpan=7)
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 4544, 'Fecha Nacim.:  ', birthDateFormatted),
        a7FieldCell(4544, 8592, 'Lugar Nacim.:  ', entity.birthPlace),
        a7FieldCell(8592, 12792, 'C.I. : ', ciFormatted),
        photoCell,
      ],
    }),

    // R5: Colegio | X | Nombre | Curso/Carrera-Semestre (rowSpan=2) | [Photo]
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 1576, 'Colegio:', ''),
        a7FieldCell(1576, 2254, '', isColegio ? 'X' : '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(2254, 7850, 'Nombre: ', isColegio ? entity.schoolName : ''),
        a7Cell(
          7850,
          12792,
          [
            a7Paragraph([a7Run('Curso/Carrera-Semestre:')]),
            a7Paragraph([a7Run(cursoCarreraText, { color: A7_VALUE_RED })]),
          ],
          { rowSpan: 2 }
        ),
      ],
    }),

    // R6: Universidad | X | Nombre | [Curso/Carrera] | [Photo]
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 1576, 'Universidad:', ''),
        a7FieldCell(1576, 2254, '', !isColegio ? 'X' : '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(2254, 7850, 'Nombre: ', !isColegio ? entity.universityName : ''),
      ],
    }),

    // R7: Dirección(Calle y Número) | [Photo]
    new TableRow({
      height: { value: 266, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [a7FieldCell(0, 12792, 'Dirección(Calle y Número) : ', entity.address)],
    }),

    // R8: Dirección(Otras Referencias) | [Photo]
    new TableRow({
      height: { value: 256, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [a7FieldCell(0, 12792, 'Dirección(Otras Referencias): ', '')],
    }),

    // R9: Teléfono | Celular | Email | [Photo]
    new TableRow({
      height: { value: 266, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 5388, 'Teléfono:  ', entity.phone),
        a7FieldCell(5388, 8866, 'Celular:  ', entity.mobile),
        a7FieldCell(8866, 12792, 'Email: ', entity.email),
      ],
    }),

    // R10: Otras Organizaciones a las que pertenece | [Photo]
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [a7FieldCell(0, 12792, 'Otras Organizaciones a las que pertenece:', '')],
    }),

    // R11: Nombre del Padrino | Teléfono | Email
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 5862, 'Nombre del Padrino:  ', entity.sponsor.fullName),
        a7FieldCell(5862, 8592, 'Teléfono:  ', entity.sponsor.phone),
        a7FieldCell(8592, 14586, 'Email: ', entity.sponsor.email),
      ],
    }),

    // R12: Masón: | Si | No | Logia: | DeMolay | Si | No | Capítulo: | Id:
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 850, 'Masón:', ''),
        a7Cell(
          850,
          1274,
          [
            a7Paragraph(
              [a7Run('Si', { color: isSponsorMason ? A7_VALUE_RED : A7_TEXT_BLACK })],
              AlignmentType.CENTER
            ),
          ],
          { margins: { top: 10, bottom: 10, left: 20, right: 20 } }
        ),
        a7Cell(
          1274,
          1800,
          [
            a7Paragraph(
              [a7Run('No', { color: !isSponsorMason ? A7_VALUE_RED : A7_TEXT_BLACK })],
              AlignmentType.CENTER
            ),
          ],
          { margins: { top: 10, bottom: 10, left: 20, right: 20 } }
        ),
        a7FieldCell(1800, 5100, 'Logia: ', isSponsorMason ? entity.sponsor.chapterOrLodge : ''),
        a7FieldCell(5100, 6122, 'DeMolay', ''),
        a7Cell(
          6122,
          6518,
          [
            a7Paragraph(
              [a7Run('Si', { color: isSponsorDeMolay ? A7_VALUE_RED : A7_TEXT_BLACK })],
              AlignmentType.CENTER
            ),
          ],
          { margins: { top: 10, bottom: 10, left: 20, right: 20 } }
        ),
        a7Cell(
          6518,
          7088,
          [
            a7Paragraph(
              [a7Run('No', { color: !isSponsorDeMolay ? A7_VALUE_RED : A7_TEXT_BLACK })],
              AlignmentType.CENTER
            ),
          ],
          { margins: { top: 10, bottom: 10, left: 20, right: 20 } }
        ),
        a7FieldCell(
          7088,
          11906,
          'Capítulo: ',
          isSponsorDeMolay ? entity.sponsor.chapterOrLodge : ''
        ),
        a7FieldCell(11906, 14586, 'Id: ', entity.sponsor.memberIdNumber),
      ],
    }),

    // R13: Referencias Familiares
    a7SectionBannerRow('Referencias Familiares', 258),

    // R14: Nombre Padre | Nombre Madre
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 8592, 'Nombre Padre: ', entity.father.fullName),
        a7FieldCell(8592, 14586, 'Nombre Madre: ', entity.mother.fullName),
      ],
    }),

    // R15: Dirección(Calle y Número) Padre | Madre
    new TableRow({
      height: { value: 440, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 8592, 'Dirección(Calle y Número) : ', entity.father.address),
        a7FieldCell(8592, 14586, 'Dirección(Calle y Número) : ', entity.mother.address),
      ],
    }),

    // R16: Dirección(Otras Referencias) Padre | Madre
    new TableRow({
      height: { value: 256, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 8592, 'Dirección(Otras Referencias): ', ''),
        a7FieldCell(8592, 14586, 'Dirección(Otras Referencias): ', ''),
      ],
    }),

    // R17: Email Padre | Teléfono Padre | Email Madre | Teléfono Madre
    new TableRow({
      height: { value: 360, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 5388, 'Email: ', entity.father.email),
        a7FieldCell(5388, 8592, 'Teléfono: ', entity.father.phone || ''),
        a7FieldCell(8592, 12368, 'Email: ', entity.mother.email),
        a7FieldCell(12368, 14586, 'Teléfono: ', entity.mother.phone),
      ],
    }),

    // R18: Padre: ¿Masón? | [X/Si] | Logia: | ¿Sénior DeMolay? | [X/Si] | Capítulo:
    new TableRow({
      height: { value: 258, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 1800, 'Padre: ¿Masón?', ''),
        a7FieldCell(1800, 2354, '', entity.father.isMason ? 'Sí' : '', {
          alignment: AlignmentType.CENTER,
        }),
        a7FieldCell(2354, 5862, 'Logia: ', entity.father.isMason ? entity.father.lodgeName : ''),
        a7FieldCell(5862, 8722, '¿Sénior DeMolay?', ''),
        a7Cell(
          8722,
          8988,
          [
            a7Paragraph(
              [a7Run(entity.father.isSeniorDeMolay ? 'Sí' : '', { color: A7_VALUE_RED })],
              AlignmentType.CENTER
            ),
          ],
          { margins: { top: 10, bottom: 10, left: 10, right: 10 } }
        ),
        a7FieldCell(8988, 14586, 'Capítulo: ', fatherSeniorChapterValue),
      ],
    }),

    // R19: Personas adultas que conozcan al forastero...
    a7SectionBannerRow(
      'Personas adultas que conozcan al forastero y no sean parientes directos (referencia)',
      264
    ),

    // R20: Headers Nombre(s) | Apellidos | Relación | Teléfono
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 4486, 'Nombre(s)', '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(4486, 8988, 'Apellidos', '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(8988, 12612, 'Relación', '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(12612, 14586, 'Teléfono', '', { alignment: AlignmentType.CENTER }),
      ],
    }),

    // R21-R23: Personal references
    ...personalRefsPadded.map((ref) => {
      const apellidos = [ref.apellidoPaterno, ref.apellidoMaterno]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' ');
      const hasEntry = Boolean(ref.nombres.trim() || apellidos);
      const relation = hasEntry
        ? ref.relationType === 'Otra relación'
          ? ref.otherRelationText || 'Otra relación'
          : ref.relationType
        : '';
      return new TableRow({
        height: { value: 264, rule: HeightRule.ATLEAST },
        cantSplit: true,
        children: [
          a7FieldCell(0, 4486, '', ref.nombres, { alignment: AlignmentType.CENTER }),
          a7FieldCell(4486, 8988, '', apellidos, { alignment: AlignmentType.LEFT }),
          a7FieldCell(8988, 12612, '', relation, { alignment: AlignmentType.LEFT }),
          a7FieldCell(12612, 14586, '', ref.phone, { alignment: AlignmentType.CENTER }),
        ],
      });
    }),

    // R24: Masones que pueden dar referencia del Forastero (opcional)
    a7SectionBannerRow('Masones que pueden dar referencia del Forastero (opcional)', 258),

    // R25: Headers Nombre(s) | Apellidos | Logia | Teléfono
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 4486, 'Nombre(s)', '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(4486, 8988, 'Apellidos', '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(8988, 12612, 'Logia', '', { alignment: AlignmentType.CENTER }),
        a7FieldCell(12612, 14586, 'Teléfono', '', { alignment: AlignmentType.CENTER }),
      ],
    }),

    // R26-R28: Masonic references
    ...masonicRefsList.map((mref) => {
      const apellidos = [mref.apellidoPaterno, mref.apellidoMaterno]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' ');
      return new TableRow({
        height: { value: 264, rule: HeightRule.ATLEAST },
        cantSplit: true,
        children: [
          a7FieldCell(0, 4486, '', mref.nombres, { alignment: AlignmentType.LEFT }),
          a7FieldCell(4486, 8988, '', apellidos, { alignment: AlignmentType.LEFT }),
          a7FieldCell(8988, 12612, '', mref.lodgeName, { alignment: AlignmentType.LEFT }),
          a7FieldCell(12612, 14586, '', mref.phone, { alignment: AlignmentType.CENTER }),
        ],
      });
    }),

    // R29: Signatures (exact top-aligned labels, blank space below for ink signatures)
    new TableRow({
      height: { value: 756, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 5250, 'Escriba(Nombre y Firma)', ''),
        a7FieldCell(5250, 10372, 'Maestro Consejero(Nombre y Firma)', ''),
        a7FieldCell(10372, 14586, 'VoBo. Delegado Regional', ''),
      ],
    }),

    // R30: Nota
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(
          0,
          14586,
          'Nota: Adjuntar a esta hoja fotocopia de Cédula de Identidad vigente; las fotografías deben ser 3x3 fondo rojo',
          ''
        ),
      ],
    }),

    // R31: Sección solo para uso de la Oficialía Ejecutiva
    a7SectionBannerRow('Sección solo para uso de la Oficialía Ejecutiva', 264),

    // R32-R35: Oficialía Ejecutiva rows
    new TableRow({
      height: { value: 262, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 2830, 'Iniciación', ''),
        a7FieldCell(2830, 10372, 'Capítulo', ''),
        a7FieldCell(10372, 14586, 'ID: ', ''),
      ],
    }),
    new TableRow({
      height: { value: 260, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 2830, 'Elevación', ''),
        a7FieldCell(2830, 10372, 'Capítulo', ''),
        a7FieldCell(10372, 14586, '', ''),
      ],
    }),
    new TableRow({
      height: { value: 262, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 2830, 'Investidura ', ''),
        a7FieldCell(2830, 10372, 'Priorato', ''),
        a7FieldCell(10372, 14586, '', ''),
      ],
    }),
    new TableRow({
      height: { value: 262, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 2830, 'Chevalier', ''),
        a7FieldCell(2830, 10372, 'Corte', ''),
        a7FieldCell(10372, 14586, '', ''),
      ],
    }),

    // R36: Transferencia (exact 7 columns & exact #D9D9D9 shaded cells)
    new TableRow({
      height: { value: 264, rule: HeightRule.ATLEAST },
      cantSplit: true,
      children: [
        a7FieldCell(0, 1426, 'Transferencia ', ''),
        a7FieldCell(1426, 3032, '', '', { fill: A7_SHADE_GRAY }),
        a7FieldCell(3032, 6252, 'Capítulo', ''),
        a7FieldCell(6252, 7850, '', '', { fill: A7_SHADE_GRAY }),
        a7FieldCell(7850, 10372, 'Priorato', ''),
        a7FieldCell(10372, 12050, '', '', { fill: A7_SHADE_GRAY }),
        a7FieldCell(12050, 14586, 'Corte', '', { fill: A7_SHADE_GRAY }),
      ],
    }),
  ];

  const mainA7Table = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: 14586, type: WidthType.DXA },
    columnWidths: A7_GRID_COL_WIDTHS,
    rows: tableRows,
  });

  // Page 2: Clean CI Anverso & Reverso matching Page 2 of the reference PDF
  // (No invented titles or borders — exact left-aligned stacked Anverso and Reverso preserving aspect ratio)
  const page2Children: Paragraph[] = [
    new Paragraph({
      spacing: { before: 0, after: 0 },
      children: [new PageBreak()],
    }),
  ];

  if (media.ciAnversoBuffer) {
    const dims = getImageDimensions(media.ciAnversoBuffer, media.ciAnversoExt);
    const fitted = fitDimensionsPreservingAspect(dims.width, dims.height, 340, 240);
    page2Children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 120, after: 360 },
        children: [
          new ImageRun({
            data: media.ciAnversoBuffer,
            transformation: fitted,
            type: media.ciAnversoExt === 'png' ? 'png' : 'jpg',
          }),
        ],
      })
    );
  }

  if (media.ciReversoBuffer) {
    const dims = getImageDimensions(media.ciReversoBuffer, media.ciReversoExt);
    const fitted = fitDimensionsPreservingAspect(dims.width, dims.height, 340, 240);
    page2Children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 120, after: 0 },
        children: [
          new ImageRun({
            data: media.ciReversoBuffer,
            transformation: fitted,
            type: media.ciReversoExt === 'png' ? 'png' : 'jpg',
          }),
        ],
      })
    );
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: A7_FONT,
            size: A7_SIZE_11PT,
            color: A7_TEXT_BLACK,
          },
          paragraph: {
            spacing: { before: 0, after: 0, line: 230 },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.LANDSCAPE,
              // docx swaps width & height internally when orientation is LANDSCAPE,
              // so passing short=12240 / long=15840 emits exact OOXML w:w="15840" w:h="12240" w:orient="landscape"
              width: 12240,
              height: 15840,
            },
            margin: {
              top: 240, // 12pt -> DeMolay-Bolivia sits right above table at topY~29pt
              bottom: 160, // 8pt (exact PDF bottom margin 7.6pt)
              left: 677, // 33.9pt (exact PDF table left)
              right: 576, // 28.8pt (exact PDF right margin)
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 60 },
            children: topHeaderRuns,
          }),
          mainA7Table,
          ...page2Children,
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const safeName = sanitizeFilenameSegment(fullName) || entity.id;
  return {
    fileName: `[📄A-7]HojaDeFiliacion-${safeName}.docx`,
    buffer,
  };
}

/**
 * Empaqueta todas las Hojas de Filiación individuales (A-7) dentro del ZIP oficial.
 */
export async function generateA7ZipBundle(
  items: BalotajeCandidateWithMedia[],
  chapter: OfficialChapterSpec
): Promise<GeneratedBalotajeOutputFile> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    const docOut = await generateSingleA7Docx(item, chapter);
    let finalName = docOut.fileName;
    let counter = 2;
    while (usedNames.has(finalName)) {
      finalName = docOut.fileName.replace(/\.docx$/i, `-${counter}.docx`);
      counter += 1;
    }
    usedNames.add(finalName);
    zip.file(finalName, docOut.buffer);
  }

  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return {
    key: 'a7_zip',
    docType: 'a7_zip',
    fileName: 'Hojas de filiación con foto actual 3x3 fondo rojo. (📄A-7-HOJAS DE FILIACIÓN).zip',
    mimeType: 'application/zip',
    buffer: zipBuffer,
  };
}

// ---------------------------------------------------------------------------
// A-8 — CUADRO DE FILIACIÓN (EXACT MATCH TO `Cuadro_de_Filiacio_n_II-26__1__05338a5e.pdf`)
// ---------------------------------------------------------------------------
// Exact 4-column widths from PDF forensic dump:
// X = [70.8, 162.8, 305.6, 396.9, 540.7] pt -> widths = [92.0, 142.8, 91.3, 143.8] pt
// = [1840, 2856, 1826, 2876] twips (sum = 9398 twips)
const A8_COL_WIDTHS = [1840, 2856, 1826, 2876];
const A8_TABLE_WIDTH = 9398;

function a8Run(
  text: string,
  opts?: { font?: string; bold?: boolean; size?: number }
): TextRun {
  return new TextRun({
    text,
    font: opts?.font ?? A8_FONT_SERIF,
    size: opts?.size ?? A8_SIZE_11PT,
    bold: opts?.bold ?? false,
    color: '000000',
  });
}

function buildA8PhotoAndDataCells(
  item: BalotajeCandidateWithMedia | undefined,
  photoWidthTw: number,
  dataWidthTw: number
): [TableCell, TableCell] {
  if (!item) {
    return [
      new TableCell({
        width: { size: photoWidthTw, type: WidthType.DXA },
        borders: ALL_BLACK_BORDERS,
        margins: { top: 45, bottom: 45, left: 45, right: 45 },
        children: [new Paragraph({ spacing: { before: 0, after: 0 } })],
      }),
      new TableCell({
        width: { size: dataWidthTw, type: WidthType.DXA },
        borders: ALL_BLACK_BORDERS,
        margins: { top: 45, bottom: 45, left: 100, right: 60 },
        children: [new Paragraph({ spacing: { before: 0, after: 0 } })],
      }),
    ];
  }

  const { entity, media } = item;
  const surnamesLine = [entity.apellidoPaterno, entity.apellidoMaterno]
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .join(' ');
  const namesLine = [entity.primerNombre, entity.segundoNombre]
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .join(' ');
  const age = calculateExactAge(entity.birthDate);
  const birthLine = `${formatDateDDMMYYYYHyphen(entity.birthDate)}${
    age !== null ? ` (${age} años)` : ''
  }`;
  const institutionLine =
    entity.educationType === 'universidad' ? entity.universityName : entity.schoolName;
  const detailLine =
    entity.educationType === 'universidad'
      ? [entity.universityCareer, entity.universitySemester].filter(Boolean).join(' - ')
      : entity.schoolGrade;

  const photoCell = new TableCell({
    width: { size: photoWidthTw, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    borders: ALL_BLACK_BORDERS,
    margins: { top: 45, bottom: 45, left: 45, right: 45 },
    children: media.photo3x3Buffer
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [
              new ImageRun({
                data: media.photo3x3Buffer,
                transformation: { width: 113, height: 113 }, // Exact 85pt x 85pt (3cm x 3cm) from PDF
                type: media.photo3x3Ext === 'png' ? 'png' : 'jpg',
              }),
            ],
          }),
        ]
      : [new Paragraph({ spacing: { before: 0, after: 0 } })],
  });

  // Inside candidate cards: EXACT Gill Sans MT 11pt (Bold for Surnames/Names, Regular for DOB/School/Course),
  // ZERO yellow highlighting!
  const dataCell = new TableCell({
    width: { size: dataWidthTw, type: WidthType.DXA },
    verticalAlign: VerticalAlign.TOP,
    borders: ALL_BLACK_BORDERS,
    margins: { top: 30, bottom: 30, left: 100, right: 60 },
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0, line: 240 },
        children: [a8Run(surnamesLine, { font: A8_FONT_CARD, bold: true })],
      }),
      new Paragraph({
        spacing: { before: 0, after: 220, line: 240 },
        children: [a8Run(namesLine, { font: A8_FONT_CARD, bold: true })],
      }),
      new Paragraph({
        spacing: { before: 0, after: 220, line: 240 },
        children: [a8Run(birthLine, { font: A8_FONT_CARD, bold: false })],
      }),
      new Paragraph({
        spacing: { before: 0, after: 0, line: 240 },
        children: [a8Run(institutionLine || '', { font: A8_FONT_CARD, bold: false })],
      }),
      new Paragraph({
        spacing: { before: 0, after: 0, line: 240 },
        children: [a8Run(detailLine || '', { font: A8_FONT_CARD, bold: false })],
      }),
    ],
  });

  return [photoCell, dataCell];
}

/**
 * Genera el documento editable Word (.docx) del Formulario A-8 — Cuadro de Filiación
 * con FIDELIDAD ABSOLUTA al PDF oficial `Cuadro de Filiación II-26 (1).pdf`:
 * - Orientación Vertical Carta (8.5" x 11"), márgenes exactos (2.5 cm izq/der/sup)
 * - Fuente Calisto MT 11pt en encabezados, párrafos, firma y CC; Gill Sans MT 11pt dentro del cuadro
 * - Franja de título en #FFF2CC sin bordes negros
 * - Eliminación ÚNICAMENTE de los resaltados amarillos indicativos, conservando todas las negrillas,
 *   alineaciones, redacción literal de los Artículos 95º y 96º y estructura exacta de 4 columnas
 * - Paginación limpia (máximo 6 forasteros por hoja) repitiendo encabezado y firma del Delegado Regional.
 */
export async function generateA8CuadroDocx(
  items: BalotajeCandidateWithMedia[],
  chapter: OfficialChapterSpec,
  balotajeDateIso: string
): Promise<GeneratedBalotajeOutputFile> {
  const todayFormatted = formatSpanishDateLong(new Date());
  const balotajeDateText = formatSpanishWeekdayDate(balotajeDateIso);
  const chapterBannerTitle = getChapterA8BannerTitle(chapter);
  const chapterInlineName = getChapterA8InlineName(chapter);

  const pages: BalotajeCandidateWithMedia[][] = [];
  for (let i = 0; i < items.length; i += 6) {
    pages.push(items.slice(i, i + 6));
  }
  if (pages.length === 0) pages.push([]);

  const children: Array<Paragraph | Table> = [];

  pages.forEach((chunk, pageIndex) => {
    if (pageIndex > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 0, after: 0 },
          children: [new PageBreak()],
        })
      );
    }

    // 1. Right-aligned date (Calisto MT Regular 11pt, no highlight)
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 0, after: 200, line: 260 },
        children: [a8Run(`Campamento de Cochabamba, ${todayFormatted}`)],
      })
    );

    // 2. Borderless cream title banner (#FFF2CC exact from PDF, Calisto MT Bold 11pt)
    children.push(
      new Table({
        layout: TableLayoutType.FIXED,
        width: { size: A8_TABLE_WIDTH, type: WidthType.DXA },
        columnWidths: [A8_TABLE_WIDTH],
        borders: {
          top: NO_BORDER,
          bottom: NO_BORDER,
          left: NO_BORDER,
          right: NO_BORDER,
          insideHorizontal: NO_BORDER,
          insideVertical: NO_BORDER,
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: A8_TABLE_WIDTH, type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, color: 'auto', fill: A8_BANNER_CREAM },
                borders: {
                  top: NO_BORDER,
                  bottom: NO_BORDER,
                  left: NO_BORDER,
                  right: NO_BORDER,
                },
                margins: { top: 45, bottom: 45, left: 80, right: 80 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 20, line: 260 },
                    children: [a8Run('CUADRO DE FILIACIÓN', { bold: true })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 0, line: 260 },
                    children: [a8Run(chapterBannerTitle, { bold: true })],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );

    // 3. Exact verbatim introductory paragraph (Calisto MT 11pt, justified, exact bolding preserved, NO yellow highlight)
    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { before: 220, after: 220, line: 276 },
        children: [
          a8Run(
            'A consideración de todos los miembros DeMolay y en cumplimiento del procedimiento establecido por los Artículos 95º y 96º del Reglamento Nacional de la Orden DeMolay para Bolivia, se pone en conocimiento el presente '
          ),
          a8Run(`Cuadro de Filiación del Capítulo ${chapterInlineName},`, { bold: true }),
          a8Run(
            ' donde se han presentado solicitudes para los Grados DeMolay de los siguientes forasteros:'
          ),
        ],
      })
    );

    // 4. Unified 4-column candidate table (exact widths 1840 | 2856 | 1826 | 2876 twips, row height 1844 twips)
    const gridRows: TableRow[] = [];
    const totalRowsNeeded = Math.ceil(chunk.length / 2);
    for (let r = 0; r < totalRowsNeeded; r += 1) {
      const leftItem = chunk[r * 2];
      const rightItem = chunk[r * 2 + 1];
      const [leftPhoto, leftData] = buildA8PhotoAndDataCells(
        leftItem,
        A8_COL_WIDTHS[0],
        A8_COL_WIDTHS[1]
      );
      const [rightPhoto, rightData] = buildA8PhotoAndDataCells(
        rightItem,
        A8_COL_WIDTHS[2],
        A8_COL_WIDTHS[3]
      );
      gridRows.push(
        new TableRow({
          height: { value: 1844, rule: HeightRule.ATLEAST },
          cantSplit: true,
          children: [leftPhoto, leftData, rightPhoto, rightData],
        })
      );
    }

    children.push(
      new Table({
        layout: TableLayoutType.FIXED,
        width: { size: A8_TABLE_WIDTH, type: WidthType.DXA },
        columnWidths: A8_COL_WIDTHS,
        rows: gridRows,
      })
    );

    // 5. Closing paragraph with Balotaje date (exact verbatim text, Calisto MT Regular 11pt, NO yellow highlight)
    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { before: 220, after: 220, line: 276 },
        children: [
          a8Run(
            `Asimismo, informamos que el Balotaje está programado para el día ${balotajeDateText}. Toda información proporcionada será recibida, evaluada y analizada bajo estricta reserva y confidencialidad.`
          ),
        ],
      })
    );

    // 6. Left-aligned "Atentamente," (exact PDF x=70.8pt)
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 40, after: 760, line: 260 },
        children: [a8Run('Atentamente,')],
      })
    );

    // 7. Regional Delegate signature block (exact bolding from PDF: Name Regular, Title & Order Bold)
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20, line: 260 },
        children: [a8Run('Q” T” HON Gerardo Santiago Domínguez De Alarcón', { bold: false })],
      })
    );
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20, line: 260 },
        children: [a8Run('Delegado Regional de Cochabamba', { bold: true })],
      })
    );
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 340, line: 260 },
        children: [a8Run('Orden DeMolay Bolivia', { bold: true })],
      })
    );

    // 8. Left-aligned CC: (Bold "CC:" + Regular " Departamentos de Bolivia; Archivo")
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: 0, line: 260 },
        children: [
          a8Run('CC:', { bold: true }),
          a8Run(' Departamentos de Bolivia; Archivo', { bold: false }),
        ],
      })
    );
  });

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: A8_FONT_SERIF,
            size: A8_SIZE_11PT,
            color: '000000',
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.PORTRAIT,
              width: 12240, // 8.500 in (exact PDF 612pt)
              height: 15840, // 11.000 in (exact PDF 792pt)
            },
            margin: {
              top: 1416, // 70.8pt (2.5 cm, exact PDF)
              bottom: 1200, // 60pt
              left: 1416, // 70.8pt (2.5 cm, exact PDF)
              right: 1426, // 71.3pt (2.5 cm, exact PDF)
            },
          },
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return {
    key: 'a8_docx',
    docType: 'a8_docx',
    fileName: 'Cuadro de Filiación. (📄A-8-CUADRO DE FILIACIÓN).docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer,
  };
}

/**
 * Genera el PDF consolidado de Fotocopias de Cédula de Identidad:
 * una hoja tamaño Carta por forastero con el ANVERSO arriba y el REVERSO abajo,
 * manteniendo proporciones originales y legibilidad completa sin recortar contenido.
 */
export async function generateIdentityCardsPdf(
  items: BalotajeCandidateWithMedia[],
  chapter: OfficialChapterSpec
): Promise<GeneratedBalotajeOutputFile> {
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const pageWidth = 612; // Letter width pt
  const pageHeight = 792; // Letter height pt
  const marginX = 54;
  const contentWidth = pageWidth - marginX * 2;

  for (const item of items) {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    const fullName = formatForasteroFullName(item.entity);
    const ciFormatted = formatForasteroCI(item.entity.ciNumber, item.entity.ciComplement);

    // Header
    page.drawText('FOTOCOPIA DE CÉDULA DE IDENTIDAD — PROCESO DE BALOTAJE', {
      x: marginX,
      y: pageHeight - 48,
      size: 11,
      font: fontBold,
      color: rgb(0.06, 0.16, 0.33),
    });
    page.drawText(`${chapter.fullName}`, {
      x: marginX,
      y: pageHeight - 64,
      size: 9,
      font: fontReg,
      color: rgb(0.35, 0.4, 0.48),
    });
    page.drawText(`Forastero: ${fullName}${ciFormatted ? `   |   CI: ${ciFormatted}` : ''}`, {
      x: marginX,
      y: pageHeight - 82,
      size: 10.5,
      font: fontBold,
      color: rgb(0.08, 0.09, 0.12),
    });

    page.drawLine({
      start: { x: marginX, y: pageHeight - 92 },
      end: { x: pageWidth - marginX, y: pageHeight - 92 },
      thickness: 0.8,
      color: rgb(0.75, 0.79, 0.85),
    });

    const drawSideBox = async (
      label: string,
      topY: number,
      boxHeight: number,
      buffer?: Buffer,
      ext?: 'png' | 'jpeg'
    ) => {
      page.drawText(label, {
        x: marginX,
        y: topY,
        size: 10,
        font: fontBold,
        color: rgb(0.06, 0.16, 0.33),
      });

      const rectY = topY - 12 - boxHeight;
      page.drawRectangle({
        x: marginX,
        y: rectY,
        width: contentWidth,
        height: boxHeight,
        borderColor: rgb(0.78, 0.82, 0.88),
        borderWidth: 1,
        color: rgb(0.98, 0.99, 1),
      });

      if (buffer) {
        const embedded =
          ext === 'png' ? await pdfDoc.embedPng(buffer) : await pdfDoc.embedJpg(buffer);
        const dims = embedded.scale(1);
        const pad = 14;
        const maxW = contentWidth - pad * 2;
        const maxH = boxHeight - pad * 2;
        const scale = Math.min(maxW / dims.width, maxH / dims.height);
        const drawW = dims.width * scale;
        const drawH = dims.height * scale;
        const drawX = marginX + (contentWidth - drawW) / 2;
        const drawY = rectY + (boxHeight - drawH) / 2;

        page.drawImage(embedded, {
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
        });
      } else {
        page.drawText('Imagen no adjuntada', {
          x: marginX + contentWidth / 2 - 48,
          y: rectY + boxHeight / 2 - 4,
          size: 10,
          font: fontReg,
          color: rgb(0.55, 0.6, 0.68),
        });
      }
    };

    // Anverso first (top half), Reverso second (bottom half)
    await drawSideBox(
      '1. ANVERSO — Cédula de Identidad',
      pageHeight - 118,
      275,
      item.media.ciAnversoBuffer,
      item.media.ciAnversoExt
    );

    await drawSideBox(
      '2. REVERSO — Cédula de Identidad',
      pageHeight - 435,
      275,
      item.media.ciReversoBuffer,
      item.media.ciReversoExt
    );
  }

  const pdfBytes = await pdfDoc.save();
  return {
    key: 'ci_pdf',
    docType: 'ci_pdf',
    fileName: 'Fotocopia de Cédula de Identidad.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(pdfBytes),
  };
}

export async function generateAllBalotajeDocuments(
  items: BalotajeCandidateWithMedia[],
  chapterId: string,
  balotajeDateIso: string
): Promise<GeneratedBalotajeOutputFile[]> {
  const chapter = OFFICIAL_CHAPTERS[chapterId];
  if (!chapter) {
    throw new Error('Capítulo no reconocido para generar documentos de balotaje.');
  }

  const [a7Zip, a8Docx, ciPdf] = await Promise.all([
    generateA7ZipBundle(items, chapter),
    generateA8CuadroDocx(items, chapter, balotajeDateIso),
    generateIdentityCardsPdf(items, chapter),
  ]);

  return [a7Zip, a8Docx, ciPdf];
}
