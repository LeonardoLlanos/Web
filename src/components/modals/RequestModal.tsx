import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  MessageCircle,
  Share2,
  UserCheck,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { PRIMAX_CHAPTER_ID, type InstitutionalRequest } from '../../types/portal';
import { SignaturePad } from '../SignaturePad';
import {
  buildPresidentWhatsAppUrl,
  formatSpanishDayAndMonth,
  generateLicenseLetterPdf,
  LICENSE_WHATSAPP_INITIAL_TEXT,
  triggerPdfDownload,
  type GeneratedLicensePdf,
} from '../../utils/licensePdf';

interface RequestModalProps {
  open: boolean;
  initialDetail?: string;
  initialActivityDate?: string;
  onClose: () => void;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function RequestModal({
  open,
  initialDetail = '',
  initialActivityDate = '',
  onClose,
}: RequestModalProps) {
  const { currentUser, chapters, activeChapter, submitRequest, showToast } = usePortal();

  const memberChapter = useMemo(
    () =>
      chapters.find((c) => c.id === currentUser?.activeChapterId) ||
      activeChapter ||
      chapters[0] ||
      null,
    [chapters, currentUser?.activeChapterId, activeChapter]
  );

  const [activityDateIso, setActivityDateIso] = useState(initialActivityDate || getTodayIsoDate());
  const [detail, setDetail] = useState(initialDetail);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [resetSigSignal, setResetSigSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  // Estado posterior a la generación del PDF y registro de la solicitud
  const [generatedPdf, setGeneratedPdf] = useState<GeneratedLicensePdf | null>(null);
  const [savedRequest, setSavedRequest] = useState<InstitutionalRequest | null>(null);
  const [canNativeSharePdf, setCanNativeSharePdf] = useState(false);

  useEffect(() => {
    if (open) {
      setActivityDateIso(
        initialActivityDate && /^\d{4}-\d{2}-\d{2}$/.test(initialActivityDate)
          ? initialActivityDate
          : getTodayIsoDate()
      );
      setDetail(initialDetail);
      setSignatureDataUrl(null);
      setResetSigSignal((n) => n + 1);
      setGeneratedPdf(null);
      setSavedRequest(null);
      setCanNativeSharePdf(false);
    }
  }, [open, initialDetail, initialActivityDate]);

  if (!open || !currentUser) return null;

  const presidentFullName = memberChapter?.presidentName?.trim() || '';
  const chapterFullName = memberChapter?.name || '';
  const formattedActivityDate = activityDateIso ? formatSpanishDayAndMonth(activityDateIso) : '';
  // Restricción estricta: el WhatsApp de Primax «Cochabamba 319» solo se habilita para miembros de Primax
  const allowChapterWhatsApp =
    memberChapter?.id !== PRIMAX_CHAPTER_ID ||
    currentUser.activeChapterId === PRIMAX_CHAPTER_ID ||
    currentUser.role === 'admin_tecnico';
  const whatsappUrl = allowChapterWhatsApp
    ? buildPresidentWhatsAppUrl(memberChapter?.presidentWhatsApp)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!presidentFullName) {
      showToast(
        'No se encontró el nombre del Presidente del Consejo Consultivo del capítulo. Un oficial debe registrarlo antes de emitir la carta.',
        'error'
      );
      return;
    }

    if (!activityDateIso || !formattedActivityDate) {
      showToast('Selecciona la fecha de la actividad a la que no podrás asistir.', 'error');
      return;
    }

    if (detail.trim().length < 5) {
      showToast('Describe el motivo de tu licencia (mínimo 5 caracteres).', 'error');
      return;
    }

    if (!signatureDataUrl) {
      showToast('Dibuja tu firma digital antes de generar la carta de solicitud de licencia.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const pdf = generateLicenseLetterPdf({
        presidentFullName,
        chapterFullName,
        activityDayAndMonth: formattedActivityDate,
        detail: detail.trim(),
        applicantFullName: currentUser.displayName,
        signaturePngDataUrl: signatureDataUrl,
      });

      // Descarga automática del PDF firmado
      triggerPdfDownload(pdf.blob, pdf.fileName);

      // Verifica si el navegador soporta compartir archivos PDF (principalmente dispositivos móviles)
      let shareSupported = false;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
          const testFile = new File([pdf.blob], pdf.fileName, { type: 'application/pdf' });
          shareSupported = navigator.canShare({ files: [testFile] });
        }
      } catch {
        shareSupported = false;
      }

      const created = await submitRequest({
        detail: detail.trim(),
        activityDate: formattedActivityDate,
        presidentName: presidentFullName,
        assignedRole: 'Presidente del Consejo Consultivo',
      });

      setGeneratedPdf(pdf);
      setSavedRequest(created);
      setCanNativeSharePdf(shareSupported);
    } catch {
      showToast('Ocurrió un error al generar la carta PDF de solicitud de licencia.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNativeShare = async () => {
    if (!generatedPdf) return;
    try {
      const pdfFile = new File([generatedPdf.blob], generatedPdf.fileName, {
        type: 'application/pdf',
      });
      if (navigator.share) {
        await navigator.share({
          title: 'Solicitud de licencia DeMolay',
          text: LICENSE_WHATSAPP_INITIAL_TEXT,
          files: [pdfFile],
        });
      }
    } catch (err) {
      // El usuario canceló la hoja nativa o el dispositivo bloqueó el envío
      if (err instanceof Error && err.name !== 'AbortError') {
        showToast(
          'No se pudo compartir directamente el archivo. Usa el botón de descarga y adjúntalo en WhatsApp.',
          'info'
        );
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="req-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
              Justificación de Asistencia
            </p>
            <h2
              id="req-modal-title"
              className="font-serif-display text-2xl font-bold text-[#1b365d] mt-1"
            >
              {generatedPdf ? 'Carta de licencia generada' : 'Solicitud de Licencia'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {generatedPdf
                ? 'Tu solicitud formal en PDF se ha descargado y quedado registrada en el portal.'
                : 'Completa el motivo, la fecha de la actividad y tu firma digital para emitir la carta oficial en PDF.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {generatedPdf ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-950 space-y-1">
                <p className="font-semibold text-sm text-emerald-900">
                  PDF generado y descargado correctamente
                </p>
                <p>
                  Archivo:{' '}
                  <span className="font-mono-num font-semibold">{generatedPdf.fileName}</span>
                </p>
                {savedRequest?.trackingNumber && (
                  <p>
                    Código de seguimiento:{' '}
                    <span className="font-mono-num font-semibold">
                      {savedRequest.trackingNumber}
                    </span>
                  </p>
                )}
                <p>
                  Dirigida a: <strong>Q”T” {presidentFullName}</strong> — Presidente del Consejo
                  Consultivo ({chapterFullName}).
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => triggerPdfDownload(generatedPdf.blob, generatedPdf.fileName)}
                className="w-full h-11 px-4 rounded-xl border border-[#1b365d]/25 bg-[#f5f7fa] hover:bg-slate-100 text-[#1b365d] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Volver a descargar carta en PDF</span>
              </button>

              {canNativeSharePdf && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="w-full h-11 px-4 rounded-xl bg-[#1b365d] hover:bg-[#102844] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir PDF directamente (WhatsApp / dispositivo móvil)</span>
                </button>
              )}

              {whatsappUrl ? (
                <div className="space-y-2 pt-1">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-11 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Abrir WhatsApp con el Presidente del Consejo Consultivo</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                  <p className="text-[11px] text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <strong>Importante:</strong> WhatsApp Web y la aplicación móvil abren el chat
                    con el mensaje inicial precargado, pero no permiten adjuntar archivos PDF de
                    forma automática desde el navegador. Adjunta manualmente el archivo{' '}
                    <span className="font-mono-num font-semibold">{generatedPdf.fileName}</span>{' '}
                    que se descargó en tu dispositivo antes de enviar el mensaje.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      Número de WhatsApp del Presidente del Consejo Consultivo pendiente de registro
                    </p>
                    <p className="text-amber-800 leading-relaxed">
                      La carta PDF firmada ya fue descargada en tu dispositivo para que puedas
                      enviarla por tu cuenta. Cuando la oficialidad registre el número real de
                      WhatsApp del Presidente del Consejo Consultivo en el apartado «Solicitud de
                      Licencia», se habilitará el acceso directo al chat.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-lg bg-[#1b365d] hover:bg-[#102844] text-white text-xs font-semibold transition-colors"
              >
                Finalizar y cerrar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Resumen automático del solicitante y destinatario */}
            <div className="rounded-xl bg-[#f5f7fa] border border-slate-200 p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-[#1b365d] font-semibold">
                  <UserCheck className="w-4 h-4 text-[#c8102e] shrink-0" />
                  <span>Solicitante (sesión activa)</span>
                </div>
                <span className="font-semibold text-slate-900 text-right">
                  {currentUser.displayName}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 pt-1.5 border-t border-slate-200/70">
                <span className="text-slate-600">Destinatario formal</span>
                <span className="text-right font-medium text-slate-800">
                  {presidentFullName ? (
                    <>
                      Q”T” {presidentFullName}
                      <span className="block text-[11px] text-slate-500">
                        Presidente del Consejo Consultivo · {chapterFullName}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#c8102e] font-semibold">No configurado en el capítulo</span>
                  )}
                </span>
              </div>
            </div>

            {!presidentFullName && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 flex items-start gap-2.5 text-xs text-red-900">
                <AlertTriangle className="w-4 h-4 text-[#c8102e] shrink-0 mt-0.5" />
                <span>
                  El capítulo aún no tiene registrado el nombre del Presidente del Consejo
                  Consultivo. Solicita a un oficial que lo configure en la sección «Solicitud de
                  Licencia» para generar cartas formales.
                </span>
              </div>
            )}

            {/* Fecha de la actividad */}
            <div>
              <label
                htmlFor="license-activity-date"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#1b365d] mb-1.5"
              >
                <CalendarDays className="w-3.5 h-3.5 text-[#c8102e]" />
                <span>Fecha de la actividad a la que no podrás asistir</span>
              </label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <input
                  id="license-activity-date"
                  type="date"
                  required
                  value={activityDateIso}
                  onChange={(e) => setActivityDateIso(e.target.value)}
                  className="h-11 px-3 rounded-lg border border-slate-300 text-sm bg-white outline-none focus:border-[#1b365d] sm:w-52"
                />
                {formattedActivityDate && (
                  <p className="text-xs text-slate-600">
                    En la carta figurará:{' '}
                    <strong className="text-[#1b365d]">
                      «el día {formattedActivityDate} del presente año»
                    </strong>
                  </p>
                )}
              </div>
            </div>

            {/* Motivo */}
            <div>
              <label
                htmlFor="license-detail"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#1b365d] mb-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[#c8102e]" />
                <span>Motivo de la solicitud de licencia</span>
              </label>
              <textarea
                id="license-detail"
                required
                rows={3}
                minLength={5}
                maxLength={600}
                placeholder="Ej. evaluación académica universitaria programada en el mismo horario..."
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                className="w-full p-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Este texto se insertará automáticamente en la redacción formal después de «por el
                motivo de…».
              </p>
            </div>

            {/* Firma digital */}
            <SignaturePad onChange={setSignatureDataUrl} resetSignal={resetSigSignal} />

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || !presidentFullName}
                className="px-5 py-2.5 rounded-lg bg-[#c8102e] hover:bg-[#a30c24] text-white text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Generando carta PDF...' : 'Generar carta PDF y registrar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
