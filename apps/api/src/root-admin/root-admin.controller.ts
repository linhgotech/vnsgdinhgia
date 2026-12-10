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
  UpdateOrganizationStatusSchema,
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

  // ============================================================================
  // PLATFORM ANALYTICS, LIVE TRAFFIC & USER LOGS (SUPER_ADMIN & ROOT_ADMIN)
  // ============================================================================

  @Get('admin/analytics/overview')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('SUPER_ADMIN', 'ROOT_ADMIN')
  public async getPlatformAnalyticsOverview(
    @Req() req: VnsgAuthenticatedRequest,
    @Query('tenantId') tenantId?: string,
    @Query('assetGroupCode') assetGroupCode?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.getPlatformAnalyticsOverview(user.role, {
        tenantId,
        assetGroupCode,
        fromDate,
        toDate,
      }),
    );
  }

  @Get('admin/user-logs')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('SUPER_ADMIN', 'ROOT_ADMIN')
  public async listUserLogs(
    @Req() req: VnsgAuthenticatedRequest,
    @Query('tenantId') tenantId?: string,
    @Query('search') search?: string,
    @Query('action') action?: string,
    @Query('actorUserId') actorUserId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.listUserLogs(user.role, {
        tenantId,
        search,
        action,
        actorUserId,
        fromDate,
        toDate,
        page: page ? Number(page) : 1,
        pageSize: pageSize ? Number(pageSize) : 10,
      }),
    );
  }

  // ============================================================================
  // MULTI-ORGANIZATION MANAGEMENT (SUPER_ADMIN = VIEW + DISABLE | ROOT_ADMIN = ALL + DELETE)
  // ============================================================================

  @Get('admin/organizations')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('SUPER_ADMIN', 'ROOT_ADMIN')
  public async listAllOrganizations(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.rootAdminService.listAllOrganizations(user.role));
  }

  @Get('admin/organizations/:tenantId/overview')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('SUPER_ADMIN', 'ROOT_ADMIN')
  public async getOrganizationOverview(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('tenantId') tenantId: string,
  ) {
    if (!UUID_REGEX.test(tenantId)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_TENANT_ID', 'ID tổ chức không hợp lệ.');
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.getOrganizationOverview(tenantId, user.role),
    );
  }

  @Patch('admin/organizations/:tenantId/status')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('SUPER_ADMIN', 'ROOT_ADMIN')
  public async updateOrganizationStatus(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('tenantId') tenantId: string,
    @Body() rawBody: unknown,
  ) {
    if (!UUID_REGEX.test(tenantId)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_TENANT_ID', 'ID tổ chức không hợp lệ.');
    }
    const parsed = UpdateOrganizationStatusSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin trạng thái tổ chức không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.updateOrganizationStatus(
        user.tenantId,
        { userId: user.userId, role: user.role },
        tenantId,
        parsed.data,
      ),
    );
  }

  @Patch('admin/organizations/:tenantId/users/:userId/status')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('SUPER_ADMIN', 'ROOT_ADMIN')
  public async updateCrossOrgUserStatus(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() rawBody: unknown,
  ) {
    if (!UUID_REGEX.test(tenantId) || !UUID_REGEX.test(userId)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_ID', 'Mã định danh không hợp lệ.');
    }
    const parsed = UpdateOrganizationStatusSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Trạng thái thành viên không hợp lệ.');
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.updateCrossOrgUserStatus(
        { userId: user.userId, role: user.role },
        tenantId,
        userId,
        parsed.data.isActive,
        parsed.data.reason,
      ),
    );
  }

  @Delete('admin/organizations/:tenantId')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN')
  public async deleteOrganization(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('tenantId') tenantId: string,
  ) {
    if (!UUID_REGEX.test(tenantId)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_TENANT_ID', 'ID tổ chức không hợp lệ.');
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.deleteOrganization(
        user.tenantId,
        { userId: user.userId, role: user.role },
        tenantId,
      ),
    );
  }

  // ============================================================================
  // SYSTEM MODULES CRUD & AUDIT LOGS (ROOT_ADMIN ONLY)
  // ============================================================================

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
    @Query('tenantId') tenantId?: string,
    @Query('logScope') logScope?: string,
    @Query('search') search?: string,
    @Query('entityType') entityType?: string,
    @Query('action') action?: string,
    @Query('actorUserId') actorUserId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.rootAdminService.listAuditLogs(user.tenantId, {
        tenantId,
        logScope,
        search,
        entityType,
        action,
        actorUserId,
        fromDate,
        toDate,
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
