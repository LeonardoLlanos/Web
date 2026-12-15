import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  FileSignature,
  MessageCircle,
  Plus,
  Settings2,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { PRIMAX_CHAPTER_ID, type InstitutionalRequest, type RoleId } from '../../types/portal';
import { normalizeWhatsAppDigits } from '../../utils/licensePdf';

const CHAPTER_CONTACT_EDITORS: RoleId[] = [
  'maestre_consejero',
  'escriba',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
  'escriba_departamental',
  'admin_tecnico',
];

export function RequestsView({
  onOpenRequest,
}: {
  onOpenRequest: (detail?: string, activityDate?: string) => void;
}) {
  const {
    requests,
    currentUser,
    activeChapter,
    selectedChapterId,
    roleDef,
    reviewRequest,
    updateChapterPresidentContact,
  } = usePortal();

  const [inspectReq, setInspectReq] = useState<InstitutionalRequest | null>(null);
  const [observations, setObservations] = useState('');

  // Configuración del destinatario (Presidente del Consejo Consultivo + WhatsApp)
  const [editingRecipient, setEditingRecipient] = useState(false);
  const [presidentNameInput, setPresidentNameInput] = useState('');
  const [presidentWhatsAppInput, setPresidentWhatsAppInput] = useState('');
  const [savingRecipient, setSavingRecipient] = useState(false);

  useEffect(() => {
    setPresidentNameInput(activeChapter?.presidentName || '');
    setPresidentWhatsAppInput(activeChapter?.presidentWhatsApp || '');
    setEditingRecipient(false);
  }, [activeChapter?.id, activeChapter?.presidentName, activeChapter?.presidentWhatsApp]);

  const canApprove = roleDef.capabilities.canApproveRequests;
  const canEditPresidentContact = Boolean(
    currentUser &&
      CHAPTER_CONTACT_EDITORS.includes(currentUser.role) &&
      (roleDef.capabilities.canViewAllChapters || currentUser.activeChapterId === activeChapter?.id)
  );

  const visibleRequests = canApprove
    ? requests.filter(
        (r) => r.chapterId === selectedChapterId || roleDef.capabilities.canViewAllChapters
      )
    : requests.filter((r) => r.memberId === currentUser?.uid);

  const canViewChapterWhatsApp =
    activeChapter?.id !== PRIMAX_CHAPTER_ID ||
    currentUser?.activeChapterId === PRIMAX_CHAPTER_ID ||
    currentUser?.role === 'admin_tecnico';
  const visibleWhatsApp = canViewChapterWhatsApp ? activeChapter?.presidentWhatsApp || '' : '';
  const hasValidWhatsApp = normalizeWhatsAppDigits(visibleWhatsApp).length >= 8;

  const handleSaveRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChapter || !presidentNameInput.trim()) return;
    setSavingRecipient(true);
    try {
      await updateChapterPresidentContact(
        activeChapter.id,
        presidentNameInput.trim(),
        presidentWhatsAppInput.trim()
      );
      setEditingRecipient(false);
    } finally {
      setSavingRecipient(false);
    }
  };

  const handleDecision = async (decision: 'aprobada' | 'rechazada' | 'entregada') => {
    if (!inspectReq) return;
    await reviewRequest(
      inspectReq.id,
      decision,
      observations.trim() || `Resolución marcada como ${decision}.`
    );
    setInspectReq(null);
    setObservations('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
            Justificación de Asistencia
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
            Solicitud de Licencia
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Emite cartas formales de licencia con firma digital en PDF dirigidas al Presidente del
            Consejo Consultivo y consulta su seguimiento.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenRequest()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#c8102e] hover:bg-[#a30c24] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Nueva solicitud de licencia</span>
        </button>
      </div>

      {/* Destinatario formal del capítulo */}
      {activeChapter && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                Destinatario oficial · {activeChapter.name}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-semibold text-[#1b365d]">
                  {activeChapter.presidentName
                    ? `Q”T” ${activeChapter.presidentName} — Presidente del Consejo Consultivo`
                    : 'Presidente del Consejo Consultivo (pendiente de registro)'}
                </span>
                {hasValidWhatsApp ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>WhatsApp configurado ({visibleWhatsApp})</span>
                  </span>
                ) : activeChapter.id === PRIMAX_CHAPTER_ID && !canViewChapterWhatsApp ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Contacto de WhatsApp restringido a miembros de Primax «Cochabamba 319»</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Número de WhatsApp pendiente de registro</span>
                  </span>
                )}
              </div>
            </div>

            {canEditPresidentContact && (
              <button
                type="button"
                onClick={() => setEditingRecipient((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#1b365d] hover:bg-slate-50 shrink-0 self-start sm:self-center"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>{editingRecipient ? 'Cerrar configuración' : 'Configurar destinatario'}</span>
              </button>
            )}
          </div>

          {editingRecipient && canEditPresidentContact && (
            <form
              onSubmit={handleSaveRecipient}
              className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre completo del Presidente del Consejo Consultivo
                </label>
                <input
                  required
                  value={presidentNameInput}
                  onChange={(e) => setPresidentNameInput(e.target.value)}
                  placeholder="Ej. Tío Ricardo Campos"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Número real de WhatsApp (con código de país)
                </label>
                <div className="relative">
                  <MessageCircle className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={presidentWhatsAppInput}
                    onChange={(e) => setPresidentWhatsAppInput(e.target.value)}
                    placeholder="Ej. +591 7XXXXXXX"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm font-mono-num outline-none focus:border-[#1b365d]"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Se utilizará únicamente para abrir el chat directo de WhatsApp al generar la carta
                  PDF.
                </p>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRecipient(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingRecipient}
                  className="px-4 py-2 rounded-lg bg-[#1b365d] hover:bg-[#102844] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {savingRecipient ? 'Guardando...' : 'Guardar destinatario'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Listado de licencias registradas */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#f5f7fa] text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5 font-semibold">Licencia / Código</th>
                <th className="py-3.5 px-4 font-semibold">Solicitante</th>
                <th className="py-3.5 px-4 font-semibold">Actividad</th>
                <th className="py-3.5 px-4 font-semibold">Emisión</th>
                <th className="py-3.5 px-4 font-semibold">Destinatario</th>
                <th className="py-3.5 px-4 font-semibold">Estado</th>
                <th className="py-3.5 px-5 font-semibold text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visibleRequests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-5 text-center text-sm text-slate-500">
                    Aún no existen solicitudes de licencia registradas para este capítulo.
                  </td>
                </tr>
              ) : (
                visibleRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5">
                      <strong className="block text-slate-900 font-semibold">{req.type}</strong>
                      <small className="text-xs font-mono-num text-slate-500 inline-flex items-center gap-1">
                        <FileSignature className="w-3 h-3 text-[#1b365d]" />
                        <span>{req.trackingNumber}</span>
                      </small>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700">{req.memberName}</td>
                    <td className="py-3.5 px-4 text-xs text-slate-700">
                      {req.activityDate ? (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
                          <span>{req.activityDate}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono-num text-slate-600">
                      {req.submittedDate}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700">
                      {req.presidentName || req.assignedRole}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          req.status === 'aprobada' || req.status === 'entregada'
                            ? 'text-emerald-700'
                            : req.status === 'rechazada'
                            ? 'text-[#c8102e]'
                            : 'text-[#1b365d]'
                        }`}
                      >
                        {req.status === 'en_revision'
                          ? 'En revisión'
                          : req.status === 'aprobada'
                          ? 'Aprobada'
                          : req.status === 'rechazada'
                          ? 'Rechazada'
                          : 'Entregada'}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setInspectReq(req);
                          setObservations(req.observations || '');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#1b365d] hover:bg-slate-50"
                      >
                        {canApprove && req.status === 'en_revision' ? 'Revisar' : 'Ver historial'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {inspectReq && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-mono-num font-semibold text-[#c8102e]">
                  {inspectReq.trackingNumber}
                </p>
                <h3 className="font-serif-display text-xl font-bold text-[#1b365d] mt-0.5">
                  {inspectReq.type}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectReq(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-[#f5f7fa] border border-slate-200 text-xs text-slate-700 space-y-1.5">
              <p>
                <strong>Solicitante:</strong> {inspectReq.memberName} · Emitida el{' '}
                {inspectReq.submittedDate}
              </p>
              {inspectReq.activityDate && (
                <p>
                  <strong>Fecha de la actividad:</strong> {inspectReq.activityDate}
                </p>
              )}
              <p>
                <strong>Destinatario:</strong>{' '}
                {inspectReq.presidentName
                  ? `Q”T” ${inspectReq.presidentName} (Presidente del Consejo Consultivo)`
                  : inspectReq.assignedRole}
              </p>
              <p>
                <strong>Motivo:</strong> {inspectReq.detail}
              </p>
              {inspectReq.observations && (
                <p className="pt-1">
                  <strong>Observaciones:</strong> {inspectReq.observations}
                </p>
              )}
            </div>

            {inspectReq.history && inspectReq.history.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-[#1b365d] mb-2">
                  Historial de modificaciones
                </p>
                <div className="space-y-2 border-t border-slate-100 pt-2">
                  {inspectReq.history.map((h, i) => (
                    <div key={i} className="text-xs text-slate-600 flex justify-between gap-3">
                      <span>
                        <strong className="text-slate-800">{h.actor}:</strong> {h.action}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                        {h.date}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {canApprove && inspectReq.status === 'en_revision' && (
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <label className="block text-xs font-semibold text-[#1b365d]">
                  Observaciones de resolución
                </label>
                <textarea
                  rows={2}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Ingresa el motivo de aprobación, rechazo o entrega..."
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-xs outline-none focus:border-[#1b365d]"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleDecision('rechazada')}
                    className="px-3.5 py-2 rounded-lg border border-red-200 text-xs font-semibold text-[#c8102e] hover:bg-red-50"
                  >
                    Rechazar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision('aprobada')}
                    className="px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    Aprobar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision('entregada')}
                    className="px-3.5 py-2 rounded-lg bg-[#1b365d] text-white text-xs font-semibold hover:bg-[#102844]"
                  >
                    Marcar entregada
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
