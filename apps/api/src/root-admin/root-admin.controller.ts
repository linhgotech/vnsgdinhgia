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
import {
  CreateManualAuditLogSchema,
  CreateSystemModuleSchema,
  UpdateSystemModuleSchema,
} from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { RootAdminService } from './root-admin.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller()
export class RootAdminController {
  constructor(private readonly rootAdminService: RootAdminService) {}

  @Get('system-modules/active')
  public async getActiveModules() {
    return buildSuccessEnvelope(await this.rootAdminService.listModules(true));
  }

  @Get('root-admin/modules')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN')
  public async listAllModules() {
    return buildSuccessEnvelope(await this.rootAdminService.listModules(false));
  }

  @Post('root-admin/modules')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN')
  public async createModule(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateSystemModuleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin phân hệ nghiệp vụ không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.createModule(user.tenantId, user.userId, parsed.data),
    );
  }

  @Patch('root-admin/modules/:id')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN')
  public async updateModule(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    if (!UUID_REGEX.test(id)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_MODULE_ID', 'ID phân hệ không hợp lệ.');
    }
    const parsed = UpdateSystemModuleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin cập nhật phân hệ không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.updateModule(user.tenantId, user.userId, id, parsed.data),
    );
  }

  @Delete('root-admin/modules/:id')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN')
  public async deleteModule(@Req() req: VnsgAuthenticatedRequest, @Param('id') id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_MODULE_ID', 'ID phân hệ không hợp lệ.');
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.deleteModule(user.tenantId, user.userId, id),
    );
  }

  @Get('root-admin/audit-logs')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN')
  public async listAuditLogs(
    @Req() req: VnsgAuthenticatedRequest,
    @Query('search') search?: string,
    @Query('entityType') entityType?: string,
    @Query('action') action?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.listAuditLogs(user.tenantId, {
        search,
        entityType,
        action,
        page: page ? Number(page) : 1,
        pageSize: pageSize ? Number(pageSize) : 10,
      }),
    );
  }

  @Post('root-admin/audit-logs')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN')
  public async recordManualAuditLog(
    @Req() req: VnsgAuthenticatedRequest,
    @Body() rawBody: unknown,
  ) {
    const parsed = CreateManualAuditLogSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin nhật ký kiểm toán không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.recordManualAuditLog(user.tenantId, user.userId, parsed.data),
    );
  }
}
