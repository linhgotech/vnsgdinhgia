import { Body, Controller, Get, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import {
  CreateValuationCaseSchema,
  SubmitFieldInspectionSchema,
  TransitionStageSchema,
} from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { CasesService } from './cases.service';

@Controller('cases')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  @Get()
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async list(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    const rows = await this.casesService.listKanbanCases(user.tenantId);
    return buildSuccessEnvelope(rows);
  }

  @Post()
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'DIRECTOR')
  public async create(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateValuationCaseSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu tạo hồ sơ thẩm định giá không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const user = req.vnsgUser!;
    const created = await this.casesService.createCase(user.tenantId, user.userId, parsed.data);
    return buildSuccessEnvelope(created);
  }

  @Get(':id')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async detail(@Req() req: VnsgAuthenticatedRequest, @Param('id') caseId: string) {
    const user = req.vnsgUser!;
    const detail = await this.casesService.getCaseDetail(user.tenantId, caseId);
    return buildSuccessEnvelope(detail);
  }

  @Post(':id/transition')
  @VnsgRoles('CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async transition(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('id') caseId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = TransitionStageSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Tham số chuyển trạng thái không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const user = req.vnsgUser!;
    const result = await this.casesService.transition(
      user.tenantId,
      caseId,
      user.userId,
      user.role,
      parsed.data,
    );
    return buildSuccessEnvelope(result);
  }

  @Post(':id/field-inspections')
  @VnsgRoles('APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async submitInspection(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('id') caseId: string,
    @Body() rawBody: Record<string, unknown>,
  ) {
    const parsed = SubmitFieldInspectionSchema.safeParse({ ...rawBody, caseId });
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu biên bản khảo sát hiện trường không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const user = req.vnsgUser!;
    const inspection = await this.casesService.submitFieldInspection(
      user.tenantId,
      user.userId,
      parsed.data,
    );
    return buildSuccessEnvelope(inspection);
  }
}
