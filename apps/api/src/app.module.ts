import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService } from './common/prisma.service';
import { VnsgShieldService } from './shield/shield.service';
import { AdaptiveSecurityGuard } from './shield/adaptive-security.guard';
import { VnsgShieldController } from './shield/shield.controller';
import { AuthService } from './auth/auth.service';
import { AuthController } from './auth/auth.controller';
import { StateMachineService } from './cases/state-machine.service';
import { CasesService } from './cases/cases.service';
import { CasesController } from './cases/cases.controller';
import { ChecklistsService } from './checklists/checklists.service';
import { ChecklistsController } from './checklists/checklists.controller';
import { ComparablesService } from './comparables/comparables.service';
import { ComparablesController } from './comparables/comparables.controller';
import { CertificatesService } from './certificates/certificates.service';
import { CertificatesController } from './certificates/certificates.controller';
import { GrowthService } from './growth/growth.service';
import { GrowthController } from './growth/growth.controller';
import { SeoService } from './seo/seo.service';
import { SeoController } from './seo/seo.controller';
import { HealthController } from './health/health.controller';

@Module({
  controllers: [
    HealthController,
    VnsgShieldController,
    AuthController,
    CasesController,
    ChecklistsController,
    ComparablesController,
    CertificatesController,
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
    AuthService,
    StateMachineService,
    CasesService,
    ChecklistsService,
    ComparablesService,
    CertificatesService,
    GrowthService,
    SeoService,
  ],
})
export class AppModule {}
