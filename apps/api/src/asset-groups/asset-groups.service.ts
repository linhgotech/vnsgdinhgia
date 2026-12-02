import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CreateAssetGroupDto,
  UpdateAssetGroupDto,
  VnsgUserRole,
} from '@valuos/shared-types';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';

export interface AssetGroupDto {
  id: string;
  tenantId: string | null;
  code: string;
  shortCode: string;
  name: string;
  legalRef: string;
  description: string;
  defaultValuationMethod: string;
  colorHex: string;
  isSystemCore: boolean;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

export const SYSTEM_CORE_ASSET_GROUPS: Array<Omit<AssetGroupDto, 'id' | 'tenantId' | 'updatedAt'>> = [
  {
    code: 'REAL_ESTATE',
    shortCode: 'BĐS',
    name: 'Bất động sản',
    legalRef: 'Thông tư 42/2024/TT-BTC',
    description: 'Đất ở, nhà phố, căn hộ, đất thương mại dịch vụ, bất động sản khu công nghiệp & dự án.',
    defaultValuationMethod: 'COMPARISON_RE_TT42',
    colorHex: '#3B7BF8',
    isSystemCore: true,
    isActive: true,
    sortOrder: 10,
  },
  {
    code: 'MACHINERY',
    shortCode: 'MMTB',
    name: 'Máy móc thiết bị',
    legalRef: 'Thông tư 32/2024/TT-BTC',
    description: 'Dây chuyền sản xuất, thiết bị CNC, máy công trình, hệ thống cơ điện và thiết bị y tế.',
    defaultValuationMethod: 'COST_REPLACEMENT_TT32',
    colorHex: '#8B5CF6',
    isSystemCore: true,
    isActive: true,
    sortOrder: 20,
  },
  {
    code: 'VEHICLE',
    shortCode: 'PTVT',
    name: 'Phương tiện vận tải',
    legalRef: 'Thông tư 32/2024/TT-BTC',
    description: 'Ô tô, xe tải chuyên dụng, tàu thủy, sà lan, đầu kéo và phương tiện vận chuyển thương mại.',
    defaultValuationMethod: 'COST_REPLACEMENT_TT32',
    colorHex: '#0EA5E9',
    isSystemCore: true,
    isActive: true,
    sortOrder: 30,
  },
  {
    code: 'ENTERPRISE',
    shortCode: 'DN',
    name: 'Doanh nghiệp',
    legalRef: 'Thông tư 36/2024/TT-BTC',
    description: 'Thẩm định giá trị doanh nghiệp, cổ phần, vốn góp, M&A theo DCF (FCFF/FCFE) & Tài sản.',
    defaultValuationMethod: 'DCF_NAV_ENTERPRISE_TT36',
    colorHex: '#F59E0B',
    isSystemCore: true,
    isActive: true,
    sortOrder: 40,
  },
  {
    code: 'INTANGIBLE',
    shortCode: 'VH',
    name: 'Tài sản vô hình',
    legalRef: 'Thông tư 37/2024/TT-BTC',
    description: 'Nhãn hiệu, bản quyền phần mềm, bằng sáng chế, quyền khai thác thương mại (Royalty Relief).',
    defaultValuationMethod: 'ROYALTY_INTANGIBLE_TT37',
    colorHex: '#EC4899',
    isSystemCore: true,
    isActive: true,
    sortOrder: 50,
  },
];

@Injectable()
export class AssetGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

  private async ensureSystemGroupsSeeded(): Promise<void> {
    try {
      const coreCount = await this.prisma.vnsgAssetGroup.count({
        where: { isSystemCore: true },
      });
      if (coreCount >= 5) return;

      for (const item of SYSTEM_CORE_ASSET_GROUPS) {
        const exists = await this.prisma.vnsgAssetGroup.findFirst({
          where: { code: item.code, isSystemCore: true },
        });
        if (!exists) {
          await this.prisma.vnsgAssetGroup.create({
            data: {
              tenantId: null,
              ...item,
            },
          });
        }
      }
    } catch {
      // Fallback nếu bảng chưa migrate ở môi trường local test
    }
  }

  public async listForTenant(tenantId: string, includeInactive = false): Promise<AssetGroupDto[]> {
    await this.ensureSystemGroupsSeeded();
    try {
      const rows = await this.prisma.vnsgAssetGroup.findMany({
        where: {
          OR: [{ isSystemCore: true }, { tenantId }],
          ...(includeInactive ? {} : { isActive: true }),
        },
        orderBy: [{ isSystemCore: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      });

      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          tenantId: r.tenantId,
          code: r.code,
          shortCode: r.shortCode,
          name: r.name,
          legalRef: r.legalRef,
          description: r.description,
          defaultValuationMethod: r.defaultValuationMethod,
          colorHex: r.colorHex,
          isSystemCore: r.isSystemCore,
          isActive: r.isActive,
          sortOrder: r.sortOrder,
          updatedAt: r.updatedAt.toISOString(),
        }));
      }
    } catch {
      // fallback to 5 core groups
    }

    return SYSTEM_CORE_ASSET_GROUPS.map((g) => ({
      ...g,
      id: g.code,
      tenantId: null,
      updatedAt: new Date().toISOString(),
    }));
  }

  public async createCustomGroup(
    tenantId: string,
    actor: { userId: string; role: VnsgUserRole },
    dto: CreateAssetGroupDto,
  ): Promise<AssetGroupDto> {
    await this.ensureSystemGroupsSeeded();
    const code = dto.code.trim().toUpperCase();

    const conflict = await this.prisma.vnsgAssetGroup.findFirst({
      where: {
        code,
        OR: [{ isSystemCore: true }, { tenantId }],
      },
    });
    if (conflict) {
      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'ASSET_GROUP_CODE_EXISTS',
        `Mã nhóm tài sản "${code}" đã tồn tại (trùng nhóm chuẩn hệ thống hoặc nhóm riêng của tổ chức).`,
      );
    }

    const created = await this.prisma.vnsgAssetGroup.create({
      data: {
        tenantId,
        code,
        shortCode: dto.shortCode.trim().toUpperCase(),
        name: dto.name.trim(),
        legalRef: dto.legalRef.trim(),
        description: dto.description.trim(),
        defaultValuationMethod: dto.defaultValuationMethod,
        colorHex: dto.colorHex,
        isSystemCore: false,
        isActive: true,
        sortOrder: dto.sortOrder,
        createdByUserId: actor.userId,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'ORGANIZATION',
      entityId: created.id,
      action: 'CUSTOM_ASSET_GROUP_CREATED',
      actorUserId: actor.userId,
      payload: { code: created.code, name: created.name },
    });

    return {
      ...created,
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  public async updateGroup(
    tenantId: string,
    actor: { userId: string; role: VnsgUserRole },
    groupId: string,
    dto: UpdateAssetGroupDto,
  ): Promise<AssetGroupDto> {
    const target = await this.prisma.vnsgAssetGroup.findUnique({ where: { id: groupId } });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'ASSET_GROUP_NOT_FOUND', 'Không tìm thấy nhóm tài sản.');
    }

    const isRoot = actor.role === 'ROOT_ADMIN';
    if (target.isSystemCore && !isRoot) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'ROOT_ADMIN_REQUIRED',
        '5 Nhóm Tài sản chuẩn của hệ thống được bảo vệ — chỉ Root Admin mới có quyền chỉnh sửa hoặc xóa.',
      );
    }
    if (!target.isSystemCore && target.tenantId !== tenantId && !isRoot) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'CROSS_TENANT_ACCESS_DENIED',
        'Bạn chỉ được chỉnh sửa nhóm tài sản thuộc tổ chức của mình.',
      );
    }

    const updated = await this.prisma.vnsgAssetGroup.update({
      where: { id: target.id },
      data: {
        ...(dto.shortCode !== undefined ? { shortCode: dto.shortCode.trim().toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.legalRef !== undefined ? { legalRef: dto.legalRef.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.defaultValuationMethod !== undefined
          ? { defaultValuationMethod: dto.defaultValuationMethod }
          : {}),
        ...(dto.colorHex !== undefined ? { colorHex: dto.colorHex } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: target.isSystemCore ? 'SYSTEM_GOVERNANCE' : 'ORGANIZATION',
      entityId: updated.id,
      action: target.isSystemCore ? 'SYSTEM_ASSET_GROUP_UPDATED' : 'CUSTOM_ASSET_GROUP_UPDATED',
      actorUserId: actor.userId,
      payload: { code: updated.code, name: updated.name, isSystemCore: updated.isSystemCore },
    });

    return { ...updated, updatedAt: updated.updatedAt.toISOString() };
  }

  public async deleteGroup(
    tenantId: string,
    actor: { userId: string; role: VnsgUserRole },
    groupId: string,
  ) {
    const target = await this.prisma.vnsgAssetGroup.findUnique({ where: { id: groupId } });
    if (!target) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'ASSET_GROUP_NOT_FOUND', 'Không tìm thấy nhóm tài sản cần xóa.');
    }

    const isRoot = actor.role === 'ROOT_ADMIN';
    if (target.isSystemCore && !isRoot) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'ROOT_ADMIN_REQUIRED',
        'Không được xóa 5 Nhóm Tài sản chuẩn của hệ thống. Chỉ Root Admin mới có quyền chỉnh sửa hoặc xóa.',
      );
    }
    if (!target.isSystemCore && target.tenantId !== tenantId && !isRoot) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'CROSS_TENANT_ACCESS_DENIED',
        'Bạn chỉ được xóa nhóm tài sản riêng thuộc tổ chức của mình.',
      );
    }

    await this.prisma.vnsgAssetGroup.delete({ where: { id: target.id } });
    await this.shield.appendAuditRecord({
      tenantId,
      entityType: target.isSystemCore ? 'SYSTEM_GOVERNANCE' : 'ORGANIZATION',
      entityId: target.id,
      action: target.isSystemCore ? 'SYSTEM_ASSET_GROUP_DELETED' : 'CUSTOM_ASSET_GROUP_DELETED',
      actorUserId: actor.userId,
      payload: { code: target.code, name: target.name },
    });

    return { deleted: true, code: target.code };
  }
}
