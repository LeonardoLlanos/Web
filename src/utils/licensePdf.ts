import { jsPDF } from 'jspdf';

export const LICENSE_WHATSAPP_INITIAL_TEXT =
  'Q”T”, tío. Le hago llegar mi solicitud de licencia correspondiente a la actividad indicada en la carta adjunta. Muchas gracias.';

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

export function formatSpanishDayAndMonth(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  const day = Number.parseInt(parts[2], 10);
  const monthName = SPANISH_MONTHS[monthIdx];
  if (!monthName || Number.isNaN(day)) return isoDate;
  return `${day} de ${monthName}`;
}

export function normalizeWhatsAppDigits(rawPhone?: string): string {
  if (!rawPhone) return '';
  return rawPhone.replace(/[^\d]/g, '');
}

export function buildPresidentWhatsAppUrl(rawPhone?: string): string | null {
  const digits = normalizeWhatsAppDigits(rawPhone);
  if (digits.length < 8) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(LICENSE_WHATSAPP_INITIAL_TEXT)}`;
}

export interface LicenseLetterInput {
  presidentFullName: string;
  chapterFullName: string;
  activityDayAndMonth: string;
  detail: string;
  applicantFullName: string;
  signaturePngDataUrl: string;
  issueDate?: Date;
}

export interface GeneratedLicensePdf {
  blob: Blob;
  fileName: string;
}

function formatChapterHeaderLine(chapterFullName: string): string {
  const trimmed = chapterFullName.trim();
  if (/^cap[ií]tulo\b/i.test(trimmed)) {
    return trimmed;
  }
  return `Capítulo ${trimmed}`;
}

export function generateLicenseLetterPdf(input: LicenseLetterInput): GeneratedLicensePdf {
  const now = input.issueDate || new Date();
  const day = now.getDate();
  const month = SPANISH_MONTHS[now.getMonth()];
  const year = now.getFullYear();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 28;
  const maxWidth = pageWidth - marginX * 2;
  let y = 30;

  doc.setFont('times', 'normal');
  doc.setTextColor(20, 24, 32);

  // Encabezado de fecha alineado a la derecha
  doc.setFontSize(12);
  doc.text(`Cochabamba, ${day} de ${month} de ${year}`, pageWidth - marginX, y, {
    align: 'right',
  });
  y += 18;

  // Destinatario
  doc.setFont('times', 'bold');
  doc.text('Q”T”', marginX, y);
  y += 7;

  doc.setFont('times', 'normal');
  doc.text(input.presidentFullName.trim(), marginX, y);
  y += 6.5;

  doc.text('Presidente del Consejo Consultivo', marginX, y);
  y += 6.5;

  const chapterLines = doc.splitTextToSize(formatChapterHeaderLine(input.chapterFullName), maxWidth);
  doc.text(chapterLines, marginX, y);
  y += chapterLines.length * 6.5 + 10;

  // Referencia
  doc.setFont('times', 'bold');
  const refText = 'Ref: Solicitud de licencia';
  doc.text(refText, pageWidth - marginX, y, { align: 'right' });
  const refWidth = doc.getTextWidth(refText);
  doc.setLineWidth(0.3);
  doc.line(pageWidth - marginX - refWidth, y + 1.2, pageWidth - marginX, y + 1.2);
  y += 14;

  // Saludo
  doc.setFont('times', 'normal');
  doc.text('Querido tío:', marginX, y);
  y += 11;

  // Cuerpo exacto
  const cleanDetail = input.detail.trim().replace(/\.+$/, '');
  const bodyParagraph1 = `Deseándole se encuentre bien de salud le hago llegar por la presente un permiso de ausencia a la actividad que se llevará a cabo el día ${input.activityDayAndMonth.trim()} del presente año por el motivo de ${cleanDetail}.`;
  const bodyParagraph2 =
    'Sin otro particular, me despido deseándole el mejor de los éxitos en sus funciones y haciéndole llegar un fraternal abrazo en DeMolay.';

  const writeParagraph = (text: string) => {
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    const lineHeight = 7;
    for (const line of lines) {
      if (y > pageHeight - 30) {
        doc.addPage();
        y = 30;
      }
      doc.text(line, marginX, y);
      y += lineHeight;
    }
    y += 7;
  };

  writeParagraph(bodyParagraph1);
  writeParagraph(bodyParagraph2);

  // Evitar saltos huérfanos entre despedida, firma y nombre del solicitante
  const closingBlockHeight = 56;
  if (y + closingBlockHeight > pageHeight - 24) {
    doc.addPage();
    y = 34;
  } else {
    y += 8;
  }

  doc.text('Atentamente,', pageWidth / 2, y, { align: 'center' });
  y += 6;

  // Firma digital PNG
  const sigWidth = 58;
  const sigHeight = 22;
  try {
    doc.addImage(
      input.signaturePngDataUrl,
      'PNG',
      (pageWidth - sigWidth) / 2,
      y,
      sigWidth,
      sigHeight,
      undefined,
      'FAST'
    );
  } catch {
    // Si falla el raster, mantiene el espacio limpio sobre la línea de firma
  }
  y += sigHeight + 2;

  // Línea de firma y nombre del solicitante
  doc.setDrawColor(120, 130, 145);
  doc.setLineWidth(0.35);
  doc.line(pageWidth / 2 - 36, y, pageWidth / 2 + 36, y);
  y += 6.5;

  doc.setFont('times', 'bold');
  doc.text(input.applicantFullName.trim(), pageWidth / 2, y, { align: 'center' });

  const slugName = input.applicantFullName
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const isoStamp = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const fileName = `solicitud-licencia-${slugName || 'miembro'}-${isoStamp}.pdf`;

  const blob = doc.output('blob');
  return { blob, fileName };
}

export function triggerPdfDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
