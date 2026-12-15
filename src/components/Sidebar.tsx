import React from 'react';
import {
  Award,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  Coins,
  Database,
  FileCheck2,
  FileText,
  HelpCircle,
  Home,
  ScrollText,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  canAccessBalotajePapers,
  canAccessChapterDatabase,
  canAccessElevationPapers,
  canAccessInitiationPapers,
  canAccessMyFees,
  type PortalSection,
} from '../types/portal';

interface NavEntry {
  id: PortalSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function Sidebar({
  mobileOpen,
  onClose,
}: {
  mobileOpen: boolean;
  onClose: () => void;
}) {
  const {
    activeSection,
    setActiveSection,
    activeChapter,
    fees,
    requests,
    currentUser,
    isDemoMode,
  } = usePortal();

  const showMyFees = canAccessMyFees(currentUser);
  const showElevationPapers = canAccessElevationPapers(currentUser);
  const showBalotajePapers = canAccessBalotajePapers(currentUser);
  const showInitiationPapers = canAccessInitiationPapers(currentUser);
  const showChapterDatabase = canAccessChapterDatabase(currentUser);

  const pendingFeesCount = showMyFees
    ? fees.filter((f) => f.memberId === currentUser?.uid && f.status === 'pendiente').length
    : 0;
  const openRequestsCount = requests.filter(
    (r) => r.memberId === currentUser?.uid && r.status === 'en_revision'
  ).length;

  const navItems: NavEntry[] = [
    { id: 'inicio', label: 'Inicio', icon: Home },
    { id: 'agenda', label: 'Agenda y reuniones', icon: CalendarDays },
    ...(showMyFees
      ? [{ id: 'cuotas' as const, label: 'Mis cuotas', icon: Coins, badge: pendingFeesCount }]
      : []),
    { id: 'asistencia', label: 'Mi asistencia', icon: CheckSquare },
    { id: 'ceremonias', label: 'Ceremonias', icon: Sparkles },
    ...(showBalotajePapers
      ? [{ id: 'papeles_balotaje' as const, label: 'Papeles para el Balotaje', icon: ClipboardList }]
      : []),
    ...(showInitiationPapers
      ? [
          {
            id: 'papeles_iniciacion' as const,
            label: 'Papeles para la Iniciación',
            icon: FileCheck2,
          },
        ]
      : []),
    ...(showElevationPapers
      ? [{ id: 'papeles_elevacion' as const, label: 'Papeles para la Elevación', icon: ScrollText }]
      : []),
    ...(showChapterDatabase
      ? [{ id: 'base_datos' as const, label: 'Base de Datos', icon: Database }]
      : []),
    { id: 'directorio', label: 'Hermanos y tíos', icon: Users },
    { id: 'solicitudes', label: 'Solicitud de Licencia', icon: FileText, badge: openRequestsCount },
    { id: 'grados', label: 'Grados y progreso', icon: Award },
  ];

  const handleNav = (section: PortalSection) => {
    setActiveSection(section);
    onClose();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Navegación principal"
        className={`fixed inset-y-0 left-0 z-40 w-[264px] bg-[#102A54] text-white flex flex-col px-4 py-6 transition-transform duration-200 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-2 pb-5 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3F] p-1 border border-[#d4af37]/30 shrink-0">
              <img
                src="/assets/logo-demolay-cochabamba.png"
                alt="Logo oficial DeMolay Cochabamba"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <strong className="font-serif-display text-base font-bold block leading-tight truncate">
                DeMolay
              </strong>
              <span className="text-[11px] uppercase tracking-[0.18em] text-slate-300 block truncate">
                Cochabamba
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú"
            className="lg:hidden p-1.5 text-slate-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-[#1b365d] font-semibold shadow-xs'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white font-medium'
                }`}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#c8102e]' : 'text-slate-300'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`ml-2 w-5 h-5 rounded-full text-[11px] font-bold grid place-items-center shrink-0 font-mono-num ${
                      item.id === 'cuotas'
                        ? 'bg-[#c8102e] text-white'
                        : 'bg-[#d4af37] text-[#11151b]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-white/10 space-y-3">
          <a
            href="mailto:escriba@primax319.org"
            className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.07] hover:bg-white/12 transition-colors"
          >
            <span className="w-8 h-8 rounded-lg bg-[#d4af37] text-[#1b365d] grid place-items-center shrink-0">
              <HelpCircle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <strong className="text-xs font-semibold block">¿Necesitas ayuda?</strong>
              <small className="text-[11px] text-slate-300 block truncate">
                Contacta al Escriba
              </small>
            </div>
          </a>

          <div className="text-center text-[11px] text-slate-300 leading-snug px-2">
            <span className="block font-medium text-white/90 truncate">
              {activeChapter?.name || 'DeMolay Cochabamba'}
            </span>
            {isDemoMode && (
              <span className="block text-[#f2d872] mt-0.5">Modo demostración</span>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
