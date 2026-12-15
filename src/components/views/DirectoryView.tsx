import React, { useMemo, useState } from 'react';
import {
  Award,
  Lock,
  Mail,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import {
  type ActivityState,
  type MajorityClassification,
  type MemberUser,
  type RoleId,
} from '../../types/portal';

const CLASSIFICATION_EDITOR_ROLES: RoleId[] = [
  'maestre_consejero',
  'escriba',
  'consejo_consultivo',
  'presidente_consejo_consultivo',
  'escriba_departamental',
  'admin_tecnico',
];

const MAJORITY_LABELS: Record<MajorityClassification, string> = {
  mayoria_de_edad: 'Mayoría de edad',
  menor_activo: 'Menor activo',
  por_revisar: 'Por revisar',
};

const ACTIVITY_LABELS: Record<ActivityState, string> = {
  activo: 'Activo',
  historico: 'Histórico',
  inactivo: 'Inactivo',
};

type DirectoryTab =
  | 'activos'
  | 'hermanos'
  | 'consejo'
  | 'oficialidad'
  | 'historicos'
  | 'departamental'
  | 'todos';

export function DirectoryView() {
  const {
    members,
    unverifiedDirectoryMembers,
    officerships,
    chapters,
    selectedChapterId,
    roleDef,
    currentUser,
    updateMemberClassification,
  } = usePortal();

  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<DirectoryTab>('activos');
  const [inspectMember, setInspectMember] = useState<MemberUser | null>(null);
  const [editMajority, setEditMajority] = useState<MajorityClassification>('mayoria_de_edad');
  const [editActivity, setEditActivity] = useState<ActivityState>('activo');
  const [savingClassification, setSavingClassification] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(48);

  const canViewAll = roleDef.capabilities.canViewAllChapters;
  const canViewMinorPII = roleDef.capabilities.canViewMinorPII;
  const canEditClassification = Boolean(
    currentUser && CLASSIFICATION_EDITOR_ROLES.includes(currentUser.role)
  );

  // Combina visualmente los miembros verificados con los registros suplementarios del padrón
  // para que todos los hermanos figuren en «Hermanos y Tíos» sin paneles ni avisos de validación,
  // conservando la bandera interna isUnverifiedRecord para aislarlos de procesos sensibles.
  const chapterScopedMembers = useMemo(() => {
    const primary = members.filter(
      (m) =>
        canViewAll ||
        m.activeChapterId === selectedChapterId ||
        m.directoryKind === 'departamental'
    );
    const supplemental = unverifiedDirectoryMembers.filter(
      (m) => canViewAll || m.activeChapterId === selectedChapterId
    );
    const seenUids = new Set(primary.map((m) => m.uid));
    const combined = [...primary];
    for (const s of supplemental) {
      if (!seenUids.has(s.uid)) {
        seenUids.add(s.uid);
        combined.push(s);
      }
    }
    return combined;
  }, [members, unverifiedDirectoryMembers, canViewAll, selectedChapterId]);

  const counts = useMemo(() => {
    const active = chapterScopedMembers.filter((m) =>
      m.activityState ? m.activityState === 'activo' : m.status === 'activo'
    ).length;
    const hermanos = chapterScopedMembers.filter(
      (m) =>
        m.directoryKind === 'hermano' &&
        (m.activityState ? m.activityState === 'activo' : m.status === 'activo')
    ).length;
    const historical = chapterScopedMembers.filter(
      (m) => m.activityState === 'historico' || m.status === 'mayoria'
    ).length;
    const council = chapterScopedMembers.filter((m) => m.directoryKind === 'consejo').length;
    const dept = chapterScopedMembers.filter((m) => m.directoryKind === 'departamental').length;
    return {
      all: chapterScopedMembers.length,
      active,
      hermanos,
      historical,
      council,
      dept,
    };
  }, [chapterScopedMembers]);

  const activeOfficerships = useMemo(() => {
    return officerships.filter(
      (o) =>
        (canViewAll || o.chapterId === selectedChapterId) &&
        (o.gestionId === '2026-II' || o.status === 'vigente')
    );
  }, [officerships, canViewAll, selectedChapterId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chapterScopedMembers.filter((m) => {
      if (activeTab === 'activos') {
        const isActive = m.activityState ? m.activityState === 'activo' : m.status === 'activo';
        if (!isActive) return false;
      } else if (activeTab === 'hermanos') {
        const isActive = m.activityState ? m.activityState === 'activo' : m.status === 'activo';
        if (m.directoryKind !== 'hermano' || !isActive) return false;
      } else if (activeTab === 'historicos') {
        const isHist = m.activityState === 'historico' || m.status === 'mayoria';
        if (!isHist) return false;
      } else if (activeTab === 'consejo') {
        if (m.directoryKind !== 'consejo') return false;
      } else if (activeTab === 'departamental') {
        if (m.directoryKind !== 'departamental') return false;
      }

      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        (m.titleLabel || '').toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q) ||
        (m.demolayCard || '').toLowerCase().includes(q)
      );
    });
  }, [chapterScopedMembers, activeTab, search]);

  const filteredOfficerships = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeOfficerships.filter((o) => {
      if (!q) return true;
      return (
        o.holderName.toLowerCase().includes(q) ||
        o.position.toLowerCase().includes(q) ||
        (o.demolayCard || '').toLowerCase().includes(q)
      );
    });
  }, [activeOfficerships, search]);

  const openInspectModal = (person: MemberUser) => {
    setInspectMember(person);
    setEditMajority(person.majorityStatus || (person.isMinor ? 'menor_activo' : 'mayoria_de_edad'));
    setEditActivity(person.activityState || (person.status === 'activo' ? 'activo' : 'historico'));
  };

  const handleSaveClassification = async () => {
    if (!inspectMember || !canEditClassification) return;
    setSavingClassification(true);
    try {
      const ok = await updateMemberClassification(inspectMember.uid, {
        majorityStatus: editMajority,
        activityState: editActivity,
      });
      if (ok) {
        setInspectMember((prev) =>
          prev
            ? {
                ...prev,
                majorityStatus: editMajority,
                activityState: editActivity,
                isMinor: editMajority === 'mayoria_de_edad' ? false : prev.isMinor,
              }
            : null
        );
      }
    } finally {
      setSavingClassification(false);
    }
  };

  const visibleMembers = filtered.slice(0, visibleLimit);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
            Directorio Privado
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
            Hermanos, tíos y autoridades
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Contactos autorizados conforme a permisos vigentes y protocolo de protección de menores.
          </p>
        </div>

        <label className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleLimit(48);
            }}
            placeholder="Buscar por nombre, cargo o ID DeMolay"
            className="w-full h-10 pl-10 pr-3.5 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-[#1b365d]"
          />
        </label>
      </div>

      {/* Category & Activity Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              { id: 'activos', label: `Activos 2026 (${counts.active})` },
              { id: 'hermanos', label: `Hermanos (${counts.hermanos})` },
              { id: 'consejo', label: `Tíos / Consejo (${counts.council})` },
              { id: 'oficialidad', label: `Oficialidad II-2026 (${activeOfficerships.length})` },
              { id: 'historicos', label: `Históricos / Mayoría (${counts.historical})` },
              { id: 'departamental', label: `Departamental (${counts.dept})` },
              { id: 'todos', label: `Todos (${counts.all})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setVisibleLimit(48);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-[#1b365d] font-semibold shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Officership II-2026 Roster View */}
      {activeTab === 'oficialidad' ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
            <Award className="w-5 h-5 text-[#1b365d] shrink-0 mt-0.5" />
            <div className="text-xs text-slate-600 leading-relaxed">
              <strong className="text-[#1b365d]">Oficialidad Capitular Gestión II-2026:</strong>{' '}
              Listado oficial de cargos instalados para la gestión vigente del capítulo.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredOfficerships.map((off) => {
              const linkedMember = off.holderUid
                ? members.find((m) => m.uid === off.holderUid)
                : undefined;
              const chap = chapters.find((c) => c.id === off.chapterId);
              return (
                <article
                  key={off.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#c8102e]">
                        {off.position}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#1b365d] truncate">{off.holderName}</h3>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {off.demolayCard && (
                        <>
                          <span className="font-mono text-slate-600">ID {off.demolayCard}</span>
                          <span>·</span>
                        </>
                      )}
                      <span className="truncate">{chap?.name || off.chapterId}</span>
                    </div>
                  </div>
                  {linkedMember && (canViewMinorPII || canEditClassification) && (
                    <button
                      type="button"
                      onClick={() => openInspectModal(linkedMember)}
                      className="px-2.5 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-[#1b365d] hover:bg-slate-50 shrink-0"
                    >
                      Ficha
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        /* Directory Grid */
        <>
          {visibleMembers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No se encontraron miembros con el criterio seleccionado.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleMembers.map((person) => {
                const chap = chapters.find((c) => c.id === person.activeChapterId);
                const hideContact = person.isMinor && !canViewMinorPII;
                const activityLabel = person.activityState
                  ? ACTIVITY_LABELS[person.activityState]
                  : person.status === 'activo'
                  ? 'Activo'
                  : 'Histórico';

                return (
                  <article
                    key={person.uid}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`w-11 h-11 rounded-xl text-white text-xs font-bold grid place-items-center shrink-0 ${
                          person.directoryKind === 'consejo'
                            ? 'bg-[#1b365d]'
                            : person.directoryKind === 'departamental'
                            ? 'bg-[#d4af37] text-[#11151b]'
                            : person.activityState === 'historico'
                            ? 'bg-slate-600'
                            : 'bg-[#c8102e]'
                        }`}
                      >
                        {person.initials}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <small className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                            {person.directoryKind === 'consejo'
                              ? 'Consejo Consultivo'
                              : person.directoryKind === 'departamental'
                              ? 'Nivel Departamental'
                              : 'Membresía Capitular'}
                          </small>
                          {person.demolayCard && (
                            <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              #{person.demolayCard}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-[#1b365d] truncate mt-0.5">
                          {person.displayName}
                        </h3>
                        <p className="text-xs text-slate-600 truncate">
                          {person.titleLabel || person.role}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              activityLabel === 'Activo'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {activityLabel}
                          </span>
                          {person.majorityStatus && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-50/70 text-[#1b365d] border border-blue-200/70">
                              {MAJORITY_LABELS[person.majorityStatus]}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400 truncate">
                            {chap?.name || person.activeChapterId}
                          </span>
                        </div>
                      </div>
                    </div>

                    {hideContact ? (
                      <span
                        title="Contacto protegido (menor de edad)"
                        className="w-9 h-9 rounded-lg bg-slate-100 text-slate-500 grid place-items-center shrink-0"
                      >
                        <Lock className="w-4 h-4" />
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {person.publicEmail && (
                          <a
                            href={`mailto:${person.publicEmail}`}
                            aria-label={`Escribir a ${person.displayName}`}
                            className="w-9 h-9 rounded-lg border border-slate-200 text-[#1b365d] hover:bg-slate-50 grid place-items-center"
                          >
                            <Mail className="w-4 h-4" />
                          </a>
                        )}
                        {(canViewMinorPII || canEditClassification) && (
                          <button
                            type="button"
                            onClick={() => openInspectModal(person)}
                            aria-label={`Ver ficha autorizada de ${person.displayName}`}
                            className="px-2.5 h-9 rounded-lg border border-slate-200 text-xs font-semibold text-[#1b365d] hover:bg-slate-50"
                          >
                            Ficha
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {filtered.length > visibleLimit && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 60)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#1b365d] hover:bg-slate-50"
              >
                Mostrar más ({filtered.length - visibleLimit} restantes)
              </button>
              <button
                type="button"
                onClick={() => setVisibleLimit(filtered.length)}
                className="px-4 py-2 rounded-lg bg-[#1b365d] text-white text-xs font-semibold hover:bg-[#152b4a]"
              >
                Mostrar todos ({filtered.length})
              </button>
            </div>
          )}
        </>
      )}

      {/* Protected Minor & PII Notice */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#1b365d] shrink-0 mt-0.5" />
        <p className="text-xs text-slate-600 leading-relaxed">
          <strong className="text-[#1b365d]">Protección de menores de edad y datos personales:</strong>{' '}
          Los datos de contacto directo, fechas de nacimiento y tutores de miembros menores de edad permanecen ocultos en el directorio general y solo son visibles para autoridades habilitadas. La clasificación de mayoría de edad y actividad es independiente y revisable sin alterar registros históricos originales.
        </p>
      </div>

      {inspectMember && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#c8102e]">
                  Ficha Protegida · Acceso Auditado
                </p>
                <h3 className="font-serif-display text-xl font-bold text-[#1b365d] mt-1">
                  {inspectMember.displayName}
                </h3>
                {inspectMember.demolayCard && (
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    ID DeMolay Card: {inspectMember.demolayCard}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectMember(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-700 space-y-2 bg-[#f5f7fa] p-4 rounded-lg border border-slate-200">
              <p>
                <strong>Cargo / Perfil:</strong> {inspectMember.titleLabel || inspectMember.role}
              </p>
              <p>
                <strong>Grado:</strong> {inspectMember.degree}
              </p>
              {inspectMember.initiationDate && (
                <p>
                  <strong>Fecha de Iniciación:</strong> {inspectMember.initiationDate}
                </p>
              )}
              {inspectMember.elevationDate && (
                <p>
                  <strong>Fecha de Elevación:</strong> {inspectMember.elevationDate}
                </p>
              )}
              <p>
                <strong>Menor de edad:</strong> {inspectMember.isMinor ? 'Sí (Protección especial)' : 'No'}
              </p>
              {canViewMinorPII && (
                <>
                  <p>
                    <strong>Correo:</strong>{' '}
                    {inspectMember.privateContact?.email || inspectMember.publicEmail || 'No registrado'}
                  </p>
                  <p>
                    <strong>Teléfono:</strong> {inspectMember.privateContact?.phone || 'No registrado'}
                  </p>
                  {inspectMember.privateContact?.guardianName && (
                    <p>
                      <strong>Tutor legal:</strong> {inspectMember.privateContact.guardianName} (
                      {inspectMember.privateContact.guardianPhone})
                    </p>
                  )}
                </>
              )}
            </div>

            {canEditClassification && !inspectMember.isUnverifiedRecord && (
              <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-white">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#1b365d]" />
                  <h4 className="text-xs font-bold text-[#1b365d] uppercase tracking-wider">
                    Clasificación independiente
                  </h4>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Ajusta el estado de mayoría de edad o actividad de manera independiente sin modificar fechas de nacimiento originales.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Estado de mayoría
                    </span>
                    <select
                      value={editMajority}
                      onChange={(e) => setEditMajority(e.target.value as MajorityClassification)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none focus:border-[#1b365d]"
                    >
                      <option value="mayoria_de_edad">Mayoría de edad</option>
                      <option value="menor_activo">Menor activo</option>
                      <option value="por_revisar">Por revisar</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Estado de actividad
                    </span>
                    <select
                      value={editActivity}
                      onChange={(e) => setEditActivity(e.target.value as ActivityState)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 outline-none focus:border-[#1b365d]"
                    >
                      <option value="activo">Activo</option>
                      <option value="historico">Histórico</option>
                      <option value="inactivo">Inactivo</option>
                    </select>
                  </label>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingClassification}
                    onClick={handleSaveClassification}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1b365d] text-white text-xs font-semibold hover:bg-[#152b4a] disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingClassification ? 'Guardando...' : 'Guardar clasificación'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectMember(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Cerrar ficha
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

