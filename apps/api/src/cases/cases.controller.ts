import { Body, Controller, Get, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  CreateValuationCaseSchema,
  QaDecisionSchema,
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

  @Get('dashboard-summary')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async dashboardSummary(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    const summary = await this.casesService.getDashboardSummary(
      user.tenantId,
      user.userId,
      user.role,
    );
    return buildSuccessEnvelope(summary);
  }

  @Get()
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async list(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    const rows = await this.casesService.listKanbanCases(user.tenantId);
    return buildSuccessEnvelope(rows);
  }

  @Get('organization-logs')
  @VnsgRoles('CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR', 'DEPUTY_DIRECTOR')
  public async listOrganizationLogs(
    @Req() req: VnsgAuthenticatedRequest,
    @Query('caseId') caseId?: string,
    @Query('search') search?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.casesService.listOrganizationCaseLogs(user.tenantId, {
        caseId,
        search,
        fromDate,
        toDate,
        page: page ? Number(page) : 1,
        pageSize: pageSize ? Number(pageSize) : 10,
      }),
    );
  }

  @Post()
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'DIRECTOR')
  public async create(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateValuationCaseSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Dữ liệu tạo hồ sơ thẩm định giá không hợp lệ.',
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

  @Get(':id/report-preview')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async reportPreview(@Req() req: VnsgAuthenticatedRequest, @Param('id') caseId: string) {
    const user = req.vnsgUser!;
    const preview = await this.casesService.buildAutoDocReportPreview(user.tenantId, caseId);
    return buildSuccessEnvelope(preview);
  }

  @Get(':id/audit-chain')
  @VnsgRoles('CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async auditChain(@Req() req: VnsgAuthenticatedRequest, @Param('id') caseId: string) {
    const user = req.vnsgUser!;
    const chain = await this.casesService.getCaseAuditChain(user.tenantId, caseId);
    return buildSuccessEnvelope(chain);
  }

  @Post(':id/qa-audit')
  @VnsgRoles('APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async runQaAudit(@Req() req: VnsgAuthenticatedRequest, @Param('id') caseId: string) {
    const user = req.vnsgUser!;
    const result = await this.casesService.runTier1QaAudit(user.tenantId, caseId, user.userId);
    return buildSuccessEnvelope(result);
  }

  @Post(':id/qa-decision')
  @VnsgRoles('QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async qaDecision(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('id') caseId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = QaDecisionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Quyết định kiểm soát chất lượng không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    const result = await this.casesService.submitQaTier2Decision(
      user.tenantId,
      caseId,
      user.userId,
      user.role,
      parsed.data,
    );
    return buildSuccessEnvelope(result);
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
