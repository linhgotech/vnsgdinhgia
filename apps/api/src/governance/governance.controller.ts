import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AdminCreateUserSchema,
  AdminUpdateUserSchema,
  CreateAppraiserLicenseSchema,
  CreateConflictEntitySchema,
} from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { GovernanceService } from './governance.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('governance')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class GovernanceController {
  constructor(private readonly governanceService: GovernanceService) {}

  @Get('users')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'SUPER_ADMIN', 'ROOT_ADMIN')
  public async listUsers(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.governanceService.listUsers(user.tenantId, user.role));
  }

  @Post('users')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'ROOT_ADMIN')
  public async createUser(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = AdminCreateUserSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin tạo tài khoản nhân sự không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.governanceService.createUser(
        user.tenantId,
        { userId: user.userId, role: user.role },
        parsed.data,
      ),
    );
  }

  @Patch('users/:userId')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'SUPER_ADMIN', 'ROOT_ADMIN')
  public async updateUser(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('userId') userId: string,
    @Body() rawBody: unknown,
  ) {
    if (!UUID_REGEX.test(userId)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_USER_ID',
        'Mã định danh tài khoản không đúng chuẩn UUID.',
      );
    }
    const parsed = AdminUpdateUserSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin cập nhật tài khoản không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.governanceService.updateUser(
        user.tenantId,
        { userId: user.userId, role: user.role },
        userId,
        parsed.data,
      ),
    );
  }

  @Delete('users/:userId')
  @VnsgRoles('ROOT_ADMIN')
  public async deleteUser(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('userId') userId: string,
  ) {
    if (!UUID_REGEX.test(userId)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_USER_ID',
        'Mã định danh tài khoản không đúng chuẩn UUID.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.governanceService.deleteUser(
        user.tenantId,
        { userId: user.userId, role: user.role },
        userId,
      ),
    );
  }

  @Get('licenses')
  @VnsgRoles('CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DEPUTY_DIRECTOR', 'DIRECTOR')
  public async listLicenses(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.governanceService.listLicenses(user.tenantId));
  }

  @Post('licenses')
  @VnsgRoles('LICENSED_APPRAISER', 'DEPUTY_DIRECTOR', 'DIRECTOR')
  public async createLicense(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateAppraiserLicenseSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin thẻ Thẩm định viên NĐ 78/2024 không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.governanceService.createLicense(user.tenantId, user.userId, parsed.data),
    );
  }

  @Get('conflicts')
  @VnsgRoles('CS_ADMIN', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DEPUTY_DIRECTOR', 'DIRECTOR')
  public async listConflicts(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.governanceService.listConflicts(user.tenantId));
  }

  @Post('conflicts')
  @VnsgRoles('QC_MANAGER', 'DEPUTY_DIRECTOR', 'DIRECTOR')
  public async createConflict(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateConflictEntitySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin đối tượng xung đột lợi ích không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.governanceService.createConflict(user.tenantId, user.userId, parsed.data),
    );
  }
}
