import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CreateAssetGroupSchema, UpdateAssetGroupSchema } from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { AssetGroupsService } from './asset-groups.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('asset-groups')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class AssetGroupsController {
  constructor(private readonly assetGroupsService: AssetGroupsService) {}

  @Get()
  public async list(
    @Req() req: VnsgAuthenticatedRequest,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const user = req.vnsgUser!;
    const groups = await this.assetGroupsService.listForTenant(
      user.tenantId,
      includeInactive === 'true',
    );
    return buildSuccessEnvelope(groups);
  }

  @Post()
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'ROOT_ADMIN')
  public async create(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateAssetGroupSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin nhóm tài sản mới không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.assetGroupsService.createCustomGroup(
        user.tenantId,
        { userId: user.userId, role: user.role },
        parsed.data,
      ),
    );
  }

  @Patch(':id')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'ROOT_ADMIN')
  public async update(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    if (!UUID_REGEX.test(id)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_ASSET_GROUP_ID', 'ID nhóm tài sản không hợp lệ.');
    }
    const parsed = UpdateAssetGroupSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin cập nhật nhóm tài sản không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.assetGroupsService.updateGroup(
        user.tenantId,
        { userId: user.userId, role: user.role },
        id,
        parsed.data,
      ),
    );
  }

  @Delete(':id')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'ROOT_ADMIN')
  public async remove(@Req() req: VnsgAuthenticatedRequest, @Param('id') id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_ASSET_GROUP_ID', 'ID nhóm tài sản không hợp lệ.');
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.assetGroupsService.deleteGroup(
        user.tenantId,
        { userId: user.userId, role: user.role },
        id,
      ),
    );
  }
}
