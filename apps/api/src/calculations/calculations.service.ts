import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { EvaluateCalculationDto } from '@valuos/shared-types';
import { VNSG_LEGAL_THRESHOLDS } from '@valuos/valuation-rules';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface ComplianceAlertItem {
  code: string;
  severity: 'WARNING' | 'CRITICAL';
  message: string;
  legalRef: string;
}

@Injectable()
export class CalculationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  public async listByCase(tenantId: string, caseId: string) {
    return this.prisma.vnsgCalculationSheet.findMany({
      where: { tenantId, caseId },
      orderBy: { versionNo: 'desc' },
    });
  }

  public async evaluateAndSave(
    tenantId: string,
    actorUserId: string,
    dto: EvaluateCalculationDto,
  ) {
    const valuationCase = await this.prisma.vnsgValuationCase.findFirst({
      where: { id: dto.caseId, tenantId },
      include: { calculationSheets: { orderBy: { versionNo: 'desc' }, take: 1 } },
    });
    if (!valuationCase) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CASE_NOT_FOUND',
        'Không tìm thấy hồ sơ thẩm định giá để lập bảng tính.',
      );
    }

    const alerts: ComplianceAlertItem[] = [];
    let concludedUnitPrice: Decimal | null = null;
    let concludedTotalValue = new Decimal(0);
    let maxGrossRatio: Decimal | null = null;
    let maxNetRatio: Decimal | null = null;
    let outputResult: Record<string, unknown> = {};

    if (dto.methodCode === 'COMPARISON_RE_TT42') {
      const rows = dto.comparisonRows ?? [];
      const minComps = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.min_verified_comparables_tt31;
      if (rows.length < minComps) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'INSUFFICIENT_COMPARISON_ROWS',
          `Phương pháp So sánh yêu cầu tối thiểu ${minComps} Tài sản so sánh (TT 31 & TT 42/2024/TT-BTC).`,
          'Thông tư 42/2024/TT-BTC',
        );
      }

      const maxGrossLimit = new Decimal(
        VNSG_LEGAL_THRESHOLDS.comparison_thresholds_tt32_tt42.max_gross_adjustment_ratio,
      );
      const maxNetLimit = new Decimal(
        VNSG_LEGAL_THRESHOLDS.comparison_thresholds_tt32_tt42.max_net_adjustment_ratio,
      );

      let highestGross = new Decimal(0);
      let highestNetAbs = new Decimal(0);
      let weightedSum = new Decimal(0);
      let weightTotal = new Decimal(0);

      const evaluatedRows = rows.map((r) => {
        const rawUnit = new Decimal(r.rawUnitPriceVnd);
        const loc = new Decimal(r.locationAdjPct).div(100);
        const time = new Decimal(r.timeAdjPct).div(100);
        const legal = new Decimal(r.legalAdjPct).div(100);
        const physical = new Decimal(r.physicalAdjPct).div(100);

        const grossRatio = loc.abs().plus(time.abs()).plus(legal.abs()).plus(physical.abs());
        const netRatio = loc.plus(time).plus(legal).plus(physical);
        const indicatedUnit = rawUnit.mul(new Decimal(1).plus(netRatio)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        const weight = new Decimal(r.weight);

        if (grossRatio.gt(highestGross)) highestGross = grossRatio;
        if (netRatio.abs().gt(highestNetAbs)) highestNetAbs = netRatio.abs();

        weightedSum = weightedSum.plus(indicatedUnit.mul(weight));
        weightTotal = weightTotal.plus(weight);

        const grossExceeded = grossRatio.gt(maxGrossLimit);
        const netExceeded = netRatio.abs().gt(maxNetLimit);

        if (grossExceeded) {
          alerts.push({
            code: 'GROSS_ADJUSTMENT_EXCEEDED_30PCT',
            severity: 'WARNING',
            message: `${r.title}: Tổng tỷ lệ điều chỉnh gộp ${grossRatio.mul(100).toFixed(2)}% vượt ngưỡng 30% (TT 32 & 42/2024).`,
            legalRef: 'Thông tư 32 & 42/2024/TT-BTC',
          });
        }
        if (netExceeded) {
          alerts.push({
            code: 'NET_ADJUSTMENT_EXCEEDED_15PCT',
            severity: 'WARNING',
            message: `${r.title}: Tỷ lệ điều chỉnh thuần ${netRatio.mul(100).toFixed(2)}% vượt ngưỡng ±15% (TT 32 & 42/2024).`,
            legalRef: 'Thông tư 32 & 42/2024/TT-BTC',
          });
        }

        return {
          id: r.id,
          title: r.title,
          rawUnitPriceVnd: rawUnit.toFixed(4),
          grossAdjustmentPct: grossRatio.mul(100).toFixed(2),
          netAdjustmentPct: netRatio.mul(100).toFixed(2),
          indicatedUnitPriceVnd: indicatedUnit.toFixed(4),
          weight: weight.toFixed(2),
          grossExceeded,
          netExceeded,
        };
      });

      const meanUnit = weightedSum.div(weightTotal).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      const area = new Decimal(dto.subjectAreaOrUnit);
      concludedUnitPrice = meanUnit;
      concludedTotalValue = meanUnit.mul(area).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      maxGrossRatio = highestGross.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      maxNetRatio = highestNetAbs.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      outputResult = {
        methodLabel: 'Phương pháp So sánh (TT 32 & TT 42/2024/TT-BTC)',
        subjectAreaOrUnit: area.toFixed(4),
        evaluatedRows,
        concludedUnitPriceVnd: concludedUnitPrice.toFixed(4),
        concludedTotalValueVnd: concludedTotalValue.toFixed(4),
        maxGrossAdjustmentPct: maxGrossRatio.mul(100).toFixed(2),
        maxNetAdjustmentPct: maxNetRatio.mul(100).toFixed(2),
      };
    } else if (dto.methodCode === 'COST_REPLACEMENT_TT32') {
      const c = dto.costInput;
      if (!c) {
        throw new VnsgDomainException(
          HttpStatus.BAD_REQUEST,
          'MISSING_COST_INPUT',
          'Thiếu dữ liệu đầu vào cho Phương pháp Chi phí thay thế.',
        );
      }
      const rcn = new Decimal(c.replacementCostNewVnd);
      const phy = new Decimal(c.physicalDepreciationPct).div(100);
      const func = new Decimal(c.functionalObsolescencePct).div(100);
      const econ = new Decimal(c.economicObsolescencePct).div(100);
      const land = new Decimal(c.landValueVnd);

      const remainingFactor = new Decimal(1).minus(phy).mul(new Decimal(1).minus(func)).mul(new Decimal(1).minus(econ));
      const depreciatedAssetValue = rcn.mul(remainingFactor).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      concludedTotalValue = depreciatedAssetValue.plus(land).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      concludedUnitPrice = concludedTotalValue
        .div(new Decimal(dto.subjectAreaOrUnit))
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      if (phy.gt(new Decimal('0.85'))) {
        alerts.push({
          code: 'HIGH_PHYSICAL_DEPRECIATION',
          severity: 'WARNING',
          message: 'Hao mòn vật lý vượt 85% — cần giải trình khả năng tiếp tục khai thác sử dụng theo TT 32/2024.',
          legalRef: 'Thông tư 32/2024/TT-BTC',
        });
      }

      outputResult = {
        methodLabel: 'Phương pháp Chi phí thay thế (TT 32/2024/TT-BTC)',
        replacementCostNewVnd: rcn.toFixed(4),
        remainingQualityRatioPct: remainingFactor.mul(100).toFixed(2),
        depreciatedAssetValueVnd: depreciatedAssetValue.toFixed(4),
        landValueVnd: land.toFixed(4),
        concludedTotalValueVnd: concludedTotalValue.toFixed(4),
      };
    } else if (dto.methodCode === 'DCF_NAV_ENTERPRISE_TT36') {
      const d = dto.dcfInput;
      if (!d) {
        throw new VnsgDomainException(
          HttpStatus.BAD_REQUEST,
          'MISSING_DCF_INPUT',
          'Thiếu dữ liệu dòng tiền DCF cho Thẩm định giá Doanh nghiệp (TT 36/2024).',
        );
      }
      const wacc = new Decimal(d.waccPct).div(100);
      const g = new Decimal(d.terminalGrowthPct).div(100);
      if (wacc.lte(g)) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'INVALID_WACC_GROWTH_TT36',
          'Tỷ suất chiết khấu WACC phải lớn hơn tỷ lệ tăng trưởng dài hạn g (TT 36/2024/TT-BTC).',
          'Thông tư 36/2024/TT-BTC',
        );
      }

      let pvSum = new Decimal(0);
      const yearlyPv = d.projectedFcffVnd.map((cfNum, idx) => {
        const year = idx + 1;
        const cf = new Decimal(cfNum);
        const discountFactor = new Decimal(1).plus(wacc).pow(year);
        const pv = cf.div(discountFactor).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        pvSum = pvSum.plus(pv);
        return { year, fcffVnd: cf.toFixed(4), pvVnd: pv.toFixed(4) };
      });

      const lastCf = new Decimal(d.projectedFcffVnd[d.projectedFcffVnd.length - 1]);
      const terminalValue = lastCf.mul(new Decimal(1).plus(g)).div(wacc.minus(g));
      const pvTerminal = terminalValue
        .div(new Decimal(1).plus(wacc).pow(d.projectedFcffVnd.length))
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      const enterpriseValue = pvSum.plus(pvTerminal);
      const equityValue = enterpriseValue
        .plus(new Decimal(d.cashAndEquivalentsVnd))
        .minus(new Decimal(d.totalInterestBearingDebtVnd));
      const shareRatio = new Decimal(d.ownershipSharePct).div(100);
      concludedTotalValue = Decimal.max(new Decimal(0), equityValue.mul(shareRatio)).toDecimalPlaces(
        4,
        Decimal.ROUND_HALF_UP,
      );

      if (pvTerminal.div(enterpriseValue).gt(new Decimal('0.75'))) {
        alerts.push({
          code: 'HIGH_TERMINAL_VALUE_WEIGHT_TT36',
          severity: 'WARNING',
          message: 'Giá trị kết thúc (Terminal Value) chiếm trên 75% Enterprise Value — cần thuyết minh giả định tăng trưởng dài hạn.',
          legalRef: 'Thông tư 36/2024/TT-BTC',
        });
      }

      outputResult = {
        methodLabel: 'Phương pháp Chiết khấu dòng tiền DCF (TT 36/2024/TT-BTC)',
        yearlyPv,
        pvProjectedFcffVnd: pvSum.toFixed(4),
        pvTerminalValueVnd: pvTerminal.toFixed(4),
        enterpriseValueVnd: enterpriseValue.toFixed(4),
        equityValueVnd: equityValue.toFixed(4),
        ownershipSharePct: d.ownershipSharePct,
        concludedTotalValueVnd: concludedTotalValue.toFixed(4),
      };
    } else if (dto.methodCode === 'ROYALTY_INTANGIBLE_TT37') {
      const r = dto.royaltyInput;
      if (!r) {
        throw new VnsgDomainException(
          HttpStatus.BAD_REQUEST,
          'MISSING_ROYALTY_INPUT',
          'Thiếu dữ liệu doanh thu & tỷ lệ bản quyền cho Tài sản vô hình (TT 37/2024).',
        );
      }
      const royaltyRate = new Decimal(r.royaltyRatePct).div(100);
      const taxRate = new Decimal(r.corporateTaxRatePct).div(100);
      const disc = new Decimal(r.discountRatePct).div(100);

      let totalPv = new Decimal(0);
      const yearlySchedule = r.projectedRevenueVnd.map((revNum, idx) => {
        const year = idx + 1;
        const rev = new Decimal(revNum);
        const afterTaxSavings = rev.mul(royaltyRate).mul(new Decimal(1).minus(taxRate));
        const pv = afterTaxSavings
          .div(new Decimal(1).plus(disc).pow(year))
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        totalPv = totalPv.plus(pv);
        return {
          year,
          revenueVnd: rev.toFixed(4),
          afterTaxRoyaltySavingsVnd: afterTaxSavings.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
          pvVnd: pv.toFixed(4),
        };
      });

      concludedTotalValue = totalPv.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      outputResult = {
        methodLabel: 'Phương pháp Tiền bản quyền Relief-from-Royalty (TT 37/2024/TT-BTC)',
        royaltyRatePct: r.royaltyRatePct,
        discountRatePct: r.discountRatePct,
        yearlySchedule,
        concludedTotalValueVnd: concludedTotalValue.toFixed(4),
      };
    }

    const nextVersion = (valuationCase.calculationSheets[0]?.versionNo ?? 0) + 1;
    const saved = await this.prisma.vnsgCalculationSheet.create({
      data: {
        tenantId,
        caseId: dto.caseId,
        versionNo: nextVersion,
        methodCode: dto.methodCode,
        inputSnapshotJson: dto as unknown as object,
        outputResultJson: outputResult as object,
        concludedUnitPriceVnd: concludedUnitPrice ? concludedUnitPrice.toFixed(4) : null,
        concludedTotalValueVnd: concludedTotalValue.toFixed(4),
        maxGrossAdjustmentRatio: maxGrossRatio ? maxGrossRatio.toFixed(4) : null,
        maxNetAdjustmentRatio: maxNetRatio ? maxNetRatio.toFixed(4) : null,
        complianceAlertsJson: alerts as unknown as object,
        overrideJustification: dto.overrideJustification?.trim() || null,
        isLocked: false,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'CALCULATION_SHEET',
      entityId: saved.id,
      action: 'CALCULATION_EVALUATED_DECIMAL',
      actorUserId,
      payload: {
        caseId: dto.caseId,
        versionNo: nextVersion,
        methodCode: dto.methodCode,
        concludedTotalValueVnd: concludedTotalValue.toFixed(4),
        alertsCount: alerts.length,
      },
    });

    return {
      sheet: saved,
      alerts,
      outputResult,
    };
  }

  public async lockCalculationSheet(
    tenantId: string,
    sheetId: string,
    actorUserId: string,
    overrideJustification?: string,
  ) {
    const sheet = await this.prisma.vnsgCalculationSheet.findFirst({
      where: { id: sheetId, tenantId },
    });
    if (!sheet) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CALCULATION_SHEET_NOT_FOUND',
        'Không tìm thấy bảng tính cần chốt giá.',
      );
    }

    const alerts = Array.isArray(sheet.complianceAlertsJson) ? sheet.complianceAlertsJson : [];
    const finalJustification = (overrideJustification ?? sheet.overrideJustification ?? '').trim();
    const minLen = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.override_justification_min_length;

    if (alerts.length > 0 && finalJustification.length < minLen) {
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CALCULATION_ALERTS_REQUIRE_JUSTIFICATION',
        `Bảng tính có ${alerts.length} cảnh báo ngưỡng pháp lý; bắt buộc nhập giải trình chuyên môn tối thiểu ${minLen} ký tự trước khi chốt.`,
        'Thông tư 32 & 42/2024/TT-BTC',
      );
    }

    const locked = await this.prisma.vnsgCalculationSheet.update({
      where: { id: sheet.id },
      data: {
        isLocked: true,
        lockedAt: new Date(),
        overrideJustification: finalJustification || null,
      },
    });

    await this.prisma.vnsgValuationCase.update({
      where: { id: sheet.caseId },
      data: {
        finalConcludedValueVnd: sheet.concludedTotalValueVnd,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'CALCULATION_SHEET',
      entityId: locked.id,
      action: 'CALCULATION_SHEET_LOCKED',
      actorUserId,
      payload: {
        caseId: sheet.caseId,
        versionNo: sheet.versionNo,
        concludedTotalValueVnd: sheet.concludedTotalValueVnd.toString(),
      },
    });

    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR', 'ROOT_ADMIN'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId: sheet.caseId,
      category: 'CALCULATION_LOCKED',
      severity: 'ACTION_REQUIRED',
      title: `Bảng tính v${sheet.versionNo} đã chốt — Chờ soát xét QA`,
      message: `Giá trị kết luận ${Number(sheet.concludedTotalValueVnd.toString()).toLocaleString('vi-VN')} VNĐ đã khóa, sẵn sàng chuyển QA 3 tầng.`,
      targetUrl: `/cases/${sheet.caseId}?tab=qa`,
    });

    return locked;
  }
}
