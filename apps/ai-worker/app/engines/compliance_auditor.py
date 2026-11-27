from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import List
from pydantic import BaseModel, Field

REQUIRED_TT30_SECTIONS = [
    "THONG_TIN_DOANH_NGHIEP_TDG",
    "THONG_TIN_KHACH_HANG_VA_TAI_SAN",
    "MUC_DICH_VA_THOI_DIEM_TDG",
    "CO_SO_PHAP_LY_VA_CHUAN_MUC",
    "DAC_DIEM_PHAP_LY_KY_THUAT_TAI_SAN",
    "PHAN_TICH_THI_TRUONG_VA_TSSS",
    "PHUONG_PHAP_VA_KET_QUA_TINH_TOAN",
    "THOI_HAN_HIEU_LUC_VA_DIEU_KIEN_LOAI_TRU",
]

REPEALED_LEGAL_CITATIONS = [
    "11/2012/QH13",
    "126/2015/TT-BTC",
    "145/2016/TT-BTC",
    "28/2015/TT-BTC",
    "89/2013/NĐ-CP",
]


class ComplianceAuditRequest(BaseModel):
    case_code: str
    valuation_date: date
    certificate_valid_until: date
    verified_comparables_count: int = Field(ge=0)
    calculation_concluded_value_vnd: Decimal
    draft_certificate_value_vnd: Decimal
    draft_report_value_vnd: Decimal
    present_sections: List[str]
    draft_text_content: str
    appraiser_license_active: bool


class AuditFinding(BaseModel):
    code: str
    severity: str
    legal_ref: str
    message: str


class ComplianceAuditResponse(BaseModel):
    passed: bool
    critical_count: int
    warning_count: int
    findings: List[AuditFinding]


def run_tier1_compliance_audit(req: ComplianceAuditRequest) -> ComplianceAuditResponse:
    findings: List[AuditFinding] = []

    # 1. Đối chiếu chéo Zero-Reentry số liệu Bảng tính - Báo cáo - Chứng thư
    if abs(req.calculation_concluded_value_vnd - req.draft_certificate_value_vnd) > Decimal("1"):
        findings.append(
            AuditFinding(
                code="VALUE_MISMATCH_CERT_VS_CALC",
                severity="CRITICAL",
                legal_ref="Thông tư 30/2024/TT-BTC",
                message=(
                    f"Lệch số liệu giữa Bảng tính ({req.calculation_concluded_value_vnd}) "
                    f"và dự thảo Chứng thư ({req.draft_certificate_value_vnd})."
                ),
            )
        )

    if abs(req.calculation_concluded_value_vnd - req.draft_report_value_vnd) > Decimal("1"):
        findings.append(
            AuditFinding(
                code="VALUE_MISMATCH_REPORT_VS_CALC",
                severity="CRITICAL",
                legal_ref="Thông tư 30/2024/TT-BTC",
                message=(
                    f"Lệch số liệu giữa Bảng tính ({req.calculation_concluded_value_vnd}) "
                    f"và dự thảo Báo cáo TĐG ({req.draft_report_value_vnd})."
                ),
            )
        )

    # 2. Kiểm tra giới hạn hiệu lực <= 06 tháng (Luật Giá 16/2023/QH15)
    days_valid = (req.certificate_valid_until - req.valuation_date).days
    if days_valid <= 0 or days_valid > 184:
        findings.append(
            AuditFinding(
                code="VALIDITY_EXCEEDS_6_MONTHS",
                severity="CRITICAL",
                legal_ref="Luật Giá 16/2023/QH15",
                message=f"Hiệu lực Chứng thư ({days_valid} ngày) vượt giới hạn tối đa 06 tháng.",
            )
        )

    # 3. Kiểm tra tối thiểu 03 TSSS hợp lệ (TT 31/2024)
    if req.verified_comparables_count < 3:
        findings.append(
            AuditFinding(
                code="INSUFFICIENT_COMPARABLES_TT31",
                severity="CRITICAL",
                legal_ref="Thông tư 31/2024/TT-BTC",
                message=f"Chỉ có {req.verified_comparables_count}/3 TSSS có chứng cứ kiểm chứng.",
            )
        )

    # 4. Kiểm tra đủ cấu phần bắt buộc Báo cáo & Chứng thư TT 30/2024
    missing_sections = [s for s in REQUIRED_TT30_SECTIONS if s not in req.present_sections]
    if missing_sections:
        findings.append(
            AuditFinding(
                code="MISSING_TT30_SECTIONS",
                severity="CRITICAL",
                legal_ref="Thông tư 30/2024/TT-BTC",
                message=f"Thiếu cấu phần bắt buộc trong Báo cáo/Chứng thư: {', '.join(missing_sections)}.",
            )
        )

    # 5. Phát hiện trích dẫn văn bản pháp luật cũ đã hết hiệu lực
    for old_ref in REPEALED_LEGAL_CITATIONS:
        if old_ref.lower() in req.draft_text_content.lower():
            findings.append(
                AuditFinding(
                    code="REPEALED_LEGAL_CITATION",
                    severity="CRITICAL",
                    legal_ref="Luật Giá 16/2023/QH15 & Hệ Thông tư 2024",
                    message=f"Phát hiện trích dẫn văn bản hết hiệu lực '{old_ref}' trong dự thảo.",
                )
            )

    # 6. Kiểm tra hiệu lực thẻ hành nghề TĐV (NĐ 78/2024)
    if not req.appraiser_license_active:
        findings.append(
            AuditFinding(
                code="INACTIVE_APPRAISER_LICENSE",
                severity="CRITICAL",
                legal_ref="Nghị định 78/2024/NĐ-CP",
                message="Thẩm định viên phụ trách chưa có thẻ hành nghề ACTIVE hợp lệ.",
            )
        )

    critical_count = sum(1 for f in findings if f.severity == "CRITICAL")
    warning_count = sum(1 for f in findings if f.severity == "WARNING")
    return ComplianceAuditResponse(
        passed=critical_count == 0,
        critical_count=critical_count,
        warning_count=warning_count,
        findings=findings,
    )
