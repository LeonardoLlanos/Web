import React, { useEffect, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, KeyRound, Lock, LogOut } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalProvider, usePortal } from './context/PortalContext';
import { LoginView } from './components/LoginView';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { RequestModal } from './components/modals/RequestModal';
import { DashboardView } from './components/views/DashboardView';
import { AgendaView } from './components/views/AgendaView';
import { TreasuryView } from './components/views/TreasuryView';
import { AttendanceView } from './components/views/AttendanceView';
import { DegreesView } from './components/views/DegreesView';
import { CeremoniesView } from './components/views/CeremoniesView';
import { ElevationPapersView } from './components/views/ElevationPapersView';
import { BalotajePapersView } from './components/views/BalotajePapersView';
import { InitiationPapersView } from './components/views/InitiationPapersView';
import { DatabaseView } from './components/views/DatabaseView';
import { DirectoryView } from './components/views/DirectoryView';
import { RequestsView } from './components/views/RequestsView';
import {
  canAccessBalotajePapers,
  canAccessChapterDatabase,
  canAccessElevationPapers,
  canAccessInitiationPapers,
  canAccessMyFees,
} from './types/portal';

function ForcedPasswordChangeGate() {
  const { currentUser, completeInitialPasswordChange, logout } = usePortal();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('Tu nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Debes elegir una contraseña distinta a la contraseña inicial temporal.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await completeInitialPasswordChange(currentPassword, newPassword);
      if (!res.ok) {
        setError(res.error || 'No se pudo actualizar tu contraseña.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="min-h-screen flex items-center justify-center p-5 text-white"
      style={{
        background:
          'radial-gradient(circle at 22% 30%, rgba(30, 74, 142, 0.42), transparent 52%), linear-gradient(155deg, #091A36 0%, #102A54 54%, #15376B 100%)',
      }}
    >
      <div className="w-full max-w-md bg-white text-slate-900 rounded-2xl p-6 sm:p-8 shadow-2xl border border-white/15 space-y-5">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-xl bg-[#102A54] text-[#E6C55B] grid place-items-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7418]">
              Primer Inicio de Sesión
            </p>
            <h1 className="font-serif-display text-xl font-bold text-[#0E2447] mt-0.5">
              Actualiza tu contraseña
            </h1>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Hola, <strong className="text-[#0E2447]">{currentUser?.displayName}</strong>. Por seguridad,
          debes reemplazar tu contraseña inicial temporal por una contraseña personal antes de ingresar al portal.
        </p>

        {error && (
          <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="forcedCurrentPass" className="block text-xs font-semibold text-[#0E2447] mb-1">
              Contraseña inicial actual
            </label>
            <div className="h-11 border border-slate-300 rounded-xl flex items-center px-3 bg-[#F8FAFD] focus-within:bg-white focus-within:border-[#13315C]">
              <Lock className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
              <input
                id="forcedCurrentPass"
                type={showCurrent ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Ingresa tu contraseña inicial"
                className="w-full h-full bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label={showCurrent ? 'Ocultar' : 'Mostrar'}
                className="p-1.5 text-slate-400 hover:text-[#13315C]"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="forcedNewPass" className="block text-xs font-semibold text-[#0E2447] mb-1">
              Nueva contraseña (mínimo 8 caracteres)
            </label>
            <div className="h-11 border border-slate-300 rounded-xl flex items-center px-3 bg-[#F8FAFD] focus-within:bg-white focus-within:border-[#13315C]">
              <Lock className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
              <input
                id="forcedNewPass"
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Elige una nueva contraseña segura"
                className="w-full h-full bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                aria-label={showNew ? 'Ocultar' : 'Mostrar'}
                className="p-1.5 text-slate-400 hover:text-[#13315C]"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="forcedConfirmPass" className="block text-xs font-semibold text-[#0E2447] mb-1">
              Confirmar nueva contraseña
            </label>
            <input
              id="forcedConfirmPass"
              type={showNew ? 'text' : 'password'}
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite tu nueva contraseña"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-[#F8FAFD] focus:bg-white focus:border-[#13315C] text-sm outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 h-11 rounded-xl bg-[#13315C] hover:bg-[#0D2447] text-white text-xs font-semibold transition-colors disabled:opacity-60"
            >
              {submitting ? 'Guardando contraseña...' : 'Guardar nueva contraseña y entrar'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

function PortalShell() {
  const {
    authReady,
    isAuthenticated,
    mustChangePassword,
    activeSection,
    currentUser,
    toast,
    isDemoMode,
  } = usePortal();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [requestModal, setRequestModal] = useState<{
    open: boolean;
    detail?: string;
    activityDate?: string;
  }>({ open: false });

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const openRequest = (detail?: string, activityDate?: string) => {
    setRequestModal({ open: true, detail, activityDate });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0D2347] flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <div className="w-24 h-24 rounded-2xl bg-[#102A54] p-2 border border-[#d4af37]/30 mx-auto shadow-md">
            <img
              src="/assets/logo-demolay-cochabamba.png"
              alt="Logo oficial DeMolay Cochabamba"
              className="w-full h-full object-contain"
            />
          </div>
          <p className="text-sm font-medium text-slate-200">
            Verificando sesión institucional...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginView />
        {toast && (
          <div
            role="status"
            className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-[#1b365d] text-white text-xs font-medium shadow-lg"
          >
            {toast.message}
          </div>
        )}
      </>
    );
  }

  if (mustChangePassword) {
    return <ForcedPasswordChangeGate />;
  }

  const showMyFees = canAccessMyFees(currentUser);
  const showElevationPapers = canAccessElevationPapers(currentUser);
  const showBalotajePapers = canAccessBalotajePapers(currentUser);
  const showInitiationPapers = canAccessInitiationPapers(currentUser);
  const showChapterDatabase = canAccessChapterDatabase(currentUser);

  return (
    <div className="min-h-screen bg-[#f6f8fb] flex">
      <Sidebar mobileOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />

      <div className="flex-1 lg:pl-[264px] flex flex-col min-w-0">
        {mapsQuotaExceeded && (
          <div
            role="alert"
            className="sticky top-0 z-50 bg-amber-50 border-b border-amber-300 text-amber-950 px-4 sm:px-8 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Se alcanzó la cuota de demostración de Google Maps. Para continuar usando mapas interactivos, configura tu propia clave de API.
              </span>
            </span>
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline text-amber-900 hover:text-amber-700 whitespace-nowrap"
            >
              Ver guía de cuota →
            </a>
          </div>
        )}

        <Topbar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        {isDemoMode && (
          <div className="bg-[#102844] text-white px-4 sm:px-8 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
            <span>
              <strong className="text-[#f2d872]">MODO DEMOSTRACIÓN:</strong> estás explorando con datos de prueba aislados de la base institucional real.
            </span>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-8 py-7 sm:py-9 max-w-[1240px] w-full mx-auto">
          {activeSection === 'inicio' && <DashboardView onOpenRequest={openRequest} />}
          {activeSection === 'agenda' && <AgendaView onOpenRequest={openRequest} />}
          {activeSection === 'cuotas' && showMyFees && <TreasuryView />}
          {activeSection === 'asistencia' && <AttendanceView onOpenRequest={openRequest} />}
          {activeSection === 'ceremonias' && <CeremoniesView />}
          {activeSection === 'papeles_balotaje' && showBalotajePapers && <BalotajePapersView />}
          {activeSection === 'papeles_iniciacion' && showInitiationPapers && (
            <InitiationPapersView />
          )}
          {activeSection === 'papeles_elevacion' && showElevationPapers && <ElevationPapersView />}
          {activeSection === 'base_datos' && showChapterDatabase && <DatabaseView />}
          {activeSection === 'directorio' && <DirectoryView />}
          {activeSection === 'solicitudes' && <RequestsView onOpenRequest={openRequest} />}
          {activeSection === 'grados' && <DegreesView />}
        </main>

        <footer className="px-4 sm:px-8 py-4 border-t border-slate-200/80 bg-white text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>DeMolay Cochabamba · Portal Institucional</span>
          <span>Acceso reservado para miembros</span>
        </footer>
      </div>

      <RequestModal
        open={requestModal.open}
        initialDetail={requestModal.detail}
        initialActivityDate={requestModal.activityDate}
        onClose={() => setRequestModal({ open: false })}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-white text-xs font-semibold shadow-lg ${
            toast.tone === 'error'
              ? 'bg-[#c8102e]'
              : toast.tone === 'success'
              ? 'bg-emerald-700'
              : 'bg-[#1b365d]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalProvider>
        <PortalShell />
      </PortalProvider>
    </ErrorBoundary>
  );
}
