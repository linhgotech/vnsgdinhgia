'use client';

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  FileText,
  UploadCloud,
  Palette,
  Sparkles,
  Download,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  Search,
  ToggleLeft,
  ToggleRight,
  Image as ImageIcon,
  Award,
  Layers,
  AlertTriangle,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { GlassDatePicker } from '@/components/ui/glass-date-picker';
import { IconRefreshButton } from '@/components/ui/icon-refresh-button';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { ActionConfirmModal } from '@/components/ui/action-confirm-modal';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';
import { useRbac } from '@/hooks/use-rbac';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

interface AssetGroupOption {
  code: string;
  shortCode: string;
  name: string;
  legalRef: string;
  isSystemCore: boolean;
}

interface OrgTemplateRow {
  id: string;
  tenantId: string;
  templateCode: string;
  templateName: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  hasFileContent: boolean;
  assetGroupCodes: string[];
  workflowStages: string[];
  usagePurposes: string[];
  ocrMappingFields: string[];
  notes: string | null;
  isActive: boolean;
  updatedAt: string;
}

interface OrgBrandingProfile {
  tenantId: string;
  tenantName: string;
  tenantTaxCode: string;
  tenantCode: string;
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
  certificateSampleMimeType: string | null;
  learnedLayoutJson: Record<string, unknown>;
  updatedAt: string | null;
}

const WORKFLOW_STAGE_OPTIONS: Array<{ code: string; short: string; label: string }> = [
  { code: 'STAGE_1_INTAKE_CONTRACT', short: 'S1', label: 'S1. Tiếp nhận & Hợp đồng' },
  { code: 'STAGE_2_CHECKLIST_OCR', short: 'S2', label: 'S2. Checklist & OCR' },
  { code: 'STAGE_3_FIELD_SURVEY', short: 'S3', label: 'S3. Khảo sát Hiện trường' },
  { code: 'STAGE_4_MARKET_COMPDB', short: 'S4', label: 'S4. GIS & TSSS TT31' },
  { code: 'STAGE_5_CALCULATION_AUTODOC', short: 'S5', label: 'S5. Tính giá & Auto-Doc' },
  { code: 'STAGE_6_QA_SIGNING', short: 'S6', label: 'S6. QA 3 Tầng & Chứng thư' },
  { code: 'STAGE_7_ARCHIVE_FLYWHEEL', short: 'S7', label: 'S7. Lưu trữ WORM 10 Năm' },
];

const USAGE_PURPOSE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: 'THE_CHAP_NGAN_HANG', label: 'Thế chấp vay vốn Ngân hàng' },
  { code: 'MUA_BAN_CHUYEN_NHUONG', label: 'Mua bán & Chuyển nhượng' },
  { code: 'GOP_VON_CO_PHAN_HOA', label: 'Góp vốn / Cổ phần hóa / M&A' },
  { code: 'BAO_CAO_TAI_CHINH_THUE', label: 'Báo cáo tài chính & Kê khai Thuế' },
  { code: 'XU_LY_NO_DAU_GIA', label: 'Xử lý nợ & Đấu giá tài sản' },
  { code: 'TO_TUNG_BOI_THUONG', label: 'Tố tụng & Bồi thường giải tỏa' },
];

const OCR_MAPPING_FIELD_OPTIONS: Array<{ code: string; label: string }> = [
  { code: 'assetName', label: 'Tên tài sản' },
  { code: 'clientName', label: 'Khách hàng yêu cầu' },
  { code: 'taxCode', label: 'Mã số thuế / CCCD' },
  { code: 'soChungNhan', label: 'Số Giấy chứng nhận (Sổ hồng/ĐK)' },
  { code: 'soThua', label: 'Số thửa đất' },
  { code: 'toBanDo', label: 'Tờ bản đồ' },
  { code: 'landAreaM2', label: 'Diện tích đất (m²)' },
  { code: 'floorAreaM2', label: 'Diện tích sàn (m²)' },
  { code: 'addressFull', label: 'Địa chỉ tài sản đầy đủ' },
  { code: 'finalConcludedValueVnd', label: 'Giá trị kết luận Decimal (VNĐ)' },
  { code: 'valuationDate', label: 'Thời điểm thẩm định giá' },
];

const DEFAULT_ASSET_GROUPS: AssetGroupOption[] = [
  { code: 'REAL_ESTATE', shortCode: 'BĐS', name: 'Bất động sản', legalRef: 'TT 42/2024', isSystemCore: true },
  { code: 'MACHINERY', shortCode: 'MMTB', name: 'Máy móc thiết bị', legalRef: 'TT 32/2024', isSystemCore: true },
  { code: 'VEHICLE', shortCode: 'PTVT', name: 'Phương tiện vận tải', legalRef: 'TT 32/2024', isSystemCore: true },
  { code: 'ENTERPRISE', shortCode: 'DN', name: 'Doanh nghiệp', legalRef: 'TT 36/2024', isSystemCore: true },
  { code: 'INTANGIBLE', shortCode: 'VH', name: 'Tài sản vô hình', legalRef: 'TT 37/2024', isSystemCore: true },
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp từ máy người dùng.'));
    reader.readAsDataURL(file);
  });
}

function toggleItem(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export default function OrgTemplatesPage() {
  const { user, isRootAdmin, isOrgOwner } = useRbac();
  const canManageTemplates =
    isRootAdmin ||
    isOrgOwner ||
    user?.role === 'QC_MANAGER' ||
    user?.role === 'LICENSED_APPRAISER';
  const canManageBranding = isRootAdmin || isOrgOwner || user?.role === 'QC_MANAGER';

  const [activeTab, setActiveTab] = useState<'TEMPLATES' | 'BRANDING'>('TEMPLATES');
  const [assetGroups, setAssetGroups] = useState<AssetGroupOption[]>(DEFAULT_ASSET_GROUPS);
  const [templates, setTemplates] = useState<OrgTemplateRow[]>([]);
  const [branding, setBranding] = useState<OrgBrandingProfile | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAssetGroup, setFilterAssetGroup] = useState('ALL');
  const [filterStage, setFilterStage] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Upload Template Form State
  const [templateCode, setTemplateCode] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [selectedAssetGroups, setSelectedAssetGroups] = useState<string[]>(['REAL_ESTATE']);
  const [selectedStages, setSelectedStages] = useState<string[]>(['STAGE_5_CALCULATION_AUTODOC']);
  const [selectedPurposes, setSelectedPurposes] = useState<string[]>(['THE_CHAP_NGAN_HANG']);
  const [selectedOcrFields, setSelectedOcrFields] = useState<string[]>([
    'assetName',
    'soChungNhan',
    'landAreaM2',
    'finalConcludedValueVnd',
  ]);
  const [templateNotes, setTemplateNotes] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Branding Form State
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoPosition, setLogoPosition] = useState<'LEFT' | 'CENTER' | 'RIGHT'>('LEFT');
  const [primaryColorHex, setPrimaryColorHex] = useState('#1E3A8A');
  const [accentColorHex, setAccentColorHex] = useState('#B8821F');
  const [headerTitle, setHeaderTitle] = useState('');
  const [headerSubtitle, setHeaderSubtitle] = useState('');
  const [headerAddressLine, setHeaderAddressLine] = useState('');
  const [footerLeftText, setFooterLeftText] = useState('');
  const [footerRightText, setFooterRightText] = useState('');
  const [watermarkText, setWatermarkText] = useState('');

  // Progress & Feedback (In-app SystemProgressBar ONLY — no browser native bar)
  const [busyPercent, setBusyPercent] = useState(0);
  const [busyLabel, setBusyLabel] = useState('');
  const [busySubLabel, setBusySubLabel] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrgTemplateRow | null>(null);

  const hydrateBrandingForm = useCallback((b: OrgBrandingProfile) => {
    setBranding(b);
    setLogoDataUrl(b.logoDataUrl);
    setLogoPosition(b.logoPosition);
    setPrimaryColorHex(b.primaryColorHex);
    setAccentColorHex(b.accentColorHex);
    setHeaderTitle(b.headerTitle);
    setHeaderSubtitle(b.headerSubtitle);
    setHeaderAddressLine(b.headerAddressLine);
    setFooterLeftText(b.footerLeftText);
    setFooterRightText(b.footerRightText);
    setWatermarkText(b.watermarkText);
  }, []);

  const loadAll = useCallback(async (showBar = false) => {
    if (showBar) setRefreshing(true);
    try {
      const [groupsRes, templatesRes, brandingRes] = await Promise.all([
        vnsgApiRequest<AssetGroupOption[]>('/asset-groups', { suppressGlobalProgress: true }),
        vnsgApiRequest<OrgTemplateRow[]>('/templates', { suppressGlobalProgress: true }),
        vnsgApiRequest<OrgBrandingProfile>('/templates/branding', { suppressGlobalProgress: true }),
      ]);
      if (groupsRes.length > 0) setAssetGroups(groupsRes);
      setTemplates(templatesRes);
      hydrateBrandingForm(brandingRes);
    } catch (err) {
      setBannerError(
        err instanceof VnsgApiError
          ? err.message
          : 'Không thể tải thư viện mẫu biểu của tổ chức.',
      );
    } finally {
      setRefreshing(false);
    }
  }, [hydrateBrandingForm]);

  useEffect(() => {
    if (!user) return;
    void loadAll();
  }, [user, loadAll]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((t) => {
      if (filterAssetGroup !== 'ALL' && !t.assetGroupCodes.includes(filterAssetGroup)) {
        return false;
      }
      if (filterStage !== 'ALL' && !t.workflowStages.includes(filterStage)) {
        return false;
      }
      const day = t.updatedAt.slice(0, 10);
      if (fromDate && day < fromDate) return false;
      if (toDate && day > toDate) return false;
      if (
        q &&
        !`${t.templateCode} ${t.templateName} ${t.fileName} ${t.notes ?? ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [templates, searchQuery, filterAssetGroup, filterStage, fromDate, toDate]);

  const pagination = usePaginatedList(filteredTemplates, 10);

  async function handleCreateTemplate(e: FormEvent) {
    e.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);

    if (!uploadFile) {
      setBannerError('Vui lòng chọn tệp mẫu biểu (.DOCX, .XLSX, .PDF hoặc .HTML) cần tải lên.');
      return;
    }
    if (selectedAssetGroups.length === 0) {
      setBannerError('Vui lòng tích chọn ít nhất 1 Nhóm Tài sản áp dụng.');
      return;
    }
    if (selectedStages.length === 0) {
      setBannerError('Vui lòng tích chọn ít nhất 1 Bước quy trình (S1–S7) phục vụ.');
      return;
    }
    if (selectedPurposes.length === 0) {
      setBannerError('Vui lòng tích chọn ít nhất 1 Mục đích sử dụng.');
      return;
    }

    setIsBusy(true);
    setBusyLabel('Đang đọc & mã hóa tệp mẫu biểu Tổ chức...');
    setBusySubLabel(uploadFile.name);
    setBusyPercent(28);

    try {
      const contentBase64 = await readFileAsBase64(uploadFile);
      setBusyLabel('Đang đăng ký mẫu biểu vào kho riêng biệt của Tổ chức...');
      setBusyPercent(68);

      const cleanCode =
        templateCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_') ||
        `MB_${Date.now().toString().slice(-6)}`;

      const created = await vnsgApiRequest<OrgTemplateRow>('/templates', {
        method: 'POST',
        suppressGlobalProgress: true,
        body: {
          templateCode: cleanCode,
          templateName: templateName.trim(),
          fileName: uploadFile.name,
          mimeType: uploadFile.type || 'application/octet-stream',
          fileSizeBytes: uploadFile.size,
          fileContentBase64: contentBase64,
          assetGroupCodes: selectedAssetGroups,
          workflowStages: selectedStages,
          usagePurposes: selectedPurposes,
          ocrMappingFields: selectedOcrFields,
          notes: templateNotes.trim() || undefined,
        },
      });

      setBusyPercent(100);
      setTemplates((prev) => [created, ...prev]);
      setTemplateCode('');
      setTemplateName('');
      setTemplateNotes('');
      setUploadFile(null);
      setBannerSuccess(
        `Đã lưu mẫu biểu "${created.templateName}" (${created.templateCode}). Hệ thống sẽ tự động gợi ý đúng mẫu này khi xử lý hồ sơ cùng Nhóm Tài sản & Bước quy trình.`,
      );
    } catch (err) {
      setBannerError(
        err instanceof VnsgApiError
          ? err.message
          : 'Không thể lưu mẫu biểu. Vui lòng kiểm tra dung lượng (< 8MB) và thử lại.',
      );
    } finally {
      window.setTimeout(() => {
        setIsBusy(false);
        setBusyPercent(0);
      }, 350);
    }
  }

  async function handleDownloadTemplate(tpl: OrgTemplateRow) {
    setBannerError(null);
    setIsBusy(true);
    setBusyLabel('Đang tải tệp mẫu biểu từ kho bảo mật Tổ chức...');
    setBusySubLabel(tpl.fileName);
    setBusyPercent(55);
    try {
      const data = await vnsgApiRequest<{
        fileName: string;
        mimeType: string;
        fileContentBase64: string | null;
      }>(`/templates/${tpl.id}/download`, { suppressGlobalProgress: true });
      setBusyPercent(100);
      if (!data.fileContentBase64) {
        setBannerError('Mẫu biểu này chưa đính kèm nội dung tệp nhị phân.');
        return;
      }
      const href = data.fileContentBase64.startsWith('data:')
        ? data.fileContentBase64
        : `data:${data.mimeType};base64,${data.fileContentBase64}`;
      const a = document.createElement('a');
      a.href = href;
      a.download = data.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setBannerError(err instanceof VnsgApiError ? err.message : 'Không thể tải xuống mẫu biểu.');
    } finally {
      window.setTimeout(() => {
        setIsBusy(false);
        setBusyPercent(0);
      }, 300);
    }
  }

  async function handleToggleTemplateActive(tpl: OrgTemplateRow) {
    setBannerError(null);
    try {
      const updated = await vnsgApiRequest<OrgTemplateRow>(`/templates/${tpl.id}`, {
        method: 'PATCH',
        suppressGlobalProgress: true,
        body: { isActive: !tpl.isActive },
      });
      setTemplates((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err) {
      setBannerError(err instanceof VnsgApiError ? err.message : 'Không thể cập nhật trạng thái mẫu biểu.');
    }
  }

  async function handleConfirmDeleteTemplate() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBannerError(null);
    try {
      await vnsgApiRequest(`/templates/${target.id}`, {
        method: 'DELETE',
        suppressGlobalProgress: true,
      });
      setTemplates((prev) => prev.filter((row) => row.id !== target.id));
      setBannerSuccess(`Đã xóa mẫu biểu "${target.templateName}" khỏi thư viện tổ chức.`);
    } catch (err) {
      setBannerError(err instanceof VnsgApiError ? err.message : 'Không thể xóa mẫu biểu.');
    }
  }

  async function handleLogoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setBannerError('Logo tổ chức nên nhỏ hơn 1 MB (PNG trong suốt hoặc SVG/JPG).');
      return;
    }
    const dataUrl = await readFileAsBase64(file);
    setLogoDataUrl(dataUrl);
    setBannerSuccess('Đã nạp xem trước Logo Tổ chức. Bấm "Lưu Cấu hình Thương hiệu & Chứng thư" để áp dụng.');
  }

  async function handleAnalyzeSampleCertificate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBannerError(null);
    setBannerSuccess(null);
    setIsBusy(true);
    setBusyLabel('Đang phân tích & học bố cục Header, Footer, Logo, Bảng màu từ file Chứng thư mẫu...');
    setBusySubLabel(file.name);
    setBusyPercent(30);

    try {
      const contentBase64 = await readFileAsBase64(file);
      setBusyPercent(65);
      const updated = await vnsgApiRequest<OrgBrandingProfile>('/templates/branding/analyze-sample', {
        method: 'POST',
        suppressGlobalProgress: true,
        body: {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          contentBase64,
        },
      });
      setBusyPercent(100);
      hydrateBrandingForm(updated);
      setBannerSuccess(
        `Hệ thống đã phân tích & học bố cục từ tệp "${file.name}" (vị trí Logo: ${updated.logoPosition}, màu chủ đạo ${updated.primaryColorHex}). Bạn có thể tinh chỉnh thêm hoặc lưu ngay!`,
      );
    } catch (err) {
      setBannerError(
        err instanceof VnsgApiError
          ? err.message
          : 'Không thể phân tích tệp mẫu chứng thư. Hãy dùng tệp .DOCX, .PDF hoặc ảnh PNG/JPG hợp lệ.',
      );
    } finally {
      window.setTimeout(() => {
        setIsBusy(false);
        setBusyPercent(0);
      }, 400);
    }
  }

  async function handleSaveBranding(e: FormEvent) {
    e.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);
    setIsBusy(true);
    setBusyLabel('Đang lưu Nhận diện thương hiệu & Mẫu Chứng thư riêng của Tổ chức...');
    setBusySubLabel('Áp dụng cho toàn bộ Báo cáo & Chứng thư Stage 5–6');
    setBusyPercent(55);

    try {
      const saved = await vnsgApiRequest<OrgBrandingProfile>('/templates/branding', {
        method: 'PUT',
        suppressGlobalProgress: true,
        body: {
          logoDataUrl,
          logoPosition,
          primaryColorHex,
          accentColorHex,
          headerTitle: headerTitle.trim() || null,
          headerSubtitle: headerSubtitle.trim() || null,
          headerAddressLine: headerAddressLine.trim() || null,
          footerLeftText: footerLeftText.trim() || null,
          footerRightText: footerRightText.trim() || null,
          watermarkText: watermarkText.trim() || null,
          certificateSampleFileName: branding?.certificateSampleFileName ?? null,
          certificateSampleMimeType: branding?.certificateSampleMimeType ?? null,
          learnedLayoutJson: branding?.learnedLayoutJson ?? {},
        },
      });
      setBusyPercent(100);
      hydrateBrandingForm(saved);
      setBannerSuccess(
        'Đã lưu cấu hình Logo, Header, Footer & Bố cục Chứng thư chuẩn của Tổ chức. Mọi Chứng thư & Báo cáo xuất ra từ hệ thống sẽ tự động dùng đúng bố cục này.',
      );
    } catch (err) {
      setBannerError(
        err instanceof VnsgApiError ? err.message : 'Không thể lưu cấu hình thương hiệu tổ chức.',
      );
    } finally {
      window.setTimeout(() => {
        setIsBusy(false);
        setBusyPercent(0);
      }, 350);
    }
  }

  const assetGroupNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of assetGroups) {
      map.set(g.code, g.shortCode || g.name);
    }
    return map;
  }, [assetGroups]);

  return (
    <AppShell
      requireAuth
      title="Thư viện Mẫu biểu & Nhận diện Chứng thư Tổ chức"
      subtitle="Quản trị kho biểu mẫu riêng theo Nhóm Tài sản, Bước quy trình S1–S7 và học bố cục Chứng thư chuẩn của từng Doanh nghiệp TĐG"
      onGlobalSearch={setSearchQuery}
      headerAction={
        <IconRefreshButton
          loading={refreshing}
          title="Làm mới Thư viện Mẫu biểu & Thương hiệu"
          onClick={() => void loadAll(true)}
        />
      }
    >
      <div className="space-y-5">
        {/* In-App Progress Bar */}
        <SystemProgressBar
          visible={isBusy || refreshing}
          progress={isBusy ? busyPercent : undefined}
          label={isBusy ? busyLabel : 'Đang đồng bộ Thư viện Mẫu biểu & Cấu hình Chứng thư Tổ chức...'}
          sublabel={isBusy ? busySubLabel : undefined}
        />

        {bannerSuccess && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{bannerSuccess}</span>
            <button type="button" onClick={() => setBannerSuccess(null)} className="text-emerald-600">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {bannerError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/95 px-4 py-3 text-xs font-bold text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{bannerError}</span>
            <button type="button" onClick={() => setBannerError(null)} className="text-rose-600">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Top Switcher Tabs */}
        <div className="vnsg-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('TEMPLATES')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                activeTab === 'TEMPLATES'
                  ? 'bg-[#2f6fed] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/80'
              }`}
            >
              <FileText className="h-4 w-4" />
              1. Thư viện Mẫu biểu Hồ sơ ({templates.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('BRANDING')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                activeTab === 'BRANDING'
                  ? 'bg-[#2f6fed] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/80'
              }`}
            >
              <Palette className="h-4 w-4" />
              2. Logo &amp; Học Bố cục Chứng thư Tổ chức
            </button>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Cô lập dữ liệu theo Tổ chức: {branding?.tenantCode || user?.tenantCode || 'TENANT'}
          </span>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: ORGANIZATION DOCUMENT TEMPLATE LIBRARY                     */}
        {/* ================================================================= */}
        {activeTab === 'TEMPLATES' && (
          <div className="space-y-5">
            {canManageTemplates && (
              <form
                onSubmit={(e) => void handleCreateTemplate(e)}
                className="vnsg-glass-card space-y-4 rounded-[24px] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
                      <UploadCloud className="h-4 w-4 text-[#2f6fed]" />
                      Tải lên Mẫu biểu riêng của Tổ chức
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Đánh dấu Nhóm Tài sản &amp; Bước quy trình để hệ thống tự động gọi đúng mẫu khi làm hồ sơ và đổ dữ liệu OCR / Decimal.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Mã mẫu biểu (tùy chọn — tự sinh nếu trống)
                    </label>
                    <input
                      value={templateCode}
                      onChange={(e) => setTemplateCode(e.target.value.toUpperCase())}
                      placeholder="VD: MB_BDS_BAOCAO_01"
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Tên mẫu biểu *
                    </label>
                    <input
                      required
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      placeholder="VD: Báo cáo kết quả thẩm định giá BĐS chuẩn Ngân hàng ABC"
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Checkboxes: Asset Groups */}
                <div>
                  <p className="mb-1.5 text-xs font-extrabold text-slate-800">
                    Áp dụng cho Nhóm Tài sản * (được tích nhiều nhóm)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {assetGroups.map((g) => {
                      const checked = selectedAssetGroups.includes(g.code);
                      return (
                        <label
                          key={g.code}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                            checked
                              ? 'border-[#2f6fed] bg-blue-50 text-[#1d4ed8]'
                              : 'border-slate-200 bg-white/80 text-slate-600 hover:border-blue-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedAssetGroups((prev) => toggleItem(prev, g.code))
                            }
                            className="h-3.5 w-3.5 accent-[#2f6fed]"
                          />
                          <span>{g.name}</span>
                          <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                            {g.shortCode}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Checkboxes: Workflow Stages S1-S7 */}
                <div>
                  <p className="mb-1.5 text-xs font-extrabold text-slate-800">
                    Phục vụ Bước quy trình (S1–S7) * — Tự động hiển thị ở bước tương ứng trong hồ sơ
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {WORKFLOW_STAGE_OPTIONS.map((st) => {
                      const checked = selectedStages.includes(st.code);
                      return (
                        <label
                          key={st.code}
                          className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                            checked
                              ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-white/80 text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setSelectedStages((prev) => toggleItem(prev, st.code))}
                            className="h-3.5 w-3.5 accent-emerald-600"
                          />
                          <span className="truncate">{st.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Checkboxes: Usage Purpose & OCR Fields */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-xs font-extrabold text-slate-800">
                      Mục đích sử dụng * (Checklist rõ ràng)
                    </p>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {USAGE_PURPOSE_OPTIONS.map((p) => {
                        const checked = selectedPurposes.includes(p.code);
                        return (
                          <label
                            key={p.code}
                            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold ${
                              checked
                                ? 'border-amber-400 bg-amber-50 text-amber-900'
                                : 'border-slate-200 bg-white/80 text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setSelectedPurposes((prev) => toggleItem(prev, p.code))}
                              className="h-3.5 w-3.5 accent-amber-600"
                            />
                            <span className="truncate">{p.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-extrabold text-slate-800">
                      Trường OCR &amp; Decimal tự động đổ vào mẫu (Auto-fill)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {OCR_MAPPING_FIELD_OPTIONS.map((f) => {
                        const checked = selectedOcrFields.includes(f.code);
                        return (
                          <label
                            key={f.code}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                              checked
                                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                : 'border-slate-200 bg-white/80 text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedOcrFields((prev) => toggleItem(prev, f.code))
                              }
                              className="h-3 w-3 accent-indigo-600"
                            />
                            {f.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* File Drop + Notes + Submit */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Ghi chú hướng dẫn sử dụng mẫu cho Thẩm định viên
                    </label>
                    <input
                      value={templateNotes}
                      onChange={(e) => setTemplateNotes(e.target.value)}
                      placeholder="VD: Dùng khi Ngân hàng yêu cầu phụ lục so sánh 3 cột riêng..."
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Tệp mẫu biểu (.DOCX / .XLSX / .PDF) *
                    </label>
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-3 py-2 text-xs font-bold text-[#1d4ed8] hover:bg-blue-50">
                      <UploadCloud className="h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {uploadFile ? uploadFile.name : 'Chọn tệp mẫu biểu (< 8MB)'}
                      </span>
                      <input
                        type="file"
                        accept=".docx,.doc,.xlsx,.xls,.pdf,.html,.txt"
                        onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="vnsg-cobalt-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold disabled:opacity-60"
                  >
                    <UploadCloud className="h-4 w-4" />
                    Lưu Mẫu biểu vào Thư viện Tổ chức
                  </button>
                </div>
              </form>
            )}

            {/* Template List + Search/Filters + Pagination */}
            <div className="vnsg-glass-card rounded-[24px] p-5">
              <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                <div className="relative lg:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm nhanh theo mã, tên mẫu biểu hoặc tên tệp..."
                    className="vnsg-glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
                  />
                </div>
                <SearchableSelect
                  value={filterAssetGroup}
                  onChange={setFilterAssetGroup}
                  searchPlaceholder="Tìm nhanh nhóm tài sản..."
                  options={[
                    { value: 'ALL', label: 'Mọi nhóm tài sản' },
                    ...assetGroups.map((g) => ({ value: g.code, label: g.name })),
                  ]}
                />
                <SearchableSelect
                  value={filterStage}
                  onChange={setFilterStage}
                  searchPlaceholder="Tìm nhanh bước quy trình..."
                  options={[
                    { value: 'ALL', label: 'Mọi bước quy trình (S1–S7)' },
                    ...WORKFLOW_STAGE_OPTIONS.map((s) => ({ value: s.code, label: s.label })),
                  ]}
                />
                <GlassDatePicker
                  value={fromDate}
                  onChange={setFromDate}
                  placeholder="Từ ngày"
                  ariaLabel="Lọc mẫu biểu từ ngày"
                />
                <GlassDatePicker
                  value={toDate}
                  onChange={setToDate}
                  placeholder="Đến ngày"
                  ariaLabel="Lọc mẫu biểu đến ngày"
                />
              </div>

              {pagination.pageItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
                  <Layers className="mx-auto mb-2 h-7 w-7 text-slate-400" />
                  <p className="text-xs font-bold text-slate-700">
                    Chưa có mẫu biểu nào khớp bộ lọc của Tổ chức.
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Tải lên mẫu Word/Excel/PDF ở biểu mẫu phía trên để hệ thống tự động gọi đúng mẫu tại từng bước làm hồ sơ.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pagination.pageItems.map((tpl) => (
                    <div
                      key={tpl.id}
                      className={`rounded-2xl border p-4 transition ${
                        tpl.isActive
                          ? 'border-white/90 bg-white/85'
                          : 'border-slate-200 bg-slate-100/70 opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-[240px] flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#1d4ed8]">
                              {tpl.templateCode}
                            </span>
                            <h3 className="text-xs font-black text-slate-900">
                              {tpl.templateName}
                            </h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                tpl.isActive
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {tpl.isActive ? 'Đang áp dụng' : 'Tạm ẩn'}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Tệp: <span className="font-semibold text-slate-700">{tpl.fileName}</span> (
                            {Math.max(1, Math.round(tpl.fileSizeBytes / 1024))} KB)
                            {tpl.notes ? ` • ${tpl.notes}` : ''}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {tpl.assetGroupCodes.map((code) => (
                              <span
                                key={code}
                                className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8]"
                              >
                                {assetGroupNameMap.get(code) ?? code}
                              </span>
                            ))}
                            {tpl.workflowStages.map((st) => {
                              const found = WORKFLOW_STAGE_OPTIONS.find((x) => x.code === st);
                              return (
                                <span
                                  key={st}
                                  className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700"
                                >
                                  {found?.short ?? st}
                                </span>
                              );
                            })}
                            {tpl.ocrMappingFields.length > 0 && (
                              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                Auto-fill {tpl.ocrMappingFields.length} trường OCR
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {tpl.hasFileContent && (
                            <button
                              type="button"
                              onClick={() => void handleDownloadTemplate(tpl)}
                              className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-bold text-[#1d4ed8] hover:bg-blue-100"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Tải mẫu
                            </button>
                          )}
                          {canManageTemplates && (
                            <button
                              type="button"
                              onClick={() => void handleToggleTemplateActive(tpl)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                            >
                              {tpl.isActive ? (
                                <>
                                  <ToggleRight className="h-3.5 w-3.5 text-emerald-600" /> Bật
                                </>
                              ) : (
                                <>
                                  <ToggleLeft className="h-3.5 w-3.5 text-slate-400" /> Tắt
                                </>
                              )}
                            </button>
                          )}
                          {canManageBranding && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(tpl)}
                              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Xóa
                            </button>
                          )}
                        </div>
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
        )}

        {/* ================================================================= */}
        {/* TAB 2: ORG LOGO & SAMPLE CERTIFICATE LAYOUT LEARNING              */}
        {/* ================================================================= */}
        {activeTab === 'BRANDING' && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Left Config Form */}
            <form
              onSubmit={(e) => void handleSaveBranding(e)}
              className="vnsg-glass-card space-y-4 rounded-[24px] p-5 xl:col-span-6"
            >
              <div className="border-b border-slate-200/70 pb-3">
                <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
                  <Sparkles className="h-4 w-4 text-amber-600" />
                  Tải Logo &amp; Học Bố cục từ File Mẫu Chứng thư Chuẩn
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Tải lên Chứng thư mẫu (.DOCX/.PDF/ảnh) của công ty bạn — hệ thống tự đọc Header, Footer, vị trí Logo và bảng màu để áp dụng đồng bộ khi xuất Chứng thư &amp; Báo cáo.
                </p>
              </div>

              {/* Sample Certificate Analyzer */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-amber-950">
                      Bước A • Tải File Mẫu Chứng thư để hệ thống tự học bố cục
                    </p>
                    <p className="text-[11px] text-amber-800">
                      {branding?.certificateSampleFileName
                        ? `Đã học từ tệp: ${branding.certificateSampleFileName}`
                        : 'Hỗ trợ .DOCX (tự tách Header/Footer/Theme XML), .PDF, .PNG, .JPG'}
                    </p>
                  </div>
                  <label
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-amber-700 ${
                      !canManageBranding ? 'pointer-events-none opacity-50' : ''
                    }`}
                  >
                    <UploadCloud className="h-4 w-4" />
                    Up mẫu &amp; Học bố cục
                    <input
                      type="file"
                      accept=".docx,.pdf,.png,.jpg,.jpeg,.webp"
                      disabled={!canManageBranding || isBusy}
                      onChange={(e) => void handleAnalyzeSampleCertificate(e)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Logo Upload & Position */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Logo Tổ chức trên Chứng thư
                  </label>
                  <div className="flex items-center gap-2">
                    <label
                      className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-blue-300 bg-blue-50/60 px-3 py-2 text-xs font-bold text-[#1d4ed8] hover:bg-blue-50 ${
                        !canManageBranding ? 'pointer-events-none opacity-50' : ''
                      }`}
                    >
                      <ImageIcon className="h-4 w-4" />
                      {logoDataUrl ? 'Đổi Logo khác' : 'Tải Logo Tổ chức'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        disabled={!canManageBranding}
                        onChange={(e) => void handleLogoPick(e)}
                        className="hidden"
                      />
                    </label>
                    {logoDataUrl && canManageBranding && (
                      <button
                        type="button"
                        onClick={() => setLogoDataUrl(null)}
                        className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-bold text-rose-700"
                      >
                        Gỡ
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Vị trí đặt Logo ở Header
                  </label>
                  <SearchableSelect
                    value={logoPosition}
                    onChange={(v) => setLogoPosition(v as 'LEFT' | 'CENTER' | 'RIGHT')}
                    searchPlaceholder="Chọn vị trí logo..."
                    options={[
                      { value: 'LEFT', label: 'Bên Trái Header (Chuẩn phổ biến)' },
                      { value: 'CENTER', label: 'Căn Giữa trên Tiêu đề' },
                      { value: 'RIGHT', label: 'Bên Phải Header' },
                    ]}
                  />
                </div>
              </div>

              {/* Colors */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Màu chủ đạo thương hiệu
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColorHex}
                      disabled={!canManageBranding}
                      onChange={(e) => setPrimaryColorHex(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300"
                    />
                    <input
                      value={primaryColorHex}
                      disabled={!canManageBranding}
                      onChange={(e) => setPrimaryColorHex(e.target.value)}
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Màu nhấn khung viền / Vàng đồng
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={accentColorHex}
                      disabled={!canManageBranding}
                      onChange={(e) => setAccentColorHex(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300"
                    />
                    <input
                      value={accentColorHex}
                      disabled={!canManageBranding}
                      onChange={(e) => setAccentColorHex(e.target.value)}
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Header & Footer Fields */}
              <div className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Tiêu đề Header (Tên Doanh nghiệp TĐG)
                  </label>
                  <input
                    value={headerTitle}
                    disabled={!canManageBranding}
                    onChange={(e) => setHeaderTitle(e.target.value)}
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Tiêu đề phụ Header
                  </label>
                  <input
                    value={headerSubtitle}
                    disabled={!canManageBranding}
                    onChange={(e) => setHeaderSubtitle(e.target.value)}
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Dòng Địa chỉ / MST / GCN Bộ Tài chính
                  </label>
                  <input
                    value={headerAddressLine}
                    disabled={!canManageBranding}
                    onChange={(e) => setHeaderAddressLine(e.target.value)}
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Chân trang (Footer trái)
                    </label>
                    <input
                      value={footerLeftText}
                      disabled={!canManageBranding}
                      onChange={(e) => setFooterLeftText(e.target.value)}
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Chân trang (Footer phải)
                    </label>
                    <input
                      value={footerRightText}
                      disabled={!canManageBranding}
                      onChange={(e) => setFooterRightText(e.target.value)}
                      className="vnsg-glass-input w-full rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Chữ mờ bảo mật nền (Watermark)
                  </label>
                  <input
                    value={watermarkText}
                    disabled={!canManageBranding}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    className="vnsg-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              {canManageBranding ? (
                <button
                  type="submit"
                  disabled={isBusy}
                  className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Lưu Cấu hình Thương hiệu &amp; Bố cục Chứng thư
                </button>
              ) : (
                <p className="rounded-xl bg-slate-100 px-3 py-2 text-[11px] font-semibold text-slate-600">
                  Chỉ Giám đốc, Phó Giám đốc hoặc Trưởng phòng QA/QC mới có quyền chỉnh sửa nhận diện Chứng thư của tổ chức.
                </p>
              )}
            </form>

            {/* Right Live Branded Certificate Preview */}
            <div className="vnsg-glass-card rounded-[24px] p-5 xl:col-span-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
                  <Award className="h-4 w-4 text-amber-600" />
                  Xem trước Chứng thư theo đúng Bố cục Tổ chức
                </h2>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                  LIVE PREVIEW
                </span>
              </div>

              <div
                className="relative overflow-hidden rounded-2xl bg-white p-6 shadow-md"
                style={{
                  border: `3px double ${accentColorHex}`,
                }}
              >
                {/* Watermark Overlay */}
                {watermarkText && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.06]">
                    <span
                      className="-rotate-25 select-none text-3xl font-black tracking-widest"
                      style={{ color: primaryColorHex }}
                    >
                      {watermarkText}
                    </span>
                  </div>
                )}

                {/* Dynamic Header according to logoPosition */}
                <div
                  className={`relative z-10 flex gap-4 border-b pb-4 ${
                    logoPosition === 'CENTER'
                      ? 'flex-col items-center text-center'
                      : logoPosition === 'RIGHT'
                        ? 'flex-row-reverse items-center justify-between text-left'
                        : 'flex-row items-center text-left'
                  }`}
                  style={{ borderColor: accentColorHex }}
                >
                  {logoDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoDataUrl}
                      alt="Logo Tổ chức"
                      className="h-14 w-14 shrink-0 rounded-xl object-contain"
                    />
                  ) : (
                    <div
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border text-[10px] font-black"
                      style={{ borderColor: accentColorHex, color: primaryColorHex }}
                    >
                      LOGO
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-sm font-black uppercase tracking-tight"
                      style={{ color: primaryColorHex }}
                    >
                      {headerTitle || branding?.tenantName || 'DOANH NGHIỆP THẨM ĐỊNH GIÁ'}
                    </p>
                    <p
                      className="mt-0.5 text-[11px] font-extrabold"
                      style={{ color: accentColorHex }}
                    >
                      {headerSubtitle || 'CHỨNG THƯ THẨM ĐỊNH GIÁ — CHUẨN LUẬT GIÁ 16/2023/QH15'}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {headerAddressLine || 'MST: — • Giấy chứng nhận đủ điều kiện KDDV TĐG'}
                    </p>
                  </div>
                </div>

                {/* Certificate Sample Body */}
                <div className="relative z-10 my-5 space-y-3 text-xs text-slate-700">
                  <div className="text-center">
                    <p
                      className="text-base font-black uppercase tracking-wide"
                      style={{ color: primaryColorHex }}
                    >
                      CHỨNG THƯ THẨM ĐỊNH GIÁ
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      Số: CT-2026-00018 • Hiệu lực tối đa 06 tháng (TT 30/2024/TT-BTC)
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-[11px]">
                    <div>
                      <span className="text-slate-400">Khách hàng:</span>{' '}
                      <strong className="text-slate-800">[Tự đổ từ Hồ sơ]</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">Tài sản TĐG:</span>{' '}
                      <strong className="text-slate-800">[Tự đổ từ OCR S2]</strong>
                    </div>
                    <div className="col-span-2 pt-1">
                      <span className="text-slate-400">Giá trị kết luận (Decimal):</span>{' '}
                      <strong className="font-mono text-sm" style={{ color: primaryColorHex }}>
                        18.450.000.000 VNĐ
                      </strong>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4 pt-3 text-center text-[11px]">
                    <div>
                      <p className="font-bold text-slate-700">THẨM ĐỊNH VIÊN VỀ GIÁ</p>
                      <p className="mt-6 text-[10px] italic text-slate-400">
                        (Ký số Tầng 2 • Số thẻ BTC)
                      </p>
                    </div>
                    <div>
                      <p className="font-bold text-slate-700">ĐẠI DIỆN THEO PHÁP LUẬT</p>
                      <p className="mt-6 text-[10px] italic text-slate-400">
                        (Ký số Ed25519 Tầng 3 • Mã QR)
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div
                  className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[10px] text-slate-500"
                  style={{ borderColor: accentColorHex }}
                >
                  <span>{footerLeftText || 'Lưu trữ bất biến WORM 10 năm'}</span>
                  <span className="font-semibold" style={{ color: primaryColorHex }}>
                    {footerRightText || 'Xác thực chữ ký số Ed25519 qua QR'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Delete Template Confirmation Popup with Reason Textarea */}
      <ActionConfirmModal
        open={Boolean(deleteTarget)}
        config={
          deleteTarget
            ? {
                title: `Xác nhận xóa Mẫu biểu ${deleteTarget.templateCode}?`,
                description: `Mẫu biểu "${deleteTarget.templateName}" sẽ bị gỡ khỏi thư viện của tổ chức.`,
                confirmLabel: 'Xác nhận xóa',
                tone: 'reject',
                reasonLabel: 'Ghi chú nguyên do xóa (nếu có)',
                requireReason: false,
              }
            : null
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          await handleConfirmDeleteTemplate();
        }}
      />
    </AppShell>
  );
}
