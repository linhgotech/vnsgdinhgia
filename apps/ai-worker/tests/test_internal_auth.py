import json
import time
import pytest
from fastapi import HTTPException

from app.core.internal_auth import sign_internal_request, verify_internal_hmac_payload


def test_internal_hmac_accepts_valid_signed_request():
    body_bytes = json.dumps(
        {
            "asset_name": "Máy CNC",
            "replacement_cost_new_vnd": "1000000000",
            "physical_depreciation_ratio": "0.20",
        }
    ).encode("utf-8")
    headers = sign_internal_request(
        method="POST",
        path="/api/v1/calc/cost",
        raw_body=body_bytes,
    )
    verify_internal_hmac_payload(
        method="POST",
        path="/api/v1/calc/cost",
        raw_body=body_bytes,
        x_vnsg_internal_signature=headers["X-VNSG-Internal-Signature"],
        x_vnsg_timestamp=headers["X-VNSG-Timestamp"],
    )


def test_internal_hmac_blocks_missing_replay_and_tampered_signature():
    body_bytes = json.dumps({"case_id": "case-1"}).encode("utf-8")

    # 1. Thiếu header -> 401
    with pytest.raises(HTTPException) as exc_missing:
        verify_internal_hmac_payload(
            method="POST",
            path="/api/v1/calc/cost",
            raw_body=body_bytes,
            x_vnsg_internal_signature="",
            x_vnsg_timestamp="",
        )
    assert exc_missing.value.status_code == 401
    assert exc_missing.value.detail == "INTERNAL_HMAC_HEADERS_MISSING"

    # 2. Quá cửa sổ Replay > 30 giây -> 401
    expired_headers = sign_internal_request(
        method="POST",
        path="/api/v1/calc/cost",
        raw_body=body_bytes,
        now_sec=int(time.time()) - 45,
    )
    with pytest.raises(HTTPException) as exc_replay:
        verify_internal_hmac_payload(
            method="POST",
            path="/api/v1/calc/cost",
            raw_body=body_bytes,
            x_vnsg_internal_signature=expired_headers["X-VNSG-Internal-Signature"],
            x_vnsg_timestamp=expired_headers["X-VNSG-Timestamp"],
        )
    assert exc_replay.value.status_code == 401
    assert exc_replay.value.detail == "INTERNAL_HMAC_REPLAY_WINDOW_EXCEEDED"

    # 3. Chữ ký bị chỉnh sửa -> 401
    valid_headers = sign_internal_request(
        method="POST",
        path="/api/v1/calc/cost",
        raw_body=body_bytes,
    )
    with pytest.raises(HTTPException) as exc_tampered:
        verify_internal_hmac_payload(
            method="POST",
            path="/api/v1/calc/cost",
            raw_body=body_bytes,
            x_vnsg_internal_signature="0" * 64,
            x_vnsg_timestamp=valid_headers["X-VNSG-Timestamp"],
        )
    assert exc_tampered.value.status_code == 401
    assert exc_tampered.value.detail == "INTERNAL_HMAC_SIGNATURE_MISMATCH"
