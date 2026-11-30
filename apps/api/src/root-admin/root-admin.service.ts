import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CreateManualAuditLogDto,
  CreateSystemModuleDto,
  UpdateSystemModuleDto,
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
      // Bảng có thể chưa được khởi tạo trên DB cũ -> fallback trả về danh sách mặc định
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

  public async listAuditLogs(
    tenantId: string,
    query: {
      search?: string;
      entityType?: string;
      action?: string;
      page?: number;
      pageSize?: number;
    },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = [5, 10, 20, 50].includes(Number(query.pageSize)) ? Number(query.pageSize) : 10;

    const [rows, users] = await Promise.all([
      this.prisma.vnsgAuditHashChain.findMany({
        where: {
          tenantId,
          ...(query.entityType && query.entityType !== 'ALL' ? { entityType: query.entityType } : {}),
          ...(query.action && query.action !== 'ALL' ? { action: query.action } : {}),
        },
        orderBy: { sequenceNo: 'desc' },
        take: 500,
      }),
      this.prisma.vnsgUser.findMany({
        where: { tenantId },
        select: { id: true, fullName: true, email: true, role: true },
      }),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const searchLower = (query.search ?? '').trim().toLowerCase();

    const mapped = rows
      .map((r) => {
        const actor = r.actorUserId ? userMap.get(r.actorUserId) : null;
        return {
          id: r.id,
          sequenceNo: Number(r.sequenceNo),
          entityType: r.entityType,
          entityId: r.entityId,
          action: r.action,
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
        if (!searchLower) return true;
        const blob = `${item.action} ${item.entityType} ${item.entityId} ${item.actorName} ${item.actorEmail} ${JSON.stringify(item.payloadJson)}`.toLowerCase();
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
    };
  }

  public async recordManualAuditLog(
    tenantId: string,
    actorUserId: string,
    dto: CreateManualAuditLogDto,
  ) {
    const entry = await this.shield.appendAuditRecord({
      tenantId,
      entityType: dto.entityType.trim().toUpperCase(),
      entityId: dto.entityId.trim(),
      action: dto.action.trim().toUpperCase(),
      actorUserId,
      payload: {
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
