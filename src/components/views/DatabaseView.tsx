import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Cake,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  Loader2,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import {
  canAccessChapterDatabase,
  type ActivityState,
  type ChapterDatabaseMemberRow,
  type ChapterDatabaseSummaryResponse,
  type MajorityClassification,
} from '../../types/portal';
import {
  exportChapterDatabaseExcelApi,
  exportForasterosExcelApi,
  fetchChapterDatabaseSummaryApi,
  updateChapterDatabaseMemberApi,
} from '../../services/apiClient';

type DatabaseTab =
  | 'miembros'
  | 'consejo'
  | 'oficialidad'
  | 'historico'
  | 'cumpleanos'
  | 'forasteros';

const MONTH_NAMES_ES = [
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

function downloadBase64File(base64: string, fileName: string, mimeType: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatDateDdMmYyyy(iso?: string): string {
  if (!iso) return '—';
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function DatabaseView() {
  const { currentUser, isDemoMode, showToast } = usePortal();
  const isAllowed = canAccessChapterDatabase(currentUser);

  const [activeTab, setActiveTab] = useState<DatabaseTab>('miembros');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<ChapterDatabaseSummaryResponse | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState<'todos' | ActivityState>('todos');

  const [exportingOfficial, setExportingOfficial] = useState(false);
  const [exportingForasteros, setExportingForasteros] = useState(false);

  // Edit modal state
  const [editingMember, setEditingMember] = useState<ChapterDatabaseMemberRow | null>(null);
  const [editForm, setEditForm] = useState<{
    publicEmail: string;
    phone: string;
    ciNumber: string;
    address: string;
    majorityStatus: MajorityClassification;
    activityState: ActivityState;
  }>({
    publicEmail: '',
    phone: '',
    ciNumber: '',
    address: '',
    majorityStatus: 'mayoria_de_edad',
    activityState: 'activo',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const authParams = useMemo(
    () => ({
      isDemo: isDemoMode,
      demoRole: isDemoMode ? currentUser?.role : undefined,
      demoChapterId: isDemoMode ? currentUser?.activeChapterId : undefined,
      demoDisplayName: isDemoMode ? currentUser?.displayName : undefined,
    }),
    [isDemoMode, currentUser?.role, currentUser?.activeChapterId, currentUser?.displayName]
  );

  const loadSummary = async () => {
    if (!isAllowed || !currentUser) return;
    setLoading(true);
    setError('');
    try {
      const resp = await fetchChapterDatabaseSummaryApi(authParams);
      if (!resp.ok) {
        setError(resp.error || 'No se pudo cargar la Base de Datos del capítulo.');
        return;
      }
      setSummary(resp);
    } catch {
      setError('Error de conexión al consultar la Base de Datos del capítulo.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, [isAllowed, currentUser?.uid, currentUser?.role, currentUser?.activeChapterId, isDemoMode]);

  const members = summary?.members || [];
  const officerships = summary?.officerships || [];
  const gestiones = summary?.gestiones || [];
  const forasteros = summary?.forasteros || [];

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (activityFilter !== 'todos' && m.activityState !== activityFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.demolayCard.toLowerCase().includes(q) ||
        (m.publicEmail || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.ciNumber || '').toLowerCase().includes(q)
      );
    });
  }, [members, searchQuery, activityFilter]);

  const advisors = useMemo(
    () => members.filter((m) => m.directoryKind === 'consejo'),
    [members]
  );

  const currentOfficerships = useMemo(
    () => officerships.filter((o) => o.gestionId === '2026-II' || o.status === 'vigente'),
    [officerships]
  );

  const birthdaysByMonth = useMemo(() => {
    const groups = Array.from({ length: 12 }, (_, idx) => ({
      monthIdx: idx,
      monthName: MONTH_NAMES_ES[idx],
      entries: [] as Array<{ day: number; member: ChapterDatabaseMemberRow }>,
    }));
    members.forEach((m) => {
      const match = (m.birthDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!match) return;
      const monthIdx = Number(match[2]) - 1;
      const day = Number(match[3]);
      if (monthIdx >= 0 && monthIdx < 12) {
        groups[monthIdx].entries.push({ day, member: m });
      }
    });
    groups.forEach((g) => g.entries.sort((a, b) => a.day - b.day));
    return groups;
  }, [members]);

  const openEditModal = (member: ChapterDatabaseMemberRow) => {
    setEditingMember(member);
    setEditForm({
      publicEmail: member.publicEmail || '',
      phone: member.phone || '',
      ciNumber: member.ciNumber || '',
      address: member.address || '',
      majorityStatus: member.majorityStatus,
      activityState: member.activityState,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSavingEdit(true);
    try {
      const resp = await updateChapterDatabaseMemberApi({
        uid: editingMember.uid,
        patch: editForm,
        ...authParams,
      });
      if (!resp.ok || !resp.member) {
        showToast(resp.error || 'No se pudo actualizar el registro del miembro.', 'error');
        return;
      }
      setSummary((prev) => {
        if (!prev || !prev.members) return prev;
        const nextMembers = prev.members.map((m) =>
          m.uid === resp.member!.uid ? resp.member! : m
        );
        return {
          ...prev,
          members: nextMembers,
          stats: prev.stats
            ? {
                ...prev.stats,
                activeMembers: nextMembers.filter((m) => m.activityState === 'activo').length,
                historicalCount: nextMembers.filter((m) => m.activityState !== 'activo').length,
              }
            : prev.stats,
        };
      });
      setEditingMember(null);
      showToast(
        'Registro actualizado. El archivo Excel oficial reflejará este cambio al instante.',
        'success'
      );
    } catch {
      showToast('Error al guardar los cambios del miembro.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportOfficialExcel = async () => {
    setExportingOfficial(true);
    try {
      const resp = await exportChapterDatabaseExcelApi(authParams);
      if (!resp.ok || !resp.base64 || !resp.fileName || !resp.mimeType) {
        showToast(resp.error || 'No se pudo generar el archivo Excel oficial.', 'error');
        return;
      }
      downloadBase64File(resp.base64, resp.fileName, resp.mimeType);
      showToast('Base de Datos Oficial descargada en Excel (.xlsx) con 7 hojas.', 'success');
    } catch {
      showToast('Error al exportar la Base de Datos Oficial.', 'error');
    } finally {
      setExportingOfficial(false);
    }
  };

  const handleExportForasterosExcel = async () => {
    setExportingForasteros(true);
    try {
      const resp = await exportForasterosExcelApi(authParams);
      if (!resp.ok || !resp.base64 || !resp.fileName || !resp.mimeType) {
        showToast(resp.error || 'No se pudo generar el archivo Excel de forasteros.', 'error');
        return;
      }
      downloadBase64File(resp.base64, resp.fileName, resp.mimeType);
      showToast('Base de Datos Independiente de Forasteros descargada (.xlsx).', 'success');
    } catch {
      showToast('Error al exportar la base de forasteros.', 'error');
    } finally {
      setExportingForasteros(false);
    }
  };

  if (!isAllowed) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-red-50 text-[#c8102e] grid place-items-center mx-auto">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h1 className="font-serif-display text-2xl font-bold text-[#102A54]">
          Acceso restringido a la Base de Datos
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          La sección <strong>Base de Datos</strong> es exclusiva del Maestre Consejero, Escriba,
          Consejo Consultivo y Presidente del Consejo Consultivo de cada capítulo.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="w-12 h-12 rounded-2xl bg-[#102A54] text-[#F2D872] grid place-items-center shrink-0">
            <Database className="w-6 h-6" />
          </span>
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] font-semibold text-[#9A7418]">
              Registro Institucional Vivo · Solo tu Capítulo
            </p>
            <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#102A54] mt-0.5">
              Base de Datos — {summary?.chapter?.shortName || 'Capítulo'}
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              {summary?.chapter?.fullName || 'Base de datos capitular oficial'} · La descarga en
              Excel se genera en tiempo real con los datos actuales (7 hojas oficiales).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportOfficialExcel}
            disabled={exportingOfficial || loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white text-xs font-bold shadow-xs disabled:opacity-60"
          >
            {exportingOfficial ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4 text-[#F2D872]" />
            )}
            <span>Descargar Base de Datos Oficial (.xlsx)</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-xs font-medium text-red-800 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {[
          {
            label: 'Miembros Oficiales',
            value: summary?.stats?.totalMembers ?? 0,
            tone: 'text-[#102A54]',
          },
          {
            label: 'Activos 2026',
            value: summary?.stats?.activeMembers ?? 0,
            tone: 'text-emerald-700',
          },
          {
            label: 'Consejo Consultivo',
            value: summary?.stats?.advisorsCount ?? 0,
            tone: 'text-blue-700',
          },
          {
            label: 'Oficialidad II-2026',
            value: summary?.stats?.officershipsCount ?? 0,
            tone: 'text-[#9A7418]',
          },
          {
            label: 'Forasteros (Indep.)',
            value: summary?.stats?.forasterosCount ?? 0,
            tone: 'text-[#c8102e]',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5"
          >
            <span className="text-[11px] font-semibold text-slate-500 block">{kpi.label}</span>
            <strong className={`font-mono-num text-2xl font-bold block mt-1 ${kpi.tone}`}>
              {kpi.value}
            </strong>
          </div>
        ))}
      </div>

      {/* Tabs Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="border-b border-slate-200 px-4 pt-3 flex flex-wrap gap-1.5 bg-slate-50/70">
          {(
            [
              { id: 'miembros', label: `Miembros (${members.length})`, icon: Users },
              { id: 'consejo', label: `Consejo Consultivo (${advisors.length})`, icon: ShieldCheck },
              {
                id: 'oficialidad',
                label: `Oficialidad II-2026 (${currentOfficerships.length})`,
                icon: Award,
              },
              { id: 'historico', label: `Histórico (${gestiones.length})`, icon: History },
              { id: 'cumpleanos', label: 'Cumpleaños', icon: Cake },
              {
                id: 'forasteros',
                label: `Forasteros Pre-Iniciación (${forasteros.length})`,
                icon: UserPlus,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 transition-colors ${
                  active
                    ? 'border-[#102A54] bg-white text-[#102A54]'
                    : 'border-transparent text-slate-600 hover:text-[#102A54]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: MIEMBROS */}
        {activeTab === 'miembros' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nombre, ID DeMolay, correo, teléfono o CI..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'activo', label: 'Activos' },
                    { id: 'historico', label: 'Históricos' },
                    { id: 'inactivo', label: 'Inactivos' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActivityFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      activityFilter === f.id
                        ? 'bg-[#102A54] text-white border-[#102A54]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && members.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#102A54]" />
                Cargando base de datos oficial...
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No se encontraron miembros con los filtros seleccionados.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#102A54] text-white text-[11px] uppercase tracking-wider">
                      <th className="py-2.5 px-3 font-semibold">ID</th>
                      <th className="py-2.5 px-3 font-semibold">Nombre completo</th>
                      <th className="py-2.5 px-3 font-semibold">Nacimiento / Edad</th>
                      <th className="py-2.5 px-3 font-semibold">Grado</th>
                      <th className="py-2.5 px-3 font-semibold">Estado</th>
                      <th className="py-2.5 px-3 font-semibold">Contacto</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Editar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMembers.map((m) => (
                      <tr key={m.uid} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono-num font-semibold text-[#102A54]">
                          {m.demolayCard}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-slate-900 block">{m.fullName}</span>
                          {m.titleLabel && (
                            <span className="text-[11px] text-[#9A7418]">{m.titleLabel}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          <span>{formatDateDdMmYyyy(m.birthDate)}</span>
                          {m.age !== null && (
                            <span
                              className={`ml-1.5 font-mono-num text-[11px] px-1.5 py-0.5 rounded ${
                                m.age >= 21
                                  ? 'bg-[#FCE3D2] text-[#8C3B0B] font-semibold'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {m.age} años
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{m.degree}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                              m.activityState === 'activo'
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {m.activityState === 'activo'
                              ? 'Activo'
                              : m.activityState === 'inactivo'
                              ? 'Inactivo'
                              : 'Histórico'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-[200px] truncate">
                          {[m.publicEmail, m.phone, m.ciNumber ? `CI: ${m.ciNumber}` : '']
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#102A54] text-[#102A54] font-semibold"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CONSEJO CONSULTIVO */}
        {activeTab === 'consejo' && (
          <div className="p-5">
            {advisors.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No hay miembros del Consejo Consultivo registrados en este capítulo.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#102A54] text-white text-[11px] uppercase">
                      <th className="py-2.5 px-3">ID</th>
                      <th className="py-2.5 px-3">Nombre</th>
                      <th className="py-2.5 px-3">Cargo</th>
                      <th className="py-2.5 px-3">Correo / Teléfono</th>
                      <th className="py-2.5 px-3 text-right">Editar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {advisors.map((m) => (
                      <tr key={m.uid} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono-num font-semibold text-[#102A54]">
                          {m.demolayCard}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{m.fullName}</td>
                        <td className="py-2.5 px-3 text-[#9A7418] font-medium">
                          {m.titleLabel || 'Consejo Consultivo'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {[m.publicEmail, m.phone].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-[#102A54] text-[#102A54] font-semibold"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: OFICIALIDAD II-2026 */}
        {activeTab === 'oficialidad' && (
          <div className="p-5">
            {currentOfficerships.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No hay oficialidad vigente registrada para este capítulo.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#102A54] text-white text-[11px] uppercase">
                      <th className="py-2.5 px-3">Cargo</th>
                      <th className="py-2.5 px-3">Titular</th>
                      <th className="py-2.5 px-3">ID DeMolay</th>
                      <th className="py-2.5 px-3">Cuerpo</th>
                      <th className="py-2.5 px-3">Gestión</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentOfficerships.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-semibold text-[#102A54]">{o.position}</td>
                        <td className="py-2.5 px-3 text-slate-900">{o.holderName}</td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">
                          {o.demolayCard || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 capitalize">
                          {o.bodyType.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">{o.gestionId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: HISTÓRICO DE GESTIONES */}
        {activeTab === 'historico' && (
          <div className="p-5">
            {gestiones.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No hay gestiones históricas registradas para este capítulo.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#102A54] text-white text-[11px] uppercase">
                      <th className="py-2.5 px-3">Gestión</th>
                      <th className="py-2.5 px-3">Maestre Consejero</th>
                      <th className="py-2.5 px-3">Escriba</th>
                      <th className="py-2.5 px-3">Presidente C.C.</th>
                      <th className="py-2.5 px-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gestiones.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono-num font-bold text-[#102A54]">
                          {g.label}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">{g.maestreConsejero || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-700">{g.escriba || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-700">{g.presidenteConsejo || '—'}</td>
                        <td className="py-2.5 px-3 capitalize text-slate-600">{g.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: CUMPLEAÑOS */}
        {activeTab === 'cumpleanos' && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {birthdaysByMonth.map((group) => (
              <div
                key={group.monthIdx}
                className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/50"
              >
                <div className="px-3.5 py-2 bg-[#102A54] text-white flex items-center justify-between text-xs font-bold">
                  <span>{group.monthName}</span>
                  <span className="font-mono-num text-[#F2D872]">{group.entries.length}</span>
                </div>
                <div className="p-3 max-h-52 overflow-y-auto space-y-1.5 text-xs">
                  {group.entries.length === 0 ? (
                    <span className="text-slate-400">Sin cumpleaños registrados</span>
                  ) : (
                    group.entries.map(({ day, member }) => (
                      <div
                        key={member.uid}
                        className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0"
                      >
                        <span className="font-mono-num font-bold text-[#9A7418] w-6 shrink-0">
                          {String(day).padStart(2, '0')}
                        </span>
                        <span className="text-slate-800 truncate flex-1">{member.fullName}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 6: FORASTEROS (BASE INDEPENDIENTE PRE-INICIACIÓN) */}
        {activeTab === 'forasteros' && (
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-950">
                <strong>Base de Datos Independiente de Forasteros (Pre-Iniciación):</strong> Estos
                registros provienen exclusivamente del módulo «Papeles para el Balotaje» y se
                mantienen estrictamente separados de la Base de Datos Oficial de miembros del
                capítulo.
              </div>
              <button
                type="button"
                onClick={handleExportForasterosExcel}
                disabled={exportingForasteros || forasteros.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-xs font-semibold text-[#102A54] disabled:opacity-50"
              >
                {exportingForasteros ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                )}
                <span>Exportar Forasteros (.xlsx)</span>
              </button>
            </div>

            {forasteros.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No hay forasteros registrados actualmente en la base independiente de este capítulo.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#102A54] text-white text-[11px] uppercase">
                      <th className="py-2.5 px-3">Forastero</th>
                      <th className="py-2.5 px-3">C.I.</th>
                      <th className="py-2.5 px-3">Nacimiento / Edad</th>
                      <th className="py-2.5 px-3">Estudios</th>
                      <th className="py-2.5 px-3">Padrino</th>
                      <th className="py-2.5 px-3">Fecha Balotaje</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {forasteros.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-semibold text-[#102A54]">{f.fullName}</td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-700">{f.ciFormatted}</td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {formatDateDdMmYyyy(f.birthDate)}
                          {f.calculatedAge !== null ? ` (${f.calculatedAge} años)` : ''}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {f.educationType === 'colegio'
                            ? `${f.schoolName} · ${f.schoolGrade}`
                            : `${f.universityName} · ${f.universityCareer}`}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{f.sponsor.fullName}</td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">
                          {formatDateDdMmYyyy(f.balotajeDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Member Edit Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-[#102A54] text-white flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#F2D872] font-semibold">
                  ID DeMolay: {editingMember.demolayCard}
                </p>
                <h2 className="font-serif-display text-lg font-bold">{editingMember.fullName}</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1.5 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={editForm.publicEmail}
                    onChange={(e) => setEditForm((p) => ({ ...p, publicEmail: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Teléfono / Celular
                  </label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Cédula de Identidad
                  </label>
                  <input
                    type="text"
                    value={editForm.ciNumber}
                    onChange={(e) => setEditForm((p) => ({ ...p, ciNumber: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Dirección</label>
                  <input
                    type="text"
                    value={editForm.address}
                    onChange={(e) => setEditForm((p) => ({ ...p, address: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Estado de actividad
                  </label>
                  <select
                    value={editForm.activityState}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        activityState: e.target.value as ActivityState,
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value="activo">Activo</option>
                    <option value="historico">Histórico</option>
                    <option value="inactivo">Inactivo</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Clasificación mayoría de edad
                  </label>
                  <select
                    value={editForm.majorityStatus}
                    onChange={(e) =>
                      setEditForm((p) => ({
                        ...p,
                        majorityStatus: e.target.value as MajorityClassification,
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                  >
                    <option value="menor_activo">Menor activo</option>
                    <option value="mayoria_de_edad">Mayoría de edad</option>
                    <option value="por_revisar">Por revisar</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#102A54] hover:bg-[#193B72] text-white font-bold disabled:opacity-60"
                >
                  {savingEdit ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Guardar cambios</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
