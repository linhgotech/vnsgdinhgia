import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AdminCreateUserDto,
  AdminUpdateUserDto,
  CreateAppraiserLicenseDto,
  CreateConflictEntityDto,
  VnsgUserRole,
} from '@valuos/shared-types';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';

export interface GovernanceActorContext {
  userId: string;
  role: VnsgUserRole;
}

@Injectable()
export class GovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

  public async listUsers(tenantId: string) {
    return this.prisma.vnsgUser.findMany({
      where: { tenantId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        mfaEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        appraiserLicenses: {
          select: {
            id: true,
            licenseNumber: true,
            status: true,
            validTo: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }],
    });
  }

  public async createUser(
    tenantId: string,
    actor: GovernanceActorContext,
    dto: AdminCreateUserDto,
  ) {
    if (dto.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'PRIVILEGE_ESCALATION_BLOCKED',
        'Chỉ Quản trị Hệ thống Cấp cao (SUPER_ADMIN) mới có quyền cấp vai trò SUPER_ADMIN.',
      );
    }

    const emailLower = dto.email.trim().toLowerCase();
    const existing = await this.prisma.vnsgUser.findFirst({
      where: { email: emailLower },
      select: { id: true },
    });
    if (existing) {
      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'EMAIL_ALREADY_REGISTERED',
        'Địa chỉ Gmail này đã tồn tại trên hệ thống ĐỊNH GIÁ Toàn Trình.',
      );
    }

    const passwordHash = this.shield.crypto.hashPassword(dto.password);
    const created = await this.prisma.vnsgUser.create({
      data: {
        tenantId,
        email: emailLower,
        fullName: dto.fullName.trim(),
        role: dto.role,
        passwordHash,
        isActive: true,
      },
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
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'USER',
      entityId: created.id,
      action: 'USER_CREATED_BY_ADMIN',
      actorUserId: actor.userId,
      payload: {
        email: created.email,
        role: created.role,
      },
    });

    return created;
  }

  public async updateUser(
    tenantId: string,
    actor: GovernanceActorContext,
    targetUserId: string,
    dto: AdminUpdateUserDto,
  ) {
    const target = await this.prisma.vnsgUser.findFirst({
      where: { id: targetUserId, tenantId },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!target) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'USER_NOT_FOUND',
        'Không tìm thấy tài khoản người dùng trong tổ chức.',
      );
    }

    if (
      (target.role === 'SUPER_ADMIN' || dto.role === 'SUPER_ADMIN') &&
      actor.role !== 'SUPER_ADMIN'
    ) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'PRIVILEGE_ESCALATION_BLOCKED',
        'Chỉ Quản trị Hệ thống Cấp cao (SUPER_ADMIN) mới được phép thay đổi quyền SUPER_ADMIN.',
      );
    }

    if (
      target.id === actor.userId &&
      (dto.isActive === false || (dto.role !== undefined && dto.role !== target.role))
    ) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'SELF_LOCKOUT_PREVENTED',
        'Không thể tự khóa hoặc tự hạ cấp quyền tài khoản quản trị đang đăng nhập.',
      );
    }

    const shouldRevokeSessions =
      dto.isActive === false ||
      (dto.role !== undefined && dto.role !== target.role) ||
      dto.newPassword !== undefined;

    const updated = await this.prisma.vnsgUser.update({
      where: { id: target.id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.newPassword !== undefined
          ? { passwordHash: this.shield.crypto.hashPassword(dto.newPassword) }
          : {}),
        ...(shouldRevokeSessions ? { refreshTokenFamilyHash: null } : {}),
      },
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
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'USER',
      entityId: updated.id,
      action: 'USER_RBAC_UPDATED',
      actorUserId: actor.userId,
      payload: {
        previousRole: target.role,
        newRole: updated.role,
        previousActive: target.isActive,
        newActive: updated.isActive,
        passwordRotated: Boolean(dto.newPassword),
      },
    });

    return updated;
  }

  public async listLicenses(tenantId: string) {
    return this.prisma.vnsgAppraiserLicense.findMany({
      where: { tenantId },
      include: { user: { select: { id: true, fullName: true, email: true, role: true } } },
      orderBy: { validTo: 'desc' },
    });
  }

  public async createLicense(
    tenantId: string,
    actorUserId: string,
    dto: CreateAppraiserLicenseDto,
  ) {
    const validFrom = new Date(dto.validFromIso);
    const validTo = new Date(dto.validToIso);
    if (validTo <= validFrom) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_LICENSE_DATES',
        'Ngày hết hạn thẻ TĐV phải sau ngày có hiệu lực.',
      );
    }

    const created = await this.prisma.vnsgAppraiserLicense.create({
      data: {
        tenantId,
        userId: actorUserId,
        licenseNumber: dto.licenseNumber.toUpperCase(),
        mofRegistrationYear: dto.mofRegistrationYear,
        issuedDate: new Date(dto.issuedDateIso),
        validFrom,
        validTo,
        status: validTo < new Date() ? 'EXPIRED' : 'ACTIVE',
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'APPRAISER_LICENSE',
      entityId: created.id,
      action: 'LICENSE_REGISTERED_ND78',
      actorUserId,
      payload: {
        licenseNumber: created.licenseNumber,
        validTo: validTo.toISOString(),
      },
    });

    return created;
  }

  public async listConflicts(tenantId: string) {
    const rows = await this.prisma.vnsgConflictEntity.findMany({
      where: { tenantId, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      entityName: r.entityName,
      identifierType: r.identifierType,
      identifierHashPreview: `${r.identifierHash.slice(0, 10)}...`,
      conflictCategory: r.conflictCategory,
      legalReason: r.legalReason,
      createdAt: r.createdAt,
    }));
  }

  public async createConflict(
    tenantId: string,
    actorUserId: string,
    dto: CreateConflictEntityDto,
  ) {
    const identifierHash = this.shield.crypto.deterministicLookupHash(dto.identifierValue, tenantId);
    const identifierEncrypted = this.shield.crypto.encryptField(
      dto.identifierValue,
      tenantId,
      'conflict:identifier',
    );

    const created = await this.prisma.vnsgConflictEntity.create({
      data: {
        tenantId,
        entityName: dto.entityName,
        identifierType: dto.identifierType,
        identifierHash,
        identifierEncrypted,
        conflictCategory: dto.conflictCategory,
        legalReason: dto.legalReason,
        isActive: true,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'CONFLICT_ENTITY',
      entityId: created.id,
      action: 'CONFLICT_ENTITY_ADDED_LAW16',
      actorUserId,
      payload: {
        entityName: created.entityName,
        conflictCategory: created.conflictCategory,
      },
    });

    return {
      id: created.id,
      entityName: created.entityName,
      identifierType: created.identifierType,
      conflictCategory: created.conflictCategory,
      legalReason: created.legalReason,
      createdAt: created.createdAt,
    };
  }
}
