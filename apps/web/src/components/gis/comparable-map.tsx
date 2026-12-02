'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Layers,
  Crosshair,
  Satellite,
  Map as MapIcon,
} from 'lucide-react';
import type { StyleSpecification } from 'maplibre-gl';

export interface GisComparableCandidate {
  id: string;
  title: string;
  addressText: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  transactionPriceVnd: number;
  areaM2: number;
  evidenceVerified: boolean;
  evidenceLabel: string;
}

type BasemapId = 'OSM_STREET' | 'ESRI_SATELLITE' | 'CARTO_VOYAGER';

interface ComparableMapProps {
  subjectLat: number;
  subjectLng: number;
  subjectLabel?: string;
  candidates: GisComparableCandidate[];
  selectedIds: string[];
  radiusMeters?: number;
  onRadiusChange?: (radiusMeters: number) => void;
  onPickCoordinates?: (lat: number, lng: number) => void;
  onToggleSelect: (candidate: GisComparableCandidate) => void;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildRasterBasemapStyle(basemap: BasemapId): StyleSpecification {
  if (basemap === 'ESRI_SATELLITE') {
    return {
      version: 8,
      sources: {
        'vnsg-esri-imagery': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: '© Esri, Maxar, Earthstar Geographics',
        },
      },
      layers: [{ id: 'vnsg-esri-layer', type: 'raster', source: 'vnsg-esri-imagery' }],
    };
  }

  if (basemap === 'CARTO_VOYAGER') {
    return {
      version: 8,
      sources: {
        'vnsg-carto-voyager': {
          type: 'raster',
          tiles: [
            'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
            'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
            'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: '© OpenStreetMap contributors, © CARTO',
        },
      },
      layers: [{ id: 'vnsg-carto-layer', type: 'raster', source: 'vnsg-carto-voyager' }],
    };
  }

  return {
    version: 8,
    sources: {
      'vnsg-osm-street': {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [{ id: 'vnsg-osm-layer', type: 'raster', source: 'vnsg-osm-street' }],
  };
}

/**
 * Generates a geodesic 64-vertex GeoJSON Polygon circle around (lat, lng) for ST_DWithin radius visualization.
 */
function buildGeodesicCircleGeoJson(lat: number, lng: number, radiusMeters: number) {
  const earthRadiusMeters = 6_371_000;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const angularDist = radiusMeters / earthRadiusMeters;
  const coords: Array<[number, number]> = [];
  const steps = 64;

  for (let i = 0; i <= steps; i++) {
    const bearing = (i * 2 * Math.PI) / steps;
    const pLat = Math.asin(
      Math.sin(latRad) * Math.cos(angularDist) +
        Math.cos(latRad) * Math.sin(angularDist) * Math.cos(bearing),
    );
    const pLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDist) * Math.cos(latRad),
        Math.cos(angularDist) - Math.sin(latRad) * Math.sin(pLat),
      );
    coords.push([(pLng * 180) / Math.PI, (pLat * 180) / Math.PI]);
  }

  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: { radiusMeters },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [coords],
        },
      },
    ],
  };
}

export function ComparableMap({
  subjectLat,
  subjectLng,
  subjectLabel = 'Tài sản Thẩm định (Subject)',
  candidates,
  selectedIds,
  radiusMeters: controlledRadius,
  onRadiusChange,
  onPickCoordinates,
  onToggleSelect,
}: ComparableMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const [internalRadius, setInternalRadius] = useState<number>(controlledRadius ?? 3000);
  const [basemap, setBasemap] = useState<BasemapId>('OSM_STREET');
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const activeRadius = controlledRadius ?? internalRadius;

  function handleSetRadius(next: number) {
    setInternalRadius(next);
    onRadiusChange?.(next);
  }

  const filteredCandidates = useMemo(
    () => candidates.filter((c) => c.distanceMeters <= activeRadius),
    [candidates, activeRadius],
  );

  const selectedVerifiedCount = useMemo(
    () => candidates.filter((c) => selectedIds.includes(c.id) && c.evidenceVerified).length,
    [candidates, selectedIds],
  );

  useEffect(() => {
    let isMounted = true;
    let mapInstance: { remove: () => void } | null = null;

    async function initMapLibre() {
      if (!mapContainerRef.current) return;
      setMapError(null);
      try {
        const maplibregl = await import('maplibre-gl');
        if (!isMounted || !mapContainerRef.current) return;

        const zoomForRadius =
          activeRadius <= 1000 ? 15 : activeRadius <= 3000 ? 13.5 : activeRadius <= 5000 ? 12.5 : 11.2;

        const map = new maplibregl.Map({
          container: mapContainerRef.current,
          style: buildRasterBasemapStyle(basemap),
          center: [subjectLng, subjectLat],
          zoom: zoomForRadius,
          attributionControl: { compact: true },
        });

        map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
        map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');
        map.addControl(new maplibregl.FullscreenControl(), 'top-right');

        // Subject Marker with Popup
        const subjectPopup = new maplibregl.Popup({ offset: 25 }).setHTML(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;color:#0f172a;max-width:220px;">
            <div style="font-weight:800;color:#b91c1c;">${escapeHtml(subjectLabel)}</div>
            <div style="font-family:monospace;font-size:11px;color:#475569;margin-top:2px;">
              ${subjectLat.toFixed(6)}, ${subjectLng.toFixed(6)}
            </div>
            <div style="font-size:10px;color:#2f6fed;margin-top:4px;">Bán kính quét PostGIS: ${(activeRadius / 1000).toFixed(1)} km</div>
          </div>`,
        );

        new maplibregl.Marker({ color: '#DC2626' })
          .setLngLat([subjectLng, subjectLat])
          .setPopup(subjectPopup)
          .addTo(map);

        // Comparable Markers with Rich Popups
        for (const item of filteredCandidates) {
          const isSelected = selectedIds.includes(item.id);
          const unitPriceM =
            item.areaM2 > 0
              ? (item.transactionPriceVnd / item.areaM2 / 1_000_000).toFixed(1)
              : '0';

          const popup = new maplibregl.Popup({ offset: 24 }).setHTML(
            `<div style="font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;color:#0f172a;max-width:240px;">
              <div style="font-weight:800;color:${isSelected ? '#15803d' : '#1d4ed8'};">${escapeHtml(item.title)}</div>
              <div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(item.addressText)}</div>
              <div style="margin-top:6px;padding:4px 6px;border-radius:6px;background:#f8fafc;font-family:monospace;font-size:11px;">
                <strong>~${escapeHtml(unitPriceM)} tr/m²</strong> • DT ${escapeHtml(String(item.areaM2))} m² • Cách ${item.distanceMeters}m
              </div>
              <div style="font-size:10px;font-weight:700;margin-top:4px;color:${item.evidenceVerified ? '#15803d' : '#b45309'};">
                ${escapeHtml(item.evidenceLabel)}
              </div>
            </div>`,
          );

          new maplibregl.Marker({
            color: isSelected ? '#15803D' : '#1D4ED8',
          })
            .setLngLat([item.longitude, item.latitude])
            .setPopup(popup)
            .addTo(map);
        }

        map.on('load', () => {
          if (!isMounted) return;
          setMapReady(true);

          const circleData = buildGeodesicCircleGeoJson(subjectLat, subjectLng, activeRadius);
          map.addSource('vnsg-radius-ring', {
            type: 'geojson',
            data: circleData,
          });
          map.addLayer({
            id: 'vnsg-radius-fill',
            type: 'fill',
            source: 'vnsg-radius-ring',
            paint: {
              'fill-color': '#2F6FED',
              'fill-opacity': 0.11,
            },
          });
          map.addLayer({
            id: 'vnsg-radius-outline',
            type: 'line',
            source: 'vnsg-radius-ring',
            paint: {
              'line-color': '#2F6FED',
              'line-width': 2,
              'line-dasharray': [3, 2],
            },
          });
        });

        if (onPickCoordinates) {
          map.on('click', (ev) => {
            onPickCoordinates(
              Number(ev.lngLat.lat.toFixed(6)),
              Number(ev.lngLat.lng.toFixed(6)),
            );
          });
        }

        mapInstance = map;
      } catch {
        if (isMounted) {
          setMapReady(false);
          setMapError('Trình duyệt chưa hỗ trợ WebGL cho bản đồ GIS tương tác.');
        }
      }
    }

    void initMapLibre();

    return () => {
      isMounted = false;
      mapInstance?.remove();
    };
  }, [
    subjectLat,
    subjectLng,
    subjectLabel,
    activeRadius,
    basemap,
    filteredCandidates,
    selectedIds,
    onPickCoordinates,
  ]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-7">
        {/* Top GIS Toolbar */}
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'OSM_STREET', label: 'Đường phố OSM', icon: MapIcon },
                { id: 'ESRI_SATELLITE', label: 'Vệ tinh Esri', icon: Satellite },
                { id: 'CARTO_VOYAGER', label: 'Hành chính', icon: Layers },
              ] as const
            ).map((layer) => {
              const Icon = layer.icon;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setBasemap(layer.id)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    basemap === layer.id
                      ? 'border-[#2f6fed] bg-[#2f6fed] text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {layer.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            {[1000, 3000, 5000, 10000].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleSetRadius(r)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  activeRadius === r
                    ? 'border-[#1d4ed8] bg-blue-50 text-[#1d4ed8]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {r / 1000} km
              </button>
            ))}
          </div>
        </div>

        {/* Real Interactive GIS Map Viewport */}
        <div className="relative h-[420px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-inner">
          <div ref={mapContainerRef} className="h-full w-full" />

          {onPickCoordinates && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
              <Crosshair className="h-3 w-3 text-amber-300" />
              Nhấp lên bản đồ để chọn tọa độ Tài sản thẩm định
            </div>
          )}

          {!mapReady && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-white/85 p-4 text-center backdrop-blur-xs">
              <MapPin className="mb-2 h-6 w-6 text-[#2f6fed]" />
              <p className="text-xs font-bold text-slate-800">
                {mapError ?? 'Đang nạp lớp bản đồ GIS thực tế Việt Nam...'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                WGS84: {subjectLat.toFixed(6)}, {subjectLng.toFixed(6)} • Bán kính{' '}
                {(activeRadius / 1000).toFixed(1)} km
              </p>
            </div>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Tài sản thẩm định
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-700" /> TSSS PostGIS
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-700" /> TSSS đã chọn tính giá
            </span>
          </div>
          <span className="font-mono">
            Hệ quy chiếu WGS84 • ST_DWithin {(activeRadius / 1000).toFixed(1)} km
          </span>
        </div>
      </div>

      {/* Right Comparables Selector List */}
      <div className="flex flex-col gap-2.5 lg:col-span-5">
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
            selectedVerifiedCount >= 3
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {selectedVerifiedCount >= 3
            ? `Đạt chuẩn Thông tư 31/2024: Đã chọn ${selectedVerifiedCount}/3 TSSS có đủ bằng chứng nguồn tin.`
            : `Hard Gate TT 31/2024: Cần tối thiểu 03 TSSS có chứng cứ nguồn tin (hiện có ${selectedVerifiedCount}/3).`}
        </div>

        {filteredCandidates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-6 text-center text-xs text-slate-500">
            Chưa có Tài sản so sánh nào trong bán kính {(activeRadius / 1000).toFixed(1)} km tại tọa độ này. Hãy mở rộng bán kính lên 5–10 km hoặc tìm kiếm địa chỉ khác.
          </div>
        ) : (
          <div className="max-h-[365px] space-y-2 overflow-y-auto pr-1">
            {filteredCandidates.map((item) => {
              const isSelected = selectedIds.includes(item.id);
              const unitPriceM =
                item.areaM2 > 0
                  ? Math.round(item.transactionPriceVnd / item.areaM2 / 1_000_000)
                  : 0;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 transition ${
                    isSelected
                      ? 'border-[#2f6fed] bg-blue-50/70'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-slate-900">{item.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.addressText} • Cách {item.distanceMeters}m
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleSelect(item)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#2f6fed] text-white hover:bg-blue-700'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      {isSelected ? 'Đã chọn' : 'Chọn tính giá'}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-bold text-slate-900">
                      ~{unitPriceM.toLocaleString('vi-VN')} tr/m² ({item.areaM2} m²)
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        item.evidenceVerified ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {item.evidenceVerified ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {item.evidenceLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
