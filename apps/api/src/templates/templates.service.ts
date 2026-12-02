import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AnalyzeCertificateSampleDto,
  CreateOrgTemplateDto,
  UpdateOrgTemplateDto,
  UpsertOrgBrandingDto,
} from '@valuos/shared-types';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';
import { extractTextFromZipXml, verifyFileMagicBytes } from '../checklists/document-ocr-validator';

export interface OrgTemplateDto {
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

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

  private toDto(row: {
    id: string;
    tenantId: string;
    templateCode: string;
    templateName: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    fileContentBase64: string | null;
    assetGroupCodesJson: unknown;
    workflowStagesJson: unknown;
    usagePurposesJson: unknown;
    ocrMappingFieldsJson: unknown;
    notes: string | null;
    isActive: boolean;
    updatedAt: Date;
  }): OrgTemplateDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      templateCode: row.templateCode,
      templateName: row.templateName,
      fileName: row.fileName,
      mimeType: row.mimeType,
      fileSizeBytes: row.fileSizeBytes,
      hasFileContent: Boolean(row.fileContentBase64),
      assetGroupCodes: Array.isArray(row.assetGroupCodesJson) ? (row.assetGroupCodesJson as string[]) : [],
      workflowStages: Array.isArray(row.workflowStagesJson) ? (row.workflowStagesJson as string[]) : [],
      usagePurposes: Array.isArray(row.usagePurposesJson) ? (row.usagePurposesJson as string[]) : [],
      ocrMappingFields: Array.isArray(row.ocrMappingFieldsJson) ? (row.ocrMappingFieldsJson as string[]) : [],
      notes: row.notes,
      isActive: row.isActive,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  public async listTemplates(
    tenantId: string,
    filters?: { assetGroupCode?: string; workflowStage?: string; usagePurpose?: string; onlyActive?: boolean },
  ): Promise<OrgTemplateDto[]> {
    const rows = await this.prisma.vnsgOrgTemplate.findMany({
      where: {
        tenantId,
        ...(filters?.onlyActive ? { isActive: true } : {}),
      },
      orderBy: [{ updatedAt: 'desc' }],
    });

    return rows
      .map((r) => this.toDto(r))
      .filter((t) => {
        if (filters?.assetGroupCode && !t.assetGroupCodes.includes(filters.assetGroupCode.toUpperCase())) {
          return false;
        }
        if (filters?.workflowStage && !t.workflowStages.includes(filters.workflowStage)) {
          return false;
        }
        if (filters?.usagePurpose && !t.usagePurposes.includes(filters.usagePurpose)) {
          return false;
        }
        return true;
      });
  }

  public async createTemplate(
    tenantId: string,
    actorUserId: string,
    dto: CreateOrgTemplateDto,
  ): Promise<OrgTemplateDto> {
    const existing = await this.prisma.vnsgOrgTemplate.findUnique({
      where: { tenantId_templateCode: { tenantId, templateCode: dto.templateCode } },
    });
    if (existing) {
      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'TEMPLATE_CODE_EXISTS',
        `Mã mẫu biểu ${dto.templateCode} đã tồn tại trong thư viện tổ chức của bạn.`,
      );
    }

    const created = await this.prisma.vnsgOrgTemplate.create({
      data: {
        tenantId,
        templateCode: dto.templateCode,
        templateName: dto.templateName,
        fileName: dto.fileName,
        mimeType: dto.mimeType,
        fileSizeBytes: dto.fileSizeBytes,
        fileContentBase64: dto.fileContentBase64 ?? null,
        assetGroupCodesJson: dto.assetGroupCodes as object,
        workflowStagesJson: dto.workflowStages as object,
        usagePurposesJson: dto.usagePurposes as object,
        ocrMappingFieldsJson: dto.ocrMappingFields as object,
        notes: dto.notes ?? null,
        isActive: true,
        createdByUserId: actorUserId,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'ORGANIZATION',
      entityId: created.id,
      action: 'ORG_TEMPLATE_CREATED',
      actorUserId,
      payload: {
        templateCode: created.templateCode,
        templateName: created.templateName,
        assetGroupCodes: dto.assetGroupCodes,
        workflowStages: dto.workflowStages,
      },
    });

    return this.toDto(created);
  }

  public async updateTemplate(
    tenantId: string,
    actorUserId: string,
    templateId: string,
    dto: UpdateOrgTemplateDto,
  ): Promise<OrgTemplateDto> {
    const target = await this.prisma.vnsgOrgTemplate.findFirst({
      where: { id: templateId, tenantId },
    });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'TEMPLATE_NOT_FOUND', 'Không tìm thấy mẫu biểu trong tổ chức.');
    }

    const updated = await this.prisma.vnsgOrgTemplate.update({
      where: { id: target.id },
      data: {
        ...(dto.templateName !== undefined ? { templateName: dto.templateName } : {}),
        ...(dto.assetGroupCodes !== undefined ? { assetGroupCodesJson: dto.assetGroupCodes as object } : {}),
        ...(dto.workflowStages !== undefined ? { workflowStagesJson: dto.workflowStages as object } : {}),
        ...(dto.usagePurposes !== undefined ? { usagePurposesJson: dto.usagePurposes as object } : {}),
        ...(dto.ocrMappingFields !== undefined ? { ocrMappingFieldsJson: dto.ocrMappingFields as object } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'ORGANIZATION',
      entityId: updated.id,
      action: 'ORG_TEMPLATE_UPDATED',
      actorUserId,
      payload: { templateCode: updated.templateCode, isActive: updated.isActive },
    });

    return this.toDto(updated);
  }

  public async deleteTemplate(tenantId: string, actorUserId: string, templateId: string) {
    const target = await this.prisma.vnsgOrgTemplate.findFirst({
      where: { id: templateId, tenantId },
    });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'TEMPLATE_NOT_FOUND', 'Không tìm thấy mẫu biểu cần xóa.');
    }
    await this.prisma.vnsgOrgTemplate.delete({ where: { id: target.id } });
    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'ORGANIZATION',
      entityId: target.id,
      action: 'ORG_TEMPLATE_DELETED',
      actorUserId,
      payload: { templateCode: target.templateCode },
    });
    return { deleted: true, id: target.id };
  }

  public async downloadTemplateContent(tenantId: string, templateId: string) {
    const target = await this.prisma.vnsgOrgTemplate.findFirst({
      where: { id: templateId, tenantId },
    });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'TEMPLATE_NOT_FOUND', 'Không tìm thấy mẫu biểu.');
    }
    return {
      id: target.id,
      templateCode: target.templateCode,
      templateName: target.templateName,
      fileName: target.fileName,
      mimeType: target.mimeType,
      fileContentBase64: target.fileContentBase64,
    };
  }

  // ============================================================================
  // ORGANIZATION BRANDING & CERTIFICATE SAMPLE LAYOUT LEARNING
  // ============================================================================

  public async getBranding(tenantId: string) {
    const [tenant, branding] = await Promise.all([
      this.prisma.vnsgTenant.findUnique({ where: { id: tenantId } }),
      this.prisma.vnsgOrgBranding.findUnique({ where: { tenantId } }),
    ]);

    return {
      tenantId,
      tenantName: tenant?.legalName ?? 'Doanh nghiệp Thẩm định giá',
      tenantTaxCode: tenant?.taxCode ?? '',
      tenantCode: tenant?.code ?? '',
      logoDataUrl: branding?.logoDataUrl ?? null,
      logoPosition: (branding?.logoPosition as 'LEFT' | 'CENTER' | 'RIGHT') ?? 'LEFT',
      primaryColorHex: branding?.primaryColorHex ?? '#1E3A8A',
      accentColorHex: branding?.accentColorHex ?? '#B8821F',
      headerTitle: branding?.headerTitle ?? tenant?.legalName ?? 'CÔNG TY THẨM ĐỊNH GIÁ',
      headerSubtitle:
        branding?.headerSubtitle ?? 'CHỨNG THƯ THẨM ĐỊNH GIÁ — CHUẨN LUẬT GIÁ 16/2023/QH15',
      headerAddressLine:
        branding?.headerAddressLine ??
        `MST: ${tenant?.taxCode ?? '—'} • GCN Đủ điều kiện KDDV TĐG: ${tenant?.mofCertificateNo ?? 'BTC'}`,
      footerLeftText:
        branding?.footerLeftText ?? `${tenant?.legalName ?? 'Tổ chức TĐG'} • Lưu trữ bất biến WORM 10 năm`,
      footerRightText:
        branding?.footerRightText ?? 'Xác thực chữ ký số Ed25519 qua mã QR trên Chứng thư',
      watermarkText: branding?.watermarkText ?? tenant?.code ?? 'VNSG-VERIFIED',
      certificateSampleFileName: branding?.certificateSampleFileName ?? null,
      certificateSampleMimeType: branding?.certificateSampleMimeType ?? null,
      learnedLayoutJson: (branding?.learnedLayoutJson ?? {}) as Record<string, unknown>,
      updatedAt: branding?.updatedAt.toISOString() ?? null,
    };
  }

  public async upsertBranding(
    tenantId: string,
    actorUserId: string,
    dto: UpsertOrgBrandingDto,
  ) {
    await this.prisma.vnsgOrgBranding.upsert({
      where: { tenantId },
      create: {
        tenantId,
        logoDataUrl: dto.logoDataUrl ?? null,
        logoPosition: dto.logoPosition,
        primaryColorHex: dto.primaryColorHex,
        accentColorHex: dto.accentColorHex,
        headerTitle: dto.headerTitle ?? null,
        headerSubtitle: dto.headerSubtitle ?? null,
        headerAddressLine: dto.headerAddressLine ?? null,
        footerLeftText: dto.footerLeftText ?? null,
        footerRightText: dto.footerRightText ?? null,
        watermarkText: dto.watermarkText ?? null,
        certificateSampleFileName: dto.certificateSampleFileName ?? null,
        certificateSampleMimeType: dto.certificateSampleMimeType ?? null,
        learnedLayoutJson: (dto.learnedLayoutJson ?? {}) as object,
        updatedByUserId: actorUserId,
      },
      update: {
        ...(dto.logoDataUrl !== undefined ? { logoDataUrl: dto.logoDataUrl } : {}),
        logoPosition: dto.logoPosition,
        primaryColorHex: dto.primaryColorHex,
        accentColorHex: dto.accentColorHex,
        ...(dto.headerTitle !== undefined ? { headerTitle: dto.headerTitle } : {}),
        ...(dto.headerSubtitle !== undefined ? { headerSubtitle: dto.headerSubtitle } : {}),
        ...(dto.headerAddressLine !== undefined ? { headerAddressLine: dto.headerAddressLine } : {}),
        ...(dto.footerLeftText !== undefined ? { footerLeftText: dto.footerLeftText } : {}),
        ...(dto.footerRightText !== undefined ? { footerRightText: dto.footerRightText } : {}),
        ...(dto.watermarkText !== undefined ? { watermarkText: dto.watermarkText } : {}),
        ...(dto.certificateSampleFileName !== undefined
          ? { certificateSampleFileName: dto.certificateSampleFileName }
          : {}),
        ...(dto.certificateSampleMimeType !== undefined
          ? { certificateSampleMimeType: dto.certificateSampleMimeType }
          : {}),
        ...(dto.learnedLayoutJson !== undefined
          ? { learnedLayoutJson: dto.learnedLayoutJson as object }
          : {}),
        updatedByUserId: actorUserId,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'ORGANIZATION',
      entityId: tenantId,
      action: 'ORG_BRANDING_UPDATED',
      actorUserId,
      payload: {
        logoPosition: dto.logoPosition,
        primaryColorHex: dto.primaryColorHex,
        accentColorHex: dto.accentColorHex,
      },
    });

    return this.getBranding(tenantId);
  }

  /**
   * Phân tích & Học bố cục từ file Mẫu Chứng thư chuẩn của Tổ chức (.docx / .pdf / ảnh):
   * - Với .docx (OOXML): đọc trực tiếp word/header*.xml, word/footer*.xml, word/theme/theme1.xml
   *   để học chính xác tiêu đề header, nội dung footer, bảng màu thương hiệu và vị trí logo!
   * - Với .pdf / ảnh: xác thực chữ ký tệp, lưu hồ sơ mẫu và trích xuất metadata bố cục chuẩn.
   */
  public async analyzeCertificateSample(
    tenantId: string,
    actorUserId: string,
    dto: AnalyzeCertificateSampleDto,
  ) {
    const cleanedB64 = dto.contentBase64.includes(',')
      ? dto.contentBase64.split(',').pop() ?? ''
      : dto.contentBase64;
    const buffer = Buffer.from(cleanedB64, 'base64');

    if (!verifyFileMagicBytes(buffer, dto.mimeType, dto.fileName)) {
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_CERTIFICATE_SAMPLE',
        'Tệp mẫu chứng thư không hợp lệ. Vui lòng chọn đúng tệp .DOCX, .PDF, .PNG hoặc .JPG chuẩn.',
      );
    }

    const current = await this.getBranding(tenantId);
    let headerLines = '';
    let footerLines = '';
    let detectedPrimary = current.primaryColorHex;
    let detectedAccent = current.accentColorHex;
    let detectedLogoPosition: 'LEFT' | 'CENTER' | 'RIGHT' = current.logoPosition;

    const lowerName = dto.fileName.toLowerCase();
    if (lowerName.endsWith('.docx') || dto.mimeType.includes('wordprocessingml')) {
      headerLines = extractTextFromZipXml(buffer, /^word\/header\d*\.xml$/i);
      footerLines = extractTextFromZipXml(buffer, /^word\/footer\d*\.xml$/i);
      const themeXml = extractTextFromZipXml(buffer, /^word\/theme\/theme1\.xml$/i);
      const headerXmlRaw = buffer.toString('latin1');
      if (/jc\s+w:val="center"/i.test(headerXmlRaw)) detectedLogoPosition = 'CENTER';
      else if (/jc\s+w:val="right"/i.test(headerXmlRaw)) detectedLogoPosition = 'RIGHT';
      else detectedLogoPosition = 'LEFT';

      const colorMatches = Array.from(themeXml.matchAll(/([0-9A-F]{6})/g))
        .map((m) => `#${m[1]}`)
        .filter((hex) => hex !== '#FFFFFF' && hex !== '#000000');
      if (colorMatches[0]) detectedPrimary = colorMatches[0];
      if (colorMatches[1]) detectedAccent = colorMatches[1];
    }

    const learnedHeaderTitle =
      headerLines.split(/\s{2,}|\n/).find((s) => s.trim().length >= 5)?.trim().slice(0, 200) ||
      current.headerTitle;
    const learnedFooterLeft = footerLines.trim().slice(0, 220) || current.footerLeftText;

    const learnedLayoutJson = {
      analyzedAtIso: new Date().toISOString(),
      sourceFileName: dto.fileName,
      sourceMimeType: dto.mimeType,
      sourceFileSizeBytes: buffer.length,
      logoPosition: detectedLogoPosition,
      headerExtracted: Boolean(headerLines),
      footerExtracted: Boolean(footerLines),
      borderStyle: 'DOUBLE_GOLD_FRAME',
      headerLayout: detectedLogoPosition === 'CENTER' ? 'STACKED_CENTER' : 'SPLIT_HORIZONTAL',
      footerLayout: 'TWO_COLUMN_SIGNATURE_BAR',
    };

    return this.upsertBranding(tenantId, actorUserId, {
      logoDataUrl: current.logoDataUrl,
      logoPosition: detectedLogoPosition,
      primaryColorHex: detectedPrimary,
      accentColorHex: detectedAccent,
      headerTitle: learnedHeaderTitle,
      headerSubtitle: current.headerSubtitle,
      headerAddressLine: current.headerAddressLine,
      footerLeftText: learnedFooterLeft,
      footerRightText: current.footerRightText,
      watermarkText: current.watermarkText,
      certificateSampleFileName: dto.fileName,
      certificateSampleMimeType: dto.mimeType,
      learnedLayoutJson,
    });
  }
}
