import React, { useState } from 'react';
import { Bell, ChevronDown, LogOut, Menu, RefreshCw } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  canAccessMyFees,
  ROLE_DEFINITIONS,
  SELECTABLE_PROFILE_ROLE_IDS,
  type PortalSection,
  type RoleId,
} from '../types/portal';

const SECTION_TITLES: Record<PortalSection, string> = {
  inicio: 'Inicio',
  agenda: 'Agenda y reuniones',
  cuotas: 'Mis cuotas',
  asistencia: 'Mi asistencia',
  ceremonias: 'Ceremonias',
  papeles_balotaje: 'Papeles para el Balotaje',
  papeles_iniciacion: 'Papeles para la Iniciación',
  papeles_elevacion: 'Papeles para la Elevación',
  base_datos: 'Base de Datos',
  directorio: 'Hermanos y tíos',
  solicitudes: 'Solicitud de Licencia',
  grados: 'Grados y progreso',
};

export function Topbar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const {
    activeSection,
    setActiveSection,
    currentUser,
    roleDef,
    activeChapter,
    chapters,
    selectedChapterId,
    setSelectedChapterId,
    isDemoMode,
    switchDemoRole,
    logout,
    events,
    requests,
    fees,
  } = usePortal();

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const showMyFees = canAccessMyFees(currentUser);
  const canSwitchChapter = roleDef.capabilities.canViewAllChapters && chapters.length > 1;

  const pendingItems: Array<{ label: string; section: PortalSection }> = [];
  if (showMyFees) {
    const pendingFees = fees.filter(
      (f) => f.memberId === currentUser?.uid && f.status === 'pendiente'
    ).length;
    if (pendingFees > 0) {
      pendingItems.push({
        label: `Tienes ${pendingFees} cuota(s) pendiente(s) de pago`,
        section: 'cuotas',
      });
    }
  }
  const pendingEvents = events.filter((e) => e.myConfirmation === 'pendiente').length;
  if (pendingEvents > 0) {
    pendingItems.push({
      label: `${pendingEvents} actividad(es) pendiente(s) de confirmación`,
      section: 'agenda',
    });
  }
  const openReqs = requests.filter(
    (r) => r.memberId === currentUser?.uid && r.status === 'en_revision'
  ).length;
  if (openReqs > 0) {
    pendingItems.push({
      label: `${openReqs} solicitud(es) en revisión`,
      section: 'solicitudes',
    });
  }

  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200/80 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menú"
          className="lg:hidden p-2 rounded-lg border border-slate-200 text-[#1b365d] hover:bg-slate-50"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {canSwitchChapter ? (
              <select
                aria-label="Seleccionar capítulo para supervisión"
                value={selectedChapterId}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                className="bg-transparent text-xs text-slate-600 font-medium outline-none cursor-pointer hover:text-[#1b365d] truncate max-w-[260px] sm:max-w-xs"
              >
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="truncate">{activeChapter?.name || 'DeMolay Cochabamba'}</span>
            )}
            {isDemoMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#c8102e] whitespace-nowrap">
                  Modo Demostración
                </span>
              </>
            )}
          </div>
          <strong className="block text-sm sm:text-base font-semibold text-[#1b365d] truncate">
            {SECTION_TITLES[activeSection]}
          </strong>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0 relative">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
            }}
            aria-label="Notificaciones institucionales"
            className="w-10 h-10 rounded-xl border border-slate-200 flex items-center justify-center text-[#1b365d] hover:bg-slate-50 transition-colors relative"
          >
            <Bell className="w-4 h-4" />
            {pendingItems.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#c8102e] text-white text-[10px] font-bold grid place-items-center font-mono-num">
                {pendingItems.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-30">
              <p className="text-xs font-semibold text-[#1b365d] px-2 pb-2 border-b border-slate-100">
                Avisos vigentes
              </p>
              {pendingItems.length === 0 ? (
                <p className="text-xs text-slate-500 px-2 py-3">
                  Sin avisos pendientes en tu gestión.
                </p>
              ) : (
                <div className="py-1 space-y-1">
                  {pendingItems.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setActiveSection(item.section);
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-2 py-2 rounded-lg text-xs text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors"
          >
            <span className="w-8 h-8 rounded-lg bg-[#1b365d] text-white text-xs font-bold grid place-items-center shrink-0">
              {currentUser?.initials || 'DM'}
            </span>
            <span className="hidden sm:block text-left leading-tight">
              <strong className="block text-xs font-semibold text-[#1b365d]">
                {currentUser?.displayName || 'Miembro'}
              </strong>
              <small className="block text-[11px] text-slate-500">
                {roleDef.name} · {currentUser?.degree}
              </small>
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-3 z-30 space-y-3">
              <div className="px-2 pb-2 border-b border-slate-100">
                <p className="text-xs font-semibold text-[#1b365d]">
                  {currentUser?.displayName}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {roleDef.name}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {chapters.find((c) => c.id === currentUser?.activeChapterId)?.name || 'DeMolay Cochabamba'}
                </p>
              </div>

              {isDemoMode && (
                <div className="px-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 mb-1.5">
                    <RefreshCw className="w-3 h-3" />
                    <span>Cambiar perfil de prueba</span>
                  </label>
                  <select
                    value={currentUser?.role || 'miembro'}
                    onChange={(e) => {
                      switchDemoRole(e.target.value as RoleId);
                      setProfileOpen(false);
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-800 outline-none focus:border-[#1b365d]"
                  >
                    {SELECTABLE_PROFILE_ROLE_IDS.map((id) => {
                      const r = ROLE_DEFINITIONS[id];
                      return (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#c8102e] hover:bg-red-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
