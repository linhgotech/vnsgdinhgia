'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  getChecklistTemplateForAsset,
  VNSG_LEGAL_THRESHOLDS,
} from '@valuos/valuation-rules';
import type { VnsgChecklistStatus } from '@valuos/shared-types';
import {
  ArrowLeft,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  MapPin,
} from 'lucide-react';
import { useRbac } from '@/hooks/use-rbac';
import {
  DynamicWatermarkViewer,
  type WatermarkDocumentItem,
} from '@/components/workspace/dynamic-watermark-viewer';
import {
  ComparableMap,
  type GisComparableCandidate,
} from '@/components/gis/comparable-map';

interface WorkspaceChecklistItem {
  id: string;
  itemCode: string;
  itemName: string;
  isMandatory: boolean;
  allowDirectorWaiver: boolean;
  status: VnsgChecklistStatus;
  ocrConfidence: number;
  extractedFields: Record<string, string>;
  waiverReason?: string;
}

interface CalcRow {
  id: string;
  title: string;
  rawUnitMillion: number;
  locAdjPct: number;
  timeAdjPct: number;
  legalAdjPct: number;
}

const GIS_CANDIDATES: GisComparableCandidate[] = [
  {
    id: 'comp-1',
    title: 'TSSS-01 • Nhà phố Nguyễn Đình Chiểu P.5 Q.3',
    addressText: '182 Nguyễn Đình Chiểu, Q.3, TP.HCM',
    latitude: 10.7745,
    longitude: 106.6889,
    distanceMeters: 420,
    transactionPriceVnd: 24_500_000_000,
    areaM2: 80,
    evidenceVerified: true,
    evidenceLabel: 'Đã kiểm chứng URL + Phiếu khảo sát',
  },
  {
    id: 'comp-2',
    title: 'TSSS-02 • Nhà phố Võ Văn Tần P.5 Q.3',
    addressText: '215 Võ Văn Tần, Q.3, TP.HCM',
    latitude: 10.7759,
    longitude: 106.6871,
    distanceMeters: 680,
    transactionPriceVnd: 26_200_000_000,
    areaM2: 85,
    evidenceVerified: true,
    evidenceLabel: 'Đã kiểm chứng Ảnh chụp + Công chứng',
  },
  {
    id: 'comp-3',
    title: 'TSSS-03 • Nhà phố Cách Mạng Tháng 8 Q.3',
    addressText: '309 CMT8, Q.3, TP.HCM',
    latitude: 10.7782,
    longitude: 106.6848,
    distanceMeters: 1120,
    transactionPriceVnd: 22_800_000_000,
    areaM2: 78,
    evidenceVerified: true,
    evidenceLabel: 'Đã kiểm chứng Phiếu khảo sát trực tiếp',
  },
];

export default function SplitScreenCaseWorkspacePage() {
  const params = useParams<{ id: string }>();
  const { user, canWaiveChecklist, canVerifyChecklist } = useRbac();
  const reTemplate = getChecklistTemplateForAsset('REAL_ESTATE');

  const [activeTab, setActiveTab] = useState<'checklist' | 'gis' | 'calc' | 'qa'>('checklist');
  const [selectedDocId, setSelectedDocId] = useState<string>('RE_MAND_01');
  const [transitionBanner, setTransitionBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [items, setItems] = useState<WorkspaceChecklistItem[]>(() =>
    reTemplate.items.map((tpl, idx) => ({
      id: tpl.code,
      itemCode: tpl.code,
      itemName: tpl.name,
      isMandatory: tpl.is_mandatory,
      allowDirectorWaiver: tpl.allow_director_waiver,
      status: idx === 0 ? 'VERIFIED' : idx === 1 ? 'SUBMITTED' : 'PENDING',
      ocrConfidence: idx === 0 ? 0.97 : 0.84,
      extractedFields: (idx === 0
        ? {
            'Số phát hành': 'DA 654321',
            'Số thửa / Tờ BĐ': 'Thửa 128 / Tờ 45',
            'Diện tích đất': '82.0 m²',
            'Mục đích sử dụng': 'Đất ở tại đô thị — Lâu dài',
          }
        : { 'Số CCCD': '079088001234', 'Chủ sở hữu': 'Nguyễn Văn An' }) as Record<string, string>,
    })),
  );

  const [selectedCompIds, setSelectedCompIds] = useState<string[]>(['comp-1', 'comp-2', 'comp-3']);
  const [calcRows, setCalcRows] = useState<CalcRow[]>([
    { id: 'comp-1', title: 'TSSS-01 (Nguyễn Đình Chiểu)', rawUnitMillion: 306.25, locAdjPct: 3, timeAdjPct: -2, legalAdjPct: 0 },
    { id: 'comp-2', title: 'TSSS-02 (Võ Văn Tần)', rawUnitMillion: 308.24, locAdjPct: -4, timeAdjPct: 2, legalAdjPct: 0 },
    { id: 'comp-3', title: 'TSSS-03 (CMT8)', rawUnitMillion: 292.31, locAdjPct: 6, timeAdjPct: -1, legalAdjPct: 2 },
  ]);
  const [overrideJustification, setOverrideJustification] = useState('');

  const blockingMandatoryItems = useMemo(
    () =>
      items.filter(
        (i) => i.isMandatory && i.status !== 'VERIFIED' && i.status !== 'WAIVED_BY_DIRECTOR',
      ),
    [items],
  );

  const calcEvaluation = useMemo(() => {
    const maxGrossLimit = Number(VNSG_LEGAL_THRESHOLDS.comparison_thresholds_tt32_tt42.max_gross_adjustment_ratio) * 100;
    const maxNetLimit = Number(VNSG_LEGAL_THRESHOLDS.comparison_thresholds_tt32_tt42.max_net_adjustment_ratio) * 100;

    const evaluated = calcRows.map((row) => {
      const grossPct = Math.abs(row.locAdjPct) + Math.abs(row.timeAdjPct) + Math.abs(row.legalAdjPct);
      const netPct = row.locAdjPct + row.timeAdjPct + row.legalAdjPct;
      const indicatedUnit = Number((row.rawUnitMillion * (1 + netPct / 100)).toFixed(2));
      const grossAlert = grossPct > maxGrossLimit;
      const netAlert = Math.abs(netPct) > maxNetLimit;
      return { ...row, grossPct, netPct, indicatedUnit, grossAlert, netAlert };
    });

    const avgIndicated =
      evaluated.reduce((sum, r) => sum + r.indicatedUnit, 0) / Math.max(1, evaluated.length);
    const totalBillion = Number(((avgIndicated * 82) / 1000).toFixed(3));
    const hasAlerts = evaluated.some((r) => r.grossAlert || r.netAlert);

    return { evaluated, avgIndicated: Number(avgIndicated.toFixed(2)), totalBillion, hasAlerts };
  }, [calcRows]);

  const activeChecklistItem = items.find((i) => i.id === selectedDocId) ?? null;
  const watermarkDocument: WatermarkDocumentItem | null = activeChecklistItem
    ? {
        id: activeChecklistItem.id,
        itemCode: activeChecklistItem.itemCode,
        title: activeChecklistItem.itemName,
        mimeType: 'application/pdf • AES-256-GCM',
        previewSummary: `Chứng từ hồ sơ ${params?.id ?? 'VNSG-2026-0001'} được bảo vệ bởi VNSG-Shield Core. Trạng thái hiện tại: ${activeChecklistItem.status}. Độ tin cậy OCR: ${Math.round(activeChecklistItem.ocrConfidence * 100)}%.`,
        extractedFields: activeChecklistItem.extractedFields,
      }
    : null;

  function updateItemStatus(id: string, nextStatus: VnsgChecklistStatus) {
    setTransitionBanner(null);
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (nextStatus === 'WAIVED_BY_DIRECTOR' && !item.allowDirectorWaiver) {
          setTransitionBanner({
            type: 'error',
            text: `NON_WAIVABLE_STATUTORY_DOCUMENT: Tài liệu pháp lý cốt lõi "${item.itemName}" không được phép miễn trừ.`,
          });
          return item;
        }
        return {
          ...item,
          status: nextStatus,
          ...(nextStatus === 'WAIVED_BY_DIRECTOR'
            ? { waiverReason: 'Giám đốc miễn trừ kèm MFA TOTP & ghi chuỗi Audit SHA-256' }
            : {}),
        };
      }),
    );
  }

  function handleAdvanceStage() {
    if (blockingMandatoryItems.length > 0) {
      setTransitionBanner({
        type: 'error',
        text: `CHECKLIST_HARD_GATE_BLOCKED: Còn ${blockingMandatoryItems.length} tài liệu bắt buộc chưa đạt VERIFIED (${blockingMandatoryItems.map((b) => b.itemCode).join(', ')}).`,
      });
      return;
    }
    setTransitionBanner({
      type: 'success',
      text: 'Đạt 100% Hard Gate Stage 2! Hồ sơ đã mở khóa chuyển sang Stage 3 (Khảo sát hiện trường PWA) và ghi nhận vào vnsg_audit_hash_chain.',
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--vnsg-bg-canvas)]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--vnsg-border-default)] bg-white px-5 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--vnsg-border-strong)] px-2.5 py-1.5 text-xs font-semibold text-[var(--vnsg-text-secondary)] hover:bg-[var(--vnsg-bg-subtle)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kanban
          </Link>
          <div>
            <p className="font-mono text-xs font-bold text-[var(--vnsg-brand-primary)]">
              VNSG-2026-0001 • REAL_ESTATE (TT 42/2024)
            </p>
            <h1 className="text-sm font-bold text-[var(--vnsg-text-primary)]">
              Split-Screen Valuation Workspace — Nhà phố 82 m² Quận 3
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href={`/survey/${params?.id ?? 'case-re-001'}`}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--vnsg-border-strong)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--vnsg-text-primary)] hover:bg-[var(--vnsg-bg-subtle)]"
          >
            <MapPin className="h-3.5 w-3.5 text-[var(--vnsg-brand-accent)]" />
            Mở Khảo sát PWA
          </Link>
          <button
            type="button"
            onClick={handleAdvanceStage}
            disabled={blockingMandatoryItems.length > 0}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white transition-colors ${
              blockingMandatoryItems.length > 0
                ? 'cursor-not-allowed bg-slate-400'
                : 'bg-[var(--vnsg-brand-primary)] hover:bg-[var(--vnsg-brand-primary-hover)]'
            }`}
          >
            {blockingMandatoryItems.length > 0 ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <Unlock className="h-3.5 w-3.5" />
            )}
            <span>
              {blockingMandatoryItems.length > 0
                ? `Khóa chuyển bước (thiếu ${blockingMandatoryItems.length} mục bắt buộc)`
                : 'Chuyển sang Stage 3: Khảo sát hiện trường'}
            </span>
          </button>
        </div>
      </header>

      {transitionBanner && (
        <div
          className={`mx-5 mt-3 rounded-lg border px-4 py-2.5 text-xs font-semibold ${
            transitionBanner.type === 'error'
              ? 'border-[var(--vnsg-sla-breach-border)] bg-[var(--vnsg-sla-breach-bg)] text-[var(--vnsg-sla-breach-text)]'
              : 'border-[var(--vnsg-sla-ok-border)] bg-[var(--vnsg-sla-ok-bg)] text-[var(--vnsg-sla-ok-text)]'
          }`}
        >
          {transitionBanner.text}
        </div>
      )}

      <main className="grid flex-1 grid-cols-1 gap-4 p-5 xl:grid-cols-12">
        {/* Nửa trái (5 cols): Trình xem tài liệu có Dynamic Watermark */}
        <div className="xl:col-span-5">
          <DynamicWatermarkViewer
            document={watermarkDocument}
            viewerUserId={user?.id ?? 'guest'}
            viewerIp={user?.clientIp ?? '127.0.0.1'}
          />
        </div>

        {/* Nửa phải (7 cols): Dynamic Checklist + GIS Map + No-Excel Calc + AI Copilot */}
        <section className="flex flex-col rounded-xl border border-[var(--vnsg-border-default)] bg-white shadow-[var(--vnsg-shadow-card)] xl:col-span-7">
          <div className="flex flex-wrap border-b border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-subtle)] px-2 pt-2 text-xs font-bold">
            {[
              { id: 'checklist', label: `Checklist Động (${items.length - blockingMandatoryItems.length}/${items.length})` },
              { id: 'gis', label: `Bản đồ TSSS (${selectedCompIds.length}/3 TT31)` },
              { id: 'calc', label: 'Bảng tính No-Excel (Decimal)' },
              { id: 'qa', label: 'AI Copilot & 3-Tier QA' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`rounded-t-lg px-4 py-2.5 ${
                  activeTab === tab.id
                    ? 'border border-b-0 border-[var(--vnsg-border-default)] bg-white text-[var(--vnsg-brand-primary)]'
                    : 'text-[var(--vnsg-text-muted)] hover:text-[var(--vnsg-text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 p-4">
            {activeTab === 'checklist' && (
              <div className="space-y-2.5">
                {blockingMandatoryItems.length > 0 && (
                  <div className="rounded-lg border border-[var(--vnsg-legal-lock-text)]/30 bg-[var(--vnsg-legal-lock-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--vnsg-legal-lock-text)]">
                    Hard Gate Stage 2 đang khóa: Còn {blockingMandatoryItems.length} tài liệu bắt buộc chưa đạt VERIFIED ({blockingMandatoryItems.map((b) => b.itemCode).join(', ')}).
                  </div>
                )}

                {items.map((item) => {
                  const needsOcrReview = item.ocrConfidence < VNSG_LEGAL_THRESHOLDS.statutory_guardrails.ocr_manual_review_confidence_threshold;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedDocId(item.id)}
                      className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                        selectedDocId === item.id
                          ? 'border-[var(--vnsg-brand-primary)] bg-[var(--vnsg-shield-badge-bg)]/50'
                          : 'border-[var(--vnsg-border-default)] bg-white hover:bg-[var(--vnsg-bg-canvas)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-[var(--vnsg-brand-primary)]">
                              {item.itemCode}
                            </span>
                            {item.isMandatory ? (
                              <span className="rounded bg-[var(--vnsg-legal-lock-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--vnsg-legal-lock-text)]">
                                BẮT BUỘC
                              </span>
                            ) : (
                              <span className="rounded bg-[var(--vnsg-bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--vnsg-text-muted)]">
                                ĐIỀU KIỆN
                              </span>
                            )}
                            {needsOcrReview && (
                              <span className="rounded bg-[var(--vnsg-ocr-review-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--vnsg-ocr-review-text)]">
                                OCR {Math.round(item.ocrConfidence * 100)}% — Cần đối chiếu
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs font-semibold text-[var(--vnsg-text-primary)]">
                            {item.itemName}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-[var(--vnsg-border-strong)] bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold">
                            {item.status}
                          </span>
                          {canVerifyChecklist && item.status !== 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateItemStatus(item.id, 'VERIFIED');
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[var(--vnsg-sla-ok-text)] px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Duyệt
                            </button>
                          )}
                          {canVerifyChecklist && item.status !== 'REJECTED' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateItemStatus(item.id, 'REJECTED');
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[#B91C1C] px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              <XCircle className="h-3 w-3" /> Từ chối
                            </button>
                          )}
                          {canWaiveChecklist && item.allowDirectorWaiver && item.status !== 'WAIVED_BY_DIRECTOR' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateItemStatus(item.id, 'WAIVED_BY_DIRECTOR');
                              }}
                              className="rounded border border-[var(--vnsg-sla-warn-border)] bg-[var(--vnsg-sla-warn-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--vnsg-sla-warn-text)]"
                            >
                              Miễn trừ GĐ
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'gis' && (
              <ComparableMap
                subjectLat={10.7752}
                subjectLng={106.6881}
                candidates={GIS_CANDIDATES}
                selectedIds={selectedCompIds}
                onToggleSelect={(cand) => {
                  setSelectedCompIds((prev) =>
                    prev.includes(cand.id)
                      ? prev.filter((id) => id !== cand.id)
                      : [...prev, cand.id],
                  );
                }}
              />
            )}

            {activeTab === 'calc' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--vnsg-shield-badge-text)]/20 bg-[var(--vnsg-shield-badge-bg)] p-3">
                  <div>
                    <p className="text-xs font-bold text-[var(--vnsg-shield-badge-text)]">
                      Bảng tính So sánh No-Excel (Chuẩn Thông tư 32 &amp; 42/2024/TT-BTC)
                    </p>
                    <p className="text-[11px] text-[var(--vnsg-text-secondary)]">
                      Ngưỡng cảnh báo tự động: Điều chỉnh gộp &gt; 30% hoặc Điều chỉnh thuần &gt; ±15%.
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[var(--vnsg-text-muted)]">Giá trị kết luận (82 m²)</p>
                    <p className="font-mono text-lg font-extrabold text-[var(--vnsg-brand-primary)]">
                      {calcEvaluation.totalBillion} tỷ VNĐ ({calcEvaluation.avgIndicated} tr/m²)
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--vnsg-border-strong)] bg-[var(--vnsg-bg-subtle)]">
                        <th className="p-2 font-bold">Tài sản so sánh</th>
                        <th className="p-2 font-bold">Đơn giá gốc (tr/m²)</th>
                        <th className="p-2 font-bold">Vị trí (%)</th>
                        <th className="p-2 font-bold">Thời điểm (%)</th>
                        <th className="p-2 font-bold">Pháp lý (%)</th>
                        <th className="p-2 font-bold">Gộp / Thuần</th>
                        <th className="p-2 font-bold">Giá chỉ dẫn</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calcEvaluation.evaluated.map((row, idx) => (
                        <tr key={row.id} className="border-b border-[var(--vnsg-border-default)]">
                          <td className="p-2 font-semibold">{row.title}</td>
                          <td className="p-2 font-mono">{row.rawUnitMillion}</td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={row.locAdjPct}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setCalcRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, locAdjPct: val } : r)),
                                );
                              }}
                              className="w-16 rounded border border-[var(--vnsg-border-strong)] px-1.5 py-1 font-mono"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={row.timeAdjPct}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setCalcRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, timeAdjPct: val } : r)),
                                );
                              }}
                              className="w-16 rounded border border-[var(--vnsg-border-strong)] px-1.5 py-1 font-mono"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              value={row.legalAdjPct}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                setCalcRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, legalAdjPct: val } : r)),
                                );
                              }}
                              className="w-16 rounded border border-[var(--vnsg-border-strong)] px-1.5 py-1 font-mono"
                            />
                          </td>
                          <td className="p-2 font-mono">
                            <span
                              className={`rounded px-1.5 py-0.5 font-bold ${
                                row.grossAlert || row.netAlert
                                  ? 'bg-[var(--vnsg-sla-breach-bg)] text-[var(--vnsg-sla-breach-text)]'
                                  : 'bg-[var(--vnsg-sla-ok-bg)] text-[var(--vnsg-sla-ok-text)]'
                              }`}
                            >
                              {row.grossPct}% / {row.netPct > 0 ? `+${row.netPct}%` : `${row.netPct}%`}
                            </span>
                          </td>
                          <td className="p-2 font-mono font-bold text-[var(--vnsg-brand-primary)]">
                            {row.indicatedUnit} tr/m²
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {calcEvaluation.hasAlerts && (
                  <div className="rounded-lg border border-[var(--vnsg-sla-breach-border)] bg-[var(--vnsg-sla-breach-bg)] p-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--vnsg-sla-breach-text)]">
                      <AlertTriangle className="h-4 w-4" />
                      <span>CẢNH BÁO NGƯỠNG ĐIỀU CHỈNH (TT 32 &amp; 42/2024): Bắt buộc giải trình ≥ 50 ký tự</span>
                    </div>
                    <textarea
                      rows={2}
                      value={overrideJustification}
                      onChange={(e) => setOverrideJustification(e.target.value)}
                      placeholder="Nhập lập luận chuyên môn giải trình mức điều chỉnh vượt ngưỡng để tự động nhúng vào Báo cáo TĐG..."
                      className="mt-2 w-full rounded-lg border border-[var(--vnsg-sla-breach-border)] bg-white p-2 text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            {activeTab === 'qa' && (
              <div className="space-y-3">
                <div className="rounded-lg border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--vnsg-brand-primary)]">
                    <Sparkles className="h-4 w-4" />
                    <span>Tầng 1: AI Compliance Auditor (Quét chéo TT 30/2024 &amp; Luật Giá 16/2023)</span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-[var(--vnsg-text-secondary)]">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--vnsg-sla-ok-text)]" />
                      Số liệu Bảng tính — Báo cáo — Chứng thư khớp 100% (Zero-Reentry).
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--vnsg-sla-ok-text)]" />
                      Không phát hiện trích dẫn văn bản hết hiệu lực (Luật 11/2012, TT 126/2015).
                    </li>
                    <li className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[var(--vnsg-brand-primary)]" />
                      Thẻ Thẩm định viên hành nghề &amp; Hiệu lực Chứng thư ≤ 06 tháng sẽ được xác thực cứng tại bước Ký số Tier 3.
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
