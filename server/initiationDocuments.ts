import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  OFFICIAL_CHAPTERS,
  formatMmDdYyyy,
  parseIsoDateStrict,
  type ElevationAuthContext,
} from './elevationDocuments';
import type { InitiationCandidatePayload } from './initiationStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const FORM10_TEMPLATE_CANDIDATES = [
  path.resolve(ROOT_DIR, 'public', 'assets', 'aistudio', 'A-1-form_10__1__1984bc59.pdf'),
  path.resolve(ROOT_DIR, 'data', 'templates', 'A-1-form_10.pdf'),
  path.resolve(ROOT_DIR, 'public', 'assets', 'aistudio', 'A-1-form_10_1984bc59.pdf'),
];
const A6_ASSETS_DIR = path.resolve(ROOT_DIR, 'data', 'templates', 'a6-assets');
const FALLBACK_LOGO_PNG = path.resolve(ROOT_DIR, 'public', 'assets', 'logo-demolay-cochabamba.png');

const SPANISH_MONTHS_LOWER = [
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

export interface InitiationDepositInput {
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

export interface ValidatedInitiationRequest {
  initiationDate: string; // YYYY-MM-DD
  candidates: InitiationCandidatePayload[];
  deposit: InitiationDepositInput;
}

export interface GeneratedInitiationArtifact {
  key: string;
  docType: 'a10' | 'a13' | 'a6';
  fileName: string;
  mimeType: string;
  buffer: Buffer;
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

function formatA6ChapterLabel(chapterId: string): string {
  const spec = OFFICIAL_CHAPTERS[chapterId];
  if (!spec) return '';
  if (chapterId === 'cap-primax-75003') return 'Primax "Cochabamba 319" No 75003';
  return `${spec.shortName} No ${spec.number}`;
}

function formatForm10ChapterName(chapterId: string): string {
  const spec = OFFICIAL_CHAPTERS[chapterId];
  if (!spec) return '';
  if (chapterId === 'cap-primax-75003') return 'Primax "Cochabamba 319"';
  return spec.shortName;
}

function formatSpanishDepositDate(iso: string): string {
  const p = parseIsoDateStrict(iso);
  if (!p) return iso;
  return `${p.day} de ${SPANISH_MONTHS_LOWER[p.month - 1] || p.month} de ${p.year}`;
}

function formatDdMmYy(iso: string): string {
  const p = parseIsoDateStrict(iso);
  if (!p) return iso;
  return `${String(p.day).padStart(2, '0')}-${String(p.month).padStart(2, '0')}-${String(p.year).slice(-2)}`;
}

function formatBsAmount(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^bs\.?/i.test(trimmed)) return trimmed;
  return `Bs. ${trimmed}`;
}

function findForm10TemplatePath(): string {
  for (const candidate of FORM10_TEMPLATE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    'No se encontró la plantilla oficial del Formulario 10 (A-1-form_10.pdf) en el servidor.'
  );
}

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

/**
 * Generates Form 10 (A-10 / A-1-form10) PDFs for Initiation using the EXACT official
 * empty PDF template (Page 1 filled with exact AcroForm rects; Page 2 100% untouched).
 * - Fills `Number receiving Initiatory Degree` with total initiates (leaves DeMolay Degree blank).
 * - Fills `Birth Date` & `Initiatory` in strict MM/DD/YYYY (leaves DeMolay column blank).
 * - Fills `Name of first line signer of this petition` & `ID#` with sponsor info.
 * - Max 4 initiates per PDF => ceil(N / 4) files named:
 *   `Formulario 10(📄A-1-form10).pdf`, `Formulario 10(📄A-1-form10) (2).pdf`, etc.
 */
export async function generateInitiationForm10Pdfs(
  reqData: ValidatedInitiationRequest,
  authCtx: ElevationAuthContext
): Promise<GeneratedInitiationArtifact[]> {
  const templatePath = findForm10TemplatePath();
  const templateBytes = fs.readFileSync(templatePath);

  const chunks: InitiationCandidatePayload[][] = [];
  for (let i = 0; i < reqData.candidates.length; i += 4) {
    chunks.push(reqData.candidates.slice(i, i + 4));
  }

  // Crimson ink matching the official filled reference PDF DA (1 0 0 rg)
  const formInk = rgb(0.78, 0.1, 0.08);
  const processYear =
    parseIsoDateStrict(reqData.initiationDate)?.year ||
    parseIsoDateStrict(reqData.candidates[0]?.initiationDate || '')?.year ||
    new Date().getFullYear();
  const year2Digit = String(processYear).slice(-2);

  const artifacts: GeneratedInitiationArtifact[] = [];

  for (let docIdx = 0; docIdx < chunks.length; docIdx += 1) {
    const batch = chunks[docIdx];
    const pdfDoc = await PDFDocument.load(templateBytes);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const page0 = pdfDoc.getPage(0);
    // Flatten AcroForm annotations cleanly so every PDF viewer renders identically;
    // Page 2 (index 1) is NEVER touched!
    page0.node.delete(PDFName.of('Annots'));
    pdfDoc.catalog.delete(PDFName.of('AcroForm'));

    // Exact measured header field rects from A-1-form_10_parte_1_e5a13663.pdf
    drawTextInRect(
      page0,
      fontRegular,
      formatForm10ChapterName(authCtx.chapterId),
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
      authCtx.chapter.city || 'Cochabamba',
      { x: 64.64, y: 680.71, w: 109.54, h: 16.88 },
      { maxSize: 11.5, align: 'left', color: formInk }
    );
    drawTextInRect(
      page0,
      fontRegular,
      authCtx.chapter.state || 'Bolivia',
      { x: 188.77, y: 680.78, w: 109.54, h: 16.88 },
      { maxSize: 11.5, align: 'left', color: formInk }
    );
    // Exact rect [2] Number receiving Initiatory Degree (y=691.94, NOT DeMolay Degree y=658.20!)
    drawTextInRect(
      page0,
      fontRegular,
      String(reqData.candidates.length),
      { x: 431.85, y: 691.94, w: 41.01, h: 18.27 },
      { maxSize: 13.5, align: 'center', color: formInk }
    );
    drawTextInRect(
      page0,
      fontRegular,
      year2Digit,
      { x: 492.96, y: 579.24, w: 37.32, h: 12.93 },
      { maxSize: 9.5, align: 'left', color: formInk }
    );

    const STEP_Y = 134.417;

    // Preserve exact thin black checkbox outlines for Father Senior DeMolay YES / NO across all 4 slots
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

      // Initiate Mailing Address, City/State/Zip, E-Mail
      drawTextInRect(
        page0,
        fontRegular,
        cand.mailingAddress,
        { x: 42.7, y: 517.37 - yOff, w: 298.88, h: 19.5 },
        { maxSize: 11.5, minSize: 6.2, align: 'left', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        cand.location || 'Cercado, Cochabamba, 0000',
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

      // Dates strictly MM/DD/YYYY (Birth Date + Initiatory ONLY; DeMolay column left blank)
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
        formatMmDdYyyy(cand.initiationDate || reqData.initiationDate),
        { x: 432.77, y: 503.13 - yOff, w: 70.11, h: 25.83 },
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

      // First line signer (Sponsor) Name + DeMolay ID# — exact rects [20]/[21] & [64..69]
      if (cand.sponsorFullName) {
        drawTextInRect(
          page0,
          fontRegular,
          cand.sponsorFullName,
          { x: 344.74, y: 469.4 - yOff, w: 160.77, h: 23.72 },
          { maxSize: 12.5, minSize: 6.5, align: 'left', color: formInk }
        );
      }
      if (cand.sponsorDemolayId) {
        drawTextInRect(
          page0,
          fontRegular,
          cand.sponsorDemolayId,
          { x: 507.1, y: 469.4 - yOff, w: 85.92, h: 23.72 },
          { maxSize: 12.5, minSize: 7.0, align: 'center', color: formInk }
        );
      }

      // Parent Mailing Address, City/State/Zip, E-Mail, Phone
      drawTextInRect(
        page0,
        fontRegular,
        cand.parentMailingAddress,
        { x: 42.7, y: 450.42 - yOff, w: 298.88, h: 18.45 },
        { maxSize: 11.5, minSize: 6.2, align: 'left', color: formInk }
      );
      drawTextInRect(
        page0,
        fontRegular,
        cand.parentLocation || 'Cercado, Cochabamba, 0000',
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
      fileName: `Formulario 10(📄A-1-form10)${suffix}.pdf`,
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBytes),
    });
  }

  return artifacts;
}

/**
 * Generates editable Excel (.xlsx) faithfully reproducing A-13 Planilla de Asegurados
 * (`A-13-Planilla_de_Asegurados_daf2a721.pdf` + `Lista_de_asegurados_75027_II-2026_f2f4498a.pdf`):
 * - Exact font: Gill Sans MT 12pt
 * - Exact green header fill: #92D050 (measured RGB 0.572549, 0.815686, 0.313725)
 * - Exact columns & proportions: Nº | PATERNO | MATERNO | NOMBRES (D:F merged) | N° C.I. |
 *   FECHA DE NACIMIENTO (dd-mm-yy) | CAPÍTULO (numeric code) | CIUDAD (COCHABAMBA)
 * - Exact row heights: header 30.6pt, data rows 17.4pt
 * - Thin black #000000 cell borders on every table cell.
 */
export async function generatePlanillaAseguradosExcel(
  reqData: ValidatedInitiationRequest,
  authCtx: ElevationAuthContext
): Promise<GeneratedInitiationArtifact> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portal Institucional DeMolay Cochabamba';
  wb.created = new Date();

  const ws = wb.addWorksheet('Planilla de Asegurados', {
    views: [{ showGridLines: true }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 1 as ExcelJS.PaperSize, // Letter
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.5,
        right: 0.5,
        top: 0.6,
        bottom: 0.6,
        header: 0.3,
        footer: 0.3,
      },
    },
  });

  // Exact column widths matching measured pt proportions from A-13 PDFs:
  // A=24.1pt, B=62.9pt, C=73.3pt, D:F=69.3+69.2+69.2=207.7pt, G=79.8pt, H=97.4pt, I=70.1pt, J=111.3pt
  const colWidths = [5.5, 15.5, 16.5, 14.5, 14.5, 14.5, 16.5, 20.0, 14.5, 22.0];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  const FONT_NAME = 'Gill Sans MT';
  const greenHeaderFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF92D050' }, // Exact PDF green 0.572549 0.815686 0.313725
  };
  const thinBlackBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } },
  };

  // Row 1: Title merged across A1:J1
  ws.getRow(1).height = 24;
  ws.mergeCells('A1:J1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'LISTA DE ASEGURADOS - DEPARTAMENTO DE COCHABAMBA';
  titleCell.font = { name: FONT_NAME, size: 12, bold: false, color: { argb: 'FF000000' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Row 2: Blank spacer matching reference layout
  ws.getRow(2).height = 12;

  // Row 3: Green table header (30.6pt exact height from PDF)
  ws.getRow(3).height = 30.6;
  ws.mergeCells('D3:F3');

  const headerSpecs: Array<{ cellRef: string; text: string; wrap?: boolean }> = [
    { cellRef: 'A3', text: 'Nº' },
    { cellRef: 'B3', text: 'PATERNO' },
    { cellRef: 'C3', text: 'MATERNO' },
    { cellRef: 'D3', text: 'NOMBRES' },
    { cellRef: 'G3', text: 'N° C.I.' },
    { cellRef: 'H3', text: 'FECHA DE\nNACIMIENTO', wrap: true },
    { cellRef: 'I3', text: 'CAPÍTULO' },
    { cellRef: 'J3', text: 'CIUDAD' },
  ];

  for (const h of headerSpecs) {
    const cell = ws.getCell(h.cellRef);
    cell.value = h.text;
    cell.font = { name: FONT_NAME, size: 12, bold: false, color: { argb: 'FF000000' } };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: Boolean(h.wrap),
    };
  }
  for (let c = 1; c <= 10; c += 1) {
    const cell = ws.getCell(3, c);
    cell.fill = greenHeaderFill;
    cell.border = thinBlackBorder;
  }

  // Data rows (exact 17.4pt height from PDF, Gill Sans MT 12pt)
  const chapterCodeNum = Number(authCtx.chapter.number) || authCtx.chapter.number;
  reqData.candidates.forEach((cand, idx) => {
    const r = 4 + idx;
    ws.getRow(r).height = 17.4;
    ws.mergeCells(r, 4, r, 6); // D{r}:F{r} single centered NOMBRES cell (matches filled PDF)

    // Clean CI: keep digits/text cleanly without forcing scientific notation
    const rawCi = (cand.ciNumber || '').trim();
    const numericCiOnly = /^\d+$/.test(rawCi) ? Number(rawCi) : rawCi;

    const cNum = ws.getCell(r, 1);
    cNum.value = idx + 1;
    cNum.alignment = { horizontal: 'right', vertical: 'middle' };

    const cPat = ws.getCell(r, 2);
    cPat.value = cand.apellidoPaterno.trim();
    cPat.alignment = { horizontal: 'center', vertical: 'middle' };

    const cMat = ws.getCell(r, 3);
    cMat.value = cand.apellidoMaterno.trim();
    cMat.alignment = { horizontal: 'center', vertical: 'middle' };

    const cNom = ws.getCell(r, 4);
    cNom.value = cand.nombres.trim();
    cNom.alignment = { horizontal: 'center', vertical: 'middle' };

    const cCi = ws.getCell(r, 7);
    cCi.value = numericCiOnly;
    cCi.numFmt = typeof numericCiOnly === 'number' ? '0' : '@';
    cCi.alignment = { horizontal: 'center', vertical: 'middle' };

    const cDob = ws.getCell(r, 8);
    cDob.value = formatDdMmYy(cand.birthDate);
    cDob.numFmt = '@';
    cDob.alignment = { horizontal: 'center', vertical: 'middle' };

    const cCap = ws.getCell(r, 9);
    cCap.value = chapterCodeNum;
    cCap.numFmt = '0';
    cCap.alignment = { horizontal: 'center', vertical: 'middle' };

    const cCity = ws.getCell(r, 10);
    cCity.value = 'COCHABAMBA';
    cCity.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= 10; c += 1) {
      const cell = ws.getCell(r, c);
      cell.font = { name: FONT_NAME, size: 12, bold: false, color: { argb: 'FF000000' } };
      cell.border = thinBlackBorder;
    }
  });

  // Sheet 2: Official Chapter Codes reference table (matches Page 3 of A-13-Planilla_de_Asegurados.pdf)
  const wsRef = wb.addWorksheet('Capítulos');
  wsRef.getColumn(1).width = 14;
  wsRef.getColumn(2).width = 36;
  const officialCodes: Array<[number, string]> = [
    [75003, 'Primax «Cochabamba 319»'],
    [75022, 'Mariscal de Ayacucho'],
    [75027, 'Fénix'],
    [75029, 'Sol del Tunari'],
  ];
  officialCodes.forEach(([code, name], i) => {
    const row = wsRef.getRow(i + 1);
    row.height = 17.4;
    const c1 = wsRef.getCell(i + 1, 1);
    c1.value = code;
    c1.numFmt = '0';
    c1.font = { name: FONT_NAME, size: 12, color: { argb: 'FF000000' } };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };
    c1.border = thinBlackBorder;

    const c2 = wsRef.getCell(i + 1, 2);
    c2.value = name;
    c2.font = { name: FONT_NAME, size: 12, color: { argb: 'FF000000' } };
    c2.alignment = { horizontal: 'left', vertical: 'middle' };
    c2.border = thinBlackBorder;
  });

  const xlsxBuf = await wb.xlsx.writeBuffer();
  return {
    key: 'a13-excel',
    docType: 'a13',
    fileName: 'Planilla de Asegurados (📄A-13-PLANILLA DE ASEGURADOS).xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(xlsxBuf),
  };
}

/**
 * Generates editable Excel (.xlsx) faithfully reproducing A-6 CONTROL DE DEPÓSITOS
 * for Initiation (`A-6-CONTROL_DE_DEP_SITOS__1__9e45566f.pdf` + `A-6-CONTROL_DE_DEP_SITOS__2__277c81af.pdf`):
 * - Exact font: Gill Sans MT (measured from PDF streams) + Calibri Bold for receipt box prompt
 * - Exact fill: #F4CA23 (measured RGB 0.956863 0.792157 0.137255)
 * - Exact title crimson: #B52325 (measured RGB 0.709804 0.137255 0.145098)
 * - Marks 'X' strictly in Column H (col 8 = INICIACION); leaves ELEVACION (col 9) blank
 * - Stores `No. Compbte` strictly as text ('@') so long numbers never render in scientific notation
 * - Sets Concepto = `Derecho por Iniciación x #<N>`
 * - Places deposit receipt image strictly inside the right-hand box `N5:Q<boxEndRow>`.
 */
export async function generateInitiationFormA6Excel(
  reqData: ValidatedInitiationRequest,
  authCtx: ElevationAuthContext
): Promise<GeneratedInitiationArtifact> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portal Institucional DeMolay Cochabamba';
  wb.created = new Date();

  const ws = wb.addWorksheet('Control de Depósitos', {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 1 as ExcelJS.PaperSize,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    },
  });

  const FONT_MAIN = 'Gill Sans MT';

  // Column widths A..Q matching exact proportions of A-6 PDF
  const colWidths = [
    15.5, 27, 16, 16, 20, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 13.5, 13.5, 13.5, 13.5,
  ];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  const goldFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF4CA23' }, // Exact PDF RGB (0.956863, 0.792157, 0.137255)
  };
  const thinBorder: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF000000' } };
  const medBorder: Partial<ExcelJS.Border> = { style: 'medium', color: { argb: 'FF000000' } };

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
    ws.getCell('C1').font = { name: FONT_MAIN, size: 18, bold: true, color: { argb: 'FF0A1A33' } };
    ws.getCell('C1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('C3:M3');
    ws.getCell('C3').value = 'Región IX – Jurisdiccción 075';
    ws.getCell('C3').font = { name: FONT_MAIN, size: 12, bold: true, color: { argb: 'FF0A1A33' } };
    ws.getCell('C3').alignment = { horizontal: 'center', vertical: 'middle' };
  }
  if (!hasRightLogo) {
    ws.mergeCells('O1:Q3');
    ws.getCell('O1').value = `N° ${authCtx.chapter.number}`;
    ws.getCell('O1').font = { name: FONT_MAIN, size: 11, bold: true };
    ws.getCell('O1').alignment = { horizontal: 'center', vertical: 'middle' };
  }

  // Row 5: Crimson title CONTROL DE DEPÓSITOS on white background (A5:M5)
  ws.getRow(5).height = 26;
  ws.mergeCells('A5:M5');
  const titleCell = ws.getCell('A5');
  titleCell.value = 'CONTROL DE DEPÓSITOS';
  titleCell.font = { name: FONT_MAIN, size: 17, bold: false, color: { argb: 'FFB52325' } };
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
  ws.getRow(6).height = 70;
  ws.mergeCells('A6:B6');
  const datosHdr = ws.getCell('A6');
  datosHdr.value = 'DATOS PAPELETA DEPOSITO';
  datosHdr.font = { name: FONT_MAIN, size: 9.5, bold: true, color: { argb: 'FF000000' } };
  datosHdr.alignment = { horizontal: 'center', vertical: 'middle' };
  datosHdr.fill = goldFill;

  ws.mergeCells('C6:E6');
  const detalleHdr = ws.getCell('C6');
  detalleHdr.value = 'DETALLE';
  detalleHdr.font = { name: FONT_MAIN, size: 9.5, bold: true, color: { argb: 'FF000000' } };
  detalleHdr.alignment = { horizontal: 'center', vertical: 'middle' };
  detalleHdr.fill = goldFill;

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
    cell.font = { name: FONT_MAIN, size: 9.5, bold: true, color: { argb: 'FF000000' } };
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

  // Row 7-8: Fecha depósito | Ap. Paterno | Ap. Materno | Nombres | Marcar con una "x"
  ws.getRow(7).height = 17.5;
  ws.getRow(8).height = 20;

  const depositChapterId =
    reqData.deposit.chapterId && reqData.deposit.chapterId in OFFICIAL_CHAPTERS
      ? reqData.deposit.chapterId
      : authCtx.chapterId;

  ws.mergeCells('A7:A8');
  const fechaLbl = ws.getCell('A7');
  fechaLbl.value = 'Fecha depósito';
  fechaLbl.font = { name: FONT_MAIN, size: 10.5, bold: false, color: { argb: 'FF000000' } };
  fechaLbl.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  fechaLbl.fill = goldFill;

  ws.mergeCells('B7:B8');
  const fechaVal = ws.getCell('B7');
  fechaVal.value = formatSpanishDepositDate(reqData.deposit.date);
  fechaVal.font = { name: FONT_MAIN, size: 9.5, color: { argb: 'FF000000' } };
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
    cell.font = { name: FONT_MAIN, size: 9.5, bold: false, color: { argb: 'FF000000' } };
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
  markCell.font = { name: FONT_MAIN, size: 9.5, bold: false, color: { argb: 'FF000000' } };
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
  const leftFields: Array<{ row: number; label: string; value: string; asText?: boolean }> = [
    { row: 9, label: 'Hora', value: reqData.deposit.time.trim(), asText: true },
    { row: 10, label: 'Ciudad', value: (reqData.deposit.city || 'Cochabamba').trim() },
    { row: 11, label: 'No. Compbte', value: reqData.deposit.receiptNumber.trim(), asText: true },
    { row: 12, label: 'Monto', value: formatBsAmount(reqData.deposit.amount) },
    { row: 13, label: 'Castillo', value: '' },
    { row: 14, label: 'Capítulo', value: formatA6ChapterLabel(depositChapterId) },
    { row: 15, label: 'Priorato', value: '' },
    { row: 16, label: 'Corte', value: '' },
  ];

  leftFields.forEach(({ row, label, value, asText }) => {
    ws.getRow(row).height = 19.5;
    const lblCell = ws.getCell(row, 1);
    lblCell.value = label;
    lblCell.font = { name: FONT_MAIN, size: 11, color: { argb: 'FF000000' } };
    lblCell.alignment = { horizontal: 'center', vertical: 'middle' };
    lblCell.fill = goldFill;
    lblCell.border = { top: thinBorder, bottom: thinBorder, left: medBorder, right: thinBorder };

    const valCell = ws.getCell(row, 2);
    valCell.value = value;
    if (asText) valCell.numFmt = '@';
    valCell.font = {
      name: FONT_MAIN,
      size: row === 14 ? 8.5 : 9.5,
      color: { argb: 'FF000000' },
    };
    valCell.alignment = { horizontal: 'center', vertical: 'middle' };
    valCell.border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: medBorder };
  });

  // Responsable (Rows 17-18)
  ws.getRow(17).height = 19;
  ws.mergeCells('A17:B17');
  ws.getCell('A17').value = 'Responsable';
  ws.getCell('A17').font = { name: FONT_MAIN, size: 9.5, color: { argb: 'FF000000' } };
  ws.getCell('A17').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('A17').fill = goldFill;
  ws.getCell('A17').border = { top: thinBorder, bottom: thinBorder, left: medBorder };
  ws.getCell('B17').border = { top: thinBorder, bottom: thinBorder, right: medBorder };

  ws.getRow(18).height = 20;
  ws.mergeCells('A18:B18');
  ws.getCell('A18').value = reqData.deposit.responsibleName.trim();
  ws.getCell('A18').font = { name: FONT_MAIN, size: 9.5, color: { argb: 'FF000000' } };
  ws.getCell('A18').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('A18').border = { top: thinBorder, bottom: medBorder, left: medBorder };
  ws.getCell('B18').border = { top: thinBorder, bottom: medBorder, right: medBorder };

  // Concepto (Rows 19-23) — mandatory text: "Derecho por Iniciación x #<N>"
  ws.getRow(19).height = 16;
  ws.mergeCells('A19:B19');
  ws.getCell('A19').value = 'Concepto';
  ws.getCell('A19').font = { name: FONT_MAIN, size: 9.5, color: { argb: 'FF000000' } };
  ws.getCell('A19').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('A19').fill = goldFill;
  ws.getCell('A19').border = { top: medBorder, bottom: thinBorder, left: medBorder };
  ws.getCell('B19').border = { top: medBorder, bottom: thinBorder, right: medBorder };

  ws.getRow(20).height = 22;
  ws.getRow(21).height = 22;
  ws.getRow(22).height = 22;
  ws.mergeCells('A20:B22');
  const concVal = ws.getCell('A20');
  concVal.value = `Derecho por Iniciación x #${reqData.candidates.length}`;
  concVal.font = { name: FONT_MAIN, size: 9.5, color: { argb: 'FF000000' } };
  concVal.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
  for (let r = 20; r <= 22; r += 1) {
    ws.getCell(r, 1).border = { left: medBorder, bottom: r === 22 ? medBorder : undefined };
    ws.getCell(r, 2).border = { right: medBorder, bottom: r === 22 ? medBorder : undefined };
  }

  // Candidate rows start at Row 8: C=Ap. Paterno, D=Ap. Materno, E=Nombres, H (col 8 = INICIACION) = 'X' ONLY!
  const totalDetailRows = Math.max(11, reqData.candidates.length);
  const lastTableRow = 7 + totalDetailRows;

  for (let i = 0; i < totalDetailRows; i += 1) {
    const r = 8 + i;
    if (r > 22) ws.getRow(r).height = 19.5;
    const cand = reqData.candidates[i];
    const isLast = r === lastTableRow;

    if (cand) {
      ws.getCell(r, 3).value = cand.apellidoPaterno.trim();
      ws.getCell(r, 4).value = cand.apellidoMaterno.trim();
      ws.getCell(r, 5).value = cand.nombres.trim();
      ws.getCell(r, 8).value = 'X'; // Column H = INICIACION (col 8). Column I = ELEVACION stays empty!
    }

    for (let c = 3; c <= 13; c += 1) {
      const cell = ws.getCell(r, c);
      cell.font = { name: FONT_MAIN, size: 9.5, bold: false, color: { argb: 'FF000000' } };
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
  receiptBoxCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF000000' } };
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
    fileName: 'Control de depósito + Comprobante (📄A-6-CONTROL DE DEPÓSITOS).xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(xlsxArrayBuf),
  };
}

export async function generateAllInitiationDocuments(
  reqData: ValidatedInitiationRequest,
  authCtx: ElevationAuthContext
): Promise<{
  files: GeneratedInitiationArtifact[];
  zipBundle: { fileName: string; mimeType: string; buffer: Buffer };
}> {
  const [form10Files, a13File, a6File] = await Promise.all([
    generateInitiationForm10Pdfs(reqData, authCtx),
    generatePlanillaAseguradosExcel(reqData, authCtx),
    generateInitiationFormA6Excel(reqData, authCtx),
  ]);

  const files: GeneratedInitiationArtifact[] = [...form10Files, a13File, a6File];

  const zip = new JSZip();
  for (const f of files) {
    // Keep exact original file names inside ZIP (§5)
    zip.file(f.fileName, f.buffer);
  }
  const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const safeChapNum = authCtx.chapter.number.replace(/[^0-9A-Za-z_-]/g, '') || 'chapter';
  const safeDate = (reqData.initiationDate || new Date().toISOString().slice(0, 10)).replace(
    /[^0-9-]/g,
    ''
  );

  return {
    files,
    zipBundle: {
      fileName: `Papeles-Iniciacion-${safeChapNum}-${safeDate}.zip`,
      mimeType: 'application/zip',
      buffer: zipBuf,
    },
  };
}
