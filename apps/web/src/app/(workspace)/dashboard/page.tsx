'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  VNSG_STAGE_ORDER,
  type VnsgAssetClass,
  type VnsgCaseStage,
  type VnsgSlaState,
} from '@valuos/shared-types';
import { Clock, AlertTriangle, CheckCircle2, ShieldAlert, ArrowRight, Plus } from 'lucide-react';

interface KanbanCaseCard {
  id: string;
  caseCode: string;
  assetClass: VnsgAssetClass;
  assetName: string;
  clientName: string;
  currentStage: VnsgCaseStage;
  slaState: VnsgSlaState;
  slaLabel: string;
  bottleneckTag: string | null;
  appraiserName: string;
}

const STAGE_TITLES: Record<VnsgCaseStage, string> = {
  STAGE_1_INTAKE_CONTRACT: '1. Tiếp nhận & HĐ (30m)',
  STAGE_2_CHECKLIST_OCR: '2. Checklist & OCR',
  STAGE_3_FIELD_SURVEY: '3. Khảo sát PWA',
  STAGE_4_MARKET_COMPDB: '4. GIS & TSSS TT31',
  STAGE_5_CALCULATION_AUTODOC: '5. Tính giá & Auto-Doc',
  STAGE_6_QA_SIGNING: '6. QA 3 Tầng & Ký số',
  STAGE_7_ARCHIVE_FLYWHEEL: '7. Lưu WORM 10 năm',
};

const INITIAL_KANBAN_CASES: KanbanCaseCard[] = [
  {
    id: 'case-re-001',
    caseCode: 'VNSG-2026-0001',
    assetClass: 'REAL_ESTATE',
    assetName: 'Nhà phố mặt tiền Nguyễn Đình Chiểu, Q.3',
    clientName: 'Ngân hàng TMCP Vietcombank CN Sài Gòn',
    currentStage: 'STAGE_2_CHECKLIST_OCR',
    slaState: 'WARNING',
    slaLabel: 'Còn 1h 45m (<20% SLA)',
    bottleneckTag: 'Thiếu 1/3 tài liệu bắt buộc',
    appraiserName: 'Trần Quốc Bảo',
  },
  {
    id: 'case-mc-002',
    caseCode: 'VNSG-2026-0002',
    assetClass: 'MACHINERY',
    assetName: 'Dây chuyền CNC 5 trục Mazak Nhật Bản',
    clientName: 'Công ty CP Cơ khí Chính xác Bình Dương',
    currentStage: 'STAGE_3_FIELD_SURVEY',
    slaState: 'ON_TRACK',
    slaLabel: 'Còn 18h 20m',
    bottleneckTag: null,
    appraiserName: 'Lê Hoàng Nam',
  },
  {
    id: 'case-re-003',
    caseCode: 'VNSG-2026-0003',
    assetClass: 'REAL_ESTATE',
    assetName: 'Căn hộ Landmark 81 - Tháp L2',
    clientName: 'Ngân hàng Techcombank Hội sở',
    currentStage: 'STAGE_4_MARKET_COMPDB',
    slaState: 'BREACHED',
    slaLabel: 'Quá hạn 2h 10m',
    bottleneckTag: 'Mới có 2/3 TSSS đủ chứng cứ TT31',
    appraiserName: 'Nguyễn Thị Mai',
  },
  {
    id: 'case-en-004',
    caseCode: 'VNSG-2026-0004',
    assetClass: 'ENTERPRISE',
    assetName: 'Định giá 35% vốn góp Công ty Logistics Nam Việt',
    clientName: 'Quỹ Đầu tư Hạ tầng Mekong',
    currentStage: 'STAGE_6_QA_SIGNING',
    slaState: 'ON_TRACK',
    slaLabel: 'Chờ Ký số TĐV + Giám đốc',
    bottleneckTag: 'Tier 1 & 2 Passed',
    appraiserName: 'Nguyễn Minh Tuấn',
  },
];

export default function KanbanDashboardPage() {
  const [assetFilter, setAssetFilter] = useState<string>('ALL');
  const [slaFilter, setSlaFilter] = useState<string>('ALL');
  const [uiState, setUiState] = useState<'ready' | 'loading' | 'error'>('ready');

  const visibleCases = INITIAL_KANBAN_CASES.filter((c) => {
    if (assetFilter !== 'ALL' && c.assetClass !== assetFilter) return false;
    if (slaFilter !== 'ALL' && c.slaState !== slaFilter) return false;
    return true;
  });

  const breachedCount = INITIAL_KANBAN_CASES.filter((c) => c.slaState === 'BREACHED').length;
  const warningCount = INITIAL_KANBAN_CASES.filter((c) => c.slaState === 'WARNING').length;

  function slaBadgeClasses(state: VnsgSlaState): string {
    if (state === 'BREACHED') {
      return 'bg-[var(--vnsg-sla-breach-bg)] text-[var(--vnsg-sla-breach-text)] border-[var(--vnsg-sla-breach-border)]';
    }
    if (state === 'WARNING') {
      return 'bg-[var(--vnsg-sla-warn-bg)] text-[var(--vnsg-sla-warn-text)] border-[var(--vnsg-sla-warn-border)]';
    }
    return 'bg-[var(--vnsg-sla-ok-bg)] text-[var(--vnsg-sla-ok-text)] border-[var(--vnsg-sla-ok-border)]';
  }

  return (
    <div className="min-h-screen bg-[var(--vnsg-bg-canvas)]">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--vnsg-border-default)] bg-white px-6 py-3.5">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-lg font-extrabold tracking-tight text-[var(--vnsg-brand-primary)]">
            VALUOS-VN
          </Link>
          <span className="rounded-full bg-[var(--vnsg-shield-badge-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--vnsg-shield-badge-text)]">
            Kanban 7 Giai đoạn &amp; SLA Heatmap
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Lọc nhóm tài sản"
            value={assetFilter}
            onChange={(e) => setAssetFilter(e.target.value)}
            className="rounded-lg border border-[var(--vnsg-border-strong)] bg-white px-3 py-1.5 text-xs font-medium"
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
            className="rounded-lg border border-[var(--vnsg-border-strong)] bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="ALL">Mọi mức SLA</option>
            <option value="ON_TRACK">Xanh — Đúng hạn</option>
            <option value="WARNING">Vàng — Cảnh báo &lt; 20%</option>
            <option value="BREACHED">Đỏ — Quá hạn SLA</option>
          </select>

          <button
            type="button"
            onClick={() => setUiState((s) => (s === 'ready' ? 'loading' : s === 'loading' ? 'error' : 'ready'))}
            className="rounded-lg border border-[var(--vnsg-border-strong)] bg-[var(--vnsg-bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--vnsg-text-secondary)]"
          >
            Chế độ hiển thị: {uiState.toUpperCase()}
          </button>

          <Link
            href="/cases/case-re-001"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vnsg-brand-primary)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--vnsg-brand-primary-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Mở Workspace Hồ sơ
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] p-6">
        {/* SLA Heatmap Summary Strip */}
        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--vnsg-border-default)] bg-white p-4 shadow-[var(--vnsg-shadow-card)]">
            <p className="text-xs font-medium text-[var(--vnsg-text-muted)]">Tổng hồ sơ đang xử lý</p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--vnsg-text-primary)]">
              {INITIAL_KANBAN_CASES.length}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--vnsg-sla-ok-border)] bg-[var(--vnsg-sla-ok-bg)] p-4">
            <p className="text-xs font-semibold text-[var(--vnsg-sla-ok-text)]">Đạt SLA Stage 1 (≤ 30m)</p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--vnsg-sla-ok-text)]">97.4%</p>
          </div>
          <div className="rounded-xl border border-[var(--vnsg-sla-warn-border)] bg-[var(--vnsg-sla-warn-bg)] p-4">
            <p className="text-xs font-semibold text-[var(--vnsg-sla-warn-text)]">Cảnh báo sắp quá hạn (&lt;20%)</p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--vnsg-sla-warn-text)]">{warningCount}</p>
          </div>
          <div className="rounded-xl border border-[var(--vnsg-sla-breach-border)] bg-[var(--vnsg-sla-breach-bg)] p-4">
            <p className="text-xs font-semibold text-[var(--vnsg-sla-breach-text)]">Điểm nghẽn quá hạn SLA</p>
            <p className="mt-1 text-2xl font-extrabold text-[var(--vnsg-sla-breach-text)]">{breachedCount}</p>
          </div>
        </section>

        {uiState === 'error' && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-[var(--vnsg-sla-breach-border)] bg-[var(--vnsg-sla-breach-bg)] p-4 text-sm text-[var(--vnsg-sla-breach-text)]">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-5 w-5" />
              <span>CONFLICT_OF_INTEREST_BLOCKED: Không thể tải dữ liệu hồ sơ mới do phát hiện xung đột lợi ích Luật Giá 16/2023.</span>
            </div>
            <button
              type="button"
              onClick={() => setUiState('ready')}
              className="rounded bg-white px-3 py-1 text-xs font-bold text-[var(--vnsg-sla-breach-text)]"
            >
              Thử lại
            </button>
          </div>
        )}

        {uiState === 'loading' ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4 lg:grid-cols-7">
            {VNSG_STAGE_ORDER.map((stage) => (
              <div key={stage} className="h-80 animate-pulse rounded-xl bg-slate-200/80 p-3" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 overflow-x-auto pb-4 md:grid-cols-3 lg:grid-cols-7">
            {VNSG_STAGE_ORDER.map((stage) => {
              const stageCards = visibleCases.filter((c) => c.currentStage === stage);
              const hasBreach = stageCards.some((c) => c.slaState === 'BREACHED');
              return (
                <section
                  key={stage}
                  className={`flex min-h-[380px] flex-col rounded-xl border bg-white p-3 shadow-[var(--vnsg-shadow-card)] ${
                    hasBreach
                      ? 'border-t-4 border-t-[#B91C1C] border-[var(--vnsg-border-default)]'
                      : 'border-t-4 border-t-[var(--vnsg-brand-primary)] border-[var(--vnsg-border-default)]'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--vnsg-border-default)] pb-2">
                    <h2 className="text-xs font-bold text-[var(--vnsg-text-primary)]">
                      {STAGE_TITLES[stage]}
                    </h2>
                    <span className="rounded-full bg-[var(--vnsg-bg-subtle)] px-2 py-0.5 text-[11px] font-bold text-[var(--vnsg-text-secondary)]">
                      {stageCards.length}
                    </span>
                  </div>

                  {stageCards.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[var(--vnsg-border-default)] p-4 text-center text-[11px] text-[var(--vnsg-text-muted)]">
                      Chưa có hồ sơ ở giai đoạn này
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {stageCards.map((card) => (
                        <article
                          key={card.id}
                          className="rounded-lg border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] p-3 hover:border-[var(--vnsg-brand-primary)]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[11px] font-bold text-[var(--vnsg-brand-primary)]">
                              {card.caseCode}
                            </span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[var(--vnsg-text-secondary)] border border-[var(--vnsg-border-default)]">
                              {card.assetClass}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs font-semibold text-[var(--vnsg-text-primary)] line-clamp-2">
                            {card.assetName}
                          </p>
                          <p className="mt-1 text-[11px] text-[var(--vnsg-text-muted)]">
                            {card.clientName}
                          </p>

                          <div
                            className={`mt-2 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${slaBadgeClasses(card.slaState)}`}
                          >
                            {card.slaState === 'BREACHED' ? (
                              <AlertTriangle className="h-3 w-3" />
                            ) : card.slaState === 'WARNING' ? (
                              <Clock className="h-3 w-3" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3" />
                            )}
                            <span>{card.slaLabel}</span>
                          </div>

                          {card.bottleneckTag && (
                            <p className="mt-1.5 rounded bg-[var(--vnsg-legal-lock-bg)] px-2 py-1 text-[10px] font-semibold text-[var(--vnsg-legal-lock-text)]">
                              Điểm nghẽn: {card.bottleneckTag}
                            </p>
                          )}

                          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--vnsg-border-default)] pt-2">
                            <span className="text-[10px] text-[var(--vnsg-text-muted)]">
                              {card.appraiserName}
                            </span>
                            <div className="flex items-center gap-2">
                              {card.currentStage === 'STAGE_3_FIELD_SURVEY' && (
                                <Link
                                  href={`/survey/${card.id}`}
                                  className="text-[11px] font-bold text-[#0284C7] hover:underline"
                                >
                                  PWA
                                </Link>
                              )}
                              <Link
                                href={`/cases/${card.id}`}
                                className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[var(--vnsg-brand-primary)] hover:underline"
                              >
                                Mở <ArrowRight className="h-3 w-3" />
                              </Link>
                            </div>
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
      </main>
    </div>
  );
}
