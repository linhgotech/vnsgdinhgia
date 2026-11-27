from __future__ import annotations

import re
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel

OcrDocumentType = Literal[
    "LAND_USE_CERTIFICATE",
    "VEHICLE_INSPECTION_CERT",
    "BUSINESS_REGISTRATION",
    "FINANCIAL_STATEMENTS",
]

MANUAL_REVIEW_CONFIDENCE_THRESHOLD = 0.90


class OcrExtractRequest(BaseModel):
    document_type: OcrDocumentType
    raw_text: str


class OcrFieldResult(BaseModel):
    field_name: str
    value: Optional[str]
    confidence: float
    requires_manual_review: bool


class OcrExtractResponse(BaseModel):
    document_type: OcrDocumentType
    extracted_fields: Dict[str, Optional[str]]
    field_details: List[OcrFieldResult]
    overall_confidence: float
    fields_requiring_review: List[str]


PATTERNS: Dict[OcrDocumentType, Dict[str, str]] = {
    "LAND_USE_CERTIFICATE": {
        "certificate_serial_no": r"(?:Số phát hành|Sê-ri|Seri)[:\s]+([A-Z]{2}\s?\d{6})",
        "certificate_registry_no": r"(?:Số vào sổ|Vào sổ cấp GCN)[:\s]+([A-Z0-9\-\/]+)",
        "parcel_number": r"(?:Thửa đất số|Số thửa)[:\s]+(\d+)",
        "map_sheet_number": r"(?:Tờ bản đồ số|Tờ bản đồ)[:\s]+(\d+)",
        "land_area_m2": r"(?:Diện tích)[:\s]+(\d+(?:[.,]\d+)?)\s*(?:m2|m²)",
        "land_use_purpose": r"(?:Mục đích sử dụng)[:\s]+([^\n;]+)",
        "land_use_term": r"(?:Thời hạn sử dụng)[:\s]+([^\n;]+)",
    },
    "VEHICLE_INSPECTION_CERT": {
        "license_plate": r"(?:Biển kiểm soát|Biển đăng ký)[:\s]+([0-9]{2}[A-Z]{1,2}[-\s]?\d{3,5}\.?\d{0,2})",
        "chassis_number": r"(?:Số khung|VIN)[:\s]+([A-Z0-9]{10,20})",
        "engine_number": r"(?:Số máy)[:\s]+([A-Z0-9\-]{6,20})",
        "manufacture_year": r"(?:Năm sản xuất)[:\s]+(19\d{2}|20\d{2})",
        "inspection_valid_until": r"(?:Có hiệu lực đến hết ngày|Hạn đăng kiểm)[:\s]+(\d{2}[\/\-]\d{2}[\/\-]\d{4})",
    },
    "BUSINESS_REGISTRATION": {
        "tax_code": r"(?:Mã số doanh nghiệp|MST)[:\s]+(\d{10}(?:-\d{3})?)",
        "charter_capital_vnd": r"(?:Vốn điều lệ)[:\s]+([\d\.,]+)",
        "legal_representative": r"(?:Người đại diện theo pháp luật)[:\s]+([^\n;]+)",
    },
    "FINANCIAL_STATEMENTS": {
        "revenue_last_year_vnd": r"(?:Doanh thu thuần|Tổng doanh thu)[:\s]+([\d\.,]+)",
        "net_income_last_year_vnd": r"(?:Lợi nhuận sau thuế)[:\s]+(-?[\d\.,]+)",
        "total_assets_vnd": r"(?:Tổng cộng tài sản|Tổng tài sản)[:\s]+([\d\.,]+)",
        "total_liabilities_vnd": r"(?:Nợ phải trả)[:\s]+([\d\.,]+)",
    },
}


def extract_structured_document(req: OcrExtractRequest) -> OcrExtractResponse:
    field_patterns = PATTERNS[req.document_type]
    extracted: Dict[str, Optional[str]] = {}
    details: List[OcrFieldResult] = []
    review_fields: List[str] = []

    for field_name, pattern in field_patterns.items():
        match = re.search(pattern, req.raw_text, flags=re.IGNORECASE)
        if match:
            val = match.group(1).strip()
            # Đánh giá độ tin cậy theo độ rõ ràng và chiều dài trường trích xuất
            confidence = 0.96 if len(val) >= 2 and "?" not in val else 0.78
        else:
            val = None
            confidence = 0.0

        needs_review = confidence < MANUAL_REVIEW_CONFIDENCE_THRESHOLD
        if needs_review:
            review_fields.append(field_name)

        extracted[field_name] = val
        details.append(
            OcrFieldResult(
                field_name=field_name,
                value=val,
                confidence=confidence,
                requires_manual_review=needs_review,
            )
        )

    overall = round(sum(d.confidence for d in details) / len(details), 4) if details else 0.0
    return OcrExtractResponse(
        document_type=req.document_type,
        extracted_fields=extracted,
        field_details=details,
        overall_confidence=overall,
        fields_requiring_review=review_fields,
    )
