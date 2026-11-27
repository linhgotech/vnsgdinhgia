from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP, getcontext
from typing import List
from pydantic import BaseModel, Field

getcontext().prec = 28
ZERO_DP = Decimal("1")
FOUR_DP = Decimal("0.0001")


def _money(v: Decimal) -> Decimal:
    return v.quantize(ZERO_DP, rounding=ROUND_HALF_UP)


def _ratio(v: Decimal) -> Decimal:
    return v.quantize(FOUR_DP, rounding=ROUND_HALF_UP)


class ReplacementCostRequest(BaseModel):
    asset_name: str
    replacement_cost_new_vnd: Decimal = Field(gt=Decimal("0"))
    physical_depreciation_ratio: Decimal = Field(ge=Decimal("0"), le=Decimal("1"))
    functional_obsolescence_ratio: Decimal = Field(default=Decimal("0"), ge=Decimal("0"), le=Decimal("1"))
    economic_obsolescence_ratio: Decimal = Field(default=Decimal("0"), ge=Decimal("0"), le=Decimal("1"))


class ReplacementCostResponse(BaseModel):
    legal_basis: str
    remaining_quality_ratio: Decimal
    total_depreciation_vnd: Decimal
    concluded_value_vnd: Decimal


def calculate_replacement_cost(req: ReplacementCostRequest) -> ReplacementCostResponse:
    # Áp dụng chuẩn Thông tư 32/2024/TT-BTC cho Máy móc thiết bị & Phương tiện vận tải
    remaining_factor = (
        (Decimal("1") - req.physical_depreciation_ratio)
        * (Decimal("1") - req.functional_obsolescence_ratio)
        * (Decimal("1") - req.economic_obsolescence_ratio)
    )
    remaining_q = _ratio(max(Decimal("0"), remaining_factor))
    concluded = _money(req.replacement_cost_new_vnd * remaining_q)
    total_depr = _money(req.replacement_cost_new_vnd - concluded)
    return ReplacementCostResponse(
        legal_basis="Thông tư 32/2024/TT-BTC (Phương pháp Chi phí thay thế)",
        remaining_quality_ratio=remaining_q,
        total_depreciation_vnd=total_depr,
        concluded_value_vnd=concluded,
    )


class EnterpriseDcfNavRequest(BaseModel):
    # Thông tư 36/2024/TT-BTC: Chiết khấu dòng tiền tự do doanh nghiệp (FCFF) & NAV
    projected_fcff_vnd: List[Decimal] = Field(min_length=1)
    wacc: Decimal = Field(gt=Decimal("0"), lt=Decimal("1"))
    terminal_growth_rate: Decimal = Field(ge=Decimal("0"), lt=Decimal("0.2"))
    non_operating_assets_vnd: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    interest_bearing_debt_vnd: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    revalued_total_assets_vnd: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))
    revalued_total_liabilities_vnd: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))


class EnterpriseDcfNavResponse(BaseModel):
    legal_basis: str
    pv_explicit_fcff_vnd: Decimal
    pv_terminal_value_vnd: Decimal
    enterprise_value_vnd: Decimal
    dcf_equity_value_vnd: Decimal
    nav_equity_value_vnd: Decimal


def calculate_enterprise_dcf_nav(req: EnterpriseDcfNavRequest) -> EnterpriseDcfNavResponse:
    if req.wacc <= req.terminal_growth_rate:
        raise ValueError("INVALID_WACC: WACC phải lớn hơn tỷ lệ tăng trưởng dài hạn (g).")

    pv_explicit = Decimal("0")
    for idx, cf in enumerate(req.projected_fcff_vnd, start=1):
        discount_factor = (Decimal("1") + req.wacc) ** idx
        pv_explicit += cf / discount_factor

    n = len(req.projected_fcff_vnd)
    last_cf = req.projected_fcff_vnd[-1]
    terminal_value = (last_cf * (Decimal("1") + req.terminal_growth_rate)) / (
        req.wacc - req.terminal_growth_rate
    )
    pv_terminal = terminal_value / ((Decimal("1") + req.wacc) ** n)

    enterprise_value = pv_explicit + pv_terminal + req.non_operating_assets_vnd
    dcf_equity = max(Decimal("0"), enterprise_value - req.interest_bearing_debt_vnd)
    nav_equity = max(Decimal("0"), req.revalued_total_assets_vnd - req.revalued_total_liabilities_vnd)

    return EnterpriseDcfNavResponse(
        legal_basis="Thông tư 36/2024/TT-BTC (Thẩm định giá Doanh nghiệp — FCFF & NAV)",
        pv_explicit_fcff_vnd=_money(pv_explicit),
        pv_terminal_value_vnd=_money(pv_terminal),
        enterprise_value_vnd=_money(enterprise_value),
        dcf_equity_value_vnd=_money(dcf_equity),
        nav_equity_value_vnd=_money(nav_equity),
    )


class IntangibleRoyaltyRequest(BaseModel):
    # Thông tư 37/2024/TT-BTC: Phương pháp Tiền sử dụng tài sản (Relief from Royalty)
    projected_revenue_vnd: List[Decimal] = Field(min_length=1)
    royalty_rate: Decimal = Field(gt=Decimal("0"), lt=Decimal("0.5"))
    corporate_tax_rate: Decimal = Field(default=Decimal("0.20"), ge=Decimal("0"), lt=Decimal("0.5"))
    discount_rate: Decimal = Field(gt=Decimal("0"), lt=Decimal("1"))


class IntangibleRoyaltyResponse(BaseModel):
    legal_basis: str
    after_tax_royalty_savings_vnd: List[Decimal]
    concluded_intangible_value_vnd: Decimal


def calculate_intangible_relief_from_royalty(
    req: IntangibleRoyaltyRequest,
) -> IntangibleRoyaltyResponse:
    after_tax_flows: List[Decimal] = []
    pv_total = Decimal("0")
    for idx, rev in enumerate(req.projected_revenue_vnd, start=1):
        saving_after_tax = rev * req.royalty_rate * (Decimal("1") - req.corporate_tax_rate)
        after_tax_flows.append(_money(saving_after_tax))
        pv_total += saving_after_tax / ((Decimal("1") + req.discount_rate) ** idx)

    return IntangibleRoyaltyResponse(
        legal_basis="Thông tư 37/2024/TT-BTC (Phương pháp Relief from Royalty)",
        after_tax_royalty_savings_vnd=after_tax_flows,
        concluded_intangible_value_vnd=_money(pv_total),
    )
