import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService } from './common/prisma.service';
import { VnsgShieldService } from './shield/shield.service';
import { AdaptiveSecurityGuard } from './shield/adaptive-security.guard';
import { VnsgShieldController } from './shield/shield.controller';
import { AuthService } from './auth/auth.service';
import { AuthController } from './auth/auth.controller';
import { GmailMailerService } from './auth/gmail-mailer.service';
import { TaxCodeLookupService } from './auth/tax-code-lookup.service';
import { AuthCaptchaService } from './auth/auth-captcha.service';
import { StateMachineService } from './cases/state-machine.service';
import { CasesService } from './cases/cases.service';
import { CasesController } from './cases/cases.controller';
import { ChecklistsService } from './checklists/checklists.service';
import { ChecklistsController } from './checklists/checklists.controller';
import { ComparablesService } from './comparables/comparables.service';
import { ComparablesController } from './comparables/comparables.controller';
import { CalculationsService } from './calculations/calculations.service';
import { CalculationsController } from './calculations/calculations.controller';
import { GovernanceService } from './governance/governance.service';
import { GovernanceController } from './governance/governance.controller';
import { CertificatesService } from './certificates/certificates.service';
import { CertificatesController } from './certificates/certificates.controller';
import { GrowthService } from './growth/growth.service';
import { GrowthController } from './growth/growth.controller';
import { SeoService } from './seo/seo.service';
import { SeoController } from './seo/seo.controller';
import { HealthController } from './health/health.controller';
import { NotificationsService } from './notifications/notifications.service';
import { NotificationsController } from './notifications/notifications.controller';
import { RootAdminService } from './root-admin/root-admin.service';
import { RootAdminController } from './root-admin/root-admin.controller';
import { TemplatesService } from './templates/templates.service';
import { TemplatesController } from './templates/templates.controller';
import { AssetGroupsService } from './asset-groups/asset-groups.service';
import { AssetGroupsController } from './asset-groups/asset-groups.controller';

@Module({
  controllers: [
    HealthController,
    VnsgShieldController,
    AuthController,
    CasesController,
    ChecklistsController,
    ComparablesController,
    CalculationsController,
    GovernanceController,
    CertificatesController,
    NotificationsController,
    RootAdminController,
    TemplatesController,
    AssetGroupsController,
    GrowthController,
    SeoController,
  ],
  providers: [
    PrismaService,
    VnsgShieldService,
    {
      provide: APP_GUARD,
      useClass: AdaptiveSecurityGuard,
    },
    NotificationsService,
    RootAdminService,
    TemplatesService,
    AssetGroupsService,
    GmailMailerService,
    TaxCodeLookupService,
    AuthCaptchaService,
    AuthService,
    StateMachineService,
    CasesService,
    ChecklistsService,
    ComparablesService,
    CalculationsService,
    GovernanceService,
    CertificatesService,
    GrowthService,
    SeoService,
  ],
})
export class AppModule {}
