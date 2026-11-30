import { Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { buildSuccessEnvelope } from '../common/envelope';
import { VnsgJwtAuthGuard, type VnsgAuthenticatedRequest } from '../auth/auth.guards';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(VnsgJwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  public async listMyNotifications(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.notificationsService.listForUser(user.tenantId, user.userId, user.role),
    );
  }

  @Patch('read-all')
  public async markAllRead(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.notificationsService.markAllRead(user.tenantId, user.userId),
    );
  }

  @Patch(':id/read')
  public async markOneRead(@Req() req: VnsgAuthenticatedRequest, @Param('id') id: string) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.notificationsService.markRead(user.tenantId, user.userId, id),
    );
  }
}
