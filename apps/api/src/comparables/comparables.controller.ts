import { Body, Controller, Get, HttpStatus, Post, Query, Req, UseGuards } from '@nestjs/common';
import { CreateComparableAssetSchema } from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { ComparablesService } from './comparables.service';

@Controller('comparables')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class ComparablesController {
  constructor(private readonly comparablesService: ComparablesService) {}

  @Get('geocode')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR', 'DEPUTY_DIRECTOR')
  public async geocode(@Query('q') q = '') {
    const rows = await this.comparablesService.geocodeVietnamAddress(q);
    return buildSuccessEnvelope(rows);
  }

  @Get('reverse-geocode')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR', 'DEPUTY_DIRECTOR')
  public async reverseGeocode(@Query('lat') latStr: string, @Query('lng') lngStr: string) {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_COORDINATES',
        'Tọa độ WGS84 không hợp lệ.',
      );
    }
    const info = await this.comparablesService.reverseGeocodeVietnam(lat, lng);
    return buildSuccessEnvelope(info);
  }

  @Get('nearby')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR', 'DEPUTY_DIRECTOR')
  public async nearby(
    @Req() req: VnsgAuthenticatedRequest,
    @Query('lat') latStr: string,
    @Query('lng') lngStr: string,
    @Query('radiusMeters') radiusStr?: string,
    @Query('assetClass') assetClass?: string,
  ) {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    const radius = radiusStr ? Number(radiusStr) : 3000;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_COORDINATES',
        'Tọa độ lat/lng không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    const rows = await this.comparablesService.findNearbyComparables(
      user.tenantId,
      lat,
      lng,
      radius,
      assetClass,
    );
    return buildSuccessEnvelope(rows);
  }

  @Post()
  @VnsgRoles('APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async create(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateComparableAssetSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu Tài sản so sánh không hợp lệ.',
        'Thông tư 31/2024/TT-BTC',
        { issues: parsed.error.issues },
      );
    }
    const user = req.vnsgUser!;
    const created = await this.comparablesService.createComparable(
      user.tenantId,
      user.userId,
      parsed.data,
    );
    return buildSuccessEnvelope(created);
  }
}
