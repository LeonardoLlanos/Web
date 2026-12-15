import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import type { AttendanceRecord } from '../../types/portal';
import { getChapterMembersGrouped } from '../../utils/memberSelectors';

export function AttendanceView({
  onOpenRequest,
}: {
  onOpenRequest: (detail?: string, activityDate?: string) => void;
}) {
  const {
    attendance,
    currentUser,
    selectedChapterId,
    selectedGestionId,
    activeChapter,
    roleDef,
    members,
    recordAttendance,
  } = usePortal();

  const [showRegister, setShowRegister] = useState(false);
  const [targetMemberId, setTargetMemberId] = useState(currentUser?.uid || '');
  const [eventTitle, setEventTitle] = useState('');
  const [activityType, setActivityType] = useState<AttendanceRecord['activityType']>('reunion');
  const [date, setDate] = useState('2026-09-20');
  const [location, setLocation] = useState('Templo principal');
  const [status, setStatus] = useState<AttendanceRecord['status']>('presente');
  const [justificationNote, setJustificationNote] = useState('');

  const canManage = roleDef.capabilities.canManageAttendance;
  const groupedMembers = useMemo(
    () => getChapterMembersGrouped(members, selectedChapterId),
    [members, selectedChapterId]
  );

  const myRecords = attendance.filter(
    (a) => a.memberId === currentUser?.uid && a.chapterId === selectedChapterId
  );
  const gestionRecords = myRecords.filter((a) => a.gestionId === selectedGestionId);
  const evaluable = gestionRecords.filter((a) => a.status !== 'confirmada');

  const presentCount = evaluable.filter((a) => a.status === 'presente').length;
  const justifiedCount = evaluable.filter((a) => a.status === 'justificada').length;
  const absentCount = evaluable.filter((a) => a.status === 'ausente').length;
  const pct =
    evaluable.length > 0
      ? Math.round(((presentCount + justifiedCount) / evaluable.length) * 100)
      : 100;
  const minPct = activeChapter?.minAttendancePct || 75;

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = members.find((m) => m.uid === targetMemberId) || currentUser;
    if (!member || eventTitle.trim().length < 2) return;
    await recordAttendance({
      memberId: member.uid,
      memberName: member.displayName,
      eventTitle: eventTitle.trim(),
      activityType,
      date,
      location: location.trim(),
      status,
      justificationNote: justificationNote.trim() || undefined,
    });
    setEventTitle('');
    setJustificationNote('');
    setShowRegister(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
            Registro Personal y Cumplimiento
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
            Mi asistencia
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Porcentaje de gestión, historial completo por actividad y solicitudes de licencia.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManage && (
            <button
              type="button"
              onClick={() => setShowRegister((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1b365d] hover:bg-[#102844] text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar asistencia</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenRequest()}
            className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1b365d] whitespace-nowrap shrink-0"
          >
            Solicitar licencia
          </button>
        </div>
      </div>

      {/* Attendance Summary Hero */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row items-center gap-6">
        <div
          className="w-24 h-24 rounded-full grid place-items-center shrink-0 border-4 border-[#1b365d]"
          aria-label={`Asistencia ${pct}%`}
        >
          <span className="font-mono-num text-2xl font-bold text-[#1b365d]">{pct}%</span>
        </div>

        <div className="flex-1 text-center sm:text-left">
          <h2 className="font-serif-display text-xl font-bold text-[#1b365d]">
            {presentCount + justifiedCount} de {evaluable.length} actividades computadas
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {pct >= minPct
              ? `Cumples el mínimo reglamentario (${minPct}%) configurado para esta gestión.`
              : `Requiere seguimiento: el mínimo reglamentario es ${minPct}%.`}
          </p>
          <div className="mt-3 flex flex-wrap justify-center sm:justify-start items-center gap-4 text-xs text-slate-700 font-mono-num">
            <span>{presentCount} asistencias</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#c8102e] font-semibold">{absentCount} ausencias</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 font-semibold">{justifiedCount} justificadas</span>
          </div>
        </div>
      </div>

      {showRegister && canManage && (
        <form
          onSubmit={handleRecord}
          className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Miembro</label>
            <select
              value={targetMemberId}
              onChange={(e) => setTargetMemberId(e.target.value)}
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Actividad</label>
            <input
              required
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="Ej. Reunión capitular"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo</label>
            <select
              value={activityType}
              onChange={(e) => setActivityType(e.target.value as AttendanceRecord['activityType'])}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="reunion">Reunión</option>
              <option value="instruccion">Instrucción</option>
              <option value="actividad">Actividad</option>
              <option value="ceremonia">Ceremonia</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as AttendanceRecord['status'])}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="presente">Presente</option>
              <option value="justificada">Justificada</option>
              <option value="ausente">Ausente</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Observación</label>
            <input
              value={justificationNote}
              onChange={(e) => setJustificationNote(e.target.value)}
              placeholder="Opcional"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRegister(false)}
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

      {/* Timeline */}
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {myRecords.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">Sin registros de asistencia para mostrar.</p>
        ) : (
          myRecords.map((item) => (
            <article key={item.id} className="p-4 sm:px-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <time className="font-mono-num text-xs font-semibold text-slate-500 w-24 shrink-0">
                  {item.date}
                </time>
                <div className="min-w-0">
                  <strong className="block text-sm font-semibold text-slate-900 truncate">
                    {item.eventTitle}
                  </strong>
                  <small className="block text-xs text-slate-500 truncate">
                    {item.location || 'Templo capitular'} · {item.gestionId}
                    {item.justificationNote ? ` · ${item.justificationNote}` : ''}
                  </small>
                </div>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  item.status === 'presente'
                    ? 'text-emerald-700'
                    : item.status === 'justificada'
                    ? 'text-amber-700'
                    : item.status === 'confirmada'
                    ? 'text-[#1b365d]'
                    : 'text-[#c8102e]'
                }`}
              >
                {item.status === 'presente'
                  ? 'Presente'
                  : item.status === 'justificada'
                  ? 'Justificada'
                  : item.status === 'confirmada'
                  ? 'Confirmada'
                  : 'Ausente'}
              </span>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
