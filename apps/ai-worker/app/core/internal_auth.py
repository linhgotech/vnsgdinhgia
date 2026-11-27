from __future__ import annotations

import hashlib
import hmac
import time
from typing import Dict, Optional
from fastapi import Header, HTTPException, Request, status
from app.config import settings

MAX_REPLAY_WINDOW_SECONDS = 30


def compute_internal_hmac_signature(
    secret: str,
    timestamp_sec: str,
    method: str,
    path: str,
    raw_body: bytes,
) -> str:
    body_hash = hashlib.sha256(raw_body).hexdigest()
    canonical = f"{timestamp_sec}.{method.upper()}.{path}.{body_hash}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), canonical, hashlib.sha256).hexdigest()


def sign_internal_request(
    method: str,
    path: str,
    raw_body: bytes = b"",
    secret: Optional[str] = None,
    now_sec: Optional[int] = None,
) -> Dict[str, str]:
    resolved_secret = secret or settings.internal_service_hmac_secret
    ts = str(now_sec if now_sec is not None else int(time.time()))
    sig = compute_internal_hmac_signature(
        secret=resolved_secret,
        timestamp_sec=ts,
        method=method,
        path=path,
        raw_body=raw_body,
    )
    return {
        "X-VNSG-Timestamp": ts,
        "X-VNSG-Internal-Signature": sig,
    }


def verify_internal_hmac_payload(
    method: str,
    path: str,
    raw_body: bytes,
    x_vnsg_internal_signature: str,
    x_vnsg_timestamp: str,
    secret: Optional[str] = None,
    now_sec: Optional[int] = None,
) -> None:
    if not x_vnsg_internal_signature or not x_vnsg_timestamp:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="INTERNAL_HMAC_HEADERS_MISSING",
        )

    if not x_vnsg_timestamp.isdigit() or len(x_vnsg_internal_signature) != 64:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="INTERNAL_HMAC_FORMAT_INVALID",
        )

    current_sec = now_sec if now_sec is not None else int(time.time())
    req_sec = int(x_vnsg_timestamp)
    if abs(current_sec - req_sec) > MAX_REPLAY_WINDOW_SECONDS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="INTERNAL_HMAC_REPLAY_WINDOW_EXCEEDED",
        )

    expected = compute_internal_hmac_signature(
        secret=secret or settings.internal_service_hmac_secret,
        timestamp_sec=x_vnsg_timestamp,
        method=method,
        path=path,
        raw_body=raw_body,
    )

    if not hmac.compare_digest(expected.lower(), x_vnsg_internal_signature.lower()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="INTERNAL_HMAC_SIGNATURE_MISMATCH",
        )


async def verify_internal_hmac(
    request: Request,
    x_vnsg_internal_signature: str = Header(default=""),
    x_vnsg_timestamp: str = Header(default=""),
) -> None:
    raw_body = await request.body()
    verify_internal_hmac_payload(
        method=request.method,
        path=request.url.path,
        raw_body=raw_body,
        x_vnsg_internal_signature=x_vnsg_internal_signature,
        x_vnsg_timestamp=x_vnsg_timestamp,
    )
