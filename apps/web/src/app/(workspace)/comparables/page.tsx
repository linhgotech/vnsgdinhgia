'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Search,
  MapPinned,
  CheckCircle2,
  LocateFixed,
  Navigation,
  AlertTriangle,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import {
  ComparableMap,
  type GisComparableCandidate,
} from '@/components/gis/comparable-map';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface NearbyRow {
  id: string;
  title: string;
  asset_class: string;
  address_text: string;
  latitude: string;
  longitude: string;
  transaction_price_vnd: string;
  area_or_unit: string;
  unit_price_vnd: string;
  evidence_verified: boolean;
  distance_meters: number;
}

interface VietnamGeocodeCandidate {
  displayName: string;
  latitude: number;
  longitude: number;
  street: string;
  ward: string;
  district: string;
  province: string;
}

interface VietnamReverseGeocodeResult {
  latitude: number;
  longitude: number;
  street: string;
  ward: string;
  district: string;
  province: string;
  fullAddress: string;
}

interface AssetGroupOption {
  code: string;
  name: string;
  legalRef: string;
  isSystemCore: boolean;
}

const DEFAULT_ASSET_OPTIONS = [
  { value: 'ALL', label: 'Tất cả nhóm tài sản' },
  { value: 'REAL_ESTATE', label: 'Bất động sản (TT 42)' },
  { value: 'MACHINERY', label: 'Máy móc thiết bị (TT 32)' },
  { value: 'VEHICLE', label: 'Phương tiện vận tải (TT 32)' },
  { value: 'ENTERPRISE', label: 'Doanh nghiệp (TT 36)' },
  { value: 'INTANGIBLE', label: 'Tài sản vô hình (TT 37)' },
];

export default function ComparablesGisPage() {
  const { user } = useRbac();

  const [lat, setLat] = useState('10.775210');
  const [lng, setLng] = useState('106.688140');
  const [radiusMeters, setRadiusMeters] = useState('5000');
  const [assetClass, setAssetClass] = useState('ALL');
  const [assetOptions, setAssetOptions] = useState(DEFAULT_ASSET_OPTIONS);

  // Real Vietnam Address Geocoding (OpenStreetMap Nominatim Proxy)
  const [addressQuery, setAddressQuery] = useState('');
  const [geocodeMatches, setGeocodeMatches] = useState<VietnamGeocodeCandidate[]>([]);
  const [subjectAddressLabel, setSubjectAddressLabel] = useState<string>(
    'Quận 1, TP. Hồ Chí Minh (nhấp bản đồ hoặc tìm địa chỉ thực tế)',
  );

  const [textFilter, setTextFilter] = useState('');
  const [verifiedFilter, setVerifiedFilter] = useState('ALL');
  const [rows, setRows] = useState<NearbyRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [busyVisible, setBusyVisible] = useState(false);
  const [busyPercent, setBusyPercent] = useState(0);
  const [busyLabel, setBusyLabel] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    vnsgApiRequest<AssetGroupOption[]>('/asset-groups', { suppressGlobalProgress: true })
      .then((groups) => {
        if (groups.length > 0) {
          setAssetOptions([
            { value: 'ALL', label: `Tất cả ${groups.length} nhóm tài sản` },
            ...groups.map((g) => ({
              value: g.code,
              label: `${g.name} (${g.isSystemCore ? g.legalRef : 'Nhóm riêng'})`,
            })),
          ]);
        }
      })
      .catch(() => undefined);
  }, [user]);

  const queryPostGis = useCallback(
    async (targetLat: string, targetLng: string, targetRadius: string, targetAsset: string) => {
      setErrorMsg(null);
      setNotice(null);
      setBusyVisible(true);
      setBusyLabel('Đang truy vấn bán kính PostGIS ST_DWithin...');
      setBusyPercent(45);
      try {
        const qs = new URLSearchParams({
          lat: targetLat,
          lng: targetLng,
          radiusMeters: targetRadius,
          ...(targetAsset !== 'ALL' ? { assetClass: targetAsset } : {}),
        });
        const res = await vnsgApiRequest<NearbyRow[]>(`/comparables/nearby?${qs.toString()}`, {
          suppressGlobalProgress: true,
        });
        setBusyPercent(100);
        setRows(res);
        if (res.length === 0) {
          setNotice(
            'Chưa có Tài sản so sánh đã lưu trong bán kính PostGIS này. Bạn có thể thêm TSSS có bằng chứng nguồn tin trực tiếp trong tab TSSS & GIS của từng hồ sơ.',
          );
        }
      } catch (err) {
        setErrorMsg(
          err instanceof VnsgApiError
            ? err.message
            : 'Không thể truy vấn PostGIS. Vui lòng thử lại.',
        );
      } finally {
        window.setTimeout(() => {
          setBusyVisible(false);
          setBusyPercent(0);
        }, 250);
      }
    },
    [],
  );

  async function handleSearch(e?: FormEvent) {
    e?.preventDefault();
    await queryPostGis(lat, lng, radiusMeters, assetClass);
  }

  async function handleAddressGeocode(e: FormEvent) {
    e.preventDefault();
    const q = addressQuery.trim();
    if (q.length < 3) {
      setErrorMsg('Nhập tối thiểu 3 ký tự tên đường, phường/xã hoặc tỉnh/thành phố Việt Nam.');
      return;
    }
    setErrorMsg(null);
    setBusyVisible(true);
    setBusyLabel(`Đang tìm kiếm địa chỉ thực tế "${q}" trên OpenStreetMap Việt Nam...`);
    setBusyPercent(50);
    try {
      const results = await vnsgApiRequest<VietnamGeocodeCandidate[]>(
        `/comparables/geocode?q=${encodeURIComponent(q)}`,
        { suppressGlobalProgress: true },
      );
      setBusyPercent(100);
      setGeocodeMatches(results);
      if (results.length === 0) {
        setNotice(`Không tìm thấy địa chỉ "${q}" tại Việt Nam. Hãy thử ghi rõ tên đường, quận/huyện, tỉnh/TP.`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof VnsgApiError ? err.message : 'Không thể tra cứu địa chỉ bản đồ lúc này.',
      );
    } finally {
      window.setTimeout(() => {
        setBusyVisible(false);
        setBusyPercent(0);
      }, 250);
    }
  }

  function handleSelectGeocodeResult(item: VietnamGeocodeCandidate) {
    const nextLat = item.latitude.toFixed(6);
    const nextLng = item.longitude.toFixed(6);
    setLat(nextLat);
    setLng(nextLng);
    setSubjectAddressLabel(item.displayName);
    setGeocodeMatches([]);
    void queryPostGis(nextLat, nextLng, radiusMeters, assetClass);
  }

  const handlePickMapCoordinates = useCallback(
    (pickedLat: number, pickedLng: number) => {
      const nextLat = pickedLat.toFixed(6);
      const nextLng = pickedLng.toFixed(6);
      setLat(nextLat);
      setLng(nextLng);
      void vnsgApiRequest<VietnamReverseGeocodeResult>(
        `/comparables/reverse-geocode?lat=${encodeURIComponent(nextLat)}&lng=${encodeURIComponent(nextLng)}`,
        { suppressGlobalProgress: true },
      )
        .then((res) => {
          if (res.fullAddress) setSubjectAddressLabel(res.fullAddress);
        })
        .catch(() => undefined);
      void queryPostGis(nextLat, nextLng, radiusMeters, assetClass);
    },
    [assetClass, queryPostGis, radiusMeters],
  );

  function handleUseMyGps() {
    setErrorMsg(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setErrorMsg('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    setBusyVisible(true);
    setBusyLabel('Đang định vị tọa độ GPS thực tế của thiết bị...');
    setBusyPercent(40);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusyVisible(false);
        setBusyPercent(0);
        handlePickMapCoordinates(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setBusyVisible(false);
        setBusyPercent(0);
        setErrorMsg('Không thể lấy GPS trình duyệt. Vui lòng cấp quyền vị trí hoặc tìm theo địa chỉ.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const filteredRows = useMemo(() => {
    const q = textFilter.trim().toLowerCase();
    return rows.filter((r) => {
      if (verifiedFilter === 'VERIFIED' && !r.evidence_verified) return false;
      if (verifiedFilter === 'PENDING' && r.evidence_verified) return false;
      if (q && !`${r.title} ${r.address_text} ${r.asset_class}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, textFilter, verifiedFilter]);

  const pagination = usePaginatedList(filteredRows, 10);

  const candidates: GisComparableCandidate[] = useMemo(
    () =>
      filteredRows.map((r) => ({
        id: r.id,
        title: r.title,
        addressText: r.address_text,
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        distanceMeters: Math.round(r.distance_meters),
        transactionPriceVnd: Number(r.transaction_price_vnd),
        areaM2: Number(r.area_or_unit),
        evidenceVerified: r.evidence_verified,
        evidenceLabel: r.evidence_verified ? 'Đã kiểm chứng TT 31/2024' : 'Chờ xác minh',
      })),
    [filteredRows],
  );

  return (
    <AppShell
      requireAuth
      title="Kho Dữ liệu Tài sản So sánh & Bản đồ GIS Thực tế (PostGIS)"
      subtitle="Bản đồ thực tế OSM / Vệ tinh Esri / Hành chính CartoDB, tìm địa chỉ Việt Nam và quét bán kính PostGIS theo Thông tư 31/2024/TT-BTC"
      headerAction={
        <IconRefreshButton
          loading={busyVisible}
          title="Quét lại dữ liệu bản đồ GIS & TSSS trong bán kính"
          onClick={() => void queryPostGis(lat, lng, radiusMeters, assetClass)}
        />
      }
    >
      <div className="space-y-5">
        <SystemProgressBar visible={busyVisible} progress={busyPercent} label={busyLabel} />

        {/* Real Vietnam Address Search + GPS Bar */}
        <form
          onSubmit={(e) => void handleAddressGeocode(e)}
          className="vnsg-glass-card space-y-3 rounded-[24px] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                <Navigation className="h-4 w-4 text-[#2f6fed]" />
                Tìm kiếm Địa chỉ Việt Nam thực tế (OpenStreetMap Nominatim)
              </p>
              <p className="text-[11px] text-slate-500">
                Vị trí tâm bản đồ hiện tại:{' '}
                <strong className="text-slate-700">{subjectAddressLabel}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseMyGps}
              className="vnsg-glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-[#1d4ed8] hover:bg-blue-50"
            >
              <LocateFixed className="h-4 w-4" />
              Định vị GPS của tôi
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={addressQuery}
                onChange={(e) => setAddressQuery(e.target.value)}
                placeholder="Nhập địa chỉ thực tế (VD: 123 Nguyễn Thị Minh Khai, Quận 1, TP.HCM hoặc KCN VSIP Bình Dương)..."
                className="vnsg-glass-input w-full rounded-xl py-2.5 pl-9 pr-3 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busyVisible}
              className="vnsg-cobalt-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-extrabold"
            >
              <Search className="h-4 w-4" />
              Tìm trên Bản đồ
            </button>
          </div>

          {geocodeMatches.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-xl border border-blue-200 bg-white shadow-sm">
              {geocodeMatches.map((item, idx) => (
                <button
                  key={`${item.latitude}-${item.longitude}-${idx}`}
                  type="button"
                  onClick={() => handleSelectGeocodeResult(item)}
                  className="flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left text-xs hover:bg-blue-50/70"
                >
                  <div>
                    <p className="font-bold text-slate-900">{item.displayName}</p>
                    <p className="text-[10px] text-slate-500">
                      {[item.street, item.ward, item.district, item.province]
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#1d4ed8]">
                    {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Coordinate & PostGIS Radius Query Bar */}
        <form
          onSubmit={(e) => void handleSearch(e)}
          className="vnsg-glass-card grid grid-cols-1 gap-3 rounded-[24px] p-5 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Vĩ độ (Latitude)</label>
            <input
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Kinh độ (Longitude)</label>
            <input
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Bán kính quét (m)</label>
            <input
              type="number"
              min={100}
              max={50000}
              value={radiusMeters}
              onChange={(e) => setRadiusMeters(e.target.value)}
              className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Nhóm Tài sản</label>
            <SearchableSelect
              value={assetClass}
              onChange={setAssetClass}
              options={assetOptions}
              searchPlaceholder="Tìm nhanh nhóm tài sản..."
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busyVisible}
              className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold"
            >
              <Search className="h-4 w-4" />
              Quét PostGIS TSSS
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {notice && (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/90 px-4 py-3 text-xs font-semibold text-blue-900">
            {notice}
          </div>
        )}

        {/* Real Production GIS Map */}
        <div className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <MapPinned className="h-4 w-4 text-[#2f6fed]" />
              Bản đồ GIS Thực tế ({filteredRows.length} TSSS trong bán kính)
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Đã chọn: {selectedIds.length}
            </span>
          </div>
          <ComparableMap
            subjectLat={Number(lat) || 10.77521}
            subjectLng={Number(lng) || 106.68814}
            subjectLabel={subjectAddressLabel}
            radiusMeters={Number(radiusMeters) || 5000}
            onRadiusChange={(r) => {
              setRadiusMeters(String(r));
              void queryPostGis(lat, lng, String(r), assetClass);
            }}
            onPickCoordinates={handlePickMapCoordinates}
            candidates={candidates}
            selectedIds={selectedIds}
            onToggleSelect={(cand) =>
              setSelectedIds((prev) =>
                prev.includes(cand.id) ? prev.filter((id) => id !== cand.id) : [...prev, cand.id],
              )
            }
          />
        </div>

        {/* Filtered & Paginated Comparables List */}
        <div className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={textFilter}
                onChange={(e) => setTextFilter(e.target.value)}
                placeholder="Lọc nhanh theo tiêu đề, địa chỉ TSSS..."
                className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
              />
            </div>
            <div className="w-48">
              <SearchableSelect
                value={verifiedFilter}
                onChange={setVerifiedFilter}
                options={[
                  { value: 'ALL', label: 'Mọi trạng thái chứng cứ' },
                  { value: 'VERIFIED', label: 'Đã kiểm chứng TT 31' },
                  { value: 'PENDING', label: 'Chờ xác minh' },
                ]}
                searchPlaceholder="Tìm nhanh trạng thái..."
              />
            </div>
          </div>

          {pagination.pageItems.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Tìm địa chỉ Việt Nam, nhấp lên bản đồ hoặc bấm &quot;Quét PostGIS TSSS&quot; để nạp danh sách Tài sản so sánh thực tế.
            </p>
          ) : (
            <div className="space-y-2">
              {pagination.pageItems.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/90 bg-white/80 p-3.5 text-xs"
                >
                  <div className="min-w-[200px] flex-1">
                    <p className="font-bold text-slate-900">{r.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {r.address_text} • Cách {Math.round(r.distance_meters)}m
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono font-extrabold text-[#2f6fed]">
                      {Number(r.unit_price_vnd).toLocaleString('vi-VN')} VNĐ/đv
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Giá GD: {Number(r.transaction_price_vnd).toLocaleString('vi-VN')} • DT/SL:{' '}
                      {Number(r.area_or_unit)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <DataTablePagination
            totalItems={pagination.totalItems}
            page={pagination.page}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      </div>
    </AppShell>
  );
}
