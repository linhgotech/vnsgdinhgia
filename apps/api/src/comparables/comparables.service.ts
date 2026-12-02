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

export interface VietnamGeocodeCandidate {
  displayName: string;
  latitude: number;
  longitude: number;
  street: string;
  ward: string;
  district: string;
  province: string;
  source: 'OPENSTREETMAP_NOMINATIM';
}

export interface VietnamReverseGeocodeResult {
  latitude: number;
  longitude: number;
  street: string;
  ward: string;
  district: string;
  province: string;
  fullAddress: string;
  source: 'OPENSTREETMAP_NOMINATIM';
}

@Injectable()
export class ComparablesService {
  private readonly geocodeCache = new Map<string, { expiresAt: number; data: VietnamGeocodeCandidate[] }>();
  private readonly reverseCache = new Map<string, { expiresAt: number; data: VietnamReverseGeocodeResult }>();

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

  /**
   * Tìm kiếm tọa độ thực tế tại Việt Nam qua OpenStreetMap Nominatim (100% dữ liệu thực — không suy diễn/mô phỏng)
   */
  public async geocodeVietnamAddress(query: string): Promise<VietnamGeocodeCandidate[]> {
    const cleaned = query.trim();
    if (cleaned.length < 3) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'GEOCODE_QUERY_TOO_SHORT',
        'Vui lòng nhập tối thiểu 3 ký tự tên đường, phường/xã hoặc địa chỉ để tìm kiếm bản đồ thực tế.',
      );
    }

    const cacheKey = cleaned.toLowerCase();
    const cached = this.geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=vn&accept-language=vi&limit=6&q=${encodeURIComponent(cleaned)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'DinhGiaTuDongToanTrinh/2.0 (https://dinhgia.lamthutuc.vn)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        throw new Error(`NOMINATIM_HTTP_${res.status}`);
      }
      const rows = (await res.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
        address?: Record<string, string>;
      }>;

      const mapped: VietnamGeocodeCandidate[] = rows
        .map((r) => {
          const a = r.address ?? {};
          const street = [a.house_number, a.road ?? a.pedestrian ?? a.residential]
            .filter(Boolean)
            .join(' ');
          const ward = a.suburb ?? a.quarter ?? a.village ?? a.town ?? '';
          const district = a.city_district ?? a.county ?? a.district ?? '';
          const province = a.city ?? a.state ?? '';
          return {
            displayName: r.display_name ?? '',
            latitude: Number(r.lat),
            longitude: Number(r.lon),
            street,
            ward,
            district,
            province,
            source: 'OPENSTREETMAP_NOMINATIM' as const,
          };
        })
        .filter((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude));

      this.geocodeCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000, data: mapped });
      return mapped;
    } catch {
      throw new VnsgDomainException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'GIS_GEOCODE_UNAVAILABLE',
        'Dịch vụ tra cứu địa chỉ OpenStreetMap Nominatim tạm gián đoạn. Vui lòng thử lại hoặc chọn trực tiếp điểm trên bản đồ.',
      );
    }
  }

  /**
   * Reverse Geocoding thực tế từ tọa độ GPS WGS84 -> Tên đường, Phường/Xã, Quận/Huyện, Tỉnh/TP
   */
  public async reverseGeocodeVietnam(lat: number, lng: number): Promise<VietnamReverseGeocodeResult> {
    const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    const cached = this.reverseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=vi&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'DinhGiaTuDongToanTrinh/2.0 (https://dinhgia.lamthutuc.vn)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        throw new Error(`NOMINATIM_REVERSE_HTTP_${res.status}`);
      }
      const json = (await res.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };
      const a = json.address ?? {};
      const street = [a.house_number, a.road ?? a.pedestrian ?? a.residential ?? a.neighbourhood]
        .filter(Boolean)
        .join(' ') || 'Chưa xác định tên đường';
      const ward = a.suburb ?? a.quarter ?? a.village ?? a.hamlet ?? a.town ?? '';
      const district = a.city_district ?? a.county ?? a.district ?? '';
      const province = a.city ?? a.state ?? '';

      const result: VietnamReverseGeocodeResult = {
        latitude: lat,
        longitude: lng,
        street,
        ward: [ward, district].filter(Boolean).join(', ') || 'Đang xác định phường/xã',
        district,
        province: province || 'Việt Nam',
        fullAddress: json.display_name ?? `${street}, ${ward}, ${province}`,
        source: 'OPENSTREETMAP_NOMINATIM',
      };
      this.reverseCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000, data: result });
      return result;
    } catch {
      throw new VnsgDomainException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'GIS_REVERSE_GEOCODE_UNAVAILABLE',
        'Không thể tra cứu địa chỉ thực tế từ tọa độ lúc này. Hệ thống vẫn giữ nguyên tọa độ GPS WGS84 thực tế.',
      );
    }
  }
}
