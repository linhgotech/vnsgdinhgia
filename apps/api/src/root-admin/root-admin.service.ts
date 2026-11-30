import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CreateManualAuditLogDto,
  CreateSystemModuleDto,
  UpdateOrganizationStatusDto,
  UpdateSystemModuleDto,
  VnsgUserRole,
} from '@valuos/shared-types';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';

export interface SystemModuleDto {
  id: string;
  moduleCode: string;
  moduleName: string;
  category: string;
  routePath: string;
  description: string;
  isEnabled: boolean;
  isCore: boolean;
  sortOrder: number;
  updatedAt: string;
}

const DEFAULT_SYSTEM_MODULES: Array<Omit<SystemModuleDto, 'id' | 'updatedAt'>> = [
  {
    moduleCode: 'MOD_DASHBOARD',
    moduleName: 'Tổng quan Điều hành & SLA',
    category: 'CORE_VALUATION',
    routePath: '/dashboard',
    description: 'Bảng điều khiển chỉ số KPI, biểu đồ 7 giai đoạn, 5 nhóm tài sản và hộp thư điểm nghẽn SLA.',
    isEnabled: true,
    isCore: true,
    sortOrder: 10,
  },
  {
    moduleCode: 'MOD_CASES_7STAGE',
    moduleName: 'Hồ sơ Thẩm định 7 Giai đoạn',
    category: 'CORE_VALUATION',
    routePath: '/cases',
    description: 'Quản lý toàn trình từ Stage 1 tiếp nhận XĐLI đến Stage 7 lưu trữ WORM 10 năm.',
    isEnabled: true,
    isCore: true,
    sortOrder: 20,
  },
  {
    moduleCode: 'MOD_FIELD_PWA',
    moduleName: 'Khảo sát Hiện trường Offline PWA',
    category: 'CORE_VALUATION',
    routePath: '/survey',
    description: 'Check-in GPS thực tế, đóng dấu Watermark SHA-256 ảnh hiện trường và chữ ký dẫn khảo sát.',
    isEnabled: true,
    isCore: false,
    sortOrder: 30,
  },
  {
    moduleCode: 'MOD_COMP_GIS',
    moduleName: 'Kho Tài sản So sánh & Bản đồ GIS',
    category: 'CORE_VALUATION',
    routePath: '/comparables',
    description: 'Truy vấn bán kính PostGIS và quản lý chứng cứ tối thiểu 03 TSSS chuẩn TT 31/2024.',
    isEnabled: true,
    isCore: false,
    sortOrder: 40,
  },
  {
    moduleCode: 'MOD_CALC_DECIMAL',
    moduleName: 'Bảng tính No-Excel 4 Phương pháp Decimal',
    category: 'CORE_VALUATION',
    routePath: '/cases',
    description: 'Động cơ tính giá chính xác tuyệt đối theo TT 32, 36, 37, 42/2024 và cảnh báo ngưỡng tự động.',
    isEnabled: true,
    isCore: true,
    sortOrder: 50,
  },
  {
    moduleCode: 'MOD_CERT_GOVERNANCE',
    moduleName: 'Chứng thư WORM, Pháp chế & Nhân sự',
    category: 'GOVERNANCE',
    routePath: '/certificates',
    description: 'Ký số Chứng thư QR Ed25519, Thẻ TĐV NĐ 78, Danh sách XĐLI Luật Giá 16/2023 và Phân quyền User.',
    isEnabled: true,
    isCore: true,
    sortOrder: 60,
  },
  {
    moduleCode: 'MOD_QR_VERIFY',
    moduleName: 'Cổng Tra cứu QR Chứng thư Công khai',
    category: 'PUBLIC_PORTAL',
    routePath: '/verify',
    description: 'Xác thực chữ ký số Ed25519 Chứng thư thẩm định giá trong 3 giây cho Ngân hàng & Đối tác.',
    isEnabled: true,
    isCore: false,
    sortOrder: 70,
  },
  {
    moduleCode: 'MOD_FAQ_PORTAL',
    moduleName: 'Cổng Câu hỏi Thường gặp (FAQ)',
    category: 'PUBLIC_PORTAL',
    routePath: '/faq',
    description: 'Giải đáp chuẩn mực pháp lý và hướng dẫn sử dụng hệ thống cho người dùng.',
    isEnabled: true,
    isCore: false,
    sortOrder: 80,
  },
];

@Injectable()
export class RootAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

  private async ensureDefaultModulesSeeded(): Promise<void> {
    try {
      const count = await this.prisma.vnsgSystemModule.count();
      if (count > 0) return;
      for (const mod of DEFAULT_SYSTEM_MODULES) {
        await this.prisma.vnsgSystemModule
          .upsert({
            where: { moduleCode: mod.moduleCode },
            update: {},
            create: mod,
          })
          .catch(() => undefined);
      }
    } catch {
      // Fallback sang danh sách mặc định nếu bảng chưa khởi tạo
    }
  }

  public async listModules(onlyEnabled = false): Promise<SystemModuleDto[]> {
    await this.ensureDefaultModulesSeeded();
    try {
      const rows = await this.prisma.vnsgSystemModule.findMany({
        where: onlyEnabled ? { isEnabled: true } : undefined,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          moduleCode: r.moduleCode,
          moduleName: r.moduleName,
          category: r.category,
          routePath: r.routePath,
          description: r.description,
          isEnabled: r.isEnabled,
          isCore: r.isCore,
          sortOrder: r.sortOrder,
          updatedAt: r.updatedAt.toISOString(),
        }));
      }
    } catch {
      // fallback
    }

    return DEFAULT_SYSTEM_MODULES.filter((m) => (!onlyEnabled ? true : m.isEnabled)).map((m) => ({
      ...m,
      id: m.moduleCode,
      updatedAt: new Date().toISOString(),
    }));
  }

  public async createModule(
    tenantId: string,
    actorUserId: string,
    dto: CreateSystemModuleDto,
  ) {
    const code = dto.moduleCode.trim().toUpperCase();
    const existing = await this.prisma.vnsgSystemModule.findUnique({
      where: { moduleCode: code },
    });
    if (existing) {
      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'MODULE_CODE_EXISTS',
        `Mã phân hệ ${code} đã tồn tại trong hệ thống.`,
      );
    }

    const created = await this.prisma.vnsgSystemModule.create({
      data: {
        moduleCode: code,
        moduleName: dto.moduleName.trim(),
        category: dto.category,
        routePath: dto.routePath.trim(),
        description: dto.description.trim(),
        isEnabled: dto.isEnabled,
        isCore: dto.isCore,
        sortOrder: dto.sortOrder,
        updatedByUserId: actorUserId,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'SYSTEM_MODULE',
      entityId: created.id,
      action: 'SYSTEM_MODULE_CREATED',
      actorUserId,
      payload: {
        moduleCode: created.moduleCode,
        moduleName: created.moduleName,
        routePath: created.routePath,
        isEnabled: created.isEnabled,
      },
    });

    return created;
  }

  public async updateModule(
    tenantId: string,
    actorUserId: string,
    moduleId: string,
    dto: UpdateSystemModuleDto,
  ) {
    const target = await this.prisma.vnsgSystemModule.findUnique({
      where: { id: moduleId },
    });
    if (!target) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'SYSTEM_MODULE_NOT_FOUND',
        'Không tìm thấy phân hệ nghiệp vụ cần cập nhật.',
      );
    }

    const updated = await this.prisma.vnsgSystemModule.update({
      where: { id: moduleId },
      data: {
        ...(dto.moduleName !== undefined ? { moduleName: dto.moduleName.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.routePath !== undefined ? { routePath: dto.routePath.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        updatedByUserId: actorUserId,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'SYSTEM_MODULE',
      entityId: updated.id,
      action:
        dto.isEnabled === false
          ? 'SYSTEM_MODULE_DISABLED'
          : dto.isEnabled === true
            ? 'SYSTEM_MODULE_ENABLED'
            : 'SYSTEM_MODULE_UPDATED',
      actorUserId,
      payload: {
        moduleCode: updated.moduleCode,
        moduleName: updated.moduleName,
        isEnabled: updated.isEnabled,
      },
    });

    return updated;
  }

  public async deleteModule(tenantId: string, actorUserId: string, moduleId: string) {
    const target = await this.prisma.vnsgSystemModule.findUnique({
      where: { id: moduleId },
    });
    if (!target) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'SYSTEM_MODULE_NOT_FOUND',
        'Không tìm thấy phân hệ nghiệp vụ cần xóa.',
      );
    }

    await this.prisma.vnsgSystemModule.delete({
      where: { id: moduleId },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'SYSTEM_MODULE',
      entityId: target.id,
      action: 'SYSTEM_MODULE_DELETED',
      actorUserId,
      payload: {
        moduleCode: target.moduleCode,
        moduleName: target.moduleName,
      },
    });

    return { deleted: true, moduleCode: target.moduleCode };
  }

  // ============================================================================
  // CROSS-ORGANIZATION GOVERNANCE (SUPER_ADMIN = VIEW & DISABLE | ROOT_ADMIN = ALL + DELETE)
  // ============================================================================

  public async listAllOrganizations() {
    const tenants = await this.prisma.vnsgTenant.findMany({
      include: {
        _count: {
          select: {
            users: true,
            valuationCases: true,
            certificates: true,
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    return tenants.map((t) => ({
      id: t.id,
      code: t.code,
      legalName: t.legalName,
      taxCode: t.taxCode,
      mofCertificateNo: t.mofCertificateNo,
      planTier: t.planTier,
      isActive: t.isActive,
      usersCount: t._count.users,
      casesCount: t._count.valuationCases,
      certificatesCount: t._count.certificates,
      createdAt: t.createdAt.toISOString(),
    }));
  }

  public async getOrganizationOverview(targetTenantId: string) {
    const tenant = await this.prisma.vnsgTenant.findUnique({
      where: { id: targetTenantId },
      include: {
        users: {
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            isActive: true,
            mfaEnabled: true,
            lastLoginAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        valuationCases: {
          select: {
            id: true,
            caseCode: true,
            assetClass: true,
            assetName: true,
            clientName: true,
            currentStage: true,
            slaDeadlineAt: true,
            finalConcludedValueVnd: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        certificates: {
          select: {
            id: true,
            certificateNumber: true,
            verificationCode: true,
            status: true,
            issuedAt: true,
          },
          orderBy: { issuedAt: 'desc' },
        },
      },
    });

    if (!tenant) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'ORGANIZATION_NOT_FOUND',
        'Không tìm thấy tổ chức trong hệ thống.',
      );
    }

    return {
      organization: {
        id: tenant.id,
        code: tenant.code,
        legalName: tenant.legalName,
        taxCode: tenant.taxCode,
        mofCertificateNo: tenant.mofCertificateNo,
        planTier: tenant.planTier,
        isActive: tenant.isActive,
        createdAt: tenant.createdAt.toISOString(),
      },
      users: tenant.users.map((u) => ({
        ...u,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
      })),
      cases: tenant.valuationCases.map((c) => ({
        ...c,
        slaDeadlineAt: c.slaDeadlineAt.toISOString(),
        finalConcludedValueVnd: c.finalConcludedValueVnd?.toString() ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
      certificates: tenant.certificates.map((cert) => ({
        ...cert,
        issuedAt: cert.issuedAt.toISOString(),
      })),
    };
  }

  public async updateOrganizationStatus(
    actorTenantId: string,
    actor: { userId: string; role: VnsgUserRole },
    targetTenantId: string,
    dto: UpdateOrganizationStatusDto,
  ) {
    const isRoot = actor.role === 'ROOT_ADMIN';
    if (!isRoot && dto.isActive) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'ROOT_ADMIN_REQUIRED',
        'SUPER_ADMIN chỉ có quyền vô hiệu hóa tổ chức, không có quyền kích hoạt lại hoặc xóa.',
      );
    }

    const target = await this.prisma.vnsgTenant.findUnique({ where: { id: targetTenantId } });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'ORGANIZATION_NOT_FOUND', 'Không tìm thấy tổ chức.');
    }

    if (target.id === actorTenantId && !dto.isActive) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'SELF_ORG_LOCKOUT_PREVENTED',
        'Không thể tự vô hiệu hóa tổ chức chứa tài khoản quản trị đang đăng nhập.',
      );
    }

    if (target.code === 'VNSG-DEFAULT' && !isRoot) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'SYSTEM_ORG_PROTECTED',
        'Không thể vô hiệu hóa tổ chức hệ thống lõi VNSG-DEFAULT.',
      );
    }

    const updated = await this.prisma.vnsgTenant.update({
      where: { id: target.id },
      data: { isActive: dto.isActive },
    });

    if (!dto.isActive) {
      await this.prisma.vnsgUser.updateMany({
        where: { tenantId: target.id },
        data: { refreshTokenFamilyHash: null },
      });
    }

    await this.shield.appendAuditRecord({
      tenantId: target.id,
      entityType: 'ORGANIZATION',
      entityId: target.id,
      action: dto.isActive ? 'ORGANIZATION_ENABLED' : 'ORGANIZATION_DISABLED',
      actorUserId: actor.userId,
      payload: {
        actorRole: actor.role,
        tenantCode: target.code,
        legalName: target.legalName,
        reason: dto.reason ?? null,
      },
    });

    return {
      id: updated.id,
      code: updated.code,
      legalName: updated.legalName,
      isActive: updated.isActive,
    };
  }

  public async updateCrossOrgUserStatus(
    actor: { userId: string; role: VnsgUserRole },
    targetTenantId: string,
    targetUserId: string,
    isActive: boolean,
  ) {
    const isRoot = actor.role === 'ROOT_ADMIN';
    if (!isRoot && isActive) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'ROOT_ADMIN_REQUIRED',
        'SUPER_ADMIN chỉ có quyền vô hiệu hóa thành viên, không có quyền kích hoạt lại hoặc xóa.',
      );
    }

    const target = await this.prisma.vnsgUser.findFirst({
      where: { id: targetUserId, tenantId: targetTenantId },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'USER_NOT_FOUND', 'Không tìm thấy thành viên thuộc tổ chức này.');
    }
    if (target.role === 'ROOT_ADMIN' && !isRoot) {
      throw new VnsgDomainException(HttpStatus.FORBIDDEN, 'ROOT_ADMIN_PROTECTED', 'Không thể tác động vào tài khoản Root Admin.');
    }
    if (target.id === actor.userId && !isActive) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'SELF_LOCKOUT_PREVENTED', 'Không thể tự vô hiệu hóa chính mình.');
    }

    const updated = await this.prisma.vnsgUser.update({
      where: { id: target.id },
      data: {
        isActive,
        ...(isActive ? {} : { refreshTokenFamilyHash: null }),
      },
      select: { id: true, email: true, fullName: true, role: true, isActive: true },
    });

    await this.shield.appendAuditRecord({
      tenantId: targetTenantId,
      entityType: 'USER',
      entityId: target.id,
      action: isActive ? 'CROSS_ORG_USER_ENABLED' : 'CROSS_ORG_USER_DISABLED',
      actorUserId: actor.userId,
      payload: { actorRole: actor.role, email: target.email, isActive },
    });

    return updated;
  }

  public async deleteOrganization(
    actorTenantId: string,
    actor: { userId: string; role: VnsgUserRole },
    targetTenantId: string,
  ) {
    if (actor.role !== 'ROOT_ADMIN') {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'ROOT_ADMIN_REQUIRED',
        'Chỉ Root Admin mới có quyền xóa tổ chức khỏi hệ thống.',
      );
    }
    if (targetTenantId === actorTenantId) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'SELF_ORG_DELETE_BLOCKED',
        'Không thể xóa tổ chức quản trị lõi chứa tài khoản Root Admin đang đăng nhập.',
      );
    }

    const target = await this.prisma.vnsgTenant.findUnique({
      where: { id: targetTenantId },
    });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'ORGANIZATION_NOT_FOUND', 'Không tìm thấy tổ chức cần xóa.');
    }

    // Thử xóa toàn bộ dữ liệu phụ thuộc; nếu gặp khóa bất biến WORM 10 năm (Chứng thư / Audit Chain)
    // thì vô hiệu hóa toàn bộ tài khoản + đóng tổ chức an toàn và ghi Audit Log.
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.vnsgNotification.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgApprovalLog.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgCalculationSheet.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgComparableAsset.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgFieldInspection.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgCaseChecklistItem.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgAssetProfile.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgChecklistTemplate.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgValuationCase.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgConflictEntity.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgAppraiserLicense.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgKeyVersion.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgKnowledgeChunk.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgUser.deleteMany({ where: { tenantId: target.id } });
        await tx.vnsgTenant.delete({ where: { id: target.id } });
      });

      await this.shield.appendAuditRecord({
        tenantId: actorTenantId,
        entityType: 'ORGANIZATION',
        entityId: target.id,
        action: 'ORGANIZATION_DELETED_BY_ROOT_ADMIN',
        actorUserId: actor.userId,
        payload: { tenantCode: target.code, legalName: target.legalName, taxCode: target.taxCode },
      });

      return { deleted: true, wormArchived: false, tenantCode: target.code };
    } catch {
      const archivedCode = `DEL-${target.id.slice(0, 8).toUpperCase()}`;
      await this.prisma.vnsgUser.updateMany({
        where: { tenantId: target.id },
        data: { isActive: false, refreshTokenFamilyHash: null },
      });
      await this.prisma.vnsgTenant.update({
        where: { id: target.id },
        data: { isActive: false, code: archivedCode },
      });

      await this.shield.appendAuditRecord({
        tenantId: actorTenantId,
        entityType: 'ORGANIZATION',
        entityId: target.id,
        action: 'ORGANIZATION_PURGED_WORM_LOCKED',
        actorUserId: actor.userId,
        payload: {
          originalCode: target.code,
          archivedCode,
          legalName: target.legalName,
          reason: 'Tổ chức có Chứng thư/Chuỗi Audit WORM 10 năm — đã thu hồi toàn bộ truy cập và lưu đóng băng',
        },
      });

      return { deleted: false, wormArchived: true, tenantCode: target.code };
    }
  }

  // ============================================================================
  // SYSTEM-WIDE & PER-ORGANIZATION AUDIT LOG MANAGEMENT (ROOT_ADMIN ONLY)
  // ============================================================================

  public async listAuditLogs(
    _actorTenantId: string,
    query: {
      tenantId?: string;
      logScope?: string;
      search?: string;
      entityType?: string;
      action?: string;
      actorUserId?: string;
      page?: number;
      pageSize?: number;
    },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = [5, 10, 20, 50].includes(Number(query.pageSize)) ? Number(query.pageSize) : 10;
    const filterTenantId =
      query.tenantId && query.tenantId !== 'ALL' ? query.tenantId : undefined;

    const [rows, users, tenants] = await Promise.all([
      this.prisma.vnsgAuditHashChain.findMany({
        where: {
          ...(filterTenantId ? { tenantId: filterTenantId } : {}),
          ...(query.entityType && query.entityType !== 'ALL' ? { entityType: query.entityType } : {}),
          ...(query.action && query.action !== 'ALL' ? { action: query.action } : {}),
          ...(query.actorUserId && query.actorUserId !== 'ALL' ? { actorUserId: query.actorUserId } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { sequenceNo: 'desc' }],
        take: 600,
      }),
      this.prisma.vnsgUser.findMany({
        select: { id: true, tenantId: true, fullName: true, email: true, role: true },
      }),
      this.prisma.vnsgTenant.findMany({
        select: { id: true, code: true, legalName: true, isActive: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const tenantMap = new Map(tenants.map((t) => [t.id, t]));
    const searchLower = (query.search ?? '').trim().toLowerCase();
    const scope = (query.logScope ?? 'ALL').toUpperCase();

    const mapped = rows
      .map((r) => {
        const actor = r.actorUserId ? userMap.get(r.actorUserId) : null;
        const org = tenantMap.get(r.tenantId);
        const isOrgLog = ['ORGANIZATION', 'VALUATION_CASE', 'CERTIFICATE', 'APPRAISER_LICENSE', 'CONFLICT_ENTITY'].includes(
          r.entityType,
        );
        const isUserLog = ['USER', 'USER_ACCOUNT'].includes(r.entityType);
        return {
          id: r.id,
          tenantId: r.tenantId,
          tenantCode: org?.code ?? 'N/A',
          tenantName: org?.legalName ?? 'Tổ chức hệ thống',
          sequenceNo: Number(r.sequenceNo),
          entityType: r.entityType,
          entityId: r.entityId,
          action: r.action,
          logScope: isOrgLog ? 'ORGANIZATION' : isUserLog ? 'USER' : 'SYSTEM',
          actorUserId: r.actorUserId,
          actorName: actor?.fullName ?? 'Hệ thống tự động',
          actorEmail: actor?.email ?? 'system@vnsg',
          actorRole: actor?.role ?? 'SYSTEM',
          payloadJson: (r.payloadJson ?? {}) as Record<string, unknown>,
          recordHash: r.recordHash,
          prevHash: r.prevHash,
          createdAt: r.createdAt.toISOString(),
        };
      })
      .filter((item) => {
        if (scope === 'USER' && item.logScope !== 'USER' && !item.actorUserId) return false;
        if (scope === 'ORGANIZATION' && item.logScope !== 'ORGANIZATION') return false;
        if (!searchLower) return true;
        const blob = `${item.tenantCode} ${item.tenantName} ${item.action} ${item.entityType} ${item.entityId} ${item.actorName} ${item.actorEmail} ${JSON.stringify(item.payloadJson)}`.toLowerCase();
        return blob.includes(searchLower);
      });

    const availableEntityTypes = Array.from(new Set(rows.map((r) => r.entityType))).sort();
    const availableActions = Array.from(new Set(rows.map((r) => r.action))).sort();

    const total = mapped.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    return {
      items: mapped.slice(start, start + pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
      availableEntityTypes,
      availableActions,
      availableTenants: tenants.map((t) => ({ id: t.id, code: t.code, legalName: t.legalName })),
      availableUsers: users.map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, role: u.role })),
    };
  }

  public async recordManualAuditLog(
    actorTenantId: string,
    actorUserId: string,
    dto: CreateManualAuditLogDto,
  ) {
    const targetTenantId = dto.targetTenantId ?? actorTenantId;
    const entry = await this.shield.appendAuditRecord({
      tenantId: targetTenantId,
      entityType: dto.entityType.trim().toUpperCase(),
      entityId: dto.entityId.trim(),
      action: dto.action.trim().toUpperCase(),
      actorUserId,
      payload: {
        logScope: dto.logScope,
        summary: dto.summary.trim(),
        ...(dto.metadata ?? {}),
        recordedVia: 'ROOT_ADMIN_AUDIT_FORM',
      },
    });

    return {
      sequenceNo: entry.sequenceNo,
      recordHash: entry.recordHash,
      createdAtIso: entry.createdAtIso,
    };
  }
}
