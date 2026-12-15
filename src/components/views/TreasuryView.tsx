import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Plus, Sparkles, Users } from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import {
  canAccessMyFees,
  canManageChapterFees,
  PRIMAX_CHAPTER_ID,
} from '../../types/portal';
import { getChapterActiveBrothers } from '../../utils/memberSelectors';

export function TreasuryView() {
  const {
    fees,
    currentUser,
    selectedChapterId,
    members,
    reportFeePayment,
    verifyFeePayment,
    createFee,
    generateAutomaticPrimaxFees,
  } = usePortal();

  const [showCreateFee, setShowCreateFee] = useState(false);
  const [generationMode, setGenerationMode] = useState<'individual' | 'automatico'>('individual');
  const [selectedBrotherFilterId, setSelectedBrotherFilterId] = useState<string>('todos');
  const [targetMemberId, setTargetMemberId] = useState('');
  const [concept, setConcept] = useState('');
  const [kind, setKind] = useState<'cuota' | 'aporte'>('cuota');
  const [amountBs, setAmountBs] = useState(50);
  const [dueDate, setDueDate] = useState('2026-10-31');
  const [submittingBatch, setSubmittingBatch] = useState(false);

  const canManageFees = canManageChapterFees(currentUser);
  const primaxActiveMembers = useMemo(
    () => getChapterActiveBrothers(members, PRIMAX_CHAPTER_ID),
    [members]
  );

  if (!canAccessMyFees(currentUser)) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-lg mx-auto my-8 space-y-3">
        <span className="w-11 h-11 rounded-xl bg-slate-100 text-[#1b365d] grid place-items-center mx-auto">
          <Lock className="w-5 h-5" />
        </span>
        <h1 className="font-serif-display text-xl font-bold text-[#1b365d]">
          Apartado no habilitado para tu capítulo
        </h1>
        <p className="text-sm text-slate-600">
          La sección «Mis cuotas» está disponible exclusivamente para miembros pertenecientes al Capítulo DeMolay Primax «Cochabamba 319» N.º 75003.
        </p>
      </div>
    );
  }

  const effectiveTargetMemberId = targetMemberId || primaxActiveMembers[0]?.uid || currentUser?.uid || '';

  const visibleFees = canManageFees
    ? fees.filter(
        (f) =>
          f.chapterId === PRIMAX_CHAPTER_ID &&
          (selectedBrotherFilterId === 'todos' || f.memberId === selectedBrotherFilterId)
      )
    : fees.filter((f) => f.memberId === currentUser?.uid && f.chapterId === selectedChapterId);

  const myFees = fees.filter((f) => f.memberId === currentUser?.uid);
  const pendingBalance = myFees
    .filter((f) => f.status !== 'pagada')
    .reduce((sum, f) => sum + f.amountBs, 0);
  const paidTotal = myFees
    .filter((f) => f.status === 'pagada')
    .reduce((sum, f) => sum + f.amountBs, 0);
  const lastPaid = myFees.find((f) => f.status === 'pagada')?.paidDate || 'Sin registros';

  const handleCreateFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (concept.trim().length < 3) return;

    if (generationMode === 'automatico') {
      setSubmittingBatch(true);
      try {
        const res = await generateAutomaticPrimaxFees({
          concept: concept.trim(),
          kind,
          amountBs: Number(amountBs),
          dueDate,
        });
        if (res.ok) {
          setConcept('');
          setShowCreateFee(false);
        }
      } finally {
        setSubmittingBatch(false);
      }
      return;
    }

    const member =
      primaxActiveMembers.find((m) => m.uid === effectiveTargetMemberId) || currentUser;
    if (!member) return;
    await createFee({
      memberId: member.uid,
      memberName: member.displayName,
      concept: concept.trim(),
      kind,
      amountBs: Number(amountBs),
      dueDate,
    });
    setConcept('');
    setShowCreateFee(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
            Tesorería Personal y Capitular · Primax «Cochabamba 319»
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
            Mis cuotas y aportes
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Consulta obligaciones, vencimientos, comprobantes y registro de pagos del capítulo.
          </p>
        </div>

        {canManageFees && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setGenerationMode('individual');
                setShowCreateFee((v) => !v);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1b365d] hover:bg-[#102844] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Generar cuota</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setGenerationMode('automatico');
                setShowCreateFee(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#c8102e] hover:bg-[#a30c24] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>Generar automáticamente</span>
            </button>
          </div>
        )}
      </div>

      {/* Personal Summary Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="pb-4 sm:pb-0 sm:pr-6">
          <small className="block text-xs text-slate-500">Saldo pendiente</small>
          <strong className="block font-mono-num text-2xl font-bold text-[#c8102e] mt-1">
            Bs {pendingBalance.toFixed(2)}
          </strong>
        </div>
        <div className="py-4 sm:py-0 sm:px-6">
          <small className="block text-xs text-slate-500">Pagado en la gestión</small>
          <strong className="block font-mono-num text-2xl font-bold text-[#1b365d] mt-1">
            Bs {paidTotal.toFixed(2)}
          </strong>
        </div>
        <div className="pt-4 sm:pt-0 sm:pl-6">
          <small className="block text-xs text-slate-500">Último pago verificado</small>
          <strong className="block font-mono-num text-xl font-bold text-slate-900 mt-1">
            {lastPaid}
          </strong>
        </div>
      </div>

      {showCreateFee && canManageFees && (
        <form
          onSubmit={handleCreateFee}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-serif-display text-lg font-bold text-[#1b365d]">
                {generationMode === 'automatico'
                  ? 'Generación automática · Primax «Cochabamba 319»'
                  : 'Generar cuota individual'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {generationMode === 'automatico'
                  ? `Generará la obligación para los ${primaxActiveMembers.length} miembros activos de Primax «Cochabamba 319», evitando duplicados automáticamente.`
                  : 'Registra una cuota o aporte para un miembro específico de Primax «Cochabamba 319».'}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit shrink-0">
              <button
                type="button"
                onClick={() => setGenerationMode('individual')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  generationMode === 'individual'
                    ? 'bg-white text-[#1b365d] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Individual
              </button>
              <button
                type="button"
                onClick={() => setGenerationMode('automatico')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  generationMode === 'automatico'
                    ? 'bg-white text-[#c8102e] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Generar automáticamente
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {generationMode === 'individual' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Hermano de Primax ({primaxActiveMembers.length} activos)
                </label>
                <select
                  value={effectiveTargetMemberId}
                  onChange={(e) => setTargetMemberId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {primaxActiveMembers.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                      {m.demolayCard ? ` (#${m.demolayCard})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alcance automático</label>
                <div className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-[#1b365d] flex items-center">
                  {primaxActiveMembers.length} miembros activos · Primax «Cochabamba 319»
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Concepto / Período</label>
              <input
                required
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                placeholder="Ej. Cuota octubre 2026"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo y monto (Bs)</label>
              <div className="flex gap-2">
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as 'cuota' | 'aporte')}
                  className="h-10 px-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="cuota">Cuota</option>
                  <option value="aporte">Aporte</option>
                </select>
                <input
                  type="number"
                  min={1}
                  required
                  value={amountBs}
                  onChange={(e) => setAmountBs(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vencimiento</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateFee(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submittingBatch}
              className={`px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-60 ${
                generationMode === 'automatico'
                  ? 'bg-[#c8102e] hover:bg-[#a30c24]'
                  : 'bg-[#1b365d] hover:bg-[#102844]'
              }`}
            >
              {submittingBatch
                ? 'Generando cuotas...'
                : generationMode === 'automatico'
                ? `Generar automáticamente (${primaxActiveMembers.length} miembros)`
                : 'Registrar obligación'}
            </button>
          </div>
        </form>
      )}

      {/* Primax Authorized Brother Selector Bar */}
      {canManageFees && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-4 h-4 text-[#1b365d] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#1b365d]">
                Selector de hermanos · Primax «Cochabamba 319»
              </p>
              <p className="text-[11px] text-slate-500">
                Filtra cuotas por hermano activo del padrón oficial ({primaxActiveMembers.length} activos) o selecciona uno para registrar su cuota.
              </p>
            </div>
          </div>
          <div className="w-full sm:w-80 shrink-0">
            <select
              aria-label="Seleccionar hermano de Primax para consultar cuotas"
              value={selectedBrotherFilterId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedBrotherFilterId(val);
                if (val !== 'todos') {
                  setTargetMemberId(val);
                }
              }}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 outline-none focus:border-[#1b365d]"
            >
              <option value="todos">Todos los hermanos de Primax ({primaxActiveMembers.length})</option>
              {primaxActiveMembers.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                  {m.demolayCard ? ` · ID ${m.demolayCard}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#f5f7fa] text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5 font-semibold">Concepto / Comprobante</th>
                {canManageFees && <th className="py-3.5 px-4 font-semibold">Miembro</th>}
                <th className="py-3.5 px-4 font-semibold">Vencimiento</th>
                <th className="py-3.5 px-4 font-semibold text-right">Monto</th>
                <th className="py-3.5 px-4 font-semibold">Estado</th>
                <th className="py-3.5 px-5 font-semibold text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visibleFees.map((fee) => (
                <tr key={fee.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-5">
                    <strong className="block text-slate-900 font-semibold">{fee.concept}</strong>
                    <small className="text-xs text-slate-500 font-mono-num">
                      {fee.receiptNumber || `${fee.kind === 'cuota' ? 'Cuota' : 'Aporte'} · ${fee.gestionId}`}
                    </small>
                  </td>
                  {canManageFees && (
                    <td className="py-3.5 px-4 text-xs text-slate-700">{fee.memberName || fee.memberId}</td>
                  )}
                  <td className="py-3.5 px-4 text-xs font-mono-num text-slate-600">{fee.dueDate}</td>
                  <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-[#1b365d]">
                    Bs {fee.amountBs.toFixed(2)}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`text-xs font-semibold ${
                        fee.status === 'pagada'
                          ? 'text-emerald-700'
                          : fee.status === 'en_verificacion'
                          ? 'text-[#1b365d]'
                          : 'text-amber-700'
                      }`}
                    >
                      {fee.status === 'pagada'
                        ? 'Pagada'
                        : fee.status === 'en_verificacion'
                        ? 'En verificación'
                        : 'Pendiente'}
                    </span>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    {fee.status === 'pendiente' && fee.memberId === currentUser?.uid && (
                      <button
                        type="button"
                        onClick={() => reportFeePayment(fee.id)}
                        className="px-3 py-1.5 rounded-lg border border-[#1b365d] text-[#1b365d] text-xs font-semibold hover:bg-[#1b365d] hover:text-white transition-colors whitespace-nowrap"
                      >
                        Reportar pago
                      </button>
                    )}
                    {fee.status !== 'pagada' && canManageFees && (
                      <button
                        type="button"
                        onClick={() => verifyFeePayment(fee.id)}
                        className="ml-2 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors whitespace-nowrap"
                      >
                        Verificar y emitir recibo
                      </button>
                    )}
                    {fee.status === 'pagada' && (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Conciliado
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
