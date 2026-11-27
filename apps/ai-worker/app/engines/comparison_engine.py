from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP, getcontext
from typing import List, Optional
from pydantic import BaseModel, Field

# Khóa độ chính xác 28 chữ số có nghĩa, tuyệt đối không dùng float cho tính giá
getcontext().prec = 28

MAX_GROSS_ADJUSTMENT = Decimal("0.30")
MAX_NET_ADJUSTMENT = Decimal("0.15")
MAX_SINGLE_FACTOR_ADJUSTMENT = Decimal("0.15")
MAX_INDICATED_SPREAD = Decimal("0.15")
OUTLIER_ZSCORE_LIMIT = Decimal("2.0")
OUTLIER_IQR_MULT = Decimal("1.5")
MIN_COMPARABLES_TT31 = 3

FOUR_DP = Decimal("0.0001")
ZERO_DP = Decimal("1")


def quantize_money(value: Decimal) -> Decimal:
    return value.quantize(ZERO_DP, rounding=ROUND_HALF_UP)


def quantize_ratio(value: Decimal) -> Decimal:
    return value.quantize(FOUR_DP, rounding=ROUND_HALF_UP)


class AdjustmentFactor(BaseModel):
    factor_code: str
    factor_label: str
    # Tỷ lệ điều chỉnh dạng thập phân: 0.05 = +5%, -0.10 = -10%
    adjustment_ratio: Decimal


class ComparableInput(BaseModel):
    comparable_id: str
    title: str
    transaction_price_vnd: Decimal = Field(gt=Decimal("0"))
    area_m2: Decimal = Field(gt=Decimal("0"))
    evidence_verified: bool = True
    adjustments: List[AdjustmentFactor] = Field(default_factory=list)


class ComparisonRequest(BaseModel):
    subject_area_m2: Decimal = Field(gt=Decimal("0"))
    comparables: List[ComparableInput]
    override_justification: Optional[str] = None


class ComparableCalculationDetail(BaseModel):
    comparable_id: str
    title: str
    raw_unit_price_vnd: Decimal
    gross_adjustment_ratio: Decimal
    net_adjustment_ratio: Decimal
    indicated_unit_price_vnd: Decimal
    is_outlier: bool
    outlier_reason: Optional[str] = None
    alerts: List[str] = Field(default_factory=list)


class ComparisonResponse(BaseModel):
    legal_basis: str
    valid_comparable_count: int
    details: List[ComparableCalculationDetail]
    median_indicated_unit_price_vnd: Decimal
    indicated_price_spread_ratio: Decimal
    concluded_unit_price_vnd: Decimal
    concluded_total_value_vnd: Decimal
    max_gross_adjustment_ratio: Decimal
    max_net_adjustment_ratio: Decimal
    compliance_alerts: List[str]
    requires_override_justification: bool


def _decimal_sqrt(value: Decimal) -> Decimal:
    if value <= Decimal("0"):
        return Decimal("0")
    return value.sqrt()


def _percentile_sorted(sorted_vals: List[Decimal], q: Decimal) -> Decimal:
    n = len(sorted_vals)
    if n == 1:
        return sorted_vals[0]
    pos = q * Decimal(n - 1)
    lower = int(pos)
    upper = min(lower + 1, n - 1)
    frac = pos - Decimal(lower)
    return sorted_vals[lower] + frac * (sorted_vals[upper] - sorted_vals[lower])


def calculate_real_estate_comparison(req: ComparisonRequest) -> ComparisonResponse:
    verified_comps = [c for c in req.comparables if c.evidence_verified]
    if len(verified_comps) < MIN_COMPARABLES_TT31:
        raise ValueError(
            f"INSUFFICIENT_VERIFIED_COMPARABLES_TT31: Cần tối thiểu {MIN_COMPARABLES_TT31} TSSS "
            f"đã kiểm chứng chứng cứ theo Thông tư 31/2024/TT-BTC (hiện có {len(verified_comps)})."
        )

    global_alerts: List[str] = []
    temp_details: List[ComparableCalculationDetail] = []

    for comp in verified_comps:
        raw_unit = (comp.transaction_price_vnd / comp.area_m2).quantize(FOUR_DP, rounding=ROUND_HALF_UP)
        gross_ratio = Decimal("0")
        net_ratio = Decimal("0")
        comp_alerts: List[str] = []

        for adj in comp.adjustments:
            abs_r = abs(adj.adjustment_ratio)
            gross_ratio += abs_r
            net_ratio += adj.adjustment_ratio
            if abs_r > MAX_SINGLE_FACTOR_ADJUSTMENT:
                msg = (
                    f"SINGLE_FACTOR_EXCEEDED: TSSS {comp.comparable_id} có yếu tố "
                    f"'{adj.factor_label}' điều chỉnh {quantize_ratio(abs_r * Decimal('100'))}% > 15%."
                )
                comp_alerts.append(msg)
                global_alerts.append(msg)

        gross_q = quantize_ratio(gross_ratio)
        net_q = quantize_ratio(net_ratio)

        if gross_q > MAX_GROSS_ADJUSTMENT:
            msg = (
                f"ADJUSTMENT_GROSS_EXCEEDED: TSSS {comp.comparable_id} có tổng điều chỉnh gộp "
                f"{quantize_ratio(gross_q * Decimal('100'))}% > 30% (TT 32 & 42/2024)."
            )
            comp_alerts.append(msg)
            global_alerts.append(msg)

        if abs(net_q) > MAX_NET_ADJUSTMENT:
            msg = (
                f"ADJUSTMENT_NET_EXCEEDED: TSSS {comp.comparable_id} có tổng điều chỉnh thuần "
                f"{quantize_ratio(net_q * Decimal('100'))}% vượt ngưỡng ±15% (TT 32 & 42/2024)."
            )
            comp_alerts.append(msg)
            global_alerts.append(msg)

        indicated_unit = (raw_unit * (Decimal("1") + net_q)).quantize(FOUR_DP, rounding=ROUND_HALF_UP)
        if indicated_unit <= Decimal("0"):
            raise ValueError(
                f"INVALID_INDICATED_PRICE: Đơn giá chỉ dẫn của TSSS {comp.comparable_id} <= 0."
            )

        temp_details.append(
            ComparableCalculationDetail(
                comparable_id=comp.comparable_id,
                title=comp.title,
                raw_unit_price_vnd=raw_unit,
                gross_adjustment_ratio=gross_q,
                net_adjustment_ratio=net_q,
                indicated_unit_price_vnd=indicated_unit,
                is_outlier=False,
                alerts=comp_alerts,
            )
        )

    prices = [d.indicated_unit_price_vnd for d in temp_details]
    sorted_prices = sorted(prices)
    n = len(sorted_prices)
    mid = n // 2
    if n % 2 == 1:
        median_price = sorted_prices[mid]
    else:
        median_price = ((sorted_prices[mid - 1] + sorted_prices[mid]) / Decimal("2")).quantize(
            FOUR_DP, rounding=ROUND_HALF_UP
        )

    mean_price = sum(prices, Decimal("0")) / Decimal(n)
    variance = sum(((p - mean_price) ** 2 for p in prices), Decimal("0")) / Decimal(n)
    std_dev = _decimal_sqrt(variance)

    q1 = _percentile_sorted(sorted_prices, Decimal("0.25"))
    q3 = _percentile_sorted(sorted_prices, Decimal("0.75"))
    iqr = q3 - q1
    iqr_low = q1 - OUTLIER_IQR_MULT * iqr
    iqr_high = q3 + OUTLIER_IQR_MULT * iqr

    for detail in temp_details:
        p = detail.indicated_unit_price_vnd
        deviation_from_median = (
            abs(p - median_price) / median_price if median_price > Decimal("0") else Decimal("0")
        )
        z_score = abs(p - mean_price) / std_dev if std_dev > Decimal("0") else Decimal("0")

        is_iqr_outlier = iqr > Decimal("0") and (p < iqr_low or p > iqr_high)
        is_z_outlier = z_score > OUTLIER_ZSCORE_LIMIT
        is_spread_outlier = deviation_from_median > MAX_INDICATED_SPREAD

        if is_iqr_outlier or is_z_outlier or is_spread_outlier:
            detail.is_outlier = True
            detail.outlier_reason = (
                f"OUTLIER_DETECTED: Chênh lệch trung vị={quantize_ratio(deviation_from_median * Decimal('100'))}%, "
                f"Z-score={quantize_ratio(z_score)}"
            )
            detail.alerts.append(detail.outlier_reason)
            global_alerts.append(f"TSSS {detail.comparable_id}: {detail.outlier_reason}")

    min_p = sorted_prices[0]
    max_p = sorted_prices[-1]
    spread_ratio = quantize_ratio((max_p - min_p) / min_p) if min_p > Decimal("0") else Decimal("0")
    if spread_ratio > MAX_INDICATED_SPREAD:
        global_alerts.append(
            f"INDICATED_SPREAD_EXCEEDED: Chênh lệch giữa mức giá chỉ dẫn cao nhất và thấp nhất "
            f"đạt {quantize_ratio(spread_ratio * Decimal('100'))}% > 15% (TT 42/2024)."
        )

    # Tính bình quân gia quyền ưu tiên TSSS có tổng điều chỉnh gộp nhỏ hơn
    weights: List[Decimal] = []
    for d in temp_details:
        w = Decimal("1") / (Decimal("0.01") + d.gross_adjustment_ratio)
        weights.append(w)
    total_weight = sum(weights, Decimal("0"))
    weighted_unit = sum(
        (d.indicated_unit_price_vnd * w for d, w in zip(temp_details, weights)),
        Decimal("0"),
    ) / total_weight

    concluded_unit = quantize_money(weighted_unit)
    concluded_total = quantize_money(concluded_unit * req.subject_area_m2)

    max_gross = max(d.gross_adjustment_ratio for d in temp_details)
    max_net = max(abs(d.net_adjustment_ratio) for d in temp_details)

    return ComparisonResponse(
        legal_basis="Thông tư 31/2024/TT-BTC, Thông tư 32/2024/TT-BTC & Thông tư 42/2024/TT-BTC",
        valid_comparable_count=len(temp_details),
        details=temp_details,
        median_indicated_unit_price_vnd=quantize_money(median_price),
        indicated_price_spread_ratio=spread_ratio,
        concluded_unit_price_vnd=concluded_unit,
        concluded_total_value_vnd=concluded_total,
        max_gross_adjustment_ratio=max_gross,
        max_net_adjustment_ratio=max_net,
        compliance_alerts=global_alerts,
        requires_override_justification=len(global_alerts) > 0,
    )
