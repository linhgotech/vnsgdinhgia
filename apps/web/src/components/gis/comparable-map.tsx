'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPin, CheckCircle2, AlertTriangle, Plus } from 'lucide-react';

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

interface ComparableMapProps {
  subjectLat: number;
  subjectLng: number;
  candidates: GisComparableCandidate[];
  selectedIds: string[];
  onToggleSelect: (candidate: GisComparableCandidate) => void;
}

export function ComparableMap({
  subjectLat,
  subjectLng,
  candidates,
  selectedIds,
  onToggleSelect,
}: ComparableMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const [radiusMeters, setRadiusMeters] = useState<number>(3000);
  const [mapReady, setMapReady] = useState<boolean>(false);

  const filteredCandidates = candidates.filter((c) => c.distanceMeters <= radiusMeters);
  const selectedVerifiedCount = candidates.filter(
    (c) => selectedIds.includes(c.id) && c.evidenceVerified,
  ).length;

  useEffect(() => {
    let isMounted = true;
    let mapInstance: { remove: () => void } | null = null;

    async function initMapLibre() {
      if (!mapContainerRef.current) return;
      try {
        const maplibregl = await import('maplibre-gl');
        if (!isMounted || !mapContainerRef.current) return;

        const map = new maplibregl.Map({
          container: mapContainerRef.current,
          style:
            process.env.NEXT_PUBLIC_MAPLIBRE_STYLE_URL ??
            'https://demotiles.maplibre.org/style.json',
          center: [subjectLng, subjectLat],
          zoom: 13,
        });

        new maplibregl.Marker({ color: '#B91C1C' })
          .setLngLat([subjectLng, subjectLat])
          .addTo(map);

        const visibleInRadius = candidates.filter((c) => c.distanceMeters <= radiusMeters);
        for (const item of visibleInRadius) {
          new maplibregl.Marker({
            color: selectedIds.includes(item.id) ? '#15803D' : '#0F4C81',
          })
            .setLngLat([item.longitude, item.latitude])
            .addTo(map);
        }

        map.on('load', () => {
          if (isMounted) setMapReady(true);
        });
        mapInstance = map;
      } catch {
        if (isMounted) setMapReady(false);
      }
    }

    void initMapLibre();

    return () => {
      isMounted = false;
      mapInstance?.remove();
    };
  }, [subjectLat, subjectLng, radiusMeters, candidates, selectedIds]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--vnsg-text-primary)]">
            <MapPin className="h-4 w-4 text-[var(--vnsg-brand-primary)]" />
            <span>Bản đồ GIS PostGIS CompDB (Bán kính ST_DWithin)</span>
          </div>
          <div className="flex items-center gap-1.5">
            {[1000, 3000, 5000].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadiusMeters(r)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold border ${
                  radiusMeters === r
                    ? 'border-[var(--vnsg-brand-primary)] bg-[var(--vnsg-brand-primary)] text-white'
                    : 'border-[var(--vnsg-border-strong)] bg-white text-[var(--vnsg-text-secondary)]'
                }`}
              >
                {r / 1000} km
              </button>
            ))}
          </div>
        </div>

        <div className="relative h-[340px] w-full overflow-hidden rounded-xl border border-[var(--vnsg-border-default)] bg-[#E2E8F0]">
          <div ref={mapContainerRef} className="h-full w-full" />
          {!mapReady && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-white/80 p-4 text-center">
              <MapPin className="mb-2 h-6 w-6 text-[var(--vnsg-brand-primary)]" />
              <p className="text-xs font-semibold text-[var(--vnsg-text-primary)]">
                Tọa độ tài sản thẩm định: {subjectLat.toFixed(5)}, {subjectLng.toFixed(5)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--vnsg-text-muted)]">
                Đang hiển thị {filteredCandidates.length} TSSS trong bán kính {radiusMeters / 1000} km từ PostGIS CompDB.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2.5 lg:col-span-5">
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
            selectedVerifiedCount >= 3
              ? 'border-[var(--vnsg-sla-ok-border)] bg-[var(--vnsg-sla-ok-bg)] text-[var(--vnsg-sla-ok-text)]'
              : 'border-[var(--vnsg-sla-breach-border)] bg-[var(--vnsg-sla-breach-bg)] text-[var(--vnsg-sla-breach-text)]'
          }`}
        >
          {selectedVerifiedCount >= 3
            ? `Đạt chuẩn Thông tư 31/2024: Đã chọn ${selectedVerifiedCount}/3 TSSS có đủ bằng chứng nguồn tin.`
            : `Hard Gate TT 31/2024: Cần tối thiểu 03 TSSS có chứng cứ nguồn tin (hiện có ${selectedVerifiedCount}/3).`}
        </div>

        {filteredCandidates.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--vnsg-border-strong)] bg-white p-6 text-center text-xs text-[var(--vnsg-text-muted)]">
            Chưa có TSSS nào trong bán kính {radiusMeters / 1000} km — hãy mở rộng bán kính lên 5 km.
          </div>
        ) : (
          <div className="max-h-[290px] space-y-2 overflow-y-auto pr-1">
            {filteredCandidates.map((item) => {
              const isSelected = selectedIds.includes(item.id);
              const unitPriceM = Math.round(item.transactionPriceVnd / item.areaM2 / 1_000_000);
              return (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 transition-colors ${
                    isSelected
                      ? 'border-[var(--vnsg-brand-primary)] bg-[var(--vnsg-shield-badge-bg)]'
                      : 'border-[var(--vnsg-border-default)] bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[var(--vnsg-text-primary)]">{item.title}</p>
                      <p className="text-[11px] text-[var(--vnsg-text-muted)]">
                        {item.addressText} • Cách {item.distanceMeters}m
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleSelect(item)}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        isSelected
                          ? 'bg-[var(--vnsg-sla-ok-text)] text-white'
                          : 'bg-[var(--vnsg-brand-primary)] text-white hover:bg-[var(--vnsg-brand-primary-hover)]'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      {isSelected ? 'Đã đưa vào bảng tính' : 'Đưa vào bảng tính'}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-semibold text-[var(--vnsg-text-primary)]">
                      ~{unitPriceM} tr/m² ({item.areaM2} m²)
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        item.evidenceVerified
                          ? 'text-[var(--vnsg-sla-ok-text)]'
                          : 'text-[var(--vnsg-sla-breach-text)]'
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
