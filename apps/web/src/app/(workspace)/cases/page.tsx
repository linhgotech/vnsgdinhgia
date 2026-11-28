'use client';

import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  VNSG_STAGE_ORDER,
  type VnsgAssetClass,
  type VnsgCaseStage,
  type VnsgSlaState,
} from '@valuos/shared-types';
import {
  Plus,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  X,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface KanbanCaseRow {
  id: string;
  caseCode: string;
  assetClass: VnsgAssetClass;
  assetName: string;
  clientName: string;
  currentStage: VnsgCaseStage;
  slaDeadlineAt: string;
  slaState: VnsgSlaState;
  assignedAppraiser?: { id: string; fullName: string } | null;
  mandatoryChecklistProgress: string;
  verifiedComparablesCount: number;
  finalConcludedValueVnd: string | null;
}

const STAGE_TITLES: Record<VnsgCaseStage, string> = {
  STAGE_1_INTAKE_CONTRACT: '1. Tiếp nhận & XĐLI',
  STAGE_2_CHECKLIST_OCR: '2. Checklist & OCR',
  STAGE_3_FIELD_SURVEY: '3. Khảo sát PWA',
  STAGE_4_MARKET_COMPDB: '4. GIS & TSSS TT31',
  STAGE_5_CALCULATION_AUTODOC: '5. Tính giá Decimal',
  STAGE_6_QA_SIGNING: '6. QA 3 Tầng & Ký số',
  STAGE_7_ARCHIVE_FLYWHEEL: '7. WORM 10 Năm',
};

function KanbanCasesInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, canCreateCase } = useRbac();

  const [cases, setCases] = useState<KanbanCaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [assetFilter, setAssetFilter] = useState('ALL');
  const [slaFilter, setSlaFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Stage 1 Intake + Conflict Check Form State
  const [assetClass, setAssetClass] = useState<VnsgAssetClass>('REAL_ESTATE');
  const [assetName, setAssetName] = useState('');
  const [valuationPurpose, setValuationPurpose] = useState('Thế chấp vay vốn Ngân hàng');
  const [valuationDate, setValuationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [addressText, setAddressText] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientTaxOrId, setClientTaxOrId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerIdType, setOwnerIdType] = useState<'CCCD' | 'MST' | 'PASSPORT'>('CCCD');
  const [ownerIdValue, setOwnerIdValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function loadCases() {
    setLoading(true);
    try {
      const rows = await vnsgApiRequest<KanbanCaseRow[]>('/cases');
      setCases(rows);
    } catch {
      setCases([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    void loadCases();
  }, [user]);

  useEffect(() => {
    if (searchParams?.get('new') === '1' && canCreateCase) {
      setShowCreateModal(true);
    }
  }, [searchParams, canCreateCase]);

  const visibleCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (assetFilter !== 'ALL' && c.assetClass !== assetFilter) return false;
      if (slaFilter !== 'ALL' && c.slaState !== slaFilter) return false;
      if (q && !`${c.caseCode} ${c.assetName} ${c.clientName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [cases, assetFilter, slaFilter, searchQuery]);

  async function handleCreateCase(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const created = await vnsgApiRequest<{ id: string }>('/cases', {
        method: 'POST',
        body: {
          assetClass,
          assetName: assetName.trim(),
          valuationPurpose: valuationPurpose.trim(),
          valuationDate: new Date(`${valuationDate}T00:00:00.000Z`).toISOString(),
          addressText: addressText.trim() || undefined,
          clientName: clientName.trim(),
          clientTaxOrId: clientTaxOrId.trim(),
          relatedParties: [
            {
              fullName: clientName.trim(),
              identifierType: clientTaxOrId.trim().length <= 10 ? 'MST' : 'CCCD',
              identifierValue: clientTaxOrId.trim(),
              relationRole: 'CLIENT',
            },
            ...(ownerName.trim() && ownerIdValue.trim()
              ? [
                  {
                    fullName: ownerName.trim(),
                    identifierType: ownerIdType,
                    identifierValue: ownerIdValue.trim(),
                    relationRole: 'OWNER' as const,
                  },
                ]
              : []),
          ],
        },
      });
      setShowCreateModal(false);
      router.push(`/cases/${created.id}`);
    } catch (err) {
      setFormError(
        err instanceof VnsgApiError
          ? `${err.code}: ${err.message}`
          : 'Không thể khởi tạo hồ sơ thẩm định giá. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      requireAuth
      onGlobalSearch={setSearchQuery}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCases()}
            className="vnsg-glass-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold text-slate-700 hover:text-[#2f6fed]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </button>
          {canCreateCase && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setShowCreateModal(true);
              }}
              className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo hồ sơ Stage 1
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Filter Bar */}
        <div className="vnsg-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <div>
            <h1 className="text-base font-black text-slate-900">
              Bảng Kanban 7 Giai đoạn Thẩm định giá Toàn Trình
            </h1>
            <p className="text-xs text-slate-500">
              Theo dõi SLA Heatmap và cưỡng chế Hard Gates Luật Giá 16/2023 cho từng hồ sơ
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Lọc nhóm tài sản"
              value={assetFilter}
              onChange={(e) => setAssetFilter(e.target.value)}
              className="vnsg-glass-input rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              <option value="ALL">Tất cả 5 nhóm tài sản</option>
              <option value="REAL_ESTATE">Bất động sản (TT 42)</option>
              <option value="MACHINERY">Máy móc thiết bị (TT 32)</option>
              <option value="VEHICLE">Phương tiện vận tải (TT 32)</option>
              <option value="ENTERPRISE">Doanh nghiệp (TT 36)</option>
              <option value="INTANGIBLE">Tài sản vô hình (TT 37)</option>
            </select>
            <select
              aria-label="Lọc trạng thái SLA"
              value={slaFilter}
              onChange={(e) => setSlaFilter(e.target.value)}
              className="vnsg-glass-input rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              <option value="ALL">Mọi mức SLA</option>
              <option value="ON_TRACK">Đúng hạn</option>
              <option value="WARNING">Cảnh báo &lt; 20%</option>
              <option value="BREACHED">Quá hạn SLA</option>
            </select>
          </div>
        </div>

        {/* 7-Stage Kanban Columns */}
        {loading ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3 lg:grid-cols-7">
            {VNSG_STAGE_ORDER.map((s) => (
              <div key={s} className="h-96 animate-pulse rounded-2xl bg-white/60" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3 lg:grid-cols-7">
            {VNSG_STAGE_ORDER.map((stage) => {
              const stageCards = visibleCases.filter((c) => c.currentStage === stage);
              const hasBreach = stageCards.some((c) => c.slaState === 'BREACHED');
              return (
                <section
                  key={stage}
                  className={`vnsg-glass-card flex min-h-[420px] flex-col rounded-2xl border-t-4 p-3 ${
                    hasBreach ? 'border-t-rose-600' : 'border-t-[#2f6fed]'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between border-b border-white/80 pb-2">
                    <h2 className="text-[11px] font-extrabold text-slate-900">
                      {STAGE_TITLES[stage]}
                    </h2>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#2f6fed]">
                      {stageCards.length}
                    </span>
                  </div>

                  {stageCards.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300/70 p-3 text-center text-[11px] text-slate-400">
                      Trống
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {stageCards.map((card) => (
                        <article
                          key={card.id}
                          className="rounded-xl border border-white/90 bg-white/85 p-3 shadow-sm transition hover:border-[#2f6fed]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[11px] font-extrabold text-[#2f6fed]">
                              {card.caseCode}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">
                              {card.assetClass}
                            </span>
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-xs font-bold text-slate-900">
                            {card.assetName}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-slate-500">
                            {card.clientName}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${
                                card.slaState === 'BREACHED'
                                  ? 'bg-rose-100 text-rose-700'
                                  : card.slaState === 'WARNING'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {card.slaState === 'BREACHED' ? (
                                <AlertTriangle className="h-2.5 w-2.5" />
                              ) : card.slaState === 'WARNING' ? (
                                <Clock className="h-2.5 w-2.5" />
                              ) : (
                                <CheckCircle2 className="h-2.5 w-2.5" />
                              )}
                              {card.slaState}
                            </span>
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono font-bold text-[#2f6fed]">
                              CL {card.mandatoryChecklistProgress}
                            </span>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
                            <span className="text-[10px] font-semibold text-slate-500">
                              TSSS: {card.verifiedComparablesCount}/3
                            </span>
                            <Link
                              href={`/cases/${card.id}`}
                              className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#2f6fed] hover:underline"
                            >
                              Xử lý <ArrowRight className="h-3 w-3" />
                            </Link>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Stage 1 Create Valuation Case + Conflict-of-Interest Hard Gate Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm">
          <div className="vnsg-glass-shell max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[28px] p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b border-white/80 pb-4">
              <div>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[#2f6fed]">
                  STAGE 1 • HARD GATE XUNG ĐỘT LỢI ÍCH (LUẬT GIÁ 16/2023)
                </span>
                <h2 className="mt-1 text-lg font-black text-slate-900">
                  Khởi tạo Hồ sơ Thẩm định giá Mới
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl bg-white/80 p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleCreateCase(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Nhóm Tài sản (tự sinh Checklist chuẩn 2024) *
                  </label>
                  <select
                    value={assetClass}
                    onChange={(e) => setAssetClass(e.target.value as VnsgAssetClass)}
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2.5 text-xs font-bold"
                  >
                    <option value="REAL_ESTATE">Bất động sản (Thông tư 42/2024)</option>
                    <option value="MACHINERY">Máy móc thiết bị (Thông tư 32/2024)</option>
                    <option value="VEHICLE">Phương tiện vận tải (Thông tư 32/2024)</option>
                    <option value="ENTERPRISE">Doanh nghiệp (Thông tư 36/2024)</option>
                    <option value="INTANGIBLE">Tài sản vô hình (Thông tư 37/2024)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Thời điểm Thẩm định giá *
                  </label>
                  <input
                    type="date"
                    required
                    value={valuationDate}
                    onChange={(e) => setValuationDate(e.target.value)}
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Tên Tài sản cần thẩm định *
                </label>
                <input
                  required
                  minLength={3}
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder="VD: Nhà phố mặt tiền 82m² đường Nguyễn Đình Chiểu, Q.3, TP.HCM"
                  className="vnsg-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Mục đích thẩm định giá *
                  </label>
                  <input
                    required
                    value={valuationPurpose}
                    onChange={(e) => setValuationPurpose(e.target.value)}
                    placeholder="Thế chấp vay vốn / Mua bán / Cổ phần hóa"
                    className="vnsg-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Địa chỉ tài sản
                  </label>
                  <input
                    value={addressText}
                    onChange={(e) => setAddressText(e.target.value)}
                    placeholder="Số nhà, đường, quận/huyện, tỉnh/TP"
                    className="vnsg-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-white/90 bg-white/60 p-4">
                <p className="text-xs font-extrabold text-[#1d4ed8]">
                  Thông tin Khách hàng &amp; Chủ sở hữu (Tự động băm SHA-256 kiểm tra Xung đột lợi
                  ích)
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      Tên Khách hàng / Ngân hàng *
                    </label>
                    <input
                      required
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="VD: Ngân hàng TMCP Vietcombank CN Sài Gòn"
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      MST / CCCD Khách hàng *
                    </label>
                    <input
                      required
                      minLength={6}
                      value={clientTaxOrId}
                      onChange={(e) => setClientTaxOrId(e.target.value)}
                      placeholder="VD: 0100112437"
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      Chủ sở hữu tài sản (nếu khác khách hàng)
                    </label>
                    <input
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Họ tên / Tên doanh nghiệp chủ tài sản"
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="flex gap-2">
                    <div className="w-24">
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">Loại</label>
                      <select
                        value={ownerIdType}
                        onChange={(e) => setOwnerIdType(e.target.value as 'CCCD' | 'MST' | 'PASSPORT')}
                        className="vnsg-glass-input w-full rounded-xl px-2 py-2 text-xs"
                      >
                        <option value="CCCD">CCCD</option>
                        <option value="MST">MST</option>
                        <option value="PASSPORT">HC</option>
                      </select>
                    </div>
                    <div className="flex-1">
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        Số định danh Chủ tài sản
                      </label>
                      <input
                        value={ownerIdValue}
                        onChange={(e) => setOwnerIdValue(e.target.value)}
                        placeholder="079088001234"
                        className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="vnsg-cobalt-btn rounded-full px-6 py-2.5 text-xs font-bold disabled:opacity-60"
                >
                  {submitting
                    ? 'Đang quét XĐLI & Tạo hồ sơ...'
                    : 'Kiểm tra XĐLI & Khởi tạo Hồ sơ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function KanbanCasesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Đang tải Kanban...</div>}>
      <KanbanCasesInner />
    </Suspense>
  );
}
