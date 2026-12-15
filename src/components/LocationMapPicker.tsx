import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Search, X } from 'lucide-react';

const COCHABAMBA_CENTER = { lat: -17.3935, lng: -66.157 };
const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export interface PickedLocation {
  address: string;
  lat: number;
  lng: number;
  placeId?: string;
}

interface LocationMapPickerProps {
  value: string;
  lat?: number;
  lng?: number;
  onChange: (picked: PickedLocation) => void;
  onAddressTextChange: (text: string) => void;
}

interface PlaceLike {
  id?: string;
  displayName?: string | null;
  formattedAddress?: string | null;
  location?: { lat: () => number; lng: () => number } | null;
  fetchFields: (options: { fields: string[] }) => Promise<{ place: PlaceLike }>;
}

interface PlacePredictionLike {
  placeId: string;
  text?: { text?: string };
  mainText?: { text?: string };
  secondaryText?: { text?: string };
  toPlace: () => PlaceLike;
}

interface SuggestionItem {
  placeId: string;
  mainText: string;
  secondaryText: string;
  prediction: PlacePredictionLike;
}

function MapViewportSync({ center }: { center: { lat: number; lng: number } }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo(center);
  }, [map, center.lat, center.lng]);
  return null;
}

function PickerInner({
  value,
  lat,
  lng,
  onChange,
  onAddressTextChange,
}: LocationMapPickerProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState(value);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  const sessionTokenRef = useRef<unknown>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const ensureSessionToken = useCallback(() => {
    if (!placesLib) return undefined;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }
    return sessionTokenRef.current;
  }, [placesLib]);

  const fetchSuggestions = useCallback(
    async (input: string) => {
      if (!placesLib || input.trim().length < 2) {
        setSuggestions([]);
        return;
      }
      setSearching(true);
      try {
        const token = ensureSessionToken();
        const request = {
          input: input.trim(),
          sessionToken: token,
          includedRegionCodes: ['bo'],
          locationBias: {
            center: COCHABAMBA_CENTER,
            radius: 25000,
          },
          language: 'es',
          region: 'BO',
        };
        const response = await (
          placesLib as unknown as {
            AutocompleteSuggestion: {
              fetchAutocompleteSuggestions: (
                req: typeof request
              ) => Promise<{ suggestions: Array<{ placePrediction?: PlacePredictionLike }> }>;
            };
          }
        ).AutocompleteSuggestion.fetchAutocompleteSuggestions(request);

        const mapped: SuggestionItem[] = [];
        for (const s of response.suggestions) {
          const pred = s.placePrediction;
          if (!pred) continue;
          mapped.push({
            placeId: pred.placeId,
            mainText: pred.mainText?.text || pred.text?.text || '',
            secondaryText: pred.secondaryText?.text || '',
            prediction: pred,
          });
        }
        setSuggestions(mapped);
        setDropdownOpen(mapped.length > 0);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    },
    [placesLib, ensureSessionToken]
  );

  const handleInputChange = (nextText: string) => {
    setQuery(nextText);
    onAddressTextChange(nextText);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      fetchSuggestions(nextText);
    }, 280);
  };

  const handleSelectSuggestion = async (item: SuggestionItem) => {
    setDropdownOpen(false);
    setSuggestions([]);
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'id'],
      });
      const loc = place.location;
      const resolvedAddress =
        place.displayName && place.formattedAddress && !place.formattedAddress.includes(place.displayName)
          ? `${place.displayName} · ${place.formattedAddress}`
          : place.formattedAddress || place.displayName || item.mainText;

      if (loc) {
        onChange({
          address: resolvedAddress,
          lat: loc.lat(),
          lng: loc.lng(),
          placeId: place.id || item.placeId,
        });
        setQuery(resolvedAddress);
      } else {
        onAddressTextChange(resolvedAddress);
        setQuery(resolvedAddress);
      }
    } catch {
      const fallbackLabel = [item.mainText, item.secondaryText].filter(Boolean).join(', ');
      onAddressTextChange(fallbackLabel);
      setQuery(fallbackLabel);
    } finally {
      // Session token must be reset after fetchFields per Places API New billing rules
      sessionTokenRef.current = null;
    }
  };

  const markerPos =
    typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : COCHABAMBA_CENTER;
  const hasPin = typeof lat === 'number' && typeof lng === 'number';

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <div className="h-10 border border-slate-300 rounded-lg flex items-center px-3 bg-white focus-within:border-[#1b365d]">
          <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleInputChange(e.target.value)}
            onFocus={() => {
              if (suggestions.length > 0) setDropdownOpen(true);
            }}
            placeholder="Buscar dirección o lugar en Cochabamba..."
            className="w-full h-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                onAddressTextChange('');
                setSuggestions([]);
                setDropdownOpen(false);
              }}
              aria-label="Limpiar dirección"
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {dropdownOpen && suggestions.length > 0 && (
          <ul
            role="listbox"
            className="absolute left-0 right-0 mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100"
          >
            {suggestions.map((item) => (
              <li key={item.placeId}>
                <button
                  type="button"
                  onClick={() => handleSelectSuggestion(item)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-start gap-2.5 transition-colors"
                >
                  <MapPin className="w-4 h-4 text-[#c8102e] shrink-0 mt-0.5" />
                  <span className="min-w-0">
                    <strong className="block text-xs font-semibold text-[#1b365d] truncate">
                      {item.mainText}
                    </strong>
                    {item.secondaryText && (
                      <small className="block text-[11px] text-slate-500 truncate">
                        {item.secondaryText}
                      </small>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {searching && (
          <p className="text-[11px] text-slate-500 mt-1">Buscando lugares en Cochabamba...</p>
        )}
      </div>

      <div className="w-full h-[260px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          defaultCenter={markerPos}
          defaultZoom={hasPin ? 15 : 13}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          onClick={(ev) => {
            const clicked = ev.detail.latLng;
            if (!clicked) return;
            const nextAddress =
              query.trim().length >= 3
                ? query.trim()
                : `Ubicación seleccionada (${clicked.lat.toFixed(5)}, ${clicked.lng.toFixed(5)})`;
            onChange({
              address: nextAddress,
              lat: clicked.lat,
              lng: clicked.lng,
            });
          }}
        >
          <MapViewportSync center={markerPos} />
          {hasPin && (
            <AdvancedMarker position={markerPos} title={value || 'Ubicación de la actividad'}>
              <Pin background="#c8102e" borderColor="#1b365d" glyphColor="#ffffff" />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>

      <p className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          Busca un lugar o haz clic en el mapa para fijar el punto exacto de la actividad.
        </span>
        {hasPin && (
          <span className="font-mono-num text-[#1b365d] font-medium">
            {lat.toFixed(5)}, {lng.toFixed(5)}
          </span>
        )}
      </p>
    </div>
  );
}

export function LocationMapPicker(props: LocationMapPickerProps) {
  if (!MAPS_API_KEY) {
    return (
      <div className="space-y-2">
        <input
          required
          value={props.value}
          onChange={(e) => props.onAddressTextChange(e.target.value)}
          placeholder="Ingresa la dirección de la actividad"
          className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm outline-none focus:border-[#1b365d]"
        />
        <p className="text-[11px] text-amber-700">
          El selector interactivo de Google Maps requiere la clave VITE_GOOGLE_MAPS_API_KEY configurada.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="es" region="BO">
      <PickerInner {...props} />
    </APIProvider>
  );
}

export function EventLocationMapPreview({
  lat,
  lng,
  label,
}: {
  lat: number;
  lng: number;
  label: string;
}) {
  if (!MAPS_API_KEY) return null;
  const center = { lat, lng };
  return (
    <div className="space-y-1.5">
      <div className="w-full h-[200px] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
        <APIProvider apiKey={MAPS_API_KEY} language="es" region="BO">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={ATTRIBUTION_IDS}
            defaultCenter={center}
            defaultZoom={15}
            gestureHandling="cooperative"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
          >
            <AdvancedMarker position={center} title={label}>
              <Pin background="#c8102e" borderColor="#1b365d" glyphColor="#ffffff" />
            </AdvancedMarker>
          </GoogleMap>
        </APIProvider>
      </div>
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span className="truncate">{label}</span>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[#1b365d] hover:underline shrink-0 ml-2"
        >
          Abrir en Google Maps →
        </a>
      </div>
    </div>
  );
}
