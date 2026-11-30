import { Injectable, Logger } from '@nestjs/common';
import type { VnsgUserRole } from '@valuos/shared-types';
import { PrismaService } from '../common/prisma.service';

export interface DispatchNotificationInput {
  tenantId: string;
  targetRoles: VnsgUserRole[];
  targetUserIds?: string[];
  excludeUserId?: string;
  actorUserId?: string;
  caseId?: string;
  category: string;
  severity?: 'INFO' | 'ACTION_REQUIRED' | 'WARNING' | 'SUCCESS';
  title: string;
  message: string;
  targetUrl: string;
}

export interface NotificationFeedItem {
  id: string;
  source: 'PERSISTED' | 'LIVE_TASK';
  caseId: string | null;
  category: string;
  severity: string;
  title: string;
  message: string;
  targetUrl: string;
  isRead: boolean;
  createdAt: string;
}

const STAGE_NEXT_TAB: Record<string, { tab: string; roles: VnsgUserRole[]; label: string }> = {
  STAGE_1_INTAKE_CONTRACT: {
    tab: 'checklist',
    roles: ['CS_ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'ROOT_ADMIN'],
    label: 'Chờ tiếp nhận & kiểm tra Stage 1',
  },
  STAGE_2_CHECKLIST_OCR: {
    tab: 'checklist',
    roles: ['CS_ADMIN', 'APPRAISER_STAFF', 'DIRECTOR', 'ROOT_ADMIN'],
    label: 'Chờ duyệt Checklist pháp lý Stage 2',
  },
  STAGE_3_FIELD_SURVEY: {
    tab: 'survey',
    roles: ['APPRAISER_STAFF', 'LICENSED_APPRAISER', 'ROOT_ADMIN'],
    label: 'Chờ khảo sát hiện trường PWA Stage 3',
  },
  STAGE_4_MARKET_COMPDB: {
    tab: 'gis',
    roles: ['APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'ROOT_ADMIN'],
    label: 'Chờ thu thập tối thiểu 03 TSSS TT 31',
  },
  STAGE_5_CALCULATION_AUTODOC: {
    tab: 'calc',
    roles: ['APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR', 'ROOT_ADMIN'],
    label: 'Chờ tính giá Decimal & chốt bảng tính',
  },
  STAGE_6_QA_SIGNING: {
    tab: 'qa',
    roles: ['QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR', 'ROOT_ADMIN'],
    label: 'Chờ soát xét QA Tầng 2 / Ký số Chứng thư Tầng 3',
  },
  STAGE_7_ARCHIVE_FLYWHEEL: {
    tab: 'worm',
    roles: ['CLIENT_BANK', 'DIRECTOR', 'CS_ADMIN', 'ROOT_ADMIN'],
    label: 'Đã phát hành Chứng thư & lưu trữ WORM 10 năm',
  },
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  public async dispatch(input: DispatchNotificationInput): Promise<void> {
    try {
      const recipients = await this.prisma.vnsgUser.findMany({
        where: {
          tenantId: input.tenantId,
          isActive: true,
          OR: [
            ...(input.targetRoles.length > 0 ? [{ role: { in: input.targetRoles } }] : []),
            ...(input.targetUserIds && input.targetUserIds.length > 0
              ? [{ id: { in: input.targetUserIds } }]
              : []),
          ],
        },
        select: { id: true },
      });

      const uniqueIds = Array.from(new Set(recipients.map((r) => r.id))).filter(
        (id) => !input.excludeUserId || id !== input.excludeUserId,
      );
      if (uniqueIds.length === 0) return;

      await this.prisma.vnsgNotification.createMany({
        data: uniqueIds.map((recipientUserId) => ({
          tenantId: input.tenantId,
          recipientUserId,
          actorUserId: input.actorUserId ?? null,
          caseId: input.caseId ?? null,
          category: input.category,
          severity: input.severity ?? 'ACTION_REQUIRED',
          title: input.title,
          message: input.message,
          targetUrl: input.targetUrl,
          isRead: false,
        })),
      });
    } catch (err) {
      this.logger.warn(
        `Không thể lưu thông báo Chuông Vàng (bỏ qua an toàn): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  public async listForUser(
    tenantId: string,
    userId: string,
    role: VnsgUserRole,
  ): Promise<{ unreadCount: number; items: NotificationFeedItem[] }> {
    let persisted: NotificationFeedItem[] = [];
    try {
      const rows = await this.prisma.vnsgNotification.findMany({
        where: { tenantId, recipientUserId: userId },
        orderBy: { createdAt: 'desc' },
        take: 40,
      });
      persisted = rows.map((r) => ({
        id: r.id,
        source: 'PERSISTED',
        caseId: r.caseId,
        category: r.category,
        severity: r.severity,
        title: r.title,
        message: r.message,
        targetUrl: r.targetUrl,
        isRead: r.isRead,
        createdAt: r.createdAt.toISOString(),
      }));
    } catch {
      persisted = [];
    }

    // Tổng hợp thêm các tác vụ hồ sơ đang chờ đúng vai trò hiện tại để điều hướng ngay
    const liveTasks: NotificationFeedItem[] = [];
    try {
      const existingCaseIds = new Set(
        persisted.filter((p) => !p.isRead && p.caseId).map((p) => p.caseId!),
      );
      const activeCases = await this.prisma.vnsgValuationCase.findMany({
        where: { tenantId, currentStage: { not: 'STAGE_7_ARCHIVE_FLYWHEEL' } },
        orderBy: { slaDeadlineAt: 'asc' },
        take: 25,
      });

      for (const c of activeCases) {
        if (existingCaseIds.has(c.id)) continue;
        const meta = STAGE_NEXT_TAB[c.currentStage];
        if (!meta) continue;
        const isAssignedOrCreator = c.assignedAppraiserId === userId || c.createdByUserId === userId;
        const roleMatches = meta.roles.includes(role) || role === 'ROOT_ADMIN';
        if (!roleMatches && !isAssignedOrCreator) continue;

        const isOverdue = c.slaDeadlineAt.getTime() <= Date.now();
        liveTasks.push({
          id: `live-${c.id}-${c.currentStage}`,
          source: 'LIVE_TASK',
          caseId: c.id,
          category: 'CASE_PENDING',
          severity: isOverdue ? 'WARNING' : 'ACTION_REQUIRED',
          title: `${c.caseCode} — ${meta.label}`,
          message: `${c.assetName} (${c.clientName}) đang chờ xử lý.`,
          targetUrl: `/cases/${c.id}?tab=${meta.tab}`,
          isRead: false,
          createdAt: c.updatedAt.toISOString(),
        });
      }
    } catch {
      // ignore if live query unavailable
    }

    const combined = [...persisted, ...liveTasks].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const unreadCount = combined.filter((i) => !i.isRead).length;

    return {
      unreadCount,
      items: combined.slice(0, 50),
    };
  }

  public async markRead(tenantId: string, userId: string, notificationId: string): Promise<{ ok: boolean }> {
    if (notificationId.startsWith('live-')) {
      return { ok: true };
    }
    try {
      await this.prisma.vnsgNotification.updateMany({
        where: { id: notificationId, tenantId, recipientUserId: userId },
        data: { isRead: true, readAt: new Date() },
      });
    } catch {
      // ignore
    }
    return { ok: true };
  }

  public async markAllRead(tenantId: string, userId: string): Promise<{ updated: number }> {
    try {
      const res = await this.prisma.vnsgNotification.updateMany({
        where: { tenantId, recipientUserId: userId, isRead: false },
        data: { isRead: true, readAt: new Date() },
      });
      return { updated: res.count };
    } catch {
      return { updated: 0 };
    }
  }
}
