import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { CreateComparableAssetDto } from '@valuos/shared-types';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface NearbyComparableRow {
  id: string;
  title: string;
  asset_class: string;
  address_text: string;
  latitude: string;
  longitude: string;
  transaction_price_vnd: string;
  area_or_unit: string;
  unit_price_vnd: string;
  evidence_verified: boolean;
  distance_meters: number;
}

@Injectable()
export class ComparablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  public async createComparable(
    tenantId: string,
    actorUserId: string,
    dto: CreateComparableAssetDto,
  ) {
    if (!dto.evidenceUrl && !dto.evidenceStorageKey) {
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'MISSING_SOURCE_EVIDENCE_TT31',
        'Theo Thông tư 31/2024/TT-BTC, mỗi Tài sản so sánh bắt buộc đính kèm ảnh chụp hoặc URL bằng chứng nguồn tin.',
        'Thông tư 31/2024/TT-BTC',
      );
    }

    const price = new Decimal(dto.transactionPriceVnd);
    const area = new Decimal(dto.areaOrUnit);
    if (price.lte(0) || area.lte(0)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_PRICE_OR_AREA',
        'Giá giao dịch và diện tích/đơn vị tính phải lớn hơn 0.',
      );
    }

    const unitPrice = price.div(area).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    const created = await this.prisma.vnsgComparableAsset.create({
      data: {
        tenantId,
        caseId: dto.caseId,
        assetClass: dto.assetClass,
        title: dto.title,
        addressText: dto.addressText,
        latitude: dto.latitude,
        longitude: dto.longitude,
        transactionPriceVnd: price.toFixed(4),
        areaOrUnit: area.toFixed(4),
        unitPriceVnd: unitPrice.toFixed(4),
        sourceType: dto.sourceType,
        evidenceUrl: dto.evidenceUrl ?? null,
        evidenceStorageKey: dto.evidenceStorageKey ?? null,
        evidenceSurveyNote: dto.evidenceSurveyNote,
        evidenceVerified: true,
        adjustmentsJson: dto.adjustments as object,
        contactVerifiedAt: new Date(dto.contactVerifiedAt),
      },
    });

    await this.prisma.$executeRaw`
      UPDATE vnsg_comparable_assets
      SET location = ST_SetSRID(ST_MakePoint(${dto.longitude}, ${dto.latitude}), 4326)::geography
      WHERE id = ${created.id}::uuid AND tenant_id = ${tenantId}::uuid
    `.catch(() => undefined);

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'COMPARABLE_ASSET',
      entityId: created.id,
      action: 'COMPARABLE_VERIFIED_TT31',
      actorUserId,
      payload: {
        caseId: dto.caseId,
        unitPriceVnd: unitPrice.toFixed(4),
        sourceType: dto.sourceType,
      },
    });

    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['QC_MANAGER', 'LICENSED_APPRAISER', 'ROOT_ADMIN'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId: dto.caseId,
      category: 'COMPARABLE_ADDED',
      severity: 'INFO',
      title: `Đã thêm TSSS có chứng cứ TT 31: ${dto.title}`,
      message: `Đơn giá ${Number(unitPrice.toFixed(0)).toLocaleString('vi-VN')} VNĐ — ${dto.addressText}`,
      targetUrl: `/cases/${dto.caseId}?tab=gis`,
    });

    return created;
  }

  public async findNearbyComparables(
    tenantId: string,
    lat: number,
    lng: number,
    radiusMeters: number = 3000,
    assetClass?: string,
  ): Promise<NearbyComparableRow[]> {
    const safeRadius = Math.min(Math.max(radiusMeters, 100), 50_000);
    if (assetClass) {
      return this.prisma.$queryRaw<NearbyComparableRow[]>`
        SELECT
          id::text,
          title,
          asset_class,
          address_text,
          latitude::text,
          longitude::text,
          transaction_price_vnd::text,
          area_or_unit::text,
          unit_price_vnd::text,
          evidence_verified,
          ST_Distance(
            location,
            ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
          )::float AS distance_meters
        FROM vnsg_comparable_assets
        WHERE tenant_id = ${tenantId}::uuid
          AND asset_class = ${assetClass}
          AND location IS NOT NULL
          AND ST_DWithin(
            location,
            ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
            ${safeRadius}
          )
        ORDER BY distance_meters ASC
        LIMIT 50
      `;
    }

    return this.prisma.$queryRaw<NearbyComparableRow[]>`
      SELECT
        id::text,
        title,
        asset_class,
        address_text,
        latitude::text,
        longitude::text,
        transaction_price_vnd::text,
        area_or_unit::text,
        unit_price_vnd::text,
        evidence_verified,
        ST_Distance(
          location,
          ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
        )::float AS distance_meters
      FROM vnsg_comparable_assets
      WHERE tenant_id = ${tenantId}::uuid
        AND location IS NOT NULL
        AND ST_DWithin(
          location,
          ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
          ${safeRadius}
        )
      ORDER BY distance_meters ASC
      LIMIT 50
    `;
  }
}
