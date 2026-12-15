import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Pause,
  Play,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { HOME_CAROUSEL_SLIDES } from '../../data/carouselSlides';
import { ACTIVITY_CATEGORY_LABELS, canAccessMyFees } from '../../types/portal';
import { getChapterMembersGrouped } from '../../utils/memberSelectors';

function HomeCarousel() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const totalSlides = HOME_CAROUSEL_SLIDES.length;

  useEffect(() => {
    if (totalSlides <= 1 || isPaused) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % totalSlides);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [totalSlides, isPaused]);

  const goPrev = () => {
    setCurrentIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  };

  const goNext = () => {
    setCurrentIndex((prev) => (prev + 1) % totalSlides);
  };

  if (totalSlides === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Galería institucional DeMolay Cochabamba"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="relative bg-white border border-slate-200/90 rounded-2xl overflow-hidden"
    >
      <div className="relative w-full aspect-[16/10] sm:aspect-[21/9] max-h-[360px] overflow-hidden bg-[#102542]">
        <div
          className="flex h-full transition-transform duration-700 ease-out"
          style={{ transform: `translateX(-${currentIndex * 100}%)` }}
        >
          {HOME_CAROUSEL_SLIDES.map((slide) => (
            <div key={slide.id} className="w-full h-full shrink-0 relative">
              <img
                src={slide.imageUrl}
                alt={slide.alt}
                className="w-full h-full object-cover"
                style={{ objectPosition: slide.objectPosition || 'center center' }}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 pr-24 sm:pr-40 text-white">
                <h2 className="font-serif-display text-base sm:text-xl font-bold leading-snug text-balance">
                  {slide.title}
                </h2>
                <p className="hidden sm:block text-xs text-slate-200/90 mt-1 max-w-2xl line-clamp-2">
                  {slide.subtitle}
                </p>
              </div>
            </div>
          ))}
        </div>

        {totalSlides > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Imagen anterior"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/55 hover:bg-slate-900/80 text-white border border-white/20 grid place-items-center transition-colors backdrop-blur-xs"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Siguiente imagen"
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/55 hover:bg-slate-900/80 text-white border border-white/20 grid place-items-center transition-colors backdrop-blur-xs"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        <div className="absolute bottom-5 right-5 sm:bottom-6 sm:right-7 flex items-center gap-2 z-10">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Seleccionar fotografía">
            {HOME_CAROUSEL_SLIDES.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={idx === currentIndex}
                aria-label={`Ir a imagen ${idx + 1}`}
                onClick={() => setCurrentIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === currentIndex
                    ? 'w-6 bg-[#f2d872]'
                    : 'w-2 bg-white/55 hover:bg-white/85'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? 'Reanudar carrusel' : 'Pausar carrusel'}
            className="ml-1 w-7 h-7 rounded-full bg-slate-900/55 hover:bg-slate-900/80 text-white border border-white/20 grid place-items-center transition-colors"
          >
            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          </button>
        </div>
      </div>
    </section>
  );
}

export function DashboardView({
  onOpenRequest,
}: {
  onOpenRequest: (detail?: string, activityDate?: string) => void;
}) {
  const {
    currentUser,
    activeChapter,
    selectedChapterId,
    selectedGestionId,
    fees,
    attendance,
    degrees,
    events,
    requests,
    members,
    communications,
    setActiveSection,
    confirmEvent,
  } = usePortal();

  const showMyFees = canAccessMyFees(currentUser);

  const myFees = showMyFees
    ? fees.filter((f) => f.memberId === currentUser?.uid && f.chapterId === selectedChapterId)
    : [];
  const pendingFees = myFees.filter((f) => f.status === 'pendiente');
  const pendingTotal = pendingFees.reduce((acc, f) => acc + f.amountBs, 0);
  const nextDue = pendingFees[0]?.dueDate || 'Sin vencimientos';

  const myAttendance = attendance.filter(
    (a) => a.memberId === currentUser?.uid && a.gestionId === selectedGestionId
  );
  const completedAttendance = myAttendance.filter((a) => a.status !== 'confirmada');
  const attendedCount = completedAttendance.filter(
    (a) => a.status === 'presente' || a.status === 'justificada'
  ).length;
  const attendancePct =
    completedAttendance.length > 0
      ? Math.round((attendedCount / completedAttendance.length) * 100)
      : 100;
  const minRequired = activeChapter?.minAttendancePct || 75;

  const myDegrees = degrees.filter((d) => d.memberId === currentUser?.uid);
  const currentDegree = myDegrees.find((d) => d.status === 'vigente') || myDegrees[myDegrees.length - 1];

  const nextEvent =
    events.find(
      (e) =>
        (e.chapterId === selectedChapterId || e.scope === 'departamental') &&
        (e.status === 'proxima' || e.status === 'programada')
    ) || events[0];

  const allMyRequests = requests.filter((r) => r.memberId === currentUser?.uid);
  const openRequestsCount = allMyRequests.filter((r) => r.status === 'en_revision').length;
  const myRequests = allMyRequests.slice(0, 3);
  const groupedContacts = getChapterMembersGrouped(members, selectedChapterId);
  const chapterContacts = [
    ...groupedContacts.activeBrothers.filter((m) => m.role !== 'miembro'),
    ...groupedContacts.advisors,
    ...groupedContacts.activeBrothers.filter((m) => m.role === 'miembro'),
  ].slice(0, 4);
  const latestComm = communications[0];

  const todayFormatted = new Intl.DateTimeFormat('es-BO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  return (
    <div className="space-y-8">
      {/* Light, Airy Welcome Header (sin botón «Nueva solicitud» en Inicio) */}
      <div>
        <p className="text-xs font-medium text-slate-500 capitalize">
          {todayFormatted}
        </p>
        <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
          Bienvenido, {currentUser?.displayName}
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          {activeChapter?.name || 'DeMolay Cochabamba'}
        </p>
      </div>

      {/* Unified Calm Summary Strip (conservando el indicador superior de asistencia) */}
      <section
        aria-label="Resumen personal"
        className="bg-white border border-slate-200/90 rounded-2xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 overflow-hidden"
      >
        {showMyFees ? (
          <button
            type="button"
            onClick={() => setActiveSection('cuotas')}
            className="text-left p-5 sm:p-6 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
          >
            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">Mis cuotas</span>
              <strong className="block text-xl font-bold text-[#1b365d] font-mono-num mt-1">
                Bs {pendingTotal.toFixed(2)}
              </strong>
              <span className="block text-xs text-slate-500 mt-0.5">
                {pendingTotal > 0 ? `Pendiente · Vence ${nextDue}` : 'Al día en tus aportes'}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveSection('solicitudes')}
            className="text-left p-5 sm:p-6 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
          >
            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">Solicitudes de licencia</span>
              <strong className="block text-xl font-bold text-[#1b365d] font-mono-num mt-1">
                {openRequestsCount} en revisión
              </strong>
              <span className="block text-xs text-slate-500 mt-0.5">
                {allMyRequests.length} licencia(s) registrada(s)
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveSection('asistencia')}
          className="text-left p-5 sm:p-6 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
        >
          <div className="min-w-0">
            <span className="block text-xs font-medium text-slate-500">Asistencia</span>
            <strong className="block text-xl font-bold text-[#1b365d] font-mono-num mt-1">
              {attendancePct}%
            </strong>
            <span
              className={`block text-xs font-medium mt-0.5 ${
                attendancePct >= minRequired ? 'text-emerald-700' : 'text-[#c8102e]'
              }`}
            >
              {attendancePct >= minRequired
                ? `Cumple el mínimo (${minRequired}%)`
                : `Debajo del mínimo (${minRequired}%)`}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('grados')}
          className="text-left p-5 sm:p-6 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
        >
          <div className="min-w-0">
            <span className="block text-xs font-medium text-slate-500">Tu grado</span>
            <strong className="block text-xl font-bold text-[#1b365d] truncate mt-1">
              {currentDegree?.degreeName || currentUser?.degree}
            </strong>
            <span className="block text-xs text-slate-500 mt-0.5">
              {currentDegree?.receivedDate
                ? `Otorgado el ${currentDegree.receivedDate}`
                : 'Grado vigente'}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </section>

      {/* Institutional Image Carousel */}
      <HomeCarousel />

      {/* Main Grid: Next Event + Institutional Notice (se eliminó la tarjeta inferior «Resumen de asistencia») */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-medium text-slate-500">
                  Próximo en tu agenda
                </span>
                <h2 className="font-serif-display text-xl font-bold text-[#1b365d] mt-1">
                  {nextEvent?.title || 'Sin actividades próximas'}
                </h2>
              </div>
              {nextEvent && (
                <div className="px-3 py-2 rounded-xl bg-slate-100 text-[#1b365d] text-center shrink-0">
                  <span className="block font-mono-num text-lg font-bold leading-none">
                    {nextEvent.date.slice(8, 10)}
                  </span>
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500 mt-1">
                    {nextEvent.date.slice(5, 7)}/{nextEvent.date.slice(2, 4)}
                  </span>
                </div>
              )}
            </div>

            {nextEvent && (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {nextEvent.time}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {nextEvent.location}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#1b365d]">
                    {ACTIVITY_CATEGORY_LABELS[nextEvent.category] || nextEvent.category}
                  </span>
                </div>

                <p className="mt-4 text-xs text-slate-600 leading-relaxed pt-3 border-t border-slate-100">
                  {nextEvent.myConfirmation === 'confirmada'
                    ? 'Participación confirmada. Se recomienda llegar 15 minutos antes.'
                    : nextEvent.myConfirmation === 'excusa'
                    ? 'Excusa registrada para esta actividad.'
                    : 'Confirmación de participación pendiente.'}
                </p>
              </>
            )}
          </div>

          {nextEvent && (
            <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveSection('agenda')}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#1b365d] hover:bg-slate-50 transition-colors"
              >
                Ver agenda
              </button>
              {nextEvent.myConfirmation !== 'confirmada' && (
                <button
                  type="button"
                  onClick={() => confirmEvent(nextEvent.id, 'confirmada')}
                  className="px-3.5 py-2 rounded-lg bg-[#1b365d] text-white text-xs font-semibold hover:bg-[#102844] transition-colors"
                >
                  Confirmar asistencia
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenRequest('', nextEvent.date)}
                className="text-xs font-semibold text-[#c8102e] hover:underline ml-auto"
              >
                Solicitar licencia
              </button>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">
              Comunicación oficial
            </span>
            <h2 className="font-serif-display text-xl font-bold text-[#1b365d] mt-1 mb-3">
              Aviso institucional
            </h2>
            {latestComm ? (
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-slate-900">{latestComm.title}</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {latestComm.summary}
                </p>
                <p className="text-[11px] text-slate-400">
                  {latestComm.publishedDate} · {latestComm.authorName}
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Sin comunicados recientes.</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('agenda')}
            className="mt-6 pt-4 border-t border-slate-100 text-left text-xs font-semibold text-[#1b365d] hover:text-[#c8102e]"
          >
            Consultar próximas actividades →
          </button>
        </section>
      </div>

      {/* Lower Grid: License Requests + Chapter Contacts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-serif-display text-lg font-bold text-[#1b365d]">
              Solicitudes de licencia
            </h2>
            <button
              type="button"
              onClick={() => setActiveSection('solicitudes')}
              className="text-xs font-semibold text-[#1b365d] hover:underline"
            >
              Ver todas
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {myRequests.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No tienes solicitudes de licencia registradas.</p>
            ) : (
              myRequests.map((req) => (
                <div key={req.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <strong className="block text-xs font-semibold text-slate-900 truncate">
                      {req.type}
                    </strong>
                    <small className="text-[11px] text-slate-500 font-mono-num">
                      {req.trackingNumber} · {req.activityDate || req.submittedDate}
                    </small>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      req.status === 'aprobada' || req.status === 'entregada'
                        ? 'text-emerald-700'
                        : req.status === 'rechazada'
                        ? 'text-[#c8102e]'
                        : 'text-[#1b365d]'
                    }`}
                  >
                    {req.status === 'en_revision'
                      ? 'En revisión'
                      : req.status === 'aprobada'
                      ? 'Aprobada'
                      : req.status === 'rechazada'
                      ? 'Rechazada'
                      : 'Entregada'}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200/90 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-serif-display text-lg font-bold text-[#1b365d]">
              Directorio rápido
            </h2>
            <button
              type="button"
              onClick={() => setActiveSection('directorio')}
              className="text-xs font-semibold text-[#1b365d] hover:underline"
            >
              Ver todos
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {chapterContacts.map((person) => (
              <button
                key={person.uid}
                type="button"
                onClick={() => setActiveSection('directorio')}
                className="w-full py-2.5 text-left flex items-center gap-3 hover:bg-slate-50/70 rounded-lg px-1 transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-[#1b365d] text-white text-xs font-bold grid place-items-center shrink-0">
                  {person.initials}
                </span>
                <div className="min-w-0">
                  <strong className="block text-xs font-semibold text-slate-900 truncate">
                    {person.displayName}
                  </strong>
                  <small className="block text-[11px] text-slate-500 truncate">
                    {person.titleLabel || person.role}
                  </small>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
