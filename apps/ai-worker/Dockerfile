# ==============================================================================
# VALUOS-VN AI & Decimal Calculation Worker (Python 3.12 FastAPI)
# ==============================================================================
FROM python:3.12-slim AS builder
WORKDIR /build
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends \
    build-essential libcairo2-dev libpango1.0-dev libgdk-pixbuf-2.0-dev libffi-dev \
 && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir --upgrade pip "setuptools>=78.1.1" wheel
COPY requirements.txt .
RUN pip wheel --no-cache-dir --wheel-dir /wheels -r requirements.txt

FROM python:3.12-slim AS runner
WORKDIR /app
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends \
    curl libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libpangoft2-1.0-0 \
    libharfbuzz-subset0 libgdk-pixbuf-2.0-0 shared-mime-info fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd -r vnsg && useradd -r -g vnsg vnsg

COPY --from=builder /wheels /wheels
RUN pip install --no-cache-dir --no-index --find-links=/wheels /wheels/* \
 && rm -rf /wheels \
 && (pip uninstall -y setuptools wheel || true) \
 && (pip uninstall -y pip || true) \
 && rm -rf /usr/local/lib/python3.12/ensurepip \
    /usr/local/lib/python3.12/site-packages/pip* \
    /usr/local/lib/python3.12/site-packages/setuptools* \
    /usr/local/lib/python3.12/site-packages/pkg_resources* \
    /usr/local/lib/python3.12/site-packages/wheel* \
    /usr/local/bin/pip* \
    /root/.cache \
 && python -c "import fastapi, uvicorn, pydantic, numpy, scipy, docxtpl, docx, weasyprint, qrcode, httpx; assert len(weasyprint.HTML(string='<p>VALUOS-VN</p>').write_pdf()) > 0; print('AI_WORKER_RUNTIME_OK')"
COPY --chown=vnsg:vnsg app ./app

USER vnsg
ENV PYTHONUNBUFFERED=1
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-8000}/health" || exit 1

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers ${UVICORN_WORKERS:-1}"]
