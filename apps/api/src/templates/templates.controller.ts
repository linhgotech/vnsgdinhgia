import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  AnalyzeCertificateSampleSchema,
  CreateOrgTemplateSchema,
  UpdateOrgTemplateSchema,
  UpsertOrgBrandingSchema,
} from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { TemplatesService } from './templates.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('templates')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Get()
  public async list(
    @Req() req: VnsgAuthenticatedRequest,
    @Query('assetGroupCode') assetGroupCode?: string,
    @Query('workflowStage') workflowStage?: string,
    @Query('usagePurpose') usagePurpose?: string,
    @Query('onlyActive') onlyActive?: string,
  ) {
    const user = req.vnsgUser!;
    const rows = await this.templatesService.listTemplates(user.tenantId, {
      assetGroupCode,
      workflowStage,
      usagePurpose,
      onlyActive: onlyActive === 'true',
    });
    return buildSuccessEnvelope(rows);
  }

  @Get('branding')
  public async getBranding(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.templatesService.getBranding(user.tenantId));
  }

  @Put('branding')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'ROOT_ADMIN')
  public async upsertBranding(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = UpsertOrgBrandingSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Cấu hình thương hiệu & chứng thư tổ chức không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.templatesService.upsertBranding(user.tenantId, user.userId, parsed.data),
    );
  }

  @Post('branding/analyze-sample')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'ROOT_ADMIN')
  public async analyzeSample(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = AnalyzeCertificateSampleSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'File mẫu chứng thư gửi lên không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.templatesService.analyzeCertificateSample(user.tenantId, user.userId, parsed.data),
    );
  }

  @Post()
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'LICENSED_APPRAISER', 'ROOT_ADMIN')
  public async create(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateOrgTemplateSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin mẫu biểu không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.templatesService.createTemplate(user.tenantId, user.userId, parsed.data),
    );
  }

  @Patch(':id')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'LICENSED_APPRAISER', 'ROOT_ADMIN')
  public async update(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    if (!UUID_REGEX.test(id)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_TEMPLATE_ID', 'ID mẫu biểu không hợp lệ.');
    }
    const parsed = UpdateOrgTemplateSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin cập nhật mẫu biểu không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.templatesService.updateTemplate(user.tenantId, user.userId, id, parsed.data),
    );
  }

  @Get(':id/download')
  public async download(@Req() req: VnsgAuthenticatedRequest, @Param('id') id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_TEMPLATE_ID', 'ID mẫu biểu không hợp lệ.');
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.templatesService.downloadTemplateContent(user.tenantId, id));
  }

  @Delete(':id')
  @VnsgRoles('DIRECTOR', 'DEPUTY_DIRECTOR', 'QC_MANAGER', 'ROOT_ADMIN')
  public async remove(@Req() req: VnsgAuthenticatedRequest, @Param('id') id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new VnsgDomainException(HttpStatus.BAD_REQUEST, 'INVALID_TEMPLATE_ID', 'ID mẫu biểu không hợp lệ.');
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.templatesService.deleteTemplate(user.tenantId, user.userId, id));
  }
}
