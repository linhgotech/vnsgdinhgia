'use client';

import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  VNSG_STAGE_ORDER,
  type ValuationMethodCode,
  type VnsgCaseStage,
  type VnsgChecklistStatus,
} from '@valuos/shared-types';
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
  Plus,
  Printer,
  QrCode,
  Link2,
  Calculator,
  FileCheck2,
  Award,
  UploadCloud,
  FileSpreadsheet,
  Download,
  X,
  Search,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import {
  ActionConfirmModal,
  type ActionConfirmConfig,
} from '@/components/ui/action-confirm-modal';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { useRbac } from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import {
  DynamicWatermarkViewer,
  type WatermarkDocumentItem,
} from '@/components/workspace/dynamic-watermark-viewer';
import {
  ComparableMap,
  type GisComparableCandidate,
} from '@/components/gis/comparable-map';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface ChecklistItemRow {
  id: string;
  itemCode: string;
  itemName: string;
  isMandatory: boolean;
  allowDirectorWaiver: boolean;
  status: VnsgChecklistStatus;
  ocrConfidenceScore?: string | number | null;
  ocrExtractedJson?: Record<string, string> | null;
  rejectionReason?: string | null;
  waiverReason?: string | null;
}

interface FieldInspectionRow {
  id: string;
  latitude: string;
  longitude: string;
  gpsAccuracyMeters: string;
  geoIntegrityWarning: boolean;
  guideFullName: string;
  inspectedAt: string;
  fieldNotes?: string | null;
  photosMetadataJson?: Array<{ angleCode?: string; watermarkApplied?: boolean }>;
}

interface ComparableRow {
  id: string;
  title: string;
  addressText: string;
  latitude: string;
  longitude: string;
  transactionPriceVnd: string;
  areaOrUnit: string;
  unitPriceVnd: string;
  sourceType: string;
  evidenceUrl?: string | null;
  evidenceSurveyNote: string;
  evidenceVerified: boolean;
}

interface CalculationSheetRow {
  id: string;
  versionNo: number;
  methodCode: string;
  concludedUnitPriceVnd?: string | null;
  concludedTotalValueVnd: string;
  complianceAlertsJson?: Array<{ code: string; message: string; legalRef: string }>;
  overrideJustification?: string | null;
  isLocked: boolean;
  lockedAt?: string | null;
  outputResultJson?: Record<string, unknown>;
}

interface CertificateRow {
  id: string;
  certificateNumber: string;
  verificationCode: string;
  qrEd25519Signature: string;
  valuationDate: string;
  issuedAt: string;
  validUntil: string;
  wormRetentionUntil: string;
  concludedValueVnd: string;
  pdfSha256: string;
  status: string;
}

interface CaseDetailDto {
  id: string;
  caseCode: string;
  assetClass: string;
  assetName: string;
  valuationPurpose: string;
  valuationDate: string;
  currentStage: VnsgCaseStage;
  clientName: string;
  assignedAppraiserId?: string | null;
  finalConcludedValueVnd?: string | null;
  slaState: string;
  assetProfile?: { addressFull?: string | null } | null;
  checklistItems: ChecklistItemRow[];
  fieldInspections: FieldInspectionRow[];
  comparableAssets: ComparableRow[];
  calculationSheets: CalculationSheetRow[];
  approvalLogs: Array<{
    id: string;
    actorRole: string;
    qaTier: string;
    action: string;
    fromStage: string;
    toStage: string;
    comments?: string | null;
    createdAt: string;
  }>;
  certificates: CertificateRow[];
}

interface LicenseOption {
  id: string;
  licenseNumber: string;
  status: string;
  validTo: string;
  user?: { fullName: string };
}

interface QaAuditResult {
  scorePct: number;
  overallPassed: boolean;
  checks: Array<{
    code: string;
    title: string;
    passed: boolean;
    detail: string;
    legalRef: string;
  }>;
}

interface AuditChainResult {
  totalRecords: number;
  records: Array<{
    sequenceNo: number;
    entityType: string;
    action: string;
    actorName?: string;
    actorRole?: string;
    reason?: string | null;
    createdAtIso: string;
    prevHash: string;
    recordHash: string;
  }>;
}

interface MatchedOrgTemplate {
  id: string;
  templateCode: string;
  templateName: string;
  fileName: string;
  mimeType: string;
  hasFileContent: boolean;
  usagePurposes: string[];
  ocrMappingFields: string[];
}

interface ReportPreviewDto {
  generatedAtIso: string;
  standardRef: string;
  firm: { legalName: string; taxCode: string; mofCertificateNo: string };
  branding?: {
    logoDataUrl: string | null;
    logoPosition: 'LEFT' | 'CENTER' | 'RIGHT';
    primaryColorHex: string;
    accentColorHex: string;
    headerTitle: string;
    headerSubtitle: string;
    headerAddressLine: string;
    footerLeftText: string;
    footerRightText: string;
    watermarkText: string;
    certificateSampleFileName: string | null;
  } | null;
  caseInfo: {
    caseCode: string;
    assetClass: string;
    assetName: string;
    addressFull: string;
    valuationPurpose: string;
    valuationDate: string;
    clientName: string;
  };
  checklistSummary: Array<{ itemCode: string; itemName: string; status: string; isMandatory: boolean }>;
  fieldInspection: {
    latitude: string;
    longitude: string;
    gpsAccuracyMeters: string;
    guideFullName: string;
    inspectedAt: string;
    fieldNotes?: string | null;
  } | null;
  comparables: Array<{
    title: string;
    addressText: string;
    transactionPriceVnd: string;
    areaOrUnit: string;
    unitPriceVnd: string;
    evidenceVerified: boolean;
  }>;
  calculation: {
    versionNo: number;
    methodCode: string;
    isLocked: boolean;
    concludedUnitPriceVnd: string | null;
    concludedTotalValueVnd: string;
    overrideJustification: string | null;
  } | null;
  certificate: {
    certificateNumber: string;
    verificationCode: string;
    validUntil: string;
    wormRetentionUntil: string;
    pdfSha256: string;
  } | null;
}

const STAGE_LABELS: Record<VnsgCaseStage, string> = {
  STAGE_1_INTAKE_CONTRACT: 'S1 Tiếp nhận',
  STAGE_2_CHECKLIST_OCR: 'S2 Checklist',
  STAGE_3_FIELD_SURVEY: 'S3 Khảo sát',
  STAGE_4_MARKET_COMPDB: 'S4 GIS TSSS',
  STAGE_5_CALCULATION_AUTODOC: 'S5 Tính giá',
  STAGE_6_QA_SIGNING: 'S6 QA & Ký số',
  STAGE_7_ARCHIVE_FLYWHEEL: 'S7 WORM 10Y',
};

function FullValuationCaseWorkspaceInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const caseId = params?.id ?? '';
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);
  const {
    user,
    canWaiveChecklist,
    canVerifyChecklist,
    canManageComparables,
    canEvaluateCalculation,
    canApproveTier2,
    canSignCertificate,
  } = useRbac();

  const [detail, setDetail] = useState<CaseDetailDto | null>(null);
  const [licenses, setLicenses] = useState<LicenseOption[]>([]);
  const [auditChain, setAuditChain] = useState<AuditChainResult | null>(null);
  const [qaAudit, setQaAudit] = useState<QaAuditResult | null>(null);
  const [reportPreview, setReportPreview] = useState<ReportPreviewDto | null>(null);
  const [matchedTemplates, setMatchedTemplates] = useState<MatchedOrgTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // System Progress Bar & Invalid-Document Warning Popup for Checklist Upload & OCR Autofill
  const [ocrProgress, setOcrProgress] = useState<{
    visible: boolean;
    percent: number;
    label: string;
    sublabel?: string;
  }>({ visible: false, percent: 0, label: '' });
  const [mismatchPopup, setMismatchPopup] = useState<{
    fileName: string;
    expectedCategory: string;
    detectedCategory: string;
    message: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<'checklist' | 'survey' | 'gis' | 'calc' | 'qa' | 'worm'>('checklist');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [checklistSearch, setChecklistSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFromDate, setAuditFromDate] = useState('');
  const [auditToDate, setAuditToDate] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Unified Action Confirmation Modal with Reason Textarea (Req 2e)
  const [confirmState, setConfirmState] = useState<{
    config: ActionConfirmConfig;
    onExecute: (reason: string, extraValue: string) => Promise<void>;
  } | null>(null);

  useEffect(() => {
    const requestedTab = searchParams?.get('tab');
    if (
      requestedTab === 'checklist' ||
      requestedTab === 'survey' ||
      requestedTab === 'gis' ||
      requestedTab === 'calc' ||
      requestedTab === 'qa' ||
      requestedTab === 'worm'
    ) {
      setActiveTab(requestedTab);
    }
  }, [searchParams]);

  // Add Comparable (Stage 4 TT 31)
  const [compTitle, setCompTitle] = useState('');
  const [compAddress, setCompAddress] = useState('');
  const [compLat, setCompLat] = useState('10.7755');
  const [compLng, setCompLng] = useState('106.6885');
  const [compPrice, setCompPrice] = useState('24500000000');
  const [compArea, setCompArea] = useState('80');
  const [compSourceType, setCompSourceType] = useState<'DIRECT_SURVEY' | 'LISTING_PORTAL' | 'NOTARY_RECORD' | 'AUCTION'>('DIRECT_SURVEY');
  const [compEvidenceUrl, setCompEvidenceUrl] = useState('https://batdongsan.com.vn/evidence-demo');
  const [compSurveyNote, setCompSurveyNote] = useState('Đã xác minh trực tiếp giao dịch và đối chiếu diện tích thực tế.');

  // Multi-method Decimal Calculation Engine (Stage 5)
  const [methodCode, setMethodCode] = useState<ValuationMethodCode>('COMPARISON_RE_TT42');
  const [subjectArea, setSubjectArea] = useState('82');
  const [compRowsInput, setCompRowsInput] = useState([
    { id: 'c1', title: 'TSSS-01', rawUnitPriceVnd: 306_250_000, locationAdjPct: 3, timeAdjPct: -2, legalAdjPct: 0, physicalAdjPct: 0, weight: 1 },
    { id: 'c2', title: 'TSSS-02', rawUnitPriceVnd: 308_240_000, locationAdjPct: -4, timeAdjPct: 2, legalAdjPct: 0, physicalAdjPct: 0, weight: 1 },
    { id: 'c3', title: 'TSSS-03', rawUnitPriceVnd: 292_310_000, locationAdjPct: 6, timeAdjPct: -1, legalAdjPct: 2, physicalAdjPct: 0, weight: 1 },
  ]);
  const [costRcn, setCostRcn] = useState('12000000000');
  const [costPhyDep, setCostPhyDep] = useState('22');
  const [costFuncObs, setCostFuncObs] = useState('5');
  const [costEconObs, setCostEconObs] = useState('0');
  const [costLand, setCostLand] = useState('0');
  const [dcfCashflows, setDcfCashflows] = useState('8000000000,9500000000,11200000000,12800000000,14500000000');
  const [dcfWacc, setDcfWacc] = useState('12.5');
  const [dcfGrowth, setDcfGrowth] = useState('3.5');
  const [dcfCash, setDcfCash] = useState('5000000000');
  const [dcfDebt, setDcfDebt] = useState('12000000000');
  const [dcfSharePct, setDcfSharePct] = useState('35');
  const [royaltyRevs, setRoyaltyRevs] = useState('30000000000,36000000000,42000000000,48000000000,54000000000');
  const [royaltyRate, setRoyaltyRate] = useState('4.5');
  const [royaltyTax, setRoyaltyTax] = useState('20');
  const [royaltyDisc, setRoyaltyDisc] = useState('13');
  const [overrideJustification, setOverrideJustification] = useState('');

  // QA Tier 2 & Certificate Tier 3 (Stage 6)
  const [qaComments, setQaComments] = useState('Đã rà soát hồ sơ pháp lý, TSSS TT 31 và bảng tính Decimal — đạt chuẩn.');
  const [returnStage, setReturnStage] = useState<VnsgCaseStage>('STAGE_5_CALCULATION_AUTODOC');
  const [selectedLicenseId, setSelectedLicenseId] = useState('');
  const [certValidUntil, setCertValidUntil] = useState('');
  const [certMfaTotp, setCertMfaTotp] = useState('');
  const [certMasked, setCertMasked] = useState(true);

  const loadWorkspace = useCallback(async (showRefreshBar = false) => {
    if (!caseId) return;
    if (showRefreshBar) setRefreshing(true);
    setLoading(true);
    try {
      const [caseRes, licenseRes, chainRes] = await Promise.all([
        vnsgApiRequest<CaseDetailDto>(`/cases/${caseId}`, { suppressGlobalProgress: true }),
        vnsgApiRequest<LicenseOption[]>('/governance/licenses', { suppressGlobalProgress: true }).catch(() => []),
        vnsgApiRequest<AuditChainResult>(`/cases/${caseId}/audit-chain`, { suppressGlobalProgress: true }).catch(() => null),
      ]);
      setDetail(caseRes);
      setLicenses(licenseRes);
      setAuditChain(chainRes);
      vnsgApiRequest<MatchedOrgTemplate[]>(
        `/templates?assetGroupCode=${encodeURIComponent(caseRes.assetClass)}&workflowStage=${encodeURIComponent(caseRes.currentStage)}&onlyActive=true`,
        { suppressGlobalProgress: true },
      )
        .then((tpls) => setMatchedTemplates(tpls))
        .catch(() => setMatchedTemplates([]));
      if (caseRes.checklistItems[0] && !selectedDocId) {
        setSelectedDocId(caseRes.checklistItems[0].id);
      }
      if (licenseRes[0] && !selectedLicenseId) {
        setSelectedLicenseId(licenseRes[0].id);
      }
      if (caseRes.valuationDate && !certValidUntil) {
        const d = new Date(caseRes.valuationDate);
        d.setUTCMonth(d.getUTCMonth() + 6);
        setCertValidUntil(d.toISOString().slice(0, 10));
      }
      // Auto-select default statutory method matching asset class
      if (caseRes.assetClass === 'MACHINERY' || caseRes.assetClass === 'VEHICLE') {
        setMethodCode('COST_REPLACEMENT_TT32');
      } else if (caseRes.assetClass === 'ENTERPRISE') {
        setMethodCode('DCF_NAV_ENTERPRISE_TT36');
      } else if (caseRes.assetClass === 'INTANGIBLE') {
        setMethodCode('ROYALTY_INTANGIBLE_TT37');
      } else {
        setMethodCode('COMPARISON_RE_TT42');
      }
      if (caseRes.comparableAssets.length >= 3) {
        setCompRowsInput(
          caseRes.comparableAssets.slice(0, 5).map((c) => ({
            id: c.id,
            title: c.title,
            rawUnitPriceVnd: Number(c.unitPriceVnd),
            locationAdjPct: 0,
            timeAdjPct: 0,
            legalAdjPct: 0,
            physicalAdjPct: 0,
            weight: 1,
          })),
        );
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể tải dữ liệu hồ sơ thẩm định giá.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [caseId, selectedDocId, selectedLicenseId, certValidUntil]);

  useEffect(() => {
    if (!user) return;
    void loadWorkspace();
  }, [user, loadWorkspace]);

  const currentStageIndex = detail ? VNSG_STAGE_ORDER.indexOf(detail.currentStage) : 0;
  const nextStage =
    detail && currentStageIndex >= 0 && currentStageIndex < VNSG_STAGE_ORDER.length - 1
      ? VNSG_STAGE_ORDER[currentStageIndex + 1]
      : null;

  const filteredChecklist = useMemo(() => {
    const q = checklistSearch.trim().toLowerCase();
    const list = detail?.checklistItems ?? [];
    if (!q) return list;
    return list.filter(
      (i) =>
        i.itemCode.toLowerCase().includes(q) ||
        i.itemName.toLowerCase().includes(q) ||
        i.status.toLowerCase().includes(q),
    );
  }, [detail, checklistSearch]);

  const filteredAuditRecords = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return (auditChain?.records ?? []).filter((rec) => {
      const day = rec.createdAtIso.slice(0, 10);
      if (auditFromDate && day < auditFromDate) return false;
      if (auditToDate && day > auditToDate) return false;
      if (
        q &&
        !`${rec.action} ${rec.entityType} ${rec.actorName ?? ''} ${rec.reason ?? ''} ${rec.recordHash}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [auditChain, auditSearch, auditFromDate, auditToDate]);

  const checklistPagination = usePaginatedList(filteredChecklist, 10);
  const calcPagination = usePaginatedList(detail?.calculationSheets ?? [], 5);
  const auditPagination = usePaginatedList(filteredAuditRecords, 10);

  const blockingMandatory = useMemo(
    () =>
      (detail?.checklistItems ?? []).filter(
        (i) => i.isMandatory && i.status !== 'VERIFIED' && i.status !== 'WAIVED_BY_DIRECTOR',
      ),
    [detail],
  );

  const gisCandidates: GisComparableCandidate[] = useMemo(
    () =>
      (detail?.comparableAssets ?? []).map((c) => ({
        id: c.id,
        title: c.title,
        addressText: c.addressText,
        latitude: Number(c.latitude),
        longitude: Number(c.longitude),
        distanceMeters: 500,
        transactionPriceVnd: Number(c.transactionPriceVnd),
        areaM2: Number(c.areaOrUnit),
        evidenceVerified: c.evidenceVerified,
        evidenceLabel: c.evidenceUrl ? 'Có URL + Ghi chú khảo sát' : 'Phiếu khảo sát trực tiếp',
      })),
    [detail],
  );

  const activeChecklistItem =
    detail?.checklistItems.find((i) => i.id === selectedDocId) ?? detail?.checklistItems[0] ?? null;

  const watermarkDocument: WatermarkDocumentItem | null = activeChecklistItem
    ? {
        id: activeChecklistItem.id,
        itemCode: activeChecklistItem.itemCode,
        title: activeChecklistItem.itemName,
        mimeType: 'Hồ sơ Pháp lý • AES-256-GCM',
        previewSummary: `Hồ sơ ${detail?.caseCode} (${detail?.assetName}). Trạng thái: ${activeChecklistItem.status}.`,
        extractedFields: activeChecklistItem.ocrExtractedJson ?? {
          'Mã hồ sơ': detail?.caseCode ?? '',
          'Nhóm tài sản': detail?.assetClass ?? '',
          'Khách hàng': detail?.clientName ?? '',
        },
      }
    : null;

  async function runAction(key: string, fn: () => Promise<void>) {
    setBanner(null);
    setBusyAction(key);
    try {
      await fn();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? `${err.code}: ${err.message}` : 'Thao tác thất bại.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleChecklistUpdate(
    itemId: string,
    status: VnsgChecklistStatus,
    reason = '',
    mfaTotpCode = '',
  ) {
    await runAction(`cl-${itemId}`, async () => {
      await vnsgApiRequest(`/checklists/${itemId}`, {
        method: 'PATCH',
        body: {
          status,
          ...(status === 'VERIFIED' && reason.trim()
            ? { verificationNote: reason.trim() }
            : {}),
          ...(status === 'REJECTED'
            ? {
                rejectionReason:
                  reason.trim() ||
                  'Tài liệu chưa đầy đủ thông tin pháp lý — đề nghị bổ sung.',
              }
            : {}),
          ...(status === 'WAIVED_BY_DIRECTOR'
            ? {
                waiverReason: reason.trim(),
                mfaTotpCode: mfaTotpCode.trim(),
              }
            : {}),
        },
      });
      setBanner({
        type: 'success',
        text: `Đã cập nhật hạng mục checklist sang ${status} và lưu vào Nhật ký Hồ sơ SHA-256.`,
      });
      await loadWorkspace();
    });
  }

  function openChecklistActionModal(item: ChecklistItemRow, status: VnsgChecklistStatus) {
    if (status === 'VERIFIED') {
      setConfirmState({
        config: {
          title: `Xác nhận Duyệt chứng từ ${item.itemCode}?`,
          description: `Xác nhận hạng mục "${item.itemName}" hợp lệ theo quy chuẩn pháp lý và lưu lịch sử kiểm tra vào Nhật ký Hồ sơ.`,
          confirmLabel: 'Xác nhận Duyệt',
          tone: 'approve',
          reasonLabel: 'Ghi chú kiểm tra / nguyên do duyệt (nếu có)',
          reasonPlaceholder: 'VD: Đã đối chiếu bản gốc và thông số OCR khớp sổ đỏ...',
          requireReason: false,
        },
        onExecute: async (reason) => {
          await handleChecklistUpdate(item.id, 'VERIFIED', reason);
        },
      });
    } else if (status === 'REJECTED') {
      setConfirmState({
        config: {
          title: `Xác nhận Từ chối chứng từ ${item.itemCode}?`,
          description: `Từ chối hạng mục "${item.itemName}" và gửi thông báo yêu cầu bộ phận liên quan cung cấp lại chứng từ hợp lệ.`,
          confirmLabel: 'Xác nhận Từ chối',
          tone: 'reject',
          reasonLabel: 'Nguyên do từ chối chứng từ',
          reasonPlaceholder: 'Nhập rõ lý do từ chối (VD: Hình ảnh mờ số thửa, thiếu trang phụ lục pháp lý)...',
          requireReason: true,
          minReasonLength: 5,
        },
        onExecute: async (reason) => {
          await handleChecklistUpdate(item.id, 'REJECTED', reason);
        },
      });
    } else if (status === 'WAIVED_BY_DIRECTOR') {
      setConfirmState({
        config: {
          title: `Cấp lệnh Miễn trừ Giám đốc cho ${item.itemCode}?`,
          description: `Miễn trừ tài liệu có điều kiện "${item.itemName}". Yêu cầu ghi rõ nguyên do miễn trừ (≥ 15 ký tự) và xác thực mã MFA 6 số.`,
          confirmLabel: 'Ký lệnh Miễn trừ',
          tone: 'warn',
          reasonLabel: 'Nguyên do miễn trừ pháp lý (≥ 15 ký tự)',
          reasonPlaceholder: 'Nêu rõ cơ sở pháp lý và cam kết bổ sung tài liệu...',
          requireReason: true,
          minReasonLength: 15,
          extraFieldLabel: 'Mã xác thực MFA TOTP (6 chữ số)',
          extraFieldPlaceholder: '000000',
          requireExtraField: true,
        },
        onExecute: async (reason, mfa) => {
          await handleChecklistUpdate(item.id, 'WAIVED_BY_DIRECTOR', reason, mfa);
        },
      });
    }
  }

  async function handleAdvanceStage(transferNotes = '') {
    if (!nextStage || !detail) return;
    await runAction('advance-stage', async () => {
      await vnsgApiRequest(`/cases/${detail.id}/transition`, {
        method: 'POST',
        body: {
          targetStage: nextStage,
          notes: transferNotes.trim() || `Chuyển bước sang ${STAGE_LABELS[nextStage]}`,
          ...(overrideJustification.trim().length >= 50
            ? { overrideJustification: overrideJustification.trim() }
            : {}),
        },
      });
      setBanner({
        type: 'success',
        text: `Vượt Hard Gate thành công! Hồ sơ đã chuyển sang ${STAGE_LABELS[nextStage]}.`,
      });
      await loadWorkspace();
    });
  }

  async function handleAddComparable(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    await runAction('add-comp', async () => {
      await vnsgApiRequest('/comparables', {
        method: 'POST',
        body: {
          caseId: detail.id,
          assetClass: detail.assetClass,
          title: compTitle.trim(),
          addressText: compAddress.trim(),
          latitude: Number(compLat),
          longitude: Number(compLng),
          transactionPriceVnd: compPrice.trim(),
          areaOrUnit: compArea.trim(),
          sourceType: compSourceType,
          evidenceUrl: compEvidenceUrl.trim() || undefined,
          evidenceSurveyNote: compSurveyNote.trim(),
          contactVerifiedAt: new Date().toISOString(),
          adjustments: [],
        },
      });
      setCompTitle('');
      setCompAddress('');
      setBanner({
        type: 'success',
        text: 'Đã lưu Tài sản so sánh có bằng chứng TT 31/2024 và cập nhật tọa độ PostGIS!',
      });
      await loadWorkspace();
    });
  }

  async function handleEvaluateDecimal(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    await runAction('calc-eval', async () => {
      const payload: Record<string, unknown> = {
        caseId: detail.id,
        methodCode,
        subjectAreaOrUnit: Number(subjectArea) || 1,
        overrideJustification: overrideJustification.trim() || undefined,
      };
      if (methodCode === 'COMPARISON_RE_TT42') {
        payload.comparisonRows = compRowsInput;
      } else if (methodCode === 'COST_REPLACEMENT_TT32') {
        payload.costInput = {
          replacementCostNewVnd: Number(costRcn),
          physicalDepreciationPct: Number(costPhyDep),
          functionalObsolescencePct: Number(costFuncObs),
          economicObsolescencePct: Number(costEconObs),
          landValueVnd: Number(costLand),
        };
      } else if (methodCode === 'DCF_NAV_ENTERPRISE_TT36') {
        payload.dcfInput = {
          projectedFcffVnd: dcfCashflows.split(',').map((s) => Number(s.trim())).filter(Number.isFinite),
          waccPct: Number(dcfWacc),
          terminalGrowthPct: Number(dcfGrowth),
          cashAndEquivalentsVnd: Number(dcfCash),
          totalInterestBearingDebtVnd: Number(dcfDebt),
          ownershipSharePct: Number(dcfSharePct),
        };
      } else {
        payload.royaltyInput = {
          projectedRevenueVnd: royaltyRevs.split(',').map((s) => Number(s.trim())).filter(Number.isFinite),
          royaltyRatePct: Number(royaltyRate),
          corporateTaxRatePct: Number(royaltyTax),
          discountRatePct: Number(royaltyDisc),
        };
      }

      const res = await vnsgApiRequest<{ sheet: CalculationSheetRow; alerts: Array<{ message: string }> }>(
        '/calculations/evaluate',
        { method: 'POST', body: payload },
      );
      setBanner({
        type: 'success',
        text: `Đã tính toán Decimal thành công (Phiên bản v${res.sheet.versionNo}): ${Number(res.sheet.concludedTotalValueVnd).toLocaleString('vi-VN')} VNĐ (${res.alerts.length} cảnh báo ngưỡng).`,
      });
      await loadWorkspace();
    });
  }

  async function handleLockSheet(sheetId: string, justificationNote?: string) {
    const finalNote = (justificationNote ?? overrideJustification).trim();
    await runAction(`lock-${sheetId}`, async () => {
      await vnsgApiRequest(`/calculations/${sheetId}/lock`, {
        method: 'POST',
        body: { overrideJustification: finalNote || undefined },
      });
      setBanner({
        type: 'success',
        text: 'Đã CHỐT Bảng tính No-Excel! Giá trị kết luận đã được kế thừa sang Báo cáo & Chứng thư.',
      });
      await loadWorkspace();
    });
  }

  async function handleRunTier1Audit() {
    if (!detail) return;
    await runAction('qa-audit', async () => {
      const res = await vnsgApiRequest<QaAuditResult>(`/cases/${detail.id}/qa-audit`, {
        method: 'POST',
      });
      setQaAudit(res);
      setBanner({
        type: res.overallPassed ? 'success' : 'error',
        text: `Kiểm định Tầng 1 hoàn tất: Đạt ${res.scorePct}% (${res.checks.filter((c) => c.passed).length}/${res.checks.length} tiêu chí pháp lý).`,
      });
      await loadWorkspace();
    });
  }

  async function handleQaTier2(decision: 'APPROVE_TIER2' | 'RETURN_FOR_REVISION', reasonInput?: string) {
    if (!detail) return;
    const finalComment = (reasonInput ?? qaComments).trim();
    await runAction('qa-tier2', async () => {
      await vnsgApiRequest(`/cases/${detail.id}/qa-decision`, {
        method: 'POST',
        body: {
          decision,
          returnToStage: decision === 'RETURN_FOR_REVISION' ? returnStage : undefined,
          comments: finalComment,
          findings:
            decision === 'RETURN_FOR_REVISION'
              ? [finalComment || 'Cần rà soát lại thông số và bổ sung hồ sơ']
              : [],
        },
      });
      setBanner({
        type: 'success',
        text:
          decision === 'APPROVE_TIER2'
            ? 'Đã duyệt QA Tầng 2 độc lập (SoD Verified)! Hồ sơ sẵn sàng ký số Chứng thư Tầng 3.'
            : `Đã trả hồ sơ về ${STAGE_LABELS[returnStage]} để chỉnh sửa.`,
      });
      await loadWorkspace();
    });
  }

  async function handleIssueCertificate(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    await runAction('issue-cert', async () => {
      const res = await vnsgApiRequest<{
        certificate: CertificateRow;
        publicVerifyUrl: string;
      }>('/certificates/issue', {
        method: 'POST',
        body: {
          caseId: detail.id,
          appraiserLicenseId: selectedLicenseId,
          validUntilIso: new Date(`${certValidUntil}T00:00:00.000Z`).toISOString(),
          directorMfaTotp: certMfaTotp.trim(),
          digitalSignatureHash: `SIG-${detail.caseCode}-${Date.now()}-${'a'.repeat(32)}`.slice(0, 64),
          publicDisplayMasked: certMasked,
        },
      });
      setBanner({
        type: 'success',
        text: `PHÁT HÀNH CHỨNG THƯ THÀNH CÔNG! Số: ${res.certificate.certificateNumber} • Mã QR: ${res.certificate.verificationCode}`,
      });
      await loadWorkspace();
    });
  }

  async function handleLoadReportPreview() {
    if (!detail) return;
    await runAction('report-preview', async () => {
      const preview = await vnsgApiRequest<ReportPreviewDto>(`/cases/${detail.id}/report-preview`);
      setReportPreview(preview);
    });
  }

  async function handleUploadChecklistFile(item: ChecklistItemRow, file: File) {
    setBanner(null);
    setMismatchPopup(null);
    setOcrProgress({
      visible: true,
      percent: 16,
      label: `Đang tải & kiểm tra định dạng tệp "${file.name}"...`,
      sublabel: `Bước kiểm định chứng từ cho hạng mục ${item.itemCode} (${item.itemName})`,
    });

    const stepTimer = window.setInterval(() => {
      setOcrProgress((prev) => {
        if (!prev.visible || prev.percent >= 88) return prev;
        const nextPct = Math.min(88, prev.percent + 14);
        return {
          ...prev,
          percent: nextPct,
          label:
            nextPct < 55
              ? `Đang kiểm tra tính hợp lệ & chống nhầm chứng từ (${item.itemCode})...`
              : 'Đang bóc tách OCR & chuẩn hóa dữ liệu tự động autofill vào hồ sơ...',
        };
      });
    }, 240);

    try {
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('FILE_READ_FAILED'));
        reader.readAsDataURL(file);
      });

      const res = await vnsgApiRequest<{
        item: ChecklistItemRow;
        ocrValidation: {
          valid: boolean;
          confidenceScore: number;
          extractedFields: Record<string, string>;
          autofillAddressFull?: string;
          autofillAreaM2?: string;
        };
      }>(`/checklists/${item.id}/upload-ocr`, {
        method: 'POST',
        suppressGlobalProgress: true,
        body: {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSizeBytes: file.size,
          contentBase64,
        },
      });

      window.clearInterval(stepTimer);
      setOcrProgress({
        visible: true,
        percent: 100,
        label: `Kiểm tra hợp lệ & bóc tách OCR thành công (${Math.round(res.ocrValidation.confidenceScore * 100)}%)!`,
        sublabel: 'Đã tự động autofill các trường dữ liệu vào hồ sơ hiện tại.',
      });

      if (res.ocrValidation.autofillAreaM2) {
        setSubjectArea(res.ocrValidation.autofillAreaM2);
      }

      const filledKeys = Object.keys(res.ocrValidation.extractedFields).filter(
        (k) => k !== 'ocrSourceDocument' && k !== 'fileName' && k !== 'verifiedMatchLabel',
      );
      setSelectedDocId(item.id);
      setBanner({
        type: 'success',
        text: `Chứng từ "${file.name}" HỢP LỆ (${Math.round(res.ocrValidation.confidenceScore * 100)}% khớp ${item.itemCode})!${
          filledKeys.length > 0
            ? ` Đã tự động autofill ${filledKeys.length} trường OCR (${filledKeys.join(', ')}) vào hồ sơ.`
            : ' Đã lưu hồ sơ và sẵn sàng soát xét duyệt.'
        }`,
      });
      await loadWorkspace();
    } catch (err) {
      window.clearInterval(stepTimer);
      if (err instanceof VnsgApiError && err.code === 'DOCUMENT_MISMATCH_REJECTED') {
        setMismatchPopup({
          fileName: file.name,
          expectedCategory: String(err.details?.expectedCategory ?? item.itemName),
          detectedCategory: String(err.details?.detectedCategory ?? 'Chứng từ không khớp'),
          message: err.message,
        });
      } else {
        setBanner({
          type: 'error',
          text:
            err instanceof VnsgApiError
              ? err.message
              : 'Không thể tải và kiểm tra chứng từ. Vui lòng thử lại.',
        });
      }
    } finally {
      window.setTimeout(() => {
        setOcrProgress({ visible: false, percent: 0, label: '' });
      }, 450);
    }
  }

  async function handleDownloadMatchedTemplate(tpl: MatchedOrgTemplate) {
    setBanner(null);
    try {
      const data = await vnsgApiRequest<{
        fileName: string;
        mimeType: string;
        fileContentBase64: string | null;
      }>(`/templates/${tpl.id}/download`);

      if (data.fileContentBase64) {
        const href = data.fileContentBase64.startsWith('data:')
          ? data.fileContentBase64
          : `data:${data.mimeType};base64,${data.fileContentBase64}`;
        const a = document.createElement('a');
        a.href = href;
        a.download = data.fileName;
        a.click();
      } else {
        setBanner({
          type: 'success',
          text: `Đã chọn mẫu biểu "${tpl.templateName}" (${tpl.templateCode}) sẵn sàng ghép dữ liệu OCR & Decimal cho hồ sơ ${detail?.caseCode}.`,
        });
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof VnsgApiError ? err.message : 'Không thể tải tệp mẫu biểu.',
      });
    }
  }

  return (
    <AppShell
      requireAuth
      title={detail ? `${detail.caseCode} — ${detail.assetName}` : 'Không gian Hồ sơ Thẩm định giá'}
      subtitle={detail ? `${detail.assetClass} • ${detail.clientName} • ${STAGE_LABELS[detail.currentStage]}` : 'Đang tải hồ sơ...'}
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/cases"
            className="vnsg-glass-pill inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-xs font-bold text-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kanban
          </Link>
          {detail && (
            <Link
              href={`/survey/${detail.id}`}
              className="vnsg-glass-pill inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-xs font-bold text-[#2f6fed]"
            >
              <MapPin className="h-3.5 w-3.5" />
              Khảo sát PWA
            </Link>
          )}
          <IconRefreshButton
            loading={refreshing || loading}
            title="Làm mới dữ liệu hồ sơ"
            onClick={() => void loadWorkspace(true)}
          />
          {nextStage && (
            <button
              type="button"
              disabled={busyAction === 'advance-stage'}
              onClick={() =>
                setConfirmState({
                  config: {
                    title: `Chuyển hồ sơ sang ${STAGE_LABELS[nextStage]}?`,
                    description: `Hệ thống sẽ kiểm tra điều kiện Hard Gate Luật Giá 16/2023 trước khi chuyển bước cho hồ sơ ${detail?.caseCode}.`,
                    confirmLabel: `Chuyển sang ${STAGE_LABELS[nextStage]}`,
                    tone: 'approve',
                    reasonLabel: 'Ghi chú bàn giao bước (nếu có)',
                    reasonPlaceholder: 'Nhập ghi chú bàn giao cho bộ phận phụ trách bước kế tiếp...',
                    requireReason: false,
                  },
                  onExecute: async (notes) => {
                    await handleAdvanceStage(notes);
                  },
                })
              }
              className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold disabled:opacity-60"
            >
              {blockingMandatory.length > 0 && detail?.currentStage === 'STAGE_2_CHECKLIST_OCR' ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
              <span>
                {busyAction === 'advance-stage'
                  ? 'Đang kiểm tra Hard Gate...'
                  : `Chuyển sang ${STAGE_LABELS[nextStage]}`}
              </span>
            </button>
          )}
        </div>
      }
    >
      {loading || !detail ? (
        <div className="vnsg-glass-card rounded-3xl p-10 text-center text-sm font-semibold text-slate-500">
          {loading ? 'Đang tải hồ sơ thẩm định giá...' : 'Không tìm thấy hồ sơ.'}
        </div>
      ) : (
        <div className="space-y-4">
          <SystemProgressBar
            visible={refreshing}
            label="Đang tải lại toàn bộ dữ liệu hồ sơ, bảng tính & nhật ký SHA-256..."
          />
          {/* 4a. Thanh tiến trình trực quan 7 bước khép kín từ đầu đến khi kết thúc hồ sơ */}
          <div className="no-print vnsg-glass-card space-y-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-slate-900">
                  Tiến trình toàn trình Hồ sơ ({currentStageIndex + 1}/7 giai đoạn)
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-black text-[#2f6fed]">
                  {Math.round(((currentStageIndex + 1) / VNSG_STAGE_ORDER.length) * 100)}%
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Bước hiện tại: <strong className="text-[#8c672b]">{STAGE_LABELS[detail.currentStage]}</strong>
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#e3c683]/60 bg-slate-100">
              <div
                style={{
                  width: `${Math.round(((currentStageIndex + 1) / VNSG_STAGE_ORDER.length) * 100)}%`,
                }}
                className="h-full rounded-full bg-gradient-to-r from-[#b8821f] via-[#e4b84d] to-[#2f6fed] transition-[width] duration-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {VNSG_STAGE_ORDER.map((stage, idx) => {
                const isDone = idx < currentStageIndex;
                const isCurrent = idx === currentStageIndex;
                const stageToTab: Record<VnsgCaseStage, typeof activeTab> = {
                  STAGE_1_INTAKE_CONTRACT: 'checklist',
                  STAGE_2_CHECKLIST_OCR: 'checklist',
                  STAGE_3_FIELD_SURVEY: 'survey',
                  STAGE_4_MARKET_COMPDB: 'gis',
                  STAGE_5_CALCULATION_AUTODOC: 'calc',
                  STAGE_6_QA_SIGNING: 'qa',
                  STAGE_7_ARCHIVE_FLYWHEEL: 'worm',
                };
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => {
                      pulseStepTransition();
                      setActiveTab(stageToTab[stage]);
                    }}
                    className={`rounded-xl border px-3 py-2 text-left text-[11px] font-bold transition ${
                      isCurrent
                        ? 'border-[#2f6fed] bg-blue-50/95 text-[#2f6fed] shadow-sm ring-2 ring-[#2f6fed]/20'
                        : isDone
                          ? 'border-emerald-200 bg-emerald-50/85 text-emerald-700 hover:bg-emerald-100/70'
                          : 'border-white/80 bg-white/60 text-slate-500 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <span
                          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-black ${
                            isCurrent
                              ? 'bg-[#2f6fed] text-white'
                              : isDone
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate">{STAGE_LABELS[stage]}</span>
                      </span>
                      {isDone && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Tự động kéo Mẫu biểu riêng của Tổ chức khớp Nhóm tài sản & Bước hiện tại */}
          <div className="no-print vnsg-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e3c683]/70 bg-gradient-to-r from-[#fffcf4] via-white to-[#f2f7ff] px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#c58e24]" />
              <div>
                <p className="font-extrabold text-slate-900">
                  Mẫu biểu Tổ chức tự động sẵn sàng cho bước {STAGE_LABELS[detail.currentStage]} ({detail.assetClass})
                </p>
                <p className="text-[11px] text-slate-500">
                  {matchedTemplates.length > 0
                    ? `Tìm thấy ${matchedTemplates.length} mẫu biểu chuẩn của công ty bạn — sẵn sàng nhận dữ liệu OCR & bảng tính Decimal.`
                    : 'Chưa gắn mẫu biểu riêng cho bước này — cấu hình tại Thư viện Mẫu biểu để hệ thống tự kéo ra.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {matchedTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => void handleDownloadMatchedTemplate(tpl)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#d9b25f]/80 bg-white px-3 py-1.5 text-[11px] font-bold text-[#7a5010] shadow-sm transition hover:bg-amber-50"
                >
                  <Download className="h-3.5 w-3.5 text-[#c58e24]" />
                  {tpl.templateName}
                </button>
              ))}
              <Link
                href="/templates"
                className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
              >
                Quản lý Mẫu biểu ➔
              </Link>
            </div>
          </div>

          {banner && (
            <div
              className={`no-print rounded-2xl border px-4 py-3 text-xs font-bold ${
                banner.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {banner.text}
            </div>
          )}

          {/* Split-Screen Main Grid */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            {/* Left 4 cols: Dynamic Watermark Viewer */}
            <div className="no-print xl:col-span-4">
              <DynamicWatermarkViewer
                document={watermarkDocument}
                viewerUserId={user?.email ?? 'auth-user'}
                viewerIp={user?.tenantCode ?? 'VNSG'}
              />
            </div>

            {/* Right 8 cols: 6 Operational Valuation Tabs */}
            <section className="vnsg-glass-card flex flex-col overflow-hidden rounded-[24px] xl:col-span-8">
              <div className="no-print flex flex-wrap gap-1 border-b border-white/80 bg-white/50 p-2 text-xs font-bold">
                {[
                  { id: 'checklist', label: `Checklist (${detail.checklistItems.length - blockingMandatory.length}/${detail.checklistItems.length})` },
                  { id: 'survey', label: `Khảo sát (${detail.fieldInspections.length})` },
                  { id: 'gis', label: `TSSS & GIS (${detail.comparableAssets.length}/3)` },
                  { id: 'calc', label: `Bảng tính Decimal (${detail.calculationSheets.length})` },
                  { id: 'qa', label: `QA 3 Tầng & Ký số (${detail.certificates.length})` },
                  { id: 'worm', label: `Nhật ký Hồ sơ (${auditChain?.totalRecords ?? 0})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      pulseStepTransition();
                      setActiveTab(tab.id as typeof activeTab);
                    }}
                    className={`rounded-xl px-3 py-2 transition ${
                      activeTab === tab.id
                        ? 'vnsg-cobalt-btn'
                        : 'text-slate-600 hover:bg-white/80 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 p-4 sm:p-5">
                {/* TAB 1: DYNAMIC CHECKLIST & OCR */}
                {activeTab === 'checklist' && (
                  <div className="space-y-3">
                    <SystemProgressBar
                      visible={ocrProgress.visible}
                      progress={ocrProgress.percent}
                      label={ocrProgress.label}
                      sublabel={ocrProgress.sublabel}
                    />

                    <input
                      value={checklistSearch}
                      onChange={(e) => setChecklistSearch(e.target.value)}
                      placeholder="Lọc nhanh tài liệu checklist theo mã, tên hoặc trạng thái..."
                      className="vnsg-glass-input w-full rounded-xl px-3.5 py-2 text-xs"
                    />

                    {checklistPagination.pageItems.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => setSelectedDocId(item.id)}
                        className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                          selectedDocId === item.id
                            ? 'border-[#2f6fed] bg-blue-50/70'
                            : 'border-white/90 bg-white/75 hover:bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold text-[#2f6fed]">
                                {item.itemCode}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  item.isMandatory
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {item.isMandatory ? 'BẮT BUỘC' : 'ĐIỀU KIỆN'}
                              </span>
                              <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                {item.status}
                              </span>
                              {item.ocrConfidenceScore != null && Number(item.ocrConfidenceScore) > 0 && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                                  OCR {Math.round(Number(item.ocrConfidenceScore) * 100)}%
                                </span>
                              )}
                            </div>
                            <p className="mt-1 break-words text-xs font-bold text-slate-900">{item.itemName}</p>
                            {item.ocrExtractedJson && Object.keys(item.ocrExtractedJson).length > 0 && (
                              <p className="mt-1 break-words text-[11px] font-medium text-emerald-800 [overflow-wrap:anywhere]">
                                Tự động OCR:{' '}
                                {Object.entries(item.ocrExtractedJson)
                                  .filter(([k]) => !['ocrSourceDocument', 'verifiedMatchLabel'].includes(k))
                                  .slice(0, 4)
                                  .map(([k, v]) => `${k}: ${v}`)
                                  .join(' • ')}
                              </p>
                            )}
                            {item.waiverReason && (
                              <p className="mt-1 break-words text-[11px] text-amber-800">Miễn trừ: {item.waiverReason}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="vnsg-cobalt-btn inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold"
                            >
                              <UploadCloud className="h-3 w-3" />
                              Up file &amp; OCR
                              <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.txt"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) void handleUploadChecklistFile(item, f);
                                }}
                              />
                            </label>
                            {canVerifyChecklist && item.status !== 'VERIFIED' && (
                              <button
                                type="button"
                                disabled={busyAction === `cl-${item.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openChecklistActionModal(item, 'VERIFIED');
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Duyệt
                              </button>
                            )}
                            {canVerifyChecklist && item.status !== 'REJECTED' && (
                              <button
                                type="button"
                                disabled={busyAction === `cl-${item.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openChecklistActionModal(item, 'REJECTED');
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                              >
                                <XCircle className="h-3 w-3" /> Từ chối
                              </button>
                            )}
                            {canWaiveChecklist && item.allowDirectorWaiver && item.status !== 'WAIVED_BY_DIRECTOR' && (
                              <button
                                type="button"
                                disabled={busyAction === `cl-${item.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openChecklistActionModal(item, 'WAIVED_BY_DIRECTOR');
                                }}
                                className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200"
                              >
                                Miễn trừ GĐ
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                    <DataTablePagination
                      totalItems={checklistPagination.totalItems}
                      page={checklistPagination.page}
                      pageSize={checklistPagination.pageSize}
                      onPageChange={checklistPagination.setPage}
                      onPageSizeChange={checklistPagination.setPageSize}
                    />
                  </div>
                )}

                {/* TAB 2: FIELD SURVEY (STAGE 3) */}
                {activeTab === 'survey' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-50/80 p-4">
                      <div>
                        <p className="text-sm font-extrabold text-slate-900">
                          Khảo sát Hiện trường Offline-first (Stage 3)
                        </p>
                        <p className="text-xs text-slate-600">
                          Yêu cầu tọa độ WGS84 GPS, tối thiểu 03 ảnh có Watermark GPS/UTC và chữ ký
                          người dẫn khảo sát.
                        </p>
                      </div>
                      <Link
                        href={`/survey/${detail.id}`}
                        className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                      >
                        <MapPin className="h-4 w-4" />
                        Mở giao diện Khảo sát PWA
                      </Link>
                    </div>

                    {detail.fieldInspections.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-xs text-slate-500">
                        Chưa có biên bản khảo sát nào được đồng bộ cho hồ sơ này.
                      </div>
                    ) : (
                      detail.fieldInspections.map((insp) => (
                        <div key={insp.id} className="rounded-2xl border border-white/90 bg-white/80 p-4 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-extrabold text-[#2f6fed]">
                              GPS: {insp.latitude}, {insp.longitude} (±{insp.gpsAccuracyMeters}m)
                            </span>
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-700">
                              {Array.isArray(insp.photosMetadataJson) ? insp.photosMetadataJson.length : 0} ảnh Watermark
                            </span>
                          </div>
                          <p className="mt-2 font-bold text-slate-900">
                            Người dẫn khảo sát: {insp.guideFullName} • Thời điểm:{' '}
                            {new Date(insp.inspectedAt).toLocaleString('vi-VN')}
                          </p>
                          {insp.fieldNotes && (
                            <p className="mt-1 text-slate-600">Ghi chú hiện trạng: {insp.fieldNotes}</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* TAB 3: COMPARABLES & GIS (STAGE 4 — TT 31) */}
                {activeTab === 'gis' && (
                  <div className="space-y-4">
                    <ComparableMap
                      subjectLat={Number(detail.fieldInspections[0]?.latitude ?? 10.7752)}
                      subjectLng={Number(detail.fieldInspections[0]?.longitude ?? 106.6881)}
                      candidates={gisCandidates}
                      selectedIds={gisCandidates.map((g) => g.id)}
                      onToggleSelect={() => undefined}
                    />

                    {canManageComparables && (
                      <form
                        onSubmit={(e) => void handleAddComparable(e)}
                        className="rounded-2xl border border-white/90 bg-white/75 p-4"
                      >
                        <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-[#2f6fed]">
                          <Plus className="h-4 w-4" />
                          Thêm Tài sản So sánh mới có Bằng chứng (Thông tư 31/2024/TT-BTC)
                        </h3>
                        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            required
                            value={compTitle}
                            onChange={(e) => setCompTitle(e.target.value)}
                            placeholder="Tên TSSS (VD: Nhà phố 182 Nguyễn Đình Chiểu) *"
                            className="vnsg-glass-input rounded-xl px-3 py-2 text-xs"
                          />
                          <input
                            required
                            value={compAddress}
                            onChange={(e) => setCompAddress(e.target.value)}
                            placeholder="Địa chỉ chi tiết *"
                            className="vnsg-glass-input rounded-xl px-3 py-2 text-xs"
                          />
                          <input
                            required
                            value={compPrice}
                            onChange={(e) => setCompPrice(e.target.value)}
                            placeholder="Giá giao dịch (VNĐ) *"
                            className="vnsg-glass-input rounded-xl px-3 py-2 font-mono text-xs"
                          />
                          <input
                            required
                            value={compArea}
                            onChange={(e) => setCompArea(e.target.value)}
                            placeholder="Diện tích / Đơn vị (VD: 80) *"
                            className="vnsg-glass-input rounded-xl px-3 py-2 font-mono text-xs"
                          />
                          <input
                            required
                            value={compLat}
                            onChange={(e) => setCompLat(e.target.value)}
                            placeholder="Vĩ độ Latitude (VD: 10.7755)"
                            className="vnsg-glass-input rounded-xl px-3 py-2 font-mono text-xs"
                          />
                          <input
                            required
                            value={compLng}
                            onChange={(e) => setCompLng(e.target.value)}
                            placeholder="Kinh độ Longitude (VD: 106.6885)"
                            className="vnsg-glass-input rounded-xl px-3 py-2 font-mono text-xs"
                          />
                          <SearchableSelect
                            value={compSourceType}
                            onChange={(val) => setCompSourceType(val as typeof compSourceType)}
                            searchPlaceholder="Tìm nhanh nguồn tin..."
                            options={[
                              { value: 'DIRECT_SURVEY', label: 'Khảo sát trực tiếp' },
                              { value: 'LISTING_PORTAL', label: 'Tin rao đã kiểm chứng' },
                              { value: 'NOTARY_RECORD', label: 'Hợp đồng công chứng' },
                              { value: 'AUCTION', label: 'Kết quả đấu giá' },
                            ]}
                          />
                          <input
                            required
                            type="url"
                            value={compEvidenceUrl}
                            onChange={(e) => setCompEvidenceUrl(e.target.value)}
                            placeholder="URL bằng chứng nguồn tin *"
                            className="vnsg-glass-input rounded-xl px-3 py-2 text-xs"
                          />
                        </div>
                        <textarea
                          required
                          minLength={10}
                          rows={2}
                          value={compSurveyNote}
                          onChange={(e) => setCompSurveyNote(e.target.value)}
                          placeholder="Ghi chú kiểm chứng nguồn tin (≥ 10 ký tự theo TT 31/2024) *"
                          className="vnsg-glass-input mt-2.5 w-full rounded-xl px-3 py-2 text-xs"
                        />
                        <div className="mt-3 flex justify-end">
                          <button
                            type="submit"
                            disabled={busyAction === 'add-comp'}
                            className="vnsg-cobalt-btn rounded-full px-5 py-2 text-xs font-bold"
                          >
                            {busyAction === 'add-comp' ? 'Đang lưu...' : 'Lưu TSSS đạt chuẩn TT 31'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* TAB 4: MULTI-METHOD NO-EXCEL DECIMAL CALCULATION (STAGE 5) */}
                {activeTab === 'calc' && (
                  <div className="space-y-4">
                    <form onSubmit={(e) => void handleEvaluateDecimal(e)} className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-bold text-slate-700">
                            Chọn Phương pháp Thẩm định giá Chuẩn Thông tư 2024
                          </label>
                          <SearchableSelect
                            value={methodCode}
                            onChange={(val) => setMethodCode(val as ValuationMethodCode)}
                            searchPlaceholder="Tìm nhanh phương pháp thẩm định..."
                            buttonClassName="py-2.5 font-bold"
                            options={[
                              {
                                value: 'COMPARISON_RE_TT42',
                                label: '1. Phương pháp So sánh BĐS (TT 32 & TT 42/2024)',
                              },
                              {
                                value: 'COST_REPLACEMENT_TT32',
                                label: '2. Phương pháp Chi phí thay thế MMTB/PTVT (TT 32/2024)',
                              },
                              {
                                value: 'DCF_NAV_ENTERPRISE_TT36',
                                label: '3. Chiết khấu dòng tiền DCF & Doanh nghiệp (TT 36/2024)',
                              },
                              {
                                value: 'ROYALTY_INTANGIBLE_TT37',
                                label: '4. Tiền bản quyền Relief-from-Royalty Vô hình (TT 37/2024)',
                              },
                            ]}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-bold text-slate-700">
                            Diện tích / Số đơn vị
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={subjectArea}
                            onChange={(e) => setSubjectArea(e.target.value)}
                            className="vnsg-glass-input w-full rounded-xl px-3 py-2.5 font-mono text-xs font-bold"
                          />
                        </div>
                      </div>

                      {methodCode === 'COMPARISON_RE_TT42' && (
                        <div className="overflow-x-auto rounded-2xl border border-white/90 bg-white/80 p-3">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                                <th className="p-2">TSSS</th>
                                <th className="p-2">Đơn giá gốc (VNĐ)</th>
                                <th className="p-2">Vị trí (%)</th>
                                <th className="p-2">Thời điểm (%)</th>
                                <th className="p-2">Pháp lý (%)</th>
                                <th className="p-2">Hiện trạng (%)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {compRowsInput.map((row, idx) => (
                                <tr key={row.id} className="border-b border-slate-100">
                                  <td className="p-2 font-bold">{row.title}</td>
                                  <td className="p-2">
                                    <input
                                      type="number"
                                      value={row.rawUnitPriceVnd}
                                      onChange={(e) =>
                                        setCompRowsInput((prev) =>
                                          prev.map((r, i) =>
                                            i === idx ? { ...r, rawUnitPriceVnd: Number(e.target.value) } : r,
                                          ),
                                        )
                                      }
                                      className="vnsg-glass-input w-32 rounded-lg px-2 py-1 font-mono text-xs"
                                    />
                                  </td>
                                  {(['locationAdjPct', 'timeAdjPct', 'legalAdjPct', 'physicalAdjPct'] as const).map(
                                    (field) => (
                                      <td key={field} className="p-2">
                                        <input
                                          type="number"
                                          value={row[field]}
                                          onChange={(e) =>
                                            setCompRowsInput((prev) =>
                                              prev.map((r, i) =>
                                                i === idx ? { ...r, [field]: Number(e.target.value) } : r,
                                              ),
                                            )
                                          }
                                          className="vnsg-glass-input w-16 rounded-lg px-2 py-1 font-mono text-xs"
                                        />
                                      </td>
                                    ),
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {methodCode === 'COST_REPLACEMENT_TT32' && (
                        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/90 bg-white/80 p-4 sm:grid-cols-3">
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Nguyên giá thay thế mới (VNĐ)</label>
                            <input value={costRcn} onChange={(e) => setCostRcn(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Hao mòn vật lý (%)</label>
                            <input value={costPhyDep} onChange={(e) => setCostPhyDep(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Lỗi thời chức năng (%)</label>
                            <input value={costFuncObs} onChange={(e) => setCostFuncObs(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Lỗi thời kinh tế (%)</label>
                            <input value={costEconObs} onChange={(e) => setCostEconObs(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Giá trị đất cộng thêm (VNĐ)</label>
                            <input value={costLand} onChange={(e) => setCostLand(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                        </div>
                      )}

                      {methodCode === 'DCF_NAV_ENTERPRISE_TT36' && (
                        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/90 bg-white/80 p-4 sm:grid-cols-3">
                          <div className="col-span-2 sm:col-span-3">
                            <label className="text-[11px] font-bold text-slate-600">
                              Chuỗi dòng tiền FCFF dự báo 3–10 năm (VNĐ, cách nhau dấu phẩy)
                            </label>
                            <input value={dcfCashflows} onChange={(e) => setDcfCashflows(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">WACC (%)</label>
                            <input value={dcfWacc} onChange={(e) => setDcfWacc(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Tăng trưởng dài hạn g (%)</label>
                            <input value={dcfGrowth} onChange={(e) => setDcfGrowth(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Tỷ lệ sở hữu (%)</label>
                            <input value={dcfSharePct} onChange={(e) => setDcfSharePct(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Tiền &amp; tương đương tiền (VNĐ)</label>
                            <input value={dcfCash} onChange={(e) => setDcfCash(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Nợ vay chịu lãi (VNĐ)</label>
                            <input value={dcfDebt} onChange={(e) => setDcfDebt(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                        </div>
                      )}

                      {methodCode === 'ROYALTY_INTANGIBLE_TT37' && (
                        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/90 bg-white/80 p-4 sm:grid-cols-3">
                          <div className="col-span-2 sm:col-span-3">
                            <label className="text-[11px] font-bold text-slate-600">
                              Doanh thu dự báo gắn TS Vô hình (VNĐ, cách nhau dấu phẩy)
                            </label>
                            <input value={royaltyRevs} onChange={(e) => setRoyaltyRevs(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Tỷ lệ tiền bản quyền (%)</label>
                            <input value={royaltyRate} onChange={(e) => setRoyaltyRate(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Thuế suất TNDN (%)</label>
                            <input value={royaltyTax} onChange={(e) => setRoyaltyTax(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-600">Suất chiết khấu (%)</label>
                            <input value={royaltyDisc} onChange={(e) => setRoyaltyDisc(e.target.value)} className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs" />
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          Giải trình chuyên môn (Bắt buộc ≥ 50 ký tự nếu có cảnh báo ngưỡng TT 32/42/36)
                        </label>
                        <textarea
                          rows={2}
                          value={overrideJustification}
                          onChange={(e) => setOverrideJustification(e.target.value)}
                          placeholder="Nhập lập luận thẩm định viên để nhúng tự động vào Báo cáo kết quả thẩm định giá..."
                          className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>

                      {canEvaluateCalculation && (
                        <button
                          type="submit"
                          disabled={busyAction === 'calc-eval'}
                          className="vnsg-cobalt-btn inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold"
                        >
                          <Calculator className="h-4 w-4" />
                          {busyAction === 'calc-eval'
                            ? 'Đang chạy Engine Decimal...'
                            : 'Chạy Tính toán Decimal & Lưu Phiên bản'}
                        </button>
                      )}
                    </form>

                    {/* Saved Calculation Versions */}
                    {detail.calculationSheets.length > 0 && (
                      <div className="space-y-2.5 pt-2">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          Lịch sử Bảng tính đã lưu (Zero-Reentry)
                        </h3>
                        {calcPagination.pageItems.map((sheet) => {
                          const alerts = Array.isArray(sheet.complianceAlertsJson) ? sheet.complianceAlertsJson : [];
                          return (
                            <div
                              key={sheet.id}
                              className="rounded-2xl border border-white/90 bg-white/85 p-4 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-mono font-extrabold text-[#2f6fed]">
                                    v{sheet.versionNo} • {sheet.methodCode}
                                  </span>
                                  <p className="mt-1 font-mono text-base font-black text-slate-900">
                                    {Number(sheet.concludedTotalValueVnd).toLocaleString('vi-VN')} VNĐ
                                  </p>
                                </div>
                                {sheet.isLocked ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-800">
                                    <Lock className="h-3.5 w-3.5" /> ĐÃ CHỐT (LOCKED)
                                  </span>
                                ) : (
                                  canEvaluateCalculation && (
                                    <button
                                      type="button"
                                      disabled={busyAction === `lock-${sheet.id}`}
                                      onClick={() =>
                                        setConfirmState({
                                          config: {
                                            title: `Xác nhận Chốt Bảng tính v${sheet.versionNo}?`,
                                            description: `Giá trị kết luận ${Number(sheet.concludedTotalValueVnd).toLocaleString('vi-VN')} VNĐ sẽ được khóa bất biến và kế thừa trực tiếp sang Báo cáo & Chứng thư TT 30.`,
                                            confirmLabel: 'Xác nhận Chốt bảng tính',
                                            tone: 'approve',
                                            reasonLabel:
                                              alerts.length > 0
                                                ? 'Giải trình chuyên môn vượt ngưỡng (bắt buộc ≥ 50 ký tự)'
                                                : 'Ghi chú chốt bảng tính (nếu có)',
                                            reasonPlaceholder:
                                              'Nhập giải trình chuyên môn hoặc ghi chú chốt giá trị định giá...',
                                            requireReason: alerts.length > 0,
                                            minReasonLength: alerts.length > 0 ? 50 : 0,
                                            initialReason: overrideJustification,
                                          },
                                          onExecute: async (reason) => {
                                            if (reason) setOverrideJustification(reason);
                                            await handleLockSheet(sheet.id, reason);
                                          },
                                        })
                                      }
                                      className="vnsg-cobalt-btn inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-bold"
                                    >
                                      <Lock className="h-3.5 w-3.5" /> Chốt bảng tính này
                                    </button>
                                  )
                                )}
                              </div>
                              {alerts.length > 0 && (
                                <div className="mt-2 space-y-1 rounded-xl bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-900">
                                  {alerts.map((a) => (
                                    <p key={a.code} className="flex items-start gap-1.5">
                                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                      <span>{a.message}</span>
                                    </p>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        <DataTablePagination
                          totalItems={calcPagination.totalItems}
                          page={calcPagination.page}
                          pageSize={calcPagination.pageSize}
                          onPageChange={calcPagination.setPage}
                          onPageSizeChange={calcPagination.setPageSize}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 5: 3-TIER QA, AUTO-DOC TT30 REPORT & CERTIFICATE ISSUANCE (STAGE 6) */}
                {activeTab === 'qa' && (
                  <div className="space-y-4">
                    {/* Tier 1: AI Compliance Auditor */}
                    <div className="rounded-2xl border border-white/90 bg-white/80 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-[#2f6fed]" />
                          <h3 className="text-xs font-extrabold text-slate-900">
                            Tầng 1 • AI Compliance Auditor (Quét chéo 6 tiêu chí Luật Giá 16/2023)
                          </h3>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction === 'report-preview'}
                            onClick={() => void handleLoadReportPreview()}
                            className="vnsg-glass-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-bold text-slate-700 hover:text-[#2f6fed]"
                          >
                            <FileCheck2 className="h-3.5 w-3.5" />
                            Xem Báo cáo TT 30
                          </button>
                          <button
                            type="button"
                            disabled={busyAction === 'qa-audit'}
                            onClick={() => void handleRunTier1Audit()}
                            className="vnsg-cobalt-btn rounded-full px-4 py-1.5 text-[11px] font-bold"
                          >
                            {busyAction === 'qa-audit' ? 'Đang quét...' : 'Chạy Kiểm định Tầng 1'}
                          </button>
                        </div>
                      </div>

                      {qaAudit && (
                        <div className="mt-3 space-y-2">
                          <p className="text-xs font-extrabold text-[#2f6fed]">
                            Điểm tuân thủ tự động: {qaAudit.scorePct}%
                          </p>
                          {qaAudit.checks.map((ck) => (
                            <div
                              key={ck.code}
                              className={`flex items-start gap-2 rounded-xl p-2.5 text-xs ${
                                ck.passed ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900'
                              }`}
                            >
                              {ck.passed ? (
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                              ) : (
                                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                              )}
                              <div>
                                <p className="font-bold">
                                  {ck.title}{' '}
                                  <span className="font-normal opacity-75">({ck.legalRef})</span>
                                </p>
                                <p className="text-[11px]">{ck.detail}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Tier 2: Independent QC Review (SoD) */}
                    {canApproveTier2(detail.assignedAppraiserId) && (
                      <div className="rounded-2xl border border-white/90 bg-white/80 p-4">
                        <h3 className="text-xs font-extrabold text-slate-900">
                          Tầng 2 • Kiểm soát Chất lượng Độc lập (QA/QC — Tách biệt trách nhiệm SoD)
                        </h3>
                        <textarea
                          rows={2}
                          value={qaComments}
                          onChange={(e) => setQaComments(e.target.value)}
                          className="vnsg-glass-input mt-2 w-full rounded-xl px-3 py-2 text-xs"
                        />
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <div className="w-48">
                              <SearchableSelect
                                value={returnStage}
                                onChange={(val) => setReturnStage(val as VnsgCaseStage)}
                                searchPlaceholder="Tìm bước trả về..."
                                options={[
                                  { value: 'STAGE_2_CHECKLIST_OCR', label: 'Trả về S2 Checklist' },
                                  { value: 'STAGE_3_FIELD_SURVEY', label: 'Trả về S3 Khảo sát' },
                                  { value: 'STAGE_4_MARKET_COMPDB', label: 'Trả về S4 TSSS' },
                                  { value: 'STAGE_5_CALCULATION_AUTODOC', label: 'Trả về S5 Tính giá' },
                                ]}
                              />
                            </div>
                            <button
                              type="button"
                              disabled={busyAction === 'qa-tier2'}
                              onClick={() =>
                                setConfirmState({
                                  config: {
                                    title: `Xác nhận Trả lại hồ sơ về ${STAGE_LABELS[returnStage]}?`,
                                    description: `Hồ sơ ${detail.caseCode} sẽ được chuyển trả về bước ${STAGE_LABELS[returnStage]} kèm thông báo ngay tới chuyên viên thực hiện.`,
                                    confirmLabel: 'Xác nhận Trả lại hồ sơ',
                                    tone: 'reject',
                                    reasonLabel: 'Nguyên do trả lại & yêu cầu chỉnh sửa',
                                    reasonPlaceholder: 'Ghi rõ lỗi cần chỉnh sửa (tối thiểu 5 ký tự)...',
                                    requireReason: true,
                                    minReasonLength: 5,
                                    initialReason: qaComments,
                                  },
                                  onExecute: async (reason) => {
                                    setQaComments(reason);
                                    await handleQaTier2('RETURN_FOR_REVISION', reason);
                                  },
                                })
                              }
                              className="rounded-full bg-rose-100 px-3.5 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-200"
                            >
                              Trả lại hồ sơ
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={busyAction === 'qa-tier2'}
                            onClick={() =>
                              setConfirmState({
                                config: {
                                  title: 'Xác nhận Phê duyệt QA Tầng 2?',
                                  description: `Xác nhận hoàn tất kiểm soát chất lượng độc lập cho hồ sơ ${detail.caseCode} để đủ điều kiện ký số phát hành Chứng thư Tầng 3.`,
                                  confirmLabel: 'Xác nhận Phê duyệt QA',
                                  tone: 'approve',
                                  reasonLabel: 'Nhận xét phê duyệt QA/QC (lưu Nhật ký Hồ sơ)',
                                  reasonPlaceholder: 'Ghi nhận xét kiểm soát chất lượng (tối thiểu 5 ký tự)...',
                                  requireReason: true,
                                  minReasonLength: 5,
                                  initialReason: qaComments,
                                },
                                onExecute: async (reason) => {
                                  setQaComments(reason);
                                  await handleQaTier2('APPROVE_TIER2', reason);
                                },
                              })
                            }
                            className="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            Phê duyệt QA Tầng 2
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Tier 3: Certificate Issuance (NĐ 78/2024 + Law 16/2023 <= 6 months + MFA TOTP) */}
                    {canSignCertificate(detail.assignedAppraiserId) && (
                      <form
                        onSubmit={(e) => void handleIssueCertificate(e)}
                        className="rounded-2xl border border-[#d9be8b]/70 bg-[#faf5eb]/85 p-4"
                      >
                        <h3 className="flex items-center gap-2 text-xs font-extrabold text-[#8c672b]">
                          <Award className="h-4 w-4" />
                          Tầng 3 • Ký số &amp; Phát hành Chứng thư QR Ed25519 (NĐ 78/2024 • Hiệu lực ≤ 6 tháng)
                        </h3>

                        {licenses.length === 0 ? (
                          <p className="mt-2 text-xs text-rose-700">
                            Chưa có Thẻ Thẩm định viên hành nghề. Vui lòng{' '}
                            <Link href="/certificates" className="font-bold underline">
                              đăng ký Thẻ TĐV NĐ 78/2024 tại mục Chứng thư &amp; Pháp chế
                            </Link>{' '}
                            trước khi phát hành Chứng thư.
                          </p>
                        ) : (
                          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div>
                              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                                Thẻ TĐV ký (NĐ 78) *
                              </label>
                              <SearchableSelect
                                value={selectedLicenseId}
                                onChange={setSelectedLicenseId}
                                searchPlaceholder="Tìm nhanh số thẻ TĐV..."
                                options={licenses.map((lic) => ({
                                  value: lic.id,
                                  label: `${lic.licenseNumber} (${lic.status})`,
                                  description: lic.user?.fullName,
                                }))}
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                                Hiệu lực đến (≤ 6 tháng) *
                              </label>
                              <GlassDatePicker
                                required
                                value={certValidUntil}
                                onChange={setCertValidUntil}
                                minDate={detail?.valuationDate ? detail.valuationDate.slice(0, 10) : undefined}
                                maxDate={
                                  detail?.valuationDate
                                    ? (() => {
                                        const maxD = new Date(detail.valuationDate);
                                        maxD.setMonth(maxD.getMonth() + 6);
                                        return maxD.toISOString().slice(0, 10);
                                      })()
                                    : undefined
                                }
                                ariaLabel="Hiệu lực Chứng thư đến ngày"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-700">Mã MFA TOTP 6 số *</label>
                              <input
                                required
                                maxLength={6}
                                value={certMfaTotp}
                                onChange={(e) => setCertMfaTotp(e.target.value.replace(/\D/g, ''))}
                                placeholder="000000"
                                className="vnsg-glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs font-bold"
                              />
                            </div>
                          </div>
                        )}

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              checked={certMasked}
                              onChange={(e) => setCertMasked(e.target.checked)}
                              className="h-4 w-4 rounded"
                            />
                            Ẩn giá trị kết luận trên cổng tra cứu QR công khai
                          </label>
                          <button
                            type="submit"
                            disabled={busyAction === 'issue-cert' || licenses.length === 0}
                            className="vnsg-cobalt-btn rounded-full px-5 py-2 text-xs font-bold disabled:opacity-50"
                          >
                            {busyAction === 'issue-cert' ? 'Đang ký số Ed25519...' : 'Ký số & Phát hành Chứng thư'}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Issued Certificates List */}
                    {detail.certificates.length > 0 && (
                      <div className="space-y-2">
                        {detail.certificates.map((cert) => (
                          <div
                            key={cert.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs"
                          >
                            <div>
                              <p className="font-mono text-sm font-black text-emerald-900">
                                {cert.certificateNumber} • {cert.status}
                              </p>
                              <p className="mt-0.5 text-emerald-800">
                                Mã QR: <strong>{cert.verificationCode}</strong> • Hiệu lực đến:{' '}
                                {cert.validUntil.slice(0, 10)} • Lưu WORM đến:{' '}
                                {cert.wormRetentionUntil.slice(0, 10)}
                              </p>
                            </div>
                            <Link
                              href={`/verify/${encodeURIComponent(cert.verificationCode)}?sig=${encodeURIComponent(cert.qrEd25519Signature)}`}
                              className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
                            >
                              <QrCode className="h-4 w-4" />
                              Mở trang Xác thực QR
                            </Link>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Printable TT 30/2024 Branded Certificate & Report Preview (Học Logo/Header/Footer Tổ chức) */}
                    {reportPreview && (
                      <div
                        style={{
                          borderColor: reportPreview.branding?.accentColorHex ?? '#cbd5e1',
                        }}
                        className="relative overflow-hidden rounded-2xl border-2 bg-white p-6 text-xs text-slate-900 shadow-sm"
                      >
                        {reportPreview.branding?.watermarkText && (
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.05]">
                            <span className="rotate-[-24deg] text-5xl font-black uppercase tracking-[0.2em] text-slate-900">
                              {reportPreview.branding.watermarkText}
                            </span>
                          </div>
                        )}
                        <div
                          style={{
                            borderBottomColor: reportPreview.branding?.accentColorHex ?? '#e2e8f0',
                          }}
                          className={`relative z-10 flex flex-wrap items-start justify-between gap-4 border-b-2 pb-4 ${
                            reportPreview.branding?.logoPosition === 'CENTER'
                              ? 'flex-col items-center text-center'
                              : reportPreview.branding?.logoPosition === 'RIGHT'
                                ? 'flex-row-reverse'
                                : ''
                          }`}
                        >
                          <div
                            className={`flex items-center gap-3 ${
                              reportPreview.branding?.logoPosition === 'CENTER' ? 'flex-col' : ''
                            }`}
                          >
                            {reportPreview.branding?.logoDataUrl && (
                              <Image
                                src={reportPreview.branding.logoDataUrl}
                                alt="Logo tổ chức"
                                width={64}
                                height={64}
                                unoptimized
                                className="h-14 w-auto max-w-[120px] object-contain"
                              />
                            )}
                            <div>
                              <p
                                style={{ color: reportPreview.branding?.primaryColorHex ?? '#1e3a8a' }}
                                className="text-sm font-black uppercase"
                              >
                                {reportPreview.branding?.headerTitle || reportPreview.firm.legalName}
                              </p>
                              {reportPreview.branding?.headerSubtitle && (
                                <p
                                  style={{ color: reportPreview.branding?.accentColorHex ?? '#8c672b' }}
                                  className="text-[11px] font-bold"
                                >
                                  {reportPreview.branding.headerSubtitle}
                                </p>
                              )}
                              <p className="text-[11px] text-slate-500">
                                {reportPreview.branding?.headerAddressLine ||
                                  `MST: ${reportPreview.firm.taxCode} • GCN Bộ Tài chính: ${reportPreview.firm.mofCertificateNo}`}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="no-print vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            In / Xuất PDF chuẩn Tổ chức
                          </button>
                        </div>
                        <h4
                          style={{ color: reportPreview.branding?.primaryColorHex ?? '#0f172a' }}
                          className="relative z-10 mt-4 text-center text-base font-black uppercase"
                        >
                          CHỨNG THƯ &amp; BÁO CÁO KẾT QUẢ THẨM ĐỊNH GIÁ (ZERO-REENTRY)
                        </h4>
                        <p className="relative z-10 text-center text-[11px] text-slate-500">
                          {reportPreview.standardRef} • Mã hồ sơ: {reportPreview.caseInfo.caseCode}
                        </p>
                        <div className="relative z-10 mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
                          <div><strong>Tài sản:</strong> {reportPreview.caseInfo.assetName}</div>
                          <div><strong>Khách hàng:</strong> {reportPreview.caseInfo.clientName}</div>
                          <div><strong>Mục đích:</strong> {reportPreview.caseInfo.valuationPurpose}</div>
                          <div><strong>Thời điểm TĐG:</strong> {reportPreview.caseInfo.valuationDate.slice(0, 10)}</div>
                        </div>
                        {reportPreview.calculation && (
                          <div className="relative z-10 mt-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3">
                            <p className="font-bold text-[#1d4ed8]">
                              Kết quả định giá chốt (v{reportPreview.calculation.versionNo} • {reportPreview.calculation.methodCode}):
                            </p>
                            <p className="mt-1 font-mono text-lg font-black text-slate-900">
                              {Number(reportPreview.calculation.concludedTotalValueVnd).toLocaleString('vi-VN')} VNĐ
                            </p>
                            {reportPreview.calculation.overrideJustification && (
                              <p className="mt-1 text-[11px]">
                                <strong>Giải trình chuyên môn:</strong> {reportPreview.calculation.overrideJustification}
                              </p>
                            )}
                          </div>
                        )}
                        {(reportPreview.branding?.footerLeftText || reportPreview.branding?.footerRightText) && (
                          <div
                            style={{ borderTopColor: reportPreview.branding?.accentColorHex ?? '#e2e8f0' }}
                            className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[10px] font-semibold text-slate-500"
                          >
                            <span>{reportPreview.branding.footerLeftText}</span>
                            <span>{reportPreview.branding.footerRightText}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 6: NHẬT KÝ HỒ SƠ & CHUỖI BĂM WORM 10 NĂM (STAGE 7) */}
                {activeTab === 'worm' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2 rounded-2xl bg-blue-50/80 p-4 text-xs">
                      <div>
                        <p className="flex items-center gap-1.5 font-extrabold text-[#1d4ed8]">
                          <ShieldCheck className="h-4 w-4" />
                          Nhật ký Hồ sơ &amp; Chuỗi băm Bất biến SHA-256 (Lưu trữ WORM 10 năm)
                        </p>
                        <p className="mt-1 text-slate-600">
                          Ghi nhận đầy đủ mọi lượt duyệt, từ chối, miễn trừ, chốt giá trị, ký số và
                          nguyên do thực hiện của hồ sơ — bất biến theo Thông tư 30/2024/TT-BTC.
                        </p>
                      </div>
                      <IconRefreshButton
                        loading={refreshing}
                        title="Làm mới nhật ký hồ sơ"
                        onClick={() => void loadWorkspace(true)}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <div className="relative sm:col-span-2">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          placeholder="Tìm hành động, người thao tác, nguyên do..."
                          className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                        />
                      </div>
                      <GlassDatePicker
                        value={auditFromDate}
                        onChange={setAuditFromDate}
                        placeholder="Từ ngày"
                        ariaLabel="Nhật ký hồ sơ từ ngày"
                      />
                      <GlassDatePicker
                        value={auditToDate}
                        onChange={setAuditToDate}
                        placeholder="Đến ngày"
                        ariaLabel="Nhật ký hồ sơ đến ngày"
                      />
                    </div>

                    {auditPagination.pageItems.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-xs text-slate-500">
                        Chưa có bản ghi nhật ký nào khớp bộ lọc cho hồ sơ này.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {auditPagination.pageItems.map((rec) => (
                          <div
                            key={rec.recordHash}
                            className="rounded-2xl border border-white/90 bg-white/85 p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[11px] font-bold text-[#2f6fed]">
                                  #{rec.sequenceNo} • {rec.action}
                                </span>
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                  {rec.entityType}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-slate-500">
                                {new Date(rec.createdAtIso).toLocaleString('vi-VN')}
                              </span>
                            </div>
                            {rec.actorName && (
                              <p className="mt-1 text-[11px] font-semibold text-slate-800">
                                Thực hiện bởi: {rec.actorName}{' '}
                                {rec.actorRole && (
                                  <span className="font-mono font-normal text-slate-500">
                                    ({rec.actorRole})
                                  </span>
                                )}
                              </p>
                            )}
                            {rec.reason && (
                              <p className="mt-1.5 rounded-xl bg-amber-50/85 px-3 py-1.5 text-[11px] font-medium text-amber-950">
                                Nguyên do / Ghi chú: {rec.reason}
                              </p>
                            )}
                            <p className="mt-1.5 truncate font-mono text-[10px] text-slate-500">
                              <Link2 className="mr-1 inline h-3 w-3 text-[#8c672b]" />
                              prev: {rec.prevHash}
                            </p>
                            <p className="truncate font-mono text-[10px] font-bold text-slate-700">
                              hash: {rec.recordHash}
                            </p>
                          </div>
                        ))}
                        <DataTablePagination
                          totalItems={auditPagination.totalItems}
                          page={auditPagination.page}
                          pageSize={auditPagination.pageSize}
                          onPageChange={auditPagination.setPage}
                          onPageSizeChange={auditPagination.setPageSize}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
      {/* Popup Cảnh báo Chứng từ không hợp lệ / Up sai file cho bước hiện tại (Req 4b) */}
      {mismatchPopup && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
        >
          <div className="vnsg-glass-shell max-h-[90vh] w-full max-w-lg overflow-x-hidden overflow-y-auto rounded-[26px] border-2 border-rose-300 bg-white/95 p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                  <AlertTriangle className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-black text-rose-800 sm:text-base">
                    Cảnh báo: Chứng từ tải lên không hợp lệ!
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    <span className="block">Tệp vừa chọn:</span>
                    <strong className="mt-0.5 block break-all font-mono text-[11px] leading-snug text-slate-800 [overflow-wrap:anywhere]">
                      {mismatchPopup.fileName}
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMismatchPopup(null)}
                className="shrink-0 rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Đóng cảnh báo"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 overflow-hidden rounded-2xl border border-rose-200 bg-rose-50/85 p-4 text-xs text-rose-950">
              <p className="break-words font-bold leading-relaxed [overflow-wrap:anywhere]">
                {mismatchPopup.message}
              </p>
              <div className="grid grid-cols-1 gap-2 pt-1 text-[11px] sm:grid-cols-2">
                <div className="min-w-0 rounded-xl bg-white/95 px-3 py-2">
                  <span className="text-slate-400">Yêu cầu bước này:</span>
                  <p className="mt-0.5 break-words font-bold text-emerald-800 [overflow-wrap:anywhere]">
                    {mismatchPopup.expectedCategory}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl bg-white/95 px-3 py-2">
                  <span className="text-slate-400">Hệ thống nhận diện:</span>
                  <p className="mt-0.5 break-words font-bold text-rose-700 [overflow-wrap:anywhere]">
                    {mismatchPopup.detectedCategory}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMismatchPopup(null)}
                className="vnsg-cobalt-btn rounded-full px-5 py-2 text-xs font-bold"
              >
                Đã hiểu — Tải lại đúng chứng từ hợp lệ
              </button>
            </div>
          </div>
        </div>
      )}
      <ActionConfirmModal
        open={Boolean(confirmState)}
        config={confirmState?.config ?? null}
        busy={Boolean(busyAction)}
        onCancel={() => setConfirmState(null)}
        onConfirm={async (reason, extraValue) => {
          if (!confirmState) return;
          const runner = confirmState.onExecute;
          setConfirmState(null);
          await runner(reason, extraValue);
        }}
      />
    </AppShell>
  );
}

export default function FullValuationCaseWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs font-semibold text-slate-500">
          Đang tải hồ sơ thẩm định giá...
        </div>
      }
    >
      <FullValuationCaseWorkspaceInner />
    </Suspense>
  );
}
