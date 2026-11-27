from __future__ import annotations

import base64
import hashlib
import html
import io
from decimal import Decimal
from typing import Dict
from pydantic import BaseModel


class AutoDocRequest(BaseModel):
    case_code: str
    certificate_number: str
    issuing_firm_name: str
    issuing_firm_tax_code: str
    client_name: str
    asset_name: str
    asset_class: str
    valuation_purpose: str
    valuation_date_iso: str
    valid_until_iso: str
    concluded_value_vnd: Decimal
    appraiser_name: str
    appraiser_license_no: str
    public_verify_url: str
    is_trial_watermark: bool = False
    asset_fields: Dict[str, str] = {}


class AutoDocResponse(BaseModel):
    html_document: str
    docx_base64: str
    document_sha256: str
    format_engine: str


def _render_tt30_html(req: AutoDocRequest) -> str:
    watermark_css = (
        '<div class="trial-wm">VALUOS-VN TRIAL — KHÔNG GIÁ TRỊ PHÁP LÝ</div>'
        if req.is_trial_watermark
        else ""
    )
    rows = "".join(
        f"<tr><th>{html.escape(k)}</th><td>{html.escape(str(v))}</td></tr>"
        for k, v in req.asset_fields.items()
    )
    formatted_val = f"{req.concluded_value_vnd:,.0f}".replace(",", ".")
    return f"""<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Chứng thư Thẩm định giá {html.escape(req.certificate_number)}</title>
<style>
  body {{ font-family: 'DejaVu Sans', Arial, sans-serif; color: #0F172A; line-height: 1.5; margin: 32px; }}
  h1 {{ color: #0F4C81; font-size: 20px; text-transform: uppercase; text-align: center; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 16px; }}
  th, td {{ border: 1px solid #CBD5E1; padding: 8px 10px; text-align: left; font-size: 13px; }}
  th {{ background: #F1F5F9; width: 35%; }}
  .value-box {{ background: #EFF6FF; border: 2px solid #0F4C81; padding: 14px; margin: 18px 0; font-weight: 700; font-size: 16px; }}
  .trial-wm {{ position: fixed; top: 40%; left: 10%; font-size: 36px; color: rgba(185,28,28,0.18); transform: rotate(-28deg); }}
  .qr-footer {{ margin-top: 24px; padding-top: 12px; border-top: 1px dashed #94A3B8; font-size: 12px; color: #334155; }}
</style>
</head>
<body>
  {watermark_css}
  <h1>CHỨNG THƯ THẨM ĐỊNH GIÁ (CHUẨN THÔNG TƯ 30/2024/TT-BTC)</h1>
  <p><strong>Số Chứng thư:</strong> {html.escape(req.certificate_number)} &nbsp;|&nbsp; <strong>Mã hồ sơ:</strong> {html.escape(req.case_code)}</p>
  <p><strong>Doanh nghiệp TĐG:</strong> {html.escape(req.issuing_firm_name)} (MST: {html.escape(req.issuing_firm_tax_code)})</p>
  <table>
    <tr><th>Khách hàng yêu cầu</th><td>{html.escape(req.client_name)}</td></tr>
    <tr><th>Tài sản thẩm định giá</th><td>{html.escape(req.asset_name)} ({html.escape(req.asset_class)})</td></tr>
    <tr><th>Mục đích thẩm định giá</th><td>{html.escape(req.valuation_purpose)}</td></tr>
    <tr><th>Thời điểm thẩm định giá</th><td>{html.escape(req.valuation_date_iso)}</td></tr>
    <tr><th>Thời hạn hiệu lực (≤ 06 tháng)</th><td>{html.escape(req.valid_until_iso)}</td></tr>
    <tr><th>Thẩm định viên hành nghề</th><td>{html.escape(req.appraiser_name)} — Số thẻ: {html.escape(req.appraiser_license_no)}</td></tr>
    {rows}
  </table>
  <div class="value-box">
    GIÁ TRỊ THẨM ĐỊNH KẾT LUẬN (ZERO-REENTRY): {formatted_val} VNĐ
  </div>
  <div class="qr-footer">
    <strong>Cơ sở pháp lý:</strong> Luật Giá 16/2023/QH15 · Nghị định 78/2024/NĐ-CP · Thông tư 30/2024/TT-BTC.<br/>
    <strong>Xác thực QR Ed25519 công khai:</strong> {html.escape(req.public_verify_url)}
  </div>
</body>
</html>"""


def generate_tt30_documents(req: AutoDocRequest) -> AutoDocResponse:
    html_doc = _render_tt30_html(req)
    docx_bytes: bytes
    engine = "python-docx+html"

    try:
        from docx import Document  # type: ignore

        doc = Document()
        doc.add_heading("CHỨNG THƯ THẨM ĐỊNH GIÁ (THÔNG TƯ 30/2024/TT-BTC)", level=1)
        doc.add_paragraph(f"Số Chứng thư: {req.certificate_number} | Mã hồ sơ: {req.case_code}")
        doc.add_paragraph(f"Đơn vị phát hành: {req.issuing_firm_name} (MST: {req.issuing_firm_tax_code})")
        doc.add_paragraph(f"Khách hàng: {req.client_name}")
        doc.add_paragraph(f"Tài sản: {req.asset_name} ({req.asset_class})")
        doc.add_paragraph(f"Mục đích: {req.valuation_purpose}")
        doc.add_paragraph(f"Thời điểm TĐG: {req.valuation_date_iso} | Hiệu lực đến: {req.valid_until_iso}")
        doc.add_paragraph(
            f"Giá trị kết luận: {req.concluded_value_vnd:,.0f} VNĐ"
        )
        doc.add_paragraph(
            f"Thẩm định viên hành nghề: {req.appraiser_name} (Thẻ: {req.appraiser_license_no})"
        )
        doc.add_paragraph(f"Liên kết xác thực QR Ed25519: {req.public_verify_url}")
        buf = io.BytesIO()
        doc.save(buf)
        docx_bytes = buf.getvalue()
        engine = "python-docx"
    except ImportError:
        docx_bytes = html_doc.encode("utf-8")
        engine = "html-fallback"

    sha256_hex = hashlib.sha256(html_doc.encode("utf-8")).hexdigest()
    return AutoDocResponse(
        html_document=html_doc,
        docx_base64=base64.b64encode(docx_bytes).decode("ascii"),
        document_sha256=sha256_hex,
        format_engine=engine,
    )
