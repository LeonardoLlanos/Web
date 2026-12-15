import React, { useState } from 'react';
import {
  ArrowRight,
  CreditCard,
  Eye,
  EyeOff,
  Lock,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ROLE_DEFINITIONS,
  SELECTABLE_PROFILE_ROLE_IDS,
  type RoleId,
} from '../types/portal';
import { usePortal } from '../context/PortalContext';

const SELECTABLE_ROLES = SELECTABLE_PROFILE_ROLE_IDS.map((id) => ROLE_DEFINITIONS[id]);

export function LoginView() {
  const { enterDemoMode, loginWithDeMolayCard } = usePortal();

  const [demolayCard, setDemolayCard] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [demoRole, setDemoRole] = useState<RoleId>('miembro');
  const [cardError, setCardError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryCard, setRecoveryCard] = useState('');
  const [recoveryMessage, setRecoveryMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const selectedDemoRoleDef = ROLE_DEFINITIONS[demoRole];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const trimmedCard = demolayCard.trim();
    const cardValid = /^[A-Za-z0-9\-]{3,32}$/.test(trimmedCard);
    const passValid = password.length >= 4;

    setCardError(cardValid ? '' : 'Ingresa un número de DeMolay Card válido.');
    setPasswordError(passValid ? '' : 'Ingresa tu contraseña de acceso.');
    if (!cardValid || !passValid) return;

    setSubmitting(true);
    try {
      const res = await loginWithDeMolayCard(trimmedCard, password);
      if (!res.ok) {
        setAuthError(
          res.error ||
            'No pudimos validar tus credenciales. Verifica tu número de DeMolay Card y contraseña.'
        );
      }
    } catch {
      setAuthError('Error de conexión al verificar tus credenciales. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    const target = recoveryCard.trim();
    if (target.length < 3) {
      setRecoveryMessage({
        text: 'Ingresa tu número de DeMolay Card para registrar la solicitud de restablecimiento.',
        ok: false,
      });
      return;
    }
    setRecoveryMessage({
      text: `Para restablecer la contraseña asociada a la DeMolay Card ${target}, solicita el reinicio de credencial a la Escribanía de tu capítulo.`,
      ok: true,
    });
  };

  return (
    <section
      className="min-h-screen flex flex-col justify-between text-white"
      style={{
        background:
          'radial-gradient(circle at 22% 30%, rgba(30, 74, 142, 0.42), transparent 52%), linear-gradient(155deg, #091A36 0%, #102A54 54%, #15376B 100%)',
      }}
    >
      <div className="flex-1 w-full max-w-[1080px] mx-auto px-5 py-8 sm:px-8 sm:py-12 lg:py-14 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-[0.88fr_1.12fr] gap-8 sm:gap-10 lg:gap-14 items-center">
          {/* Institutional Identity Column — Single Logo Placement */}
          <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="w-28 h-28 sm:w-36 sm:h-36 lg:w-52 lg:h-52 flex items-center justify-center mb-5 sm:mb-6 lg:mb-8">
              <img
                src="/assets/logo-demolay-cochabamba.png"
                alt="Emblema institucional DeMolay Cochabamba"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain drop-shadow-[0_14px_30px_rgba(4,12,28,0.45)]"
              />
            </div>

            <p className="text-xs font-semibold tracking-[0.22em] text-[#E6C55B] uppercase">
              Orden DeMolay · Cochabamba
            </p>
            <h1 className="font-serif-display text-2xl sm:text-3xl lg:text-[40px] font-bold text-white leading-[1.16] tracking-tight text-balance mt-2.5">
              Portal Institucional
            </h1>

            <div className="w-12 h-[2px] bg-[#D4AF37]/80 my-4 lg:my-5" aria-hidden="true" />

            <p className="text-sm sm:text-[15px] text-[#CBD8EC] leading-relaxed max-w-md">
              Formación, servicio y fraternidad en un entorno privado para acompañar la vida capitular, actividades, asistencia y trámites de nuestros miembros.
            </p>
          </div>

          {/* Elevated Access Form Card */}
          <div className="w-full max-w-[490px] mx-auto lg:ml-auto lg:mr-0 bg-white text-slate-900 rounded-2xl p-6 sm:p-8 lg:p-9 shadow-[0_24px_60px_-16px_rgba(4,12,28,0.52)] border border-white/15">
            <div className="mb-6">
              <p className="text-xs font-semibold tracking-[0.16em] text-[#9A7418] uppercase">
                Acceso al Portal
              </p>
              <h2 className="font-serif-display text-2xl sm:text-[26px] font-bold text-[#0E2447] mt-1">
                Iniciar sesión
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Ingresa con tu número de DeMolay Card y tu contraseña personal.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800 leading-relaxed"
              >
                {authError}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor="loginDemolayCard" className="block text-xs font-semibold text-[#0E2447] mb-1.5">
                  ID de DeMolay Card
                </label>
                <div className="h-12 border border-slate-300 rounded-xl flex items-center px-3.5 bg-[#F8FAFD] focus-within:bg-white focus-within:border-[#13315C] focus-within:ring-2 focus-within:ring-[#13315C]/12 transition">
                  <CreditCard className="w-4 h-4 text-slate-400 mr-2.5 shrink-0" />
                  <input
                    id="loginDemolayCard"
                    type="text"
                    inputMode="numeric"
                    autoComplete="username"
                    placeholder="Ingresa tu ID de DeMolay Card"
                    value={demolayCard}
                    onChange={(e) => {
                      setDemolayCard(e.target.value);
                      setCardError('');
                    }}
                    className="w-full h-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none font-mono-num"
                  />
                </div>
                {cardError && <p className="text-xs text-red-700 mt-1">{cardError}</p>}
              </div>

              <div>
                <label htmlFor="loginPassword" className="block text-xs font-semibold text-[#0E2447] mb-1.5">
                  Contraseña
                </label>
                <div className="h-12 border border-slate-300 rounded-xl flex items-center px-3.5 bg-[#F8FAFD] focus-within:bg-white focus-within:border-[#13315C] focus-within:ring-2 focus-within:ring-[#13315C]/12 transition">
                  <Lock className="w-4 h-4 text-slate-400 mr-2.5 shrink-0" />
                  <input
                    id="loginPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Tu contraseña"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setPasswordError('');
                    }}
                    className="w-full h-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="p-2 text-slate-400 hover:text-[#13315C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13315C]/30 rounded-lg"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {passwordError && <p className="text-xs text-red-700 mt-1">{passwordError}</p>}
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="w-4 h-4 accent-[#13315C] rounded"
                  />
                  <span>Recordar mi sesión</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryCard(demolayCard);
                    setRecoveryMessage(null);
                    setRecoveryOpen(true);
                  }}
                  className="text-xs font-semibold text-[#13315C] hover:text-[#091A36] hover:underline whitespace-nowrap shrink-0 py-1.5"
                >
                  Olvidé mi contraseña
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-[#13315C] hover:bg-[#0D2447] text-white text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13315C] focus-visible:ring-offset-2"
              >
                <span>{submitting ? 'Verificando acceso...' : 'Ingresar al portal'}</span>
                <ArrowRight className="w-4 h-4 text-[#E6C55B]" />
              </button>
            </form>

            {/* Demo Sandbox Selector */}
            <div className="mt-6 pt-5 border-t border-slate-200/80">
              <div className="rounded-xl bg-[#F3F6FB] border border-[#DCE4F0] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#13315C] shrink-0" />
                    <p className="text-xs font-semibold text-[#0E2447]">
                      Acceso de demostración
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    {SELECTABLE_ROLES.length} perfiles
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <select
                    aria-label="Perfil para la demostración"
                    value={demoRole}
                    onChange={(e) => setDemoRole(e.target.value as RoleId)}
                    className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800 outline-none focus:border-[#13315C] transition-colors"
                  >
                    {SELECTABLE_ROLES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {r.category}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => enterDemoMode(demoRole)}
                    className="h-11 px-5 rounded-xl border border-[#13315C] bg-white hover:bg-[#13315C] text-[#13315C] hover:text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    Entrar a la demo
                  </button>
                </div>

                {selectedDemoRoleDef && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong className="text-[#0E2447] font-semibold">{selectedDemoRoleDef.name}:</strong>{' '}
                    {selectedDemoRoleDef.summary}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Institutional Footer */}
      <footer className="w-full max-w-[1080px] mx-auto px-5 pb-6 sm:px-8 flex flex-wrap items-center justify-between gap-2 text-xs text-[#AFC0DA]">
        <span>
          ¿Problemas para ingresar?{' '}
          <a
            href="mailto:escriba@primax319.org"
            className="font-semibold text-[#E6C55B] hover:underline"
          >
            Contacta al Escriba
          </a>
        </span>
        <span>Orden DeMolay · Cochabamba, Bolivia</span>
      </footer>

      {/* Password Recovery Modal */}
      {recoveryOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#071327]/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl text-slate-900">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7418]">
                  Recuperación de Acceso
                </p>
                <h3 id="recovery-title" className="font-serif-display text-xl font-bold text-[#0E2447] mt-1">
                  Restablecer contraseña
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRecoveryOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Ingresa tu número de DeMolay Card para conocer el procedimiento de restablecimiento con la Escribanía de tu capítulo.
            </p>
            <form onSubmit={handlePasswordRecovery} className="space-y-4">
              <input
                type="text"
                required
                placeholder="Número de DeMolay Card"
                value={recoveryCard}
                onChange={(e) => setRecoveryCard(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#13315C] font-mono-num"
              />
              {recoveryMessage && (
                <div
                  className={`p-3 rounded-xl text-xs ${
                    recoveryMessage.ok
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {recoveryMessage.text}
                </div>
              )}
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setRecoveryOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#13315C] text-white text-xs font-semibold hover:bg-[#0D2447]"
                >
                  Consultar procedimiento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
