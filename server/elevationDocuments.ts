import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import ExcelJS from 'exceljs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const FORM10_TEMPLATE_CANDIDATES = [
  path.resolve(ROOT_DIR, 'data', 'templates', 'A-1-form_10.pdf'),
  path.resolve(ROOT_DIR, 'public', 'assets', 'aistudio', 'A-1-form_10_1984bc59.pdf'),
];
const A6_ASSETS_DIR = path.resolve(ROOT_DIR, 'data', 'templates', 'a6-assets');
const FALLBACK_LOGO_PNG = path.resolve(ROOT_DIR, 'public', 'assets', 'logo-demolay-cochabamba.png');

export interface OfficialChapterSpec {
  id: string;
  shortName: string;
  fullName: string;
  number: string;
  a6Label: string;
  city: string;
  state: string;
  defaultPccName: string;
}

export const OFFICIAL_CHAPTERS: Record<string, OfficialChapterSpec> = {
  'cap-primax-75003': {
    id: 'cap-primax-75003',
    shortName: 'Primax Cochabamba 319',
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

export interface ElevationAuthContext {
  uid: string;
  displayName: string;
  role: string;
  roleLabel: string;
  chapterId: string;
  chapter: OfficialChapterSpec;
  pccName: string;
}

export interface ElevationCandidate {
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
  birthDate: string; // YYYY-MM-DD
  initiationDate: string; // YYYY-MM-DD
  elevationDate: string; // YYYY-MM-DD
  examScore: number; // 0..100
}

export interface ElevationModuleData {
  day: number;
  month: number;
  year: number;
  time: string;
  instructorName: string;
  attendeeIds: string[];
  absentSisterChapter?: string;
}

export interface ElevationExamData {
  day: number;
  month: number;
  year: number;
  time: string;
  examinerName: string;
}

export interface ElevationDepositData {
  date: string; // YYYY-MM-DD
  time: string;
  city: string;
  receiptNumber: string;
  amount: string;
  chapterId: string;
  responsibleName: string;
  receiptImageBuffer?: Buffer;
  receiptImageExt?: 'png' | 'jpeg';
}

export interface ValidatedElevationRequest {
  gestionTerm: 'I' | 'II';
  gestionYear: number;
  candidates: ElevationCandidate[];
  deposit: ElevationDepositData;
  modules: {
    normativa: ElevationModuleData;
    historia: ElevationModuleData;
    ritual: ElevationModuleData;
  };
  exam: ElevationExamData;
  signatureImageBuffer?: Buffer;
  signatureImageExt?: 'png' | 'jpeg';
}

export interface GeneratedDocArtifact {
  key: string;
  docType: 'a10' | 'a6' | 'informe';
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

const SPANISH_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SPANISH_WEEKDAYS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

const EN_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function parseIsoDateStrict(raw: string): { year: number; month: number; day: number } | null {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatMmDdYyyy(iso: string): string {
  const p = parseIsoDateStrict(iso);
  if (!p) return '';
  return `${String(p.month).padStart(2, '0')}/${String(p.day).padStart(2, '0')}/${p.year}`;
}

function formatA6Date(iso: string): string {
  const p = parseIsoDateStrict(iso);
  if (!p) return iso;
  return `${String(p.day).padStart(2, '0')}-${EN_SHORT_MONTHS[p.month - 1]}-${String(p.year).slice(-2)}`;
}

function formatSpanishLongDate(year: number, month: number, day: number): string {
  const dt = new Date(Date.UTC(year, month - 1, day));
  const wd = SPANISH_WEEKDAYS[dt.getUTCDay()];
  const mn = SPANISH_MONTHS[month - 1] || '';
  return `${wd} ${String(day).padStart(2, '0')} de ${mn} ${year}`;
}

function toWinAnsiSafe(text: string): string {
  return text
    .replace(/[«»]/g, '"')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function splitFirstAndMiddleNames(nombres: string): { firstName: string; middleName: string } {
  const parts = nombres.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (parts.length === 0) return { firstName: '', middleName: '' };
  if (parts.length === 1) return { firstName: parts[0], middleName: '' };
  return {
    firstName: parts[0],
    middleName: parts.slice(1).join(' '),
  };
}

/**
 * Draws text fitted precisely inside an AcroForm widget rectangle, preserving
 * vertical baseline alignment and shrinking font cleanly if text is long.
 */
function drawTextInRect(
  page: PDFPage,
  font: PDFFont,
  rawText: string,
  rect: { x: number; y: number; w: number; h: number },
  options?: {
    maxSize?: number;
    minSize?: number;
    align?: 'left' | 'center';
    color?: ReturnType<typeof rgb>;
    padX?: number;
  }
) {
  const clean = toWinAnsiSafe(rawText.trim());
  if (!clean) return;

  const padX = options?.padX ?? 1.5;
  const maxWidth = Math.max(4, rect.w - padX * 2);
  const maxByHeight = Math.max(6, rect.h * 0.72);
  let size = Math.min(options?.maxSize ?? 11.5, maxByHeight);
  const minSize = options?.minSize ?? 5.5;

  while (size > minSize && font.widthOfTextAtSize(clean, size) > maxWidth) {
    size -= 0.35;
  }

  let output = clean;
  while (output.length > 3 && font.widthOfTextAtSize(output, size) > maxWidth) {
    output = output.slice(0, -1);
  }

  const textWidth = font.widthOfTextAtSize(output, size);
  const x =
    options?.align === 'center'
      ? rect.x + Math.max(padX, (rect.w - textWidth) / 2)
      : rect.x + padX;
  const baselineY = rect.y + Math.max(1.5, (rect.h - size * 0.72) / 2);

  page.drawText(output, {
    x,
    y: baselineY,
    size,
    font,
    color: options?.color ?? rgb(0.78, 0.1, 0.08),
  });
}

function drawCheckmarkInRect(
  page: PDFPage,
  rect: { x: number; y: number; w: number; h: number },
  color = rgb(0.78, 0.1, 0.08)
) {
  const x1 = rect.x + rect.w * 0.18;
  const y1 = rect.y + rect.h * 0.48;
  const x2 = rect.x + rect.w * 0.44;
  const y2 = rect.y + rect.h * 0.18;
  const x3 = rect.x + rect.w * 0.86;
  const y3 = rect.y + rect.h * 0.84;

  page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 1.5, color });
  page.drawLine({ start: { x: x2, y: y2 }, end: { x: x3, y: y3 }, thickness: 1.5, color });
}

function findExistingForm10Template(): string {
  for (const candidate of FORM10_TEMPLATE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    'No se encontró la plantilla oficial del Formulario 10 (A-1-form_10.pdf) en el servidor.'
  );
}

/**
 * Generates Form 10 (A-1 form_10) PDFs using the EXACT official A-1-form_10.pdf template.
 * - Preserves Page 1 visual structure and leaves Page 2 100% untouched.
 * - Uses the exact measured AcroForm widget rectangles from the official filled reference
 *   (ELEVACION.PARTE1A-1-form_10), flattened into clean crisp vector text/checkmarks so every
 *   PDF viewer renders identically without font/AcroForm glitches.
 * - First line signer / ID# left blank (per §4).
 * - Groups max 4 brothers per PDF => ceil(N / 4) PDFs.
 */
export async function generateForm10Pdfs(
  reqData: ValidatedElevationRequest,
  authCtx: ElevationAuthContext
): Promise<GeneratedDocArtifact[]> {
  const templatePath = findExistingForm10Template();
  const templateBytes = fs.readFileSync(templatePath);

  const chunks: ElevationCandidate[][] = [];
  for (let i = 0; i < reqData.candidates.length; i += 4) {
    chunks.push(reqData.candidates.slice(i, i + 4));
  }

  // Exact crimson ink color matching the official filled reference PDF DA (1 0 0 rg)
  const formInk = rgb(0.78, 0.1, 0.08);
  const firstElevYear2Digit = String(
    parseIsoDateStrict(reqData.candidates[0]?.elevationDate || '')?.year || reqData.gestionYear
  ).slice(-2);

  const artifacts: GeneratedDocArtifact[] = [];

  for (let docIdx = 0; docIdx < chunks.length; docIdx += 1) {
    const batch = chunks[docIdx];
    const pdfDoc = await PDFDocument.load(templateBytes);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const page0 = pdfDoc.getPage(0);
    // Remove interactive AcroForm annotations after reading exact geometry so output is cleanly flattened
    page0.node.delete(PDFName.of('Annots'));
    pdfDoc.catalog.delete(PDFName.of('AcroForm'));

    // Header fields — exact rects measured from A-1-form_10.pdf
    drawTextInRect(
      page0,
      fontRegular,
      authCtx.chapter.shortName,
      { x: 30.23, y: 699.31, w: 150.0, h: 16.88 },
      { maxSize: 11.5, align: 'center', color: formInk }
    );
    drawTextInRect(
      page0,
      fontRegular,
      authCtx.chapter.number,
      { x: 275.77, y: 699.78, w: 56.99, h: 15.02 },
      { maxSize: 10.5, align: 'left', color: formInk }
    );
    drawTextInRect(
      page0,
      fontRegular,
      authCtx.chapter.city,
      { x: 64.64, y: 680.71, w: 109.54, h: 16.88 },
      { maxSize: 11.5, align: 'left', color: formInk }
    );
    drawTextInRect(
      page0,
      fontRegular,
      authCtx.chapter.state,
      { x: 188.77, y: 680.78, w: 109.54, h: 16.88 },
      { maxSize: 11.5, align: 'left', color: formInk }
    );
    drawTextInRect(
      page0,
      fontRegular,
      String(reqData.candidates.length),
      { x: 430.82, y: 658.2, w: 41.01, h: 18.27 },
      { maxSize: 13.5, align: 'center', color: formInk }
    );
    drawTextInRect(
      page0,
      fontRegular,
      firstElevYear2Digit,
      { x: 492.96, y: 579.24, w: 37.32, h: 12.93 },
      { maxSize: 9.5, align: 'left', color: formInk }
    );

    const STEP_Y = 134.417;

    // Preserve the exact thin black checkbox borders for YES / NO across all 4 slots
    for (let slotIdx = 0; slotIdx < 4; slotIdx += 1) {
      const yOff = slotIdx * STEP_Y;
      page0.drawRectangle({
        x: 249.86,
        y: 470.45 - yOff,
        width: 11.07,
        height: 10.02,
        borderColor: rgb(0, 0, 0),
        borderWidth: 0.65,
      });
      page0.drawRectangle({
        x: 283.07,
        y: 470.45 - yOff,
        width: 10.54,
        height: 10.02,
        borderColor: rgb(0, 0, 0),
        borderWidth: 0.65,
      });
    }

    batch.forEach((cand, slotIdx) => {
      const yOff = slotIdx * STEP_Y;
      const lastNames = `${cand.apellidoPaterno} ${cand.apellidoMaterno}`.trim();
      const { firstName, middleName } = splitFirstAndMiddleNames(cand.nombres);

      // Name row: LAST NAME | FIRST NAME | MIDDLE NAME
      drawTextInRect(
        page0,
        fontRegular,
        lastNames,
        { x: 90.14, y: 538.45 - yOff, w: 72.74, h: 18.98 },
        { maxSize: 10.5, minSize: 5.8, align: 'center', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        firstName,
        { x: 164.99, y: 537.92 - yOff, w: 72.74, h: 19.5 },
        { maxSize: 11.5, minSize: 6.2, align: 'center', color: formInk }
      );
      if (middleName) {
        drawTextInRect(
          page0,
          fontRegular,
          middleName,
          { x: 238.79, y: 538.45 - yOff, w: 73.27, h: 19.5 },
          { maxSize: 11.5, minSize: 6.2, align: 'center', color: formInk }
        );
      }

      // Candidate Mailing Address, City/State/Zip, E-Mail
      drawTextInRect(
        page0,
        fontRegular,
        cand.mailingAddress,
        { x: 42.7, y: 517.37 - yOff, w: 298.88, h: 19.5 },
        { maxSize: 11.5, minSize: 6.5, align: 'left', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        cand.location,
        { x: 78.01, y: 503.13 - yOff, w: 264.09, h: 13.18 },
        { maxSize: 9.5, minSize: 6.0, align: 'left', color: formInk, padX: 3.5 }
      );
      drawTextInRect(
        page0,
        fontRegular,
        cand.email,
        { x: 42.17, y: 491.54 - yOff, w: 299.93, h: 11.07 },
        { maxSize: 8.2, minSize: 5.8, align: 'left', color: formInk }
      );

      // Right-hand Dates strictly MM/DD/YYYY
      drawTextInRect(
        page0,
        fontRegular,
        formatMmDdYyyy(cand.birthDate),
        { x: 348.43, y: 503.13 - yOff, w: 69.58, h: 25.83 },
        { maxSize: 11.5, minSize: 7.5, align: 'center', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        formatMmDdYyyy(cand.initiationDate),
        { x: 432.77, y: 503.13 - yOff, w: 70.11, h: 25.83 },
        { maxSize: 11.5, minSize: 7.5, align: 'center', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        formatMmDdYyyy(cand.elevationDate),
        { x: 519.75, y: 503.13 - yOff, w: 70.11, h: 25.83 },
        { maxSize: 11.5, minSize: 7.5, align: 'center', color: formInk }
      );

      // Parent's Name + Father Senior DeMolay YES/NO checkbox
      drawTextInRect(
        page0,
        fontRegular,
        cand.parentFullName,
        { x: 63.78, y: 470.45 - yOff, w: 169.73, h: 19.5 },
        { maxSize: 11.0, minSize: 6.2, align: 'left', color: formInk }
      );
      if (cand.parentIsSeniorDeMolay) {
        drawCheckmarkInRect(
          page0,
          { x: 249.86, y: 470.45 - yOff, w: 11.07, h: 10.02 },
          formInk
        );
      } else {
        drawCheckmarkInRect(
          page0,
          { x: 283.07, y: 470.45 - yOff, w: 10.54, h: 10.02 },
          formInk
        );
      }

      // Parent Mailing Address, City/State/Zip, E-Mail, Phone
      drawTextInRect(
        page0,
        fontRegular,
        cand.parentMailingAddress,
        { x: 42.7, y: 450.42 - yOff, w: 298.88, h: 18.45 },
        { maxSize: 11.5, minSize: 6.5, align: 'left', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        cand.parentLocation,
        { x: 78.01, y: 437.24 - yOff, w: 264.09, h: 12.12 },
        { maxSize: 9.0, minSize: 6.0, align: 'left', color: formInk, padX: 3.5 }
      );
      drawTextInRect(
        page0,
        fontRegular,
        cand.parentEmail,
        { x: 41.64, y: 424.59 - yOff, w: 122.29, h: 11.07 },
        { maxSize: 7.8, minSize: 5.5, align: 'left', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        cand.parentPhone,
        { x: 219.28, y: 424.59 - yOff, w: 122.82, h: 10.54 },
        { maxSize: 7.8, minSize: 5.8, align: 'left', color: formInk }
      );
    });

    const pdfBytes = await pdfDoc.save();
    const suffix = docIdx === 0 ? '' : ` (${docIdx + 1})`;
    artifacts.push({
      key: `a10-${docIdx + 1}`,
      docType: 'a10',
      fileName: `Formulario 10 (📄A-1 form_10)${suffix}.pdf`,
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBytes),
    });
  }

  return artifacts;
}

/**
 * Generates editable Excel (.xlsx) faithfully reproducing A-6-CONTROL DE DEPÓSITOS
 * and the official filled reference 75022-Elevacion-Control-Depositos.pdf:
 * - Official 3 header images extracted from A-6-CONTROL_DE_DEP_SITOS_72650d57.pdf
 * - Row 5: Crimson title CONTROL DE DEPÓSITOS on white background (A5:M5)
 * - Row 6: Golden-yellow (#F2C21A) DATOS PAPELETA DEPOSITO, DETALLE, and exact rotated columns:
 *   DM Card | CASTILLO | INICIACION | ELEVACION | CABALLERIA | CHEVALIER | Consultor | SEGURO
 * - Row 7: Fecha depósito merged A7:A8 & B7:B8; C7=Ap. Paterno, D7=Ap. Materno, E7=Nombres, F7:M7=Marcar con una "x"
 * - Candidate rows start at Row 8: C=Ap. Paterno, D=Ap. Materno, E=Nombres, I='x' ONLY
 * - Concepto in A20:B22: Derecho por Elevación x #<N>
 * - Right-hand receipt box in N5:Q<boxEndRow> with embedded receipt image («Colar papeleta de depósito aquí»)
 */
export async function generateFormA6Excel(
  reqData: ValidatedElevationRequest,
  authCtx: ElevationAuthContext
): Promise<GeneratedDocArtifact> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portal Institucional DeMolay Cochabamba';
  wb.created = new Date();

  const ws = wb.addWorksheet('Control de Depósitos', {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 1 as ExcelJS.PaperSize, // Letter
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    },
  });

  // Column widths A..Q (17 columns matching exact visual proportions of A-6 PDF)
  const colWidths = [15.5, 25, 16, 16, 19, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 13.5, 13.5, 13.5, 13.5];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // Official golden-yellow fill from A-6-CONTROL_DE_DEP_SITOS_72650d57.pdf
  const goldFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF2C21A' },
  };
  const thinBorder: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF000000' } };
  const medBorder: Partial<ExcelJS.Border> = { style: 'medium', color: { argb: 'FF000000' } };

  // Header rows 1..4 (logos + spacer)
  ws.getRow(1).height = 24;
  ws.getRow(2).height = 24;
  ws.getRow(3).height = 24;
  ws.getRow(4).height = 10;

  const tryAddAssetLogo = (
    fileName: string,
    tl: { col: number; row: number },
    br: { col: number; row: number }
  ) => {
    const full = path.resolve(A6_ASSETS_DIR, fileName);
    if (!full.startsWith(A6_ASSETS_DIR + path.sep) || !fs.existsSync(full)) return false;
    const imgId = wb.addImage({
      buffer: fs.readFileSync(full) as unknown as ExcelJS.Buffer,
      extension: 'jpeg',
    });
    ws.addImage(imgId, { tl, br, editAs: 'oneCell' } as unknown as ExcelJS.ImageRange);
    return true;
  };

  const hasLeftLogo = tryAddAssetLogo('img_26.jpg', { col: 0.12, row: 0.18 }, { col: 1.72, row: 3.35 });
  const hasCenterBanner = tryAddAssetLogo('img_25.jpg', { col: 2.35, row: 0.12 }, { col: 12.1, row: 3.45 });
  const hasRightLogo = tryAddAssetLogo('img_30.jpg', { col: 15.15, row: 0.08 }, { col: 16.82, row: 3.55 });

  if (!hasLeftLogo && fs.existsSync(FALLBACK_LOGO_PNG)) {
    const logoId = wb.addImage({
      buffer: fs.readFileSync(FALLBACK_LOGO_PNG) as unknown as ExcelJS.Buffer,
      extension: 'png',
    });
    ws.addImage(logoId, {
      tl: { col: 0.2, row: 0.1 },
      br: { col: 1.4, row: 3.4 },
      editAs: 'oneCell',
    } as unknown as ExcelJS.ImageRange);
  }
  if (!hasCenterBanner) {
    ws.mergeCells('C1:M2');
    ws.getCell('C1').value = 'Oficialía Ejecutiva para Bolivia';
    ws.getCell('C1').font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FF1E293B' } };
    ws.getCell('C1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('C3:M3');
    ws.getCell('C3').value = 'Región IX – Jurisdiccción 075';
    ws.getCell('C3').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF334155' } };
    ws.getCell('C3').alignment = { horizontal: 'center', vertical: 'middle' };
  }
  if (!hasRightLogo) {
    ws.mergeCells('O1:Q3');
    ws.getCell('O1').value = `N° ${authCtx.chapter.number}`;
    ws.getCell('O1').font = { name: 'Calibri', size: 11, bold: true };
    ws.getCell('O1').alignment = { horizontal: 'center', vertical: 'middle' };
  }

  // Row 5: Crimson title CONTROL DE DEPÓSITOS on white background (A5:M5)
  ws.getRow(5).height = 25;
  ws.mergeCells('A5:M5');
  const titleCell = ws.getCell('A5');
  titleCell.value = 'CONTROL DE DEPÓSITOS';
  titleCell.font = { name: 'Arial', size: 15, bold: true, color: { argb: 'FFB91C1C' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = 1; c <= 13; c += 1) {
    ws.getCell(5, c).border = {
      top: medBorder,
      bottom: medBorder,
      left: c === 1 ? medBorder : undefined,
      right: c === 13 ? medBorder : undefined,
    };
  }

  // Row 6: DATOS PAPELETA DEPOSITO | DETALLE | 8 Vertical Official Columns
  ws.getRow(6).height = 72;
  ws.mergeCells('A6:B6');
  const datosHdr = ws.getCell('A6');
  datosHdr.value = 'DATOS PAPELETA DEPOSITO';
  datosHdr.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF000000' } };
  datosHdr.alignment = { horizontal: 'center', vertical: 'middle' };
  datosHdr.fill = goldFill;

  ws.mergeCells('C6:E6');
  const detalleHdr = ws.getCell('C6');
  detalleHdr.value = 'DETALLE';
  detalleHdr.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF000000' } };
  detalleHdr.alignment = { horizontal: 'center', vertical: 'middle' };
  detalleHdr.fill = goldFill;

  // EXACT 8 rotated vertical column headers from A-6-CONTROL_DE_DEP_SITOS_72650d57.pdf
  const rotatedCols = [
    'DM Card',
    'CASTILLO',
    'INICIACION',
    'ELEVACION',
    'CABALLERIA',
    'CHEVALIER',
    'Consultor',
    'SEGURO',
  ];
  rotatedCols.forEach((label, idx) => {
    const cell = ws.getCell(6, 6 + idx);
    cell.value = label;
    cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: 'center', vertical: 'bottom', textRotation: 90 };
    cell.fill = goldFill;
  });

  for (let c = 1; c <= 13; c += 1) {
    ws.getCell(6, c).border = {
      top: medBorder,
      bottom: thinBorder,
      left: c === 1 || c === 3 || c === 6 ? medBorder : thinBorder,
      right: c === 13 ? medBorder : thinBorder,
    };
  }

  // Row 7: Ap. Paterno | Ap. Materno | Nombres | Marcar con una "x"
  // Meanwhile A7:A8 = Fecha depósito, B7:B8 = deposit date value
  ws.getRow(7).height = 17;
  ws.getRow(8).height = 22;

  const depositChapterSpec = OFFICIAL_CHAPTERS[reqData.deposit.chapterId] || authCtx.chapter;

  ws.mergeCells('A7:A8');
  const fechaLbl = ws.getCell('A7');
  fechaLbl.value = 'Fecha depósito';
  fechaLbl.font = { name: 'Arial', size: 9.5, bold: false, color: { argb: 'FF000000' } };
  fechaLbl.alignment = { horizontal: 'center', vertical: 'middle' };
  fechaLbl.fill = goldFill;

  ws.mergeCells('B7:B8');
  const fechaVal = ws.getCell('B7');
  fechaVal.value = formatA6Date(reqData.deposit.date);
  fechaVal.font = { name: 'Arial', size: 9.5, color: { argb: 'FF000000' } };
  fechaVal.alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell(7, 1).border = { top: thinBorder, left: medBorder, right: thinBorder };
  ws.getCell(8, 1).border = { bottom: thinBorder, left: medBorder, right: thinBorder };
  ws.getCell(7, 2).border = { top: thinBorder, left: thinBorder, right: medBorder };
  ws.getCell(8, 2).border = { bottom: thinBorder, left: thinBorder, right: medBorder };

  const subHeaders: Array<[number, string]> = [
    [3, 'Ap. Paterno'],
    [4, 'Ap. Materno'],
    [5, 'Nombres'],
  ];
  subHeaders.forEach(([col, text]) => {
    const cell = ws.getCell(7, col);
    cell.value = text;
    cell.font = { name: 'Arial', size: 9, bold: false, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.fill = goldFill;
    cell.border = {
      top: thinBorder,
      bottom: thinBorder,
      left: col === 3 ? medBorder : thinBorder,
      right: thinBorder,
    };
  });

  ws.mergeCells('F7:M7');
  const markCell = ws.getCell('F7');
  markCell.value = 'Marcar con una "x"';
  markCell.font = { name: 'Arial', size: 8.5, bold: false, color: { argb: 'FF000000' } };
  markCell.alignment = { horizontal: 'center', vertical: 'middle' };
  markCell.fill = goldFill;
  for (let c = 6; c <= 13; c += 1) {
    ws.getCell(7, c).border = {
      top: thinBorder,
      bottom: thinBorder,
      left: c === 6 ? medBorder : undefined,
      right: c === 13 ? medBorder : undefined,
    };
  }

  // Left-side deposit metadata rows 9..16
  const leftFields: Array<{ row: number; label: string; value: string }> = [
    { row: 9, label: 'Hora', value: reqData.deposit.time },
    { row: 10, label: 'Ciudad', value: reqData.deposit.city || 'Cochabamba' },
    { row: 11, label: 'No. Compbte', value: reqData.deposit.receiptNumber },
    { row: 12, label: 'Monto', value: reqData.deposit.amount },
    { row: 13, label: 'Castillo', value: '' },
    { row: 14, label: 'Capítulo', value: depositChapterSpec.a6Label },
    { row: 15, label: 'Priorato', value: '' },
    { row: 16, label: 'Corte', value: '' },
  ];

  leftFields.forEach(({ row, label, value }) => {
    ws.getRow(row).height = 19.5;
    const lblCell = ws.getCell(row, 1);
    lblCell.value = label;
    lblCell.font = { name: 'Arial', size: 9.5, color: { argb: 'FF000000' } };
    lblCell.alignment = { horizontal: 'center', vertical: 'middle' };
    lblCell.fill = goldFill;
    lblCell.border = { top: thinBorder, bottom: thinBorder, left: medBorder, right: thinBorder };

    const valCell = ws.getCell(row, 2);
    valCell.value = value;
    valCell.font = { name: 'Arial', size: 9.5, color: { argb: 'FF000000' } };
    valCell.alignment = { horizontal: 'center', vertical: 'middle' };
    valCell.border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: medBorder };
  });

  // Responsable (Rows 17-18)
  ws.getRow(17).height = 19;
  ws.mergeCells('A17:B17');
  ws.getCell('A17').value = 'Responsable';
  ws.getCell('A17').font = { name: 'Arial', size: 9.5, color: { argb: 'FF000000' } };
  ws.getCell('A17').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('A17').fill = goldFill;
  ws.getCell('A17').border = { top: thinBorder, bottom: thinBorder, left: medBorder };
  ws.getCell('B17').border = { top: thinBorder, bottom: thinBorder, right: medBorder };

  ws.getRow(18).height = 20;
  ws.mergeCells('A18:B18');
  ws.getCell('A18').value = reqData.deposit.responsibleName || authCtx.displayName;
  ws.getCell('A18').font = { name: 'Arial', size: 9.5, color: { argb: 'FF000000' } };
  ws.getCell('A18').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('A18').border = { top: thinBorder, bottom: medBorder, left: medBorder };
  ws.getCell('B18').border = { top: thinBorder, bottom: medBorder, right: medBorder };

  // Concepto (Rows 19-22)
  ws.getRow(19).height = 18;
  ws.mergeCells('A19:B19');
  ws.getCell('A19').value = 'Concepto';
  ws.getCell('A19').font = { name: 'Arial', size: 9.5, color: { argb: 'FF000000' } };
  ws.getCell('A19').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('A19').fill = goldFill;
  ws.getCell('A19').border = { top: medBorder, bottom: thinBorder, left: medBorder };
  ws.getCell('B19').border = { top: medBorder, bottom: thinBorder, right: medBorder };

  ws.getRow(20).height = 20;
  ws.getRow(21).height = 20;
  ws.getRow(22).height = 20;
  ws.mergeCells('A20:B22');
  const concVal = ws.getCell('A20');
  concVal.value = `Derecho por Elevación x #${reqData.candidates.length}`;
  concVal.font = { name: 'Arial', size: 9.5, color: { argb: 'FF000000' } };
  concVal.alignment = { horizontal: 'center', vertical: 'top', wrapText: true };
  for (let r = 20; r <= 22; r += 1) {
    ws.getCell(r, 1).border = { left: medBorder, bottom: r === 22 ? medBorder : undefined };
    ws.getCell(r, 2).border = { right: medBorder, bottom: r === 22 ? medBorder : undefined };
  }

  // Candidate rows: start at Row 8; C = Ap. Paterno, D = Ap. Materno, E = Nombres, I = 'x' ONLY
  const totalDetailRows = Math.max(11, reqData.candidates.length);
  const lastTableRow = 7 + totalDetailRows;

  for (let i = 0; i < totalDetailRows; i += 1) {
    const r = 8 + i;
    if (r > 22) ws.getRow(r).height = 19.5;
    const cand = reqData.candidates[i];
    const isLast = r === lastTableRow;

    if (cand) {
      ws.getCell(r, 3).value = cand.apellidoPaterno;
      ws.getCell(r, 4).value = cand.apellidoMaterno;
      ws.getCell(r, 5).value = cand.nombres;
      ws.getCell(r, 9).value = 'x';
    }

    for (let c = 3; c <= 13; c += 1) {
      const cell = ws.getCell(r, c);
      cell.font = { name: 'Arial', size: 9.5, bold: false, color: { argb: 'FF000000' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: thinBorder,
        bottom: isLast ? medBorder : thinBorder,
        left: c === 3 || c === 6 ? medBorder : thinBorder,
        right: c === 13 ? medBorder : thinBorder,
      };
    }
  }

  // Right-side receipt box N5:Q<boxEndRow> («Colar papeleta de depósito aquí»)
  const boxEndRow = Math.max(18, lastTableRow);
  ws.mergeCells(5, 14, boxEndRow, 17);
  const receiptBoxCell = ws.getCell(5, 14);
  receiptBoxCell.value = reqData.deposit.receiptImageBuffer
    ? ''
    : 'Colar papeleta de depósito aquí';
  receiptBoxCell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF000000' } };
  receiptBoxCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

  for (let r = 5; r <= boxEndRow; r += 1) {
    for (let c = 14; c <= 17; c += 1) {
      ws.getCell(r, c).border = {
        top: r === 5 ? medBorder : undefined,
        bottom: r === boxEndRow ? medBorder : undefined,
        left: c === 14 ? medBorder : undefined,
        right: c === 17 ? medBorder : undefined,
      };
    }
  }

  if (reqData.deposit.receiptImageBuffer && reqData.deposit.receiptImageExt) {
    const receiptImgId = wb.addImage({
      buffer: reqData.deposit.receiptImageBuffer as unknown as ExcelJS.Buffer,
      extension: reqData.deposit.receiptImageExt,
    });
    ws.addImage(receiptImgId, {
      tl: { col: 13.15, row: 4.15 },
      br: { col: 16.85, row: boxEndRow - 0.15 },
      editAs: 'oneCell',
    } as unknown as ExcelJS.ImageRange);
  }

  const xlsxArrayBuf = await wb.xlsx.writeBuffer();
  return {
    key: 'a6-excel',
    docType: 'a6',
    fileName: 'Control de Depósitos + Comprobante (📄A-6-CONTROL DE DEPÓSITOS).xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(xlsxArrayBuf),
  };
}

/**
 * Generates editable Word (.docx) reproducing FORMATO Informe de Instrucción.pdf
 * faithfully in typography (Times New Roman 11.5pt/12pt), exact phrasing, bullet hierarchy,
 * plain black-bordered table, and centered signature block — with zero [brackets], zero yellow
 * highlights, and without the bottom template instruction note.
 */
export async function generateInstructionReportDocx(
  reqData: ValidatedElevationRequest,
  authCtx: ElevationAuthContext
): Promise<GeneratedDocArtifact> {
  const FONT = 'Times New Roman';
  const SIZE_BODY = 23; // 11.5pt matching classic Word Times New Roman
  const SIZE_TABLE = 22; // 11pt

  const now = new Date();
  const todayStr = `Campamento de Cochabamba, ${String(now.getDate()).padStart(2, '0')} de ${
    SPANISH_MONTHS[now.getMonth()]
  } ${now.getFullYear()}`;
  const candidateMap = new Map(reqData.candidates.map((c) => [c.id, c]));

  const formatCandidateName = (c: ElevationCandidate) =>
    `${c.nombres} ${c.apellidoPaterno} ${c.apellidoMaterno}`.trim();

  const buildModuleSection = (
    titleUpper: string,
    mod: ElevationModuleData
  ): Paragraph[] => {
    const dateText = formatSpanishLongDate(mod.year, mod.month, mod.day);
    const attendeeSet = new Set(mod.attendeeIds);
    const attendees = reqData.candidates.filter((c) => attendeeSet.has(c.id));
    const absentees = reqData.candidates.filter((c) => !attendeeSet.has(c.id));

    const paras: Paragraph[] = [
      new Paragraph({
        indent: { left: 360, hanging: 240 },
        spacing: { before: 160, after: 80 },
        children: [
          new TextRun({ text: '•   ', font: FONT, size: SIZE_BODY, bold: true }),
          new TextRun({ text: titleUpper, font: FONT, size: SIZE_BODY, bold: true }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { left: 360 },
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: `La instrucción se llevó a cabo el día ${dateText} en hrs. ${mod.time}, la instrucción fue gentilmente dirigida por el H” ${mod.instructorName}.`,
            font: FONT,
            size: SIZE_BODY,
          }),
        ],
      }),
      new Paragraph({
        indent: { left: 360 },
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: 'Estuvieron presentes los hermanos:',
            font: FONT,
            size: SIZE_BODY,
          }),
        ],
      }),
    ];

    if (attendees.length > 0) {
      attendees.forEach((cand) => {
        paras.push(
          new Paragraph({
            indent: { left: 900, hanging: 240 },
            spacing: { after: 30 },
            children: [
              new TextRun({ text: '○   ', font: FONT, size: SIZE_BODY }),
              new TextRun({ text: formatCandidateName(cand), font: FONT, size: SIZE_BODY }),
            ],
          })
        );
      });
    } else {
      paras.push(
        new Paragraph({
          indent: { left: 900 },
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: 'Sin asistentes registrados en esta sesión capitular.',
              font: FONT,
              size: SIZE_BODY,
              italics: true,
            }),
          ],
        })
      );
    }

    if (mod.absentSisterChapter && absentees.length > 0) {
      const absentNames = absentees.map(formatCandidateName).join(', ');
      const plural = absentees.length > 1;
      paras.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: { left: 600 },
          spacing: { before: 80, after: 80 },
          children: [
            new TextRun({ text: 'NOTA: ', font: FONT, size: SIZE_BODY, bold: true }),
            new TextRun({
              text: plural
                ? `Los HH” ${absentNames} no pudieron estar presentes, sin embargo, fueron capacitados en la instrucción del módulo correspondiente del capítulo hermano ${mod.absentSisterChapter}.`
                : `El H” ${absentNames} no pudo estar presente, sin embargo, fue capacitado en la instrucción del módulo correspondiente del capítulo hermano ${mod.absentSisterChapter}.`,
              font: FONT,
              size: SIZE_BODY,
            }),
          ],
        })
      );
    }

    return paras;
  };

  const blackBorder = {
    style: BorderStyle.SINGLE,
    size: 6,
    color: '000000',
  };
  const cellBorders = {
    top: blackBorder,
    bottom: blackBorder,
    left: blackBorder,
    right: blackBorder,
  };

  // Classic white-background black-bordered table matching Page 2 of FORMATO Informe de Instrucción.pdf
  const gradeTableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: 8, type: WidthType.PERCENTAGE },
          borders: cellBorders,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new TextRun({ text: 'N', font: FONT, size: SIZE_TABLE, bold: true })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 70, type: WidthType.PERCENTAGE },
          borders: cellBorders,
          children: [
            new Paragraph({
              alignment: AlignmentType.LEFT,
              indent: { left: 80 },
              children: [
                new TextRun({ text: 'Nombre Completo', font: FONT, size: SIZE_TABLE, bold: true }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 22, type: WidthType.PERCENTAGE },
          borders: cellBorders,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: 'Nota Final', font: FONT, size: SIZE_TABLE, bold: true }),
              ],
            }),
          ],
        }),
      ],
    }),
    ...reqData.candidates.map(
      (cand, idx) =>
        new TableRow({
          children: [
            new TableCell({
              borders: cellBorders,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: String(idx + 1), font: FONT, size: SIZE_TABLE })],
                }),
              ],
            }),
            new TableCell({
              borders: cellBorders,
              children: [
                new Paragraph({
                  indent: { left: 80 },
                  children: [
                    new TextRun({ text: formatCandidateName(cand), font: FONT, size: SIZE_TABLE }),
                  ],
                }),
              ],
            }),
            new TableCell({
              borders: cellBorders,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: `${cand.examScore}/100`,
                      font: FONT,
                      size: SIZE_TABLE,
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
    ),
  ];

  const signatureParagraphs: Paragraph[] = [];
  if (reqData.signatureImageBuffer && reqData.signatureImageExt) {
    signatureParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 180, after: 40 },
        children: [
          new ImageRun({
            data: reqData.signatureImageBuffer,
            type: reqData.signatureImageExt === 'png' ? 'png' : 'jpg',
            transformation: { width: 170, height: 64 },
          }),
        ],
      })
    );
  }
  signatureParagraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: reqData.signatureImageBuffer ? 0 : 420, after: 40 },
      children: [
        new TextRun({ text: '___________________________', font: FONT, size: SIZE_BODY }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [new TextRun({ text: authCtx.displayName, font: FONT, size: SIZE_BODY })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [new TextRun({ text: authCtx.roleLabel, font: FONT, size: SIZE_BODY })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: `Capítulo "${authCtx.chapter.shortName}" N° ${authCtx.chapter.number}`,
          font: FONT,
          size: SIZE_BODY,
        }),
      ],
    })
  );

  const examDateText = formatSpanishLongDate(reqData.exam.year, reqData.exam.month, reqData.exam.day);

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }, // Classic 1" margins
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 200 },
            children: [new TextRun({ text: todayStr, font: FONT, size: SIZE_BODY })],
          }),
          new Paragraph({
            spacing: { after: 20 },
            children: [new TextRun({ text: 'Q" T"', font: FONT, size: SIZE_BODY })],
          }),
          new Paragraph({
            spacing: { after: 20 },
            children: [new TextRun({ text: authCtx.pccName, font: FONT, size: SIZE_BODY })],
          }),
          new Paragraph({
            spacing: { after: 20 },
            children: [
              new TextRun({
                text: 'Presidente del Consejo Consultivo',
                font: FONT,
                size: SIZE_BODY,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 20 },
            children: [
              new TextRun({
                text: `Capítulo "${authCtx.chapter.shortName}" N° ${authCtx.chapter.number}`,
                font: FONT,
                size: SIZE_BODY,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 220 },
            children: [
              new TextRun({
                text: 'En el campamento de Cochabamba',
                font: FONT,
                size: SIZE_BODY,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `REF:. Informe de instrucción de hermanos iniciáticos – Gestión ${reqData.gestionTerm} – ${reqData.gestionYear}`,
                font: FONT,
                size: SIZE_BODY,
                bold: true,
                underline: { type: UnderlineType.SINGLE },
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: 'A tiempo de saludarlo y deseando que el Padre Celestial os colme de bendiciones, me dirigimos a vuestra persona por medio de la presente para dar a conocer el seguimiento en el proceso de la instrucción de los módulos de NORMATIVA Y PREMIACIONES, HISTORIA y RITUAL de los hermanos de grado Iniciatico:',
                font: FONT,
                size: SIZE_BODY,
              }),
            ],
          }),
          ...reqData.candidates.map(
            (cand, idx) =>
              new Paragraph({
                indent: { left: 540, hanging: 260 },
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: `${idx + 1}.  ${formatCandidateName(cand)}`,
                    font: FONT,
                    size: SIZE_BODY,
                  }),
                ],
              })
          ),
          new Paragraph({
            spacing: { before: 140, after: 80 },
            children: [
              new TextRun({
                text: 'Durante este periodo se llevaron a cabo las instrucciones:',
                font: FONT,
                size: SIZE_BODY,
              }),
            ],
          }),
          ...buildModuleSection('MODULO DE NORMATIVA Y PREMIACIONES', reqData.modules.normativa),
          ...buildModuleSection('MODULO DE HISTORIA', reqData.modules.historia),
          ...buildModuleSection('MODULO DE RITUAL', reqData.modules.ritual),
          new Paragraph({
            indent: { left: 360, hanging: 240 },
            spacing: { before: 180, after: 80 },
            children: [
              new TextRun({ text: '•   ', font: FONT, size: SIZE_BODY, bold: true }),
              new TextRun({
                text: 'EXAMEN DE CONOCIMIENTOS',
                font: FONT,
                size: SIZE_BODY,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            indent: { left: 360 },
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: `El examen de conocimientos de los tres modulos se llevó a cabo el día ${examDateText} en hrs. ${reqData.exam.time}, el examen estuvo a cargo del H” ${reqData.exam.examinerName}.`,
                font: FONT,
                size: SIZE_BODY,
              }),
            ],
          }),
          new Paragraph({
            indent: { left: 360 },
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'A continuación, se adjunta la tabla con los nombres y notas finales correspondientes:',
                font: FONT,
                size: SIZE_BODY,
              }),
            ],
          }),
          new Table({
            width: { size: 92, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            rows: gradeTableRows,
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { before: 260, after: 160 },
            children: [
              new TextRun({
                text: 'Deseándole el mejor de los éxitos en los deberes que realiza en Pro de nuestra Orden, es en cuanto puedo informar para fines convenientes, me despido con un fraternal abrazo DeMolay.',
                font: FONT,
                size: SIZE_BODY,
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 120 },
            children: [new TextRun({ text: 'Atentamente,', font: FONT, size: SIZE_BODY })],
          }),
          ...signatureParagraphs,
        ],
      },
    ],
  });

  const docxBuf = await Packer.toBuffer(doc);
  return {
    key: 'informe-docx',
    docType: 'informe',
    fileName: 'Informe de examen de instrucción.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(docxBuf),
  };
}

export async function generateAllElevationDocuments(
  reqData: ValidatedElevationRequest,
  authCtx: ElevationAuthContext
): Promise<{
  files: GeneratedDocArtifact[];
  zipBundle: { fileName: string; mimeType: string; buffer: Buffer };
}> {
  const [a10List, a6File, informeFile] = await Promise.all([
    generateForm10Pdfs(reqData, authCtx),
    generateFormA6Excel(reqData, authCtx),
    generateInstructionReportDocx(reqData, authCtx),
  ]);

  const files: GeneratedDocArtifact[] = [...a10List, a6File, informeFile];

  for (const f of files) {
    if (!f.buffer || f.buffer.length < 100) {
      throw new Error(`Error de integridad al generar ${f.fileName}.`);
    }
    if (f.docType === 'a10' && f.buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error(`El archivo ${f.fileName} no tiene una cabecera PDF válida.`);
    }
    if (
      (f.docType === 'a6' || f.docType === 'informe') &&
      (f.buffer[0] !== 0x50 || f.buffer[1] !== 0x4b)
    ) {
      throw new Error(`El archivo ${f.fileName} no tiene una estructura Office válida.`);
    }
  }

  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.fileName, f.buffer);
  }
  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const dateStamp = new Date().toISOString().slice(0, 10);

  return {
    files,
    zipBundle: {
      fileName: `Papeles_Elevacion_${authCtx.chapter.number}_${dateStamp}.zip`,
      mimeType: 'application/zip',
      buffer: zipBuffer,
    },
  };
}
