import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import type { DegreeProgress } from '../../types/portal';
import { getChapterMembersGrouped } from '../../utils/memberSelectors';

export function DegreesView() {
  const { degrees, currentUser, roleDef, members, selectedChapterId, selectedGestionId, registerDegree } =
    usePortal();
  const [showAdd, setShowAdd] = useState(false);
  const [memberId, setMemberId] = useState(currentUser?.uid || '');
  const [degreeName, setDegreeName] = useState('Grado DeMolay');
  const [degreeOrder, setDegreeOrder] = useState(2);
  const [receivedDate, setReceivedDate] = useState('2026-09-27');
  const [requirementsSummary, setRequirementsSummary] = useState(
    'Antigüedad, instrucción y evaluación administrativa aprobadas.'
  );

  const canManage = roleDef.capabilities.canManageDegrees;
  const groupedMembers = useMemo(
    () => getChapterMembersGrouped(members, selectedChapterId),
    [members, selectedChapterId]
  );

  const recordedDegrees = degrees
    .filter((d) => d.memberId === currentUser?.uid)
    .sort((a, b) => a.degreeOrder - b.degreeOrder);

  // Garantizar que todas las oficialidades (capitulares y departamentales) puedan consultar
  // su propio grado y progreso incluso si aún no tienen filas históricas individuales en Firestore
  const myDegrees: DegreeProgress[] =
    recordedDegrees.length > 0
      ? recordedDegrees
      : currentUser
      ? [
          {
            id: `deg-profile-${currentUser.uid}`,
            memberId: currentUser.uid,
            chapterId: currentUser.activeChapterId,
            gestionId: selectedGestionId,
            degreeOrder:
              currentUser.degree === 'Iniciático'
                ? 1
                : currentUser.degree === 'Grado DeMolay'
                ? 2
                : 3,
            degreeName:
              currentUser.degree === 'Iniciático' ? 'Grado Iniciático' : currentUser.degree,
            status: 'vigente',
            requirementsSummary: `${roleDef.name} · Registro institucional vigente.`,
          },
        ]
      : [];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await registerDegree({
      memberId,
      degreeName,
      degreeOrder,
      receivedDate,
      requirementsSummary,
    });
    setShowAdd(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
            Trayectoria e Historial
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
            Grados y progreso
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Consulta tu grado vigente, fechas de recepción e historial de progreso institucional.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1b365d] text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar grado</span>
          </button>
        )}
      </div>

      {showAdd && canManage && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Miembro</label>
            <select
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {groupedMembers.activeBrothers.length > 0 && (
                <optgroup label={`Hermanos activos (${groupedMembers.activeBrothers.length})`}>
                  {groupedMembers.activeBrothers.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                      {m.demolayCard ? ` (#${m.demolayCard})` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              {groupedMembers.advisors.length > 0 && (
                <optgroup label={`Tíos / Consejo Consultivo (${groupedMembers.advisors.length})`}>
                  {groupedMembers.advisors.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                    </option>
                  ))}
                </optgroup>
              )}
              {groupedMembers.historical.length > 0 && (
                <optgroup label={`Históricos (${groupedMembers.historical.length})`}>
                  {groupedMembers.historical.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Grado</label>
            <select
              value={degreeName}
              onChange={(e) => {
                const v = e.target.value;
                setDegreeName(v);
                setDegreeOrder(v === 'Grado Iniciático' ? 1 : v === 'Grado DeMolay' ? 2 : 3);
              }}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="Grado Iniciático">Grado Iniciático</option>
              <option value="Grado DeMolay">Grado DeMolay</option>
              <option value="Consejero Adulto">Consejero Adulto</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha de recepción</label>
            <input
              type="date"
              required
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Respaldo administrativo</label>
            <input
              required
              value={requirementsSummary}
              onChange={(e) => setRequirementsSummary(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1b365d] text-white text-xs font-semibold"
            >
              Guardar registro
            </button>
          </div>
        </form>
      )}

      {/* Degree Cards — visible for all chapter & departmental officerships */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {myDegrees.map((deg) => (
          <section
            key={deg.id}
            className={`rounded-xl p-6 border flex items-start gap-4 ${
              deg.status === 'vigente'
                ? 'bg-[#1b365d] text-white border-[#1b365d]'
                : 'bg-white text-slate-900 border-slate-200'
            }`}
          >
            <span
              className={`w-12 h-12 rounded-lg font-serif-display text-xl font-bold grid place-items-center shrink-0 ${
                deg.status === 'vigente'
                  ? 'bg-[#d4af37] text-[#11151b]'
                  : 'bg-slate-100 text-[#1b365d]'
              }`}
            >
              {deg.degreeOrder === 1 ? 'I' : deg.degreeOrder === 2 ? 'II' : 'III'}
            </span>
            <div className="flex-1 min-w-0">
              <small
                className={`block text-[11px] font-semibold uppercase tracking-widest ${
                  deg.status === 'vigente' ? 'text-[#f2d872]' : 'text-[#c8102e]'
                }`}
              >
                {deg.status === 'vigente' ? 'Grado Actual' : `Grado ${deg.degreeOrder}`}
              </small>
              <h2 className="font-serif-display text-xl font-bold mt-1">{deg.degreeName}</h2>
              <p
                className={`text-xs mt-1.5 ${
                  deg.status === 'vigente' ? 'text-slate-200' : 'text-slate-600'
                }`}
              >
                {deg.receivedDate ? `Recibido el ${deg.receivedDate}` : 'Registro activo'} · {deg.gestionId}
              </p>
              {deg.requirementsSummary && (
                <p
                  className={`text-xs mt-2 leading-relaxed ${
                    deg.status === 'vigente' ? 'text-slate-200/90' : 'text-slate-600'
                  }`}
                >
                  {deg.requirementsSummary}
                </p>
              )}
              <p
                className={`text-xs mt-2.5 font-semibold ${
                  deg.status === 'vigente' ? 'text-white' : 'text-emerald-700'
                }`}
              >
                {deg.status === 'vigente' ? 'Vigente' : 'Completado'}
              </p>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
