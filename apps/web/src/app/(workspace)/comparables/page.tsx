'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Search, MapPinned, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import {
  ComparableMap,
  type GisComparableCandidate,
} from '@/components/gis/comparable-map';
import { SearchableSelect } from '@/components/ui/searchable-select';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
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

const ASSET_CLASS_OPTIONS = [
  { value: 'ALL', label: 'Tất cả 5 nhóm tài sản' },
  { value: 'REAL_ESTATE', label: 'Bất động sản (TT 42)' },
  { value: 'MACHINERY', label: 'Máy móc thiết bị (TT 32)' },
  { value: 'VEHICLE', label: 'Phương tiện vận tải (TT 32)' },
  { value: 'ENTERPRISE', label: 'Doanh nghiệp (TT 36)' },
  { value: 'INTANGIBLE', label: 'Tài sản vô hình (TT 37)' },
];

export default function ComparablesGisPage() {
  const [lat, setLat] = useState('10.7752');
  const [lng, setLng] = useState('106.6881');
  const [radiusMeters, setRadiusMeters] = useState('5000');
  const [assetClass, setAssetClass] = useState('ALL');
  const [textFilter, setTextFilter] = useState('');
  const [verifiedFilter, setVerifiedFilter] = useState('ALL');
  const [rows, setRows] = useState<NearbyRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSearch(e?: FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setNotice(null);
    try {
      const qs = new URLSearchParams({
        lat,
        lng,
        radiusMeters,
        ...(assetClass !== 'ALL' ? { assetClass } : {}),
      });
      const res = await vnsgApiRequest<NearbyRow[]>(`/comparables/nearby?${qs.toString()}`);
      setRows(res);
      if (res.length === 0) {
        setNotice(
          'Chưa tìm thấy Tài sản so sánh trong bán kính này. Bạn có thể thêm TSSS có bằng chứng trực tiếp trong tab TSSS & GIS của từng hồ sơ.',
        );
      }
    } catch (err) {
      setNotice(
        err instanceof VnsgApiError ? err.message : 'Không thể truy vấn PostGIS. Vui lòng thử lại.',
      );
    } finally {
      setLoading(false);
    }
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

  const candidates: GisComparableCandidate[] = filteredRows.map((r) => ({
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
  }));

  return (
    <AppShell
      requireAuth
      title="Kho Dữ liệu Tài sản So sánh & Bản đồ GIS (PostGIS)"
      subtitle="Truy vấn bán kính tọa độ thực tế theo Thông tư 31/2024/TT-BTC cho 5 nhóm tài sản"
    >
      <div className="space-y-5">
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
            <label className="mb-1 block text-xs font-bold text-slate-700">Bán kính tìm kiếm (m)</label>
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
              options={ASSET_CLASS_OPTIONS}
              searchPlaceholder="Tìm nhanh nhóm tài sản..."
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold"
            >
              <Search className="h-4 w-4" />
              {loading ? 'Đang quét PostGIS...' : 'Tìm TSSS lân cận'}
            </button>
          </div>
        </form>

        {notice && (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/90 px-4 py-3 text-xs font-semibold text-blue-900">
            {notice}
          </div>
        )}

        <div className="vnsg-glass-card rounded-[24px] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <MapPinned className="h-4 w-4 text-[#2f6fed]" />
              Bản đồ GIS TSSS ({filteredRows.length} kết quả)
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Đã chọn: {selectedIds.length}
            </span>
          </div>
          <ComparableMap
            subjectLat={Number(lat) || 10.7752}
            subjectLng={Number(lng) || 106.6881}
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
              Nhấn &quot;Tìm TSSS lân cận&quot; để nạp danh sách Tài sản so sánh trong bán kính PostGIS.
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
                      Giá GD: {Number(r.transaction_price_vnd).toLocaleString('vi-VN')} • DT/SL: {Number(r.area_or_unit)}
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
