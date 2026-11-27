from datetime import date
from decimal import Decimal
import pytest

from app.engines.comparison_engine import (
    AdjustmentFactor,
    ComparableInput,
    ComparisonRequest,
    calculate_real_estate_comparison,
)
from app.engines.cost_income_engine import (
    EnterpriseDcfNavRequest,
    IntangibleRoyaltyRequest,
    ReplacementCostRequest,
    calculate_enterprise_dcf_nav,
    calculate_intangible_relief_from_royalty,
    calculate_replacement_cost,
)
from app.engines.ocr_pipeline import OcrExtractRequest, extract_structured_document
from app.engines.compliance_auditor import ComplianceAuditRequest, run_tier1_compliance_audit
from app.engines.autodoc_generator import AutoDocRequest, generate_tt30_documents


def test_comparison_decimal_exact_within_thresholds():
    req = ComparisonRequest(
        subject_area_m2=Decimal("100"),
        comparables=[
            ComparableInput(
                comparable_id="TSSS-1",
                title="Nhà phố đường A",
                transaction_price_vnd=Decimal("10000000000"),
                area_m2=Decimal("100"),
                evidence_verified=True,
                adjustments=[
                    AdjustmentFactor(factor_code="LOC", factor_label="Vị trí", adjustment_ratio=Decimal("0.05")),
                    AdjustmentFactor(factor_code="TIME", factor_label="Thời điểm", adjustment_ratio=Decimal("-0.02")),
                ],
            ),
            ComparableInput(
                comparable_id="TSSS-2",
                title="Nhà phố đường B",
                transaction_price_vnd=Decimal("10500000000"),
                area_m2=Decimal("100"),
                evidence_verified=True,
                adjustments=[
                    AdjustmentFactor(factor_code="LOC", factor_label="Vị trí", adjustment_ratio=Decimal("-0.03")),
                ],
            ),
            ComparableInput(
                comparable_id="TSSS-3",
                title="Nhà phố đường C",
                transaction_price_vnd=Decimal("9800000000"),
                area_m2=Decimal("100"),
                evidence_verified=True,
                adjustments=[
                    AdjustmentFactor(factor_code="WIDTH", factor_label="Mặt tiền", adjustment_ratio=Decimal("0.04")),
                ],
            ),
        ],
    )
    res = calculate_real_estate_comparison(req)
    assert res.valid_comparable_count == 3
    assert res.requires_override_justification is False
    assert res.concluded_total_value_vnd == res.concluded_unit_price_vnd * Decimal("100")


def test_comparison_blocks_fewer_than_3_verified_tt31():
    req = ComparisonRequest(
        subject_area_m2=Decimal("80"),
        comparables=[
            ComparableInput(
                comparable_id="TSSS-1",
                title="A",
                transaction_price_vnd=Decimal("8000000000"),
                area_m2=Decimal("80"),
                evidence_verified=True,
            ),
            ComparableInput(
                comparable_id="TSSS-2",
                title="B",
                transaction_price_vnd=Decimal("8200000000"),
                area_m2=Decimal("80"),
                evidence_verified=True,
            ),
            ComparableInput(
                comparable_id="TSSS-3",
                title="C",
                transaction_price_vnd=Decimal("8100000000"),
                area_m2=Decimal("80"),
                evidence_verified=False,
            ),
        ],
    )
    with pytest.raises(ValueError, match="INSUFFICIENT_VERIFIED_COMPARABLES_TT31"):
        calculate_real_estate_comparison(req)


def test_comparison_flags_gross_adjustment_and_outlier():
    req = ComparisonRequest(
        subject_area_m2=Decimal("100"),
        comparables=[
            ComparableInput(
                comparable_id="TSSS-1",
                title="A",
                transaction_price_vnd=Decimal("10000000000"),
                area_m2=Decimal("100"),
                evidence_verified=True,
                adjustments=[],
            ),
            ComparableInput(
                comparable_id="TSSS-2",
                title="B",
                transaction_price_vnd=Decimal("10200000000"),
                area_m2=Decimal("100"),
                evidence_verified=True,
                adjustments=[],
            ),
            ComparableInput(
                comparable_id="TSSS-3",
                title="C Outlier",
                transaction_price_vnd=Decimal("14000000000"),
                area_m2=Decimal("100"),
                evidence_verified=True,
                adjustments=[
                    AdjustmentFactor(factor_code="LOC", factor_label="Vị trí", adjustment_ratio=Decimal("0.20")),
                    AdjustmentFactor(factor_code="SHAPE", factor_label="Hình dáng", adjustment_ratio=Decimal("-0.18")),
                ],
            ),
        ],
    )
    res = calculate_real_estate_comparison(req)
    assert res.requires_override_justification is True
    assert any("ADJUSTMENT_GROSS_EXCEEDED" in a for a in res.compliance_alerts)
    assert any(d.is_outlier for d in res.details)


def test_cost_dcf_nav_and_royalty_decimal_engines():
    cost = calculate_replacement_cost(
        ReplacementCostRequest(
            asset_name="Máy CNC Nhật Bản",
            replacement_cost_new_vnd=Decimal("2000000000"),
            physical_depreciation_ratio=Decimal("0.25"),
            functional_obsolescence_ratio=Decimal("0.10"),
        )
    )
    assert cost.remaining_quality_ratio == Decimal("0.6750")
    assert cost.concluded_value_vnd == Decimal("1350000000")

    dcf = calculate_enterprise_dcf_nav(
        EnterpriseDcfNavRequest(
            projected_fcff_vnd=[Decimal("1000000000"), Decimal("1100000000"), Decimal("1210000000")],
            wacc=Decimal("0.12"),
            terminal_growth_rate=Decimal("0.04"),
            interest_bearing_debt_vnd=Decimal("2000000000"),
            revalued_total_assets_vnd=Decimal("18000000000"),
            revalued_total_liabilities_vnd=Decimal("5000000000"),
        )
    )
    assert dcf.nav_equity_value_vnd == Decimal("13000000000")
    assert dcf.dcf_equity_value_vnd > Decimal("0")

    royalty = calculate_intangible_relief_from_royalty(
        IntangibleRoyaltyRequest(
            projected_revenue_vnd=[Decimal("50000000000"), Decimal("55000000000")],
            royalty_rate=Decimal("0.03"),
            corporate_tax_rate=Decimal("0.20"),
            discount_rate=Decimal("0.14"),
        )
    )
    assert royalty.after_tax_royalty_savings_vnd[0] == Decimal("1200000000")
    assert royalty.concluded_intangible_value_vnd > Decimal("0")


def test_ocr_and_tier1_compliance_auditor_and_autodoc():
    ocr = extract_structured_document(
        OcrExtractRequest(
            document_type="LAND_USE_CERTIFICATE",
            raw_text=(
                "Số phát hành: DA 654321\n"
                "Số vào sổ: CS01234\n"
                "Thửa đất số: 128\n"
                "Tờ bản đồ số: 45\n"
                "Diện tích: 105.5 m2\n"
                "Mục đích sử dụng: Đất ở tại đô thị\n"
                "Thời hạn sử dụng: Lâu dài\n"
            ),
        )
    )
    assert ocr.extracted_fields["parcel_number"] == "128"
    assert ocr.extracted_fields["land_area_m2"] == "105.5"
    assert len(ocr.fields_requiring_review) == 0

    audit = run_tier1_compliance_audit(
        ComplianceAuditRequest(
            case_code="VNSG-2026-0001",
            valuation_date=date(2026, 11, 1),
            certificate_valid_until=date(2027, 7, 1),  # > 6 tháng -> phải báo CRITICAL
            verified_comparables_count=2,
            calculation_concluded_value_vnd=Decimal("10000000000"),
            draft_certificate_value_vnd=Decimal("10500000000"),
            draft_report_value_vnd=Decimal("10000000000"),
            present_sections=["THONG_TIN_DOANH_NGHIEP_TDG"],
            draft_text_content="Áp dụng theo Luật Giá 11/2012/QH13 và Thông tư 126/2015/TT-BTC",
            appraiser_license_active=False,
        )
    )
    assert audit.passed is False
    codes = {f.code for f in audit.findings}
    assert "VALUE_MISMATCH_CERT_VS_CALC" in codes
    assert "VALIDITY_EXCEEDS_6_MONTHS" in codes
    assert "INSUFFICIENT_COMPARABLES_TT31" in codes
    assert "REPEALED_LEGAL_CITATION" in codes
    assert "INACTIVE_APPRAISER_LICENSE" in codes

    doc = generate_tt30_documents(
        AutoDocRequest(
            case_code="VNSG-2026-0001",
            certificate_number="2600001/CT-VNSG",
            issuing_firm_name="Công ty TNHH TĐG VALUOS",
            issuing_firm_tax_code="0312345678",
            client_name="Ngân hàng TMCP Mẫu",
            asset_name="Nhà phố Quận 1",
            asset_class="REAL_ESTATE",
            valuation_purpose="Thế chấp vay vốn",
            valuation_date_iso="2026-11-01",
            valid_until_iso="2027-05-01",
            concluded_value_vnd=Decimal("10000000000"),
            appraiser_name="Nguyễn Minh Tuấn",
            appraiser_license_no="XIII18.1234",
            public_verify_url="https://valuos.vn/verify/VNSG-ABC123",
            is_trial_watermark=True,
            asset_fields={"Số thửa": "128", "Diện tích": "105.5 m2"},
        )
    )
    assert len(doc.document_sha256) == 64
    assert "VALUOS-VN TRIAL" in doc.html_document
