from __future__ import annotations

from fastapi import Depends, FastAPI, HTTPException, status
from app.core.internal_auth import verify_internal_hmac
from app.engines.comparison_engine import (
    ComparisonRequest,
    ComparisonResponse,
    calculate_real_estate_comparison,
)
from app.engines.cost_income_engine import (
    EnterpriseDcfNavRequest,
    EnterpriseDcfNavResponse,
    IntangibleRoyaltyRequest,
    IntangibleRoyaltyResponse,
    ReplacementCostRequest,
    ReplacementCostResponse,
    calculate_enterprise_dcf_nav,
    calculate_intangible_relief_from_royalty,
    calculate_replacement_cost,
)
from app.engines.ocr_pipeline import (
    OcrExtractRequest,
    OcrExtractResponse,
    extract_structured_document,
)
from app.engines.compliance_auditor import (
    ComplianceAuditRequest,
    ComplianceAuditResponse,
    run_tier1_compliance_audit,
)
from app.engines.autodoc_generator import (
    AutoDocRequest,
    AutoDocResponse,
    generate_tt30_documents,
)

app = FastAPI(
    title="VALUOS-VN AI, OCR & Decimal Calculation Worker (Private Service)",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "valuos-vn-ai-worker",
        "network_zone": "render-private-only",
        "auth_mode": "HMAC-SHA256-30s",
        "decimal_precision": 28,
    }


@app.post(
    "/api/v1/calc/comparison",
    response_model=ComparisonResponse,
    dependencies=[Depends(verify_internal_hmac)],
)
def calc_comparison(req: ComparisonRequest) -> ComparisonResponse:
    try:
        return calculate_real_estate_comparison(req)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))


@app.post(
    "/api/v1/calc/cost",
    response_model=ReplacementCostResponse,
    dependencies=[Depends(verify_internal_hmac)],
)
def calc_cost(req: ReplacementCostRequest) -> ReplacementCostResponse:
    return calculate_replacement_cost(req)


@app.post(
    "/api/v1/calc/dcf-nav",
    response_model=EnterpriseDcfNavResponse,
    dependencies=[Depends(verify_internal_hmac)],
)
def calc_dcf_nav(req: EnterpriseDcfNavRequest) -> EnterpriseDcfNavResponse:
    try:
        return calculate_enterprise_dcf_nav(req)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))


@app.post(
    "/api/v1/calc/royalty",
    response_model=IntangibleRoyaltyResponse,
    dependencies=[Depends(verify_internal_hmac)],
)
def calc_royalty(req: IntangibleRoyaltyRequest) -> IntangibleRoyaltyResponse:
    return calculate_intangible_relief_from_royalty(req)


@app.post(
    "/api/v1/ocr/extract",
    response_model=OcrExtractResponse,
    dependencies=[Depends(verify_internal_hmac)],
)
def run_ocr(req: OcrExtractRequest) -> OcrExtractResponse:
    return extract_structured_document(req)


@app.post(
    "/api/v1/audit/tier1",
    response_model=ComplianceAuditResponse,
    dependencies=[Depends(verify_internal_hmac)],
)
def run_audit(req: ComplianceAuditRequest) -> ComplianceAuditResponse:
    return run_tier1_compliance_audit(req)


@app.post(
    "/api/v1/autodoc/generate",
    response_model=AutoDocResponse,
    dependencies=[Depends(verify_internal_hmac)],
)
def run_autodoc(req: AutoDocRequest) -> AutoDocResponse:
    return generate_tt30_documents(req)
