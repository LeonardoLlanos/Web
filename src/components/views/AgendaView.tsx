import React, { useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  ImagePlus,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/PortalContext';
import { uploadEventReferenceImage } from '../../services/apiClient';
import {
  ACTIVITY_CATEGORY_LABELS,
  canCreateDepartmentalEvents,
  type AgendaEvent,
} from '../../types/portal';
import { EventLocationMapPreview, LocationMapPicker } from '../LocationMapPicker';

const CEREMONY_DEFAULT_LOCATION = 'Sala Capitular 2';

export function AgendaView({
  onOpenRequest,
}: {
  onOpenRequest: (detail?: string, activityDate?: string) => void;
}) {
  const {
    events,
    currentUser,
    selectedChapterId,
    selectedGestionId,
    roleDef,
    isDemoMode,
    confirmEvent,
    createEvent,
    updateEventImage,
    chapters,
    showToast,
  } = usePortal();

  const allowDepartmental = canCreateDepartmentalEvents(roleDef);
  const userOwnChapter = chapters.find((c) => c.id === currentUser?.activeChapterId);

  const [scopeFilter, setScopeFilter] = useState<'all' | AgendaEvent['scope']>('all');
  const [selectedEvent, setSelectedEvent] = useState<AgendaEvent | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('2026-10-15');
  const [time, setTime] = useState('18:30');
  const [scope, setScope] = useState<AgendaEvent['scope']>('capitular');
  const [category, setCategory] = useState<AgendaEvent['category']>('administrativa');
  const [location, setLocation] = useState('');
  const [locationLat, setLocationLat] = useState<number | undefined>(undefined);
  const [locationLng, setLocationLng] = useState<number | undefined>(undefined);
  const [locationPlaceId, setLocationPlaceId] = useState<string | undefined>(undefined);
  const [indications, setIndications] = useState('');

  // Optional reference image state for creation form
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageName, setImageName] = useState<string>('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState('');

  // Updating image inside modal
  const [updatingModalImage, setUpdatingModalImage] = useState(false);

  useEffect(() => {
    if (!allowDepartmental && scope !== 'capitular') {
      setScope('capitular');
    }
  }, [allowDepartmental, scope]);

  const handleCategoryChange = (nextCategory: AgendaEvent['category']) => {
    setCategory(nextCategory);
    if (nextCategory === 'ceremonia') {
      // Ceremonia utiliza «Sala Capitular 2» por defecto (editable)
      setLocation(CEREMONY_DEFAULT_LOCATION);
      setLocationLat(undefined);
      setLocationLng(undefined);
      setLocationPlaceId(undefined);
    } else if (location === CEREMONY_DEFAULT_LOCATION) {
      // Nunca usar «Sala Capitular 2» como valor por defecto en otros tipos de actividad
      setLocation('');
    }
  };

  const visibleEvents = events.filter((e) => {
    const chapterMatch =
      e.chapterId === selectedChapterId ||
      e.scope === 'departamental' ||
      roleDef.capabilities.canViewAllChapters;
    const scopeMatch = scopeFilter === 'all' || e.scope === scopeFilter;
    return chapterMatch && scopeMatch;
  });

  const canCreate =
    roleDef.capabilities.canManageAttendance || roleDef.capabilities.canManageChapters;

  const isMapCategory = category !== 'ceremonia';

  const categoryOptions: Array<{ value: AgendaEvent['category']; label: string }> = [
    { value: 'administrativa', label: 'Administrativa' },
    { value: 'ceremonia', label: 'Ceremonia' },
    { value: 'filantropia', label: 'Filantropía' },
    { value: 'instruccion', label: 'Instrucción' },
    { value: 'recaudacion_fondos', label: 'Recaudación de fondos' },
    ...(allowDepartmental && scope === 'departamental'
      ? [{ value: 'intercapitular' as const, label: 'Intercapitular' }]
      : []),
  ];

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setImageError('');
    if (!file) return;

    setUploadingImage(true);
    try {
      const res = await uploadEventReferenceImage(file, isDemoMode);
      if (!res.valid || !res.imageUrl) {
        setImageError(res.error || 'No se pudo cargar la imagen.');
        return;
      }
      setImageUrl(res.imageUrl);
      setImageName(res.imageName || file.name);
      showToast('Imagen de referencia lista para guardar.', 'success');
    } catch {
      setImageError('Error al subir la imagen al servidor.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleModalImageReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedEvent) return;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUpdatingModalImage(true);
    try {
      const res = await uploadEventReferenceImage(file, isDemoMode);
      if (!res.valid || !res.imageUrl) {
        showToast(res.error || 'No se pudo actualizar la imagen.', 'error');
        return;
      }
      await updateEventImage(selectedEvent.id, res.imageUrl, res.imageName || file.name);
      setSelectedEvent((prev) =>
        prev ? { ...prev, imageUrl: res.imageUrl, imageName: res.imageName || file.name } : null
      );
    } catch {
      showToast('Error al subir la imagen al servidor.', 'error');
    } finally {
      setUpdatingModalImage(false);
    }
  };

  const handleModalImageRemove = async () => {
    if (!selectedEvent) return;
    setUpdatingModalImage(true);
    try {
      await updateEventImage(selectedEvent.id, undefined, undefined);
      setSelectedEvent((prev) =>
        prev ? { ...prev, imageUrl: undefined, imageName: undefined } : null
      );
    } finally {
      setUpdatingModalImage(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) return;
    if (location.trim().length < 2) {
      showToast('Selecciona o ingresa la ubicación de la actividad.', 'error');
      return;
    }

    const ok = await createEvent({
      chapterId: allowDepartmental ? selectedChapterId : currentUser?.activeChapterId || selectedChapterId,
      gestionId: selectedGestionId,
      scope: allowDepartmental ? scope : 'capitular',
      category,
      title: title.trim(),
      date,
      time,
      location: location.trim(),
      locationLat: isMapCategory ? locationLat : undefined,
      locationLng: isMapCategory ? locationLng : undefined,
      locationPlaceId: isMapCategory ? locationPlaceId : undefined,
      minDegree: 'Todos',
      indications: indications.trim() || 'Asistencia puntual con tenida formal.',
      authorizedMaterials: 'Agenda oficial de la actividad.',
      imageUrl: imageUrl || undefined,
      imageName: imageName || undefined,
      status: 'programada',
      myConfirmation: 'pendiente',
    });

    if (ok) {
      setTitle('');
      setLocation(category === 'ceremonia' ? CEREMONY_DEFAULT_LOCATION : '');
      setLocationLat(undefined);
      setLocationLng(undefined);
      setLocationPlaceId(undefined);
      setIndications('');
      setImageUrl('');
      setImageName('');
      setImageError('');
      setShowCreate(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c8102e]">
            Calendario Capitular y Departamental
          </p>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[#1b365d] mt-1">
            Agenda y reuniones
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Actividades administrativas, ceremonias, filantropía, instrucciones y confirmación de asistencia.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1b365d] hover:bg-[#102844] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Programar actividad</span>
          </button>
        )}
      </div>

      {showCreate && canCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif-display text-lg font-bold text-[#1b365d]">
              Nueva actividad en agenda
            </h2>
            {!allowDepartmental && userOwnChapter && (
              <span className="text-xs font-medium text-slate-500">
                Alcance exclusivo: {userOwnChapter.name}
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Título</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Reunión administrativa ordinaria"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alcance</label>
            {allowDepartmental ? (
              <select
                value={scope}
                onChange={(e) => {
                  const next = e.target.value as AgendaEvent['scope'];
                  setScope(next);
                  if (next === 'capitular' && category === 'intercapitular') {
                    handleCategoryChange('administrativa');
                  }
                }}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white outline-none focus:border-[#1b365d]"
              >
                <option value="capitular">Capitular</option>
                <option value="departamental">Departamental (Intercapitular)</option>
              </select>
            ) : (
              <div className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 flex items-center truncate">
                Capitular (tu capítulo)
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de actividad</label>
            <select
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as AgendaEvent['category'])}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white outline-none focus:border-[#1b365d]"
            >
              {categoryOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Hora</label>
            <input
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
            />
          </div>

          {!isMapCategory ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ubicación (predeterminada para Ceremonia · editable)
              </label>
              <input
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Sala Capitular 2"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
              />
            </div>
          ) : (
            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Ubicación en Google Maps ({ACTIVITY_CATEGORY_LABELS[category]})
              </label>
              <LocationMapPicker
                value={location}
                lat={locationLat}
                lng={locationLng}
                onAddressTextChange={(text) => setLocation(text)}
                onChange={(picked) => {
                  setLocation(picked.address);
                  setLocationLat(picked.lat);
                  setLocationLng(picked.lng);
                  setLocationPlaceId(picked.placeId);
                }}
              />
            </div>
          )}

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Detalles e indicaciones
            </label>
            <input
              value={indications}
              onChange={(e) => setIndications(e.target.value)}
              placeholder="Indumentaria, horarios previos o materiales autorizados"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
            />
          </div>

          {/* Optional Reference Image Upload + Live Preview */}
          <div className="sm:col-span-2 lg:col-span-3 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Imagen de referencia (opcional · PNG, JPG o WEBP · máx. 3 MB)
            </label>

            {!imageUrl ? (
              <label className="flex items-center justify-between px-4 py-3 rounded-lg border border-dashed border-slate-300 bg-[#f5f7fa] hover:bg-slate-100 cursor-pointer transition-colors">
                <span className="flex items-center gap-2.5 text-xs text-slate-700">
                  <ImagePlus className="w-4 h-4 text-[#1b365d] shrink-0" />
                  <span>
                    {uploadingImage
                      ? 'Subiendo imagen de referencia...'
                      : 'Seleccionar afiche, croquis o fotografía de referencia'}
                  </span>
                </span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  onChange={handleImageFileSelect}
                  disabled={uploadingImage}
                  className="sr-only"
                />
                <span className="text-xs font-semibold text-[#1b365d] shrink-0 ml-3">Examinar</span>
              </label>
            ) : (
              <div className="p-3 rounded-xl border border-slate-200 bg-[#f5f7fa] flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-full sm:w-44 aspect-[16/10] rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                  <img
                    src={imageUrl}
                    alt={imageName || 'Vista previa de actividad'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-xs font-semibold text-[#1b365d] truncate">
                    {imageName || 'Imagen adjunta'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Vista previa lista. Se mostrará junto a la actividad en la agenda.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#1b365d] hover:bg-slate-50 cursor-pointer">
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Cambiar imagen</span>
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                        onChange={handleImageFileSelect}
                        disabled={uploadingImage}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl('');
                        setImageName('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-semibold text-[#c8102e] hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
            {imageError && <p className="text-xs text-[#c8102e]">{imageError}</p>}
          </div>

          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowCreate(false);
                setImageUrl('');
                setImageName('');
                setImageError('');
              }}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={uploadingImage}
              className="px-4 py-2 rounded-lg bg-[#c8102e] text-white text-xs font-semibold disabled:opacity-60"
            >
              Guardar en calendario
            </button>
          </div>
        </form>
      )}

      {/* Segmented Scope Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(
          [
            { id: 'all', label: 'Todas' },
            { id: 'capitular', label: 'Capitular' },
            { id: 'departamental', label: 'Departamental' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setScopeFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              scopeFilter === tab.id
                ? 'bg-white text-[#1b365d] font-semibold shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Event Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visibleEvents.map((ev) => {
          const chapName = chapters.find((c) => c.id === ev.chapterId)?.name || 'Cochabamba';
          const categoryLabel = ACTIVITY_CATEGORY_LABELS[ev.category] || ev.category;
          const hasCoords = typeof ev.locationLat === 'number' && typeof ev.locationLng === 'number';
          return (
            <article
              key={ev.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="capitalize font-semibold text-[#c8102e]">{ev.scope}</span>
                      <span aria-hidden="true">·</span>
                      <span>{categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{chapName}</span>
                    </div>
                    <h3 className="font-serif-display text-lg font-bold text-[#1b365d] mt-1">
                      {ev.title}
                    </h3>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[#1b365d] bg-slate-100 px-2.5 py-1 rounded-md shrink-0">
                    {ev.date}
                  </span>
                </div>

                {ev.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="block w-full aspect-[16/9] rounded-lg overflow-hidden border border-slate-200 bg-slate-50 group text-left"
                    title="Ampliar imagen de referencia"
                  >
                    <img
                      src={ev.imageUrl}
                      alt={ev.imageName || `Imagen de ${ev.title}`}
                      className="w-full h-full object-cover object-[center_35%] group-hover:scale-[1.01] transition-transform duration-300"
                    />
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {ev.time}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {ev.location}
                  </span>
                  {hasCoords && (
                    <button
                      type="button"
                      onClick={() => setSelectedEvent(ev)}
                      className="text-[11px] font-semibold text-[#1b365d] hover:underline"
                    >
                      Ver mapa
                    </button>
                  )}
                </div>

                {ev.indications && (
                  <p className="text-xs text-slate-600 leading-relaxed">{ev.indications}</p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-[#1b365d]" />
                  {ev.myConfirmation === 'confirmada'
                    ? 'Participación confirmada'
                    : ev.myConfirmation === 'excusa'
                    ? 'Excusa registrada'
                    : 'Pendiente de respuesta'}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Indicaciones
                  </button>
                  {ev.myConfirmation !== 'confirmada' ? (
                    <button
                      type="button"
                      onClick={() => confirmEvent(ev.id, 'confirmada')}
                      className="px-3 py-1.5 rounded-lg bg-[#1b365d] text-white text-xs font-semibold hover:bg-[#102844]"
                    >
                      Confirmar
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 px-2">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirmado
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      confirmEvent(ev.id, 'excusa');
                      onOpenRequest('', ev.date);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#c8102e] hover:bg-red-50"
                  >
                    Licencia
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#c8102e]">
                  Detalle de Actividad · {ACTIVITY_CATEGORY_LABELS[selectedEvent.category] || selectedEvent.category}
                </p>
                <h3 className="font-serif-display text-xl font-bold text-[#1b365d] mt-1">
                  {selectedEvent.title}
                </h3>
                <p className="text-xs text-slate-500 mt-1 font-mono-num">
                  {selectedEvent.date} · {selectedEvent.time} · {selectedEvent.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Cerrar"
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedEvent.imageUrl && (
              <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                <img
                  src={selectedEvent.imageUrl}
                  alt={selectedEvent.imageName || `Imagen de ${selectedEvent.title}`}
                  className="w-full max-h-72 object-contain mx-auto"
                />
              </div>
            )}

            {typeof selectedEvent.locationLat === 'number' &&
              typeof selectedEvent.locationLng === 'number' && (
                <EventLocationMapPreview
                  lat={selectedEvent.locationLat}
                  lng={selectedEvent.locationLng}
                  label={selectedEvent.location}
                />
              )}

            <div className="p-3.5 rounded-lg bg-[#f5f7fa] border border-slate-200 text-xs text-slate-700 space-y-2">
              <p>
                <strong>Indicaciones:</strong> {selectedEvent.indications}
              </p>
              <p>
                <strong>Materiales habilitados:</strong>{' '}
                {selectedEvent.authorizedMaterials || 'Según grado'}
              </p>
            </div>

            {canCreate && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500">
                  Imagen de referencia
                </span>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#1b365d] hover:bg-slate-50 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>
                      {updatingModalImage
                        ? 'Procesando...'
                        : selectedEvent.imageUrl
                        ? 'Reemplazar imagen'
                        : 'Adjuntar imagen'}
                    </span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                      onChange={handleModalImageReplace}
                      disabled={updatingModalImage}
                      className="sr-only"
                    />
                  </label>
                  {selectedEvent.imageUrl && (
                    <button
                      type="button"
                      disabled={updatingModalImage}
                      onClick={handleModalImageRemove}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-[#c8102e] hover:bg-red-50 disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-4 py-2 rounded-lg bg-[#1b365d] text-white text-xs font-semibold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
