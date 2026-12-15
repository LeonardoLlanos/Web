import React, { useState } from 'react';
import { Lock, ShieldAlert, X } from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import type { AgendaEvent } from '../../types/portal';

const DEGREE_RANK: Record<string, number> = {
  Todos: 0,
  Iniciático: 1,
  'Grado DeMolay': 2,
  'Consejero Adulto': 3,
};

export function CeremoniesView() {
  const { events, currentUser, selectedChapterId, confirmEvent, roleDef } = usePortal();
  const [inspectEvent, setInspectEvent] = useState<AgendaEvent | null>(null);

  const ceremonies = events.filter(
    (e) =>
      e.category === 'ceremonia' &&
      (e.chapterId === selectedChapterId ||
        e.scope === 'departamental' ||
        roleDef.capabilities.canViewAllChapters)
  );

  const userRank = DEGREE_RANK[currentUser?.degree || 'Iniciático'] ?? 1;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
          Agenda Autorizada
        </p>
        <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
          Ceremonias
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Ceremonias de iniciación y elevación. Confirma tu participación y consulta indicaciones autorizadas.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {ceremonies.map((cer) => {
          const reqRank = DEGREE_RANK[cer.minDegree] ?? 0;
          const authorized = userRank >= reqRank || roleDef.capabilities.canViewAllChapters;

          return (
            <article
              key={cer.id}
              className={`rounded-xl p-6 border flex flex-col justify-between gap-4 ${
                cer.status === 'proxima'
                  ? 'bg-white border-[#1b365d]/30'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-start gap-4">
                <div className="px-3.5 py-2.5 rounded-lg bg-[#1b365d] text-white text-center shrink-0">
                  <b className="block font-mono-num text-xl leading-none">{cer.date.slice(8, 10)}</b>
                  <span className="block text-[10px] uppercase tracking-wider text-slate-200 mt-1">
                    {cer.date.slice(5, 7)}/{cer.date.slice(0, 4)}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-[#c8102e] uppercase">
                      {cer.status === 'proxima' ? 'Próxima' : 'Programada'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Grado mínimo: {cer.minDegree}</span>
                  </div>
                  <h2 className="font-serif-display text-xl font-bold text-[#1b365d] mt-1">
                    {cer.title}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    {cer.time} · {cer.location}
                  </p>
                  <p className="text-xs text-slate-500 mt-1.5">
                    Función asignada:{' '}
                    <strong className="text-slate-800">
                      {cer.assignedFunction || 'Por asignar'}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setInspectEvent(cer)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#1b365d] hover:bg-slate-50 transition-colors"
                >
                  Ver indicaciones
                </button>

                {cer.myConfirmation === 'confirmada' ? (
                  <span className="text-xs font-semibold text-emerald-700">
                    Participación confirmada
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => confirmEvent(cer.id, 'confirmada')}
                    className="px-4 py-2 rounded-lg bg-[#c8102e] hover:bg-[#a30c24] text-white text-xs font-semibold transition-colors"
                  >
                    Confirmar participación
                  </button>
                )}
              </div>

              {!authorized && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs text-slate-600">
                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Material ritualístico restringido hasta recibir el {cer.minDegree}.</span>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Privacy Notice */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-[#1b365d] shrink-0 mt-0.5" />
        <div>
          <strong className="block text-sm font-semibold text-[#1b365d]">
            Acceso protegido por grado y función
          </strong>
          <p className="text-xs text-slate-600 mt-1">
            Solo se muestran indicaciones y materiales autorizados para tu grado ({currentUser?.degree}) y cargo vigente ({roleDef.name}).
          </p>
        </div>
      </div>

      {inspectEvent && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#c8102e]">
                  Indicaciones Ceremoniales
                </p>
                <h3 className="font-serif-display text-xl font-bold text-[#1b365d] mt-1">
                  {inspectEvent.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                aria-label="Cerrar"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-slate-700">
              <p>
                <strong>Fecha y sede:</strong> {inspectEvent.date} · {inspectEvent.time} ·{' '}
                {inspectEvent.location}
              </p>
              <p>
                <strong>Indicaciones de acceso:</strong> {inspectEvent.indications}
              </p>
              <div className="p-3 rounded-lg bg-[#f5f7fa] border border-slate-200">
                <strong className="block text-[#1b365d] mb-1">Materiales autorizados:</strong>
                {userRank >= (DEGREE_RANK[inspectEvent.minDegree] ?? 0) ||
                roleDef.capabilities.canViewAllChapters ? (
                  <span>{inspectEvent.authorizedMaterials}</span>
                ) : (
                  <span className="text-slate-500">
                    Reservado para miembros con {inspectEvent.minDegree} o superior.
                  </span>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                className="px-4 py-2 rounded-lg bg-[#1b365d] text-white text-xs font-semibold"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
