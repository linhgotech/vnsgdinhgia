import { Body, Controller, HttpStatus, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { UpdateChecklistItemSchema } from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { ChecklistsService } from './checklists.service';

@Controller('checklists')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class ChecklistsController {
  constructor(private readonly checklistsService: ChecklistsService) {}

  @Patch(':itemId')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async updateItem(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('itemId') itemId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = UpdateChecklistItemSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu cập nhật checklist không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const user = req.vnsgUser!;
    const updated = await this.checklistsService.updateChecklistItem(
      user.tenantId,
      itemId,
      user.userId,
      user.role,
      parsed.data,
    );
    return buildSuccessEnvelope(updated);
  }
}
