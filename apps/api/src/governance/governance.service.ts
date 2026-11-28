import { HttpStatus, Injectable } from '@nestjs/common';
import type { CreateAppraiserLicenseDto, CreateConflictEntityDto } from '@valuos/shared-types';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';

@Injectable()
export class GovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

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
