'use client';

import { useState } from 'react';
import { RotateCw, ZoomIn, ZoomOut, ShieldCheck, FileText } from 'lucide-react';

export interface WatermarkDocumentItem {
  id: string;
  itemCode: string;
  title: string;
  mimeType: string;
  previewSummary: string;
  extractedFields?: Record<string, string>;
}

interface DynamicWatermarkViewerProps {
  document: WatermarkDocumentItem | null;
  viewerUserId: string;
  viewerIp: string;
}

export function DynamicWatermarkViewer({
  document,
  viewerUserId,
  viewerIp,
}: DynamicWatermarkViewerProps) {
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [rotationDeg, setRotationDeg] = useState<number>(0);

  const timestampLabel = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const watermarkText = `${viewerUserId} | ${viewerIp} | ${timestampLabel} UTC`;

  return (
    <section
      aria-label="Trình xem tài liệu có Dynamic Watermark"
      className="flex h-full flex-col rounded-xl border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-surface)] shadow-[var(--vnsg-shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-subtle)] px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--vnsg-text-primary)]">
          <ShieldCheck className="h-4 w-4 text-[var(--vnsg-brand-primary)]" />
          <span>{document ? `${document.itemCode} — ${document.title}` : 'Trình xem hồ sơ bảo mật'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoomPercent((z) => Math.max(50, z - 15))}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--vnsg-border-strong)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--vnsg-text-primary)] hover:bg-[var(--vnsg-bg-subtle)]"
            aria-label="Thu nhỏ tài liệu"
          >
            <ZoomOut className="h-3.5 w-3.5" />
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => setZoomPercent((z) => Math.min(200, z + 15))}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--vnsg-border-strong)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--vnsg-text-primary)] hover:bg-[var(--vnsg-bg-subtle)]"
            aria-label="Phóng to tài liệu"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRotationDeg((r) => (r + 90) % 360)}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--vnsg-border-strong)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--vnsg-text-primary)] hover:bg-[var(--vnsg-bg-subtle)]"
            aria-label="Xoay 90 độ"
          >
            <RotateCw className="h-3.5 w-3.5" />
            {rotationDeg}°
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-auto bg-[#F1F5F9] p-6">
        {!document ? (
          <div className="flex h-full min-h-[380px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-[var(--vnsg-border-strong)] bg-white p-8 text-center">
            <FileText className="mb-3 h-10 w-10 text-[var(--vnsg-text-muted)]" />
            <p className="text-sm font-semibold text-[var(--vnsg-text-primary)]">
              Chưa chọn chứng từ trong danh sách Checklist
            </p>
            <p className="mt-1 max-w-sm text-xs text-[var(--vnsg-text-muted)]">
              Chọn bất kỳ hạng mục nào ở khung bên phải để xem tài liệu gốc kèm lớp bảo vệ Dynamic Watermark chống chụp lén của VNSG-Shield Core.
            </p>
          </div>
        ) : (
          <div className="relative mx-auto min-h-[460px] max-w-2xl overflow-hidden rounded-lg border border-[var(--vnsg-border-default)] bg-white p-8 shadow-sm select-none">
            <div
              style={{
                transform: `scale(${zoomPercent / 100}) rotate(${rotationDeg}deg)`,
                transformOrigin: 'top center',
              }}
              className="transition-transform duration-150"
            >
              <div className="mb-4 flex items-center justify-between border-b border-[var(--vnsg-border-default)] pb-3">
                <div>
                  <span className="inline-block rounded bg-[var(--vnsg-shield-badge-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--vnsg-shield-badge-text)]">
                    {document.mimeType}
                  </span>
                  <h3 className="mt-1 text-base font-bold text-[var(--vnsg-text-primary)]">
                    {document.title}
                  </h3>
                </div>
                <span className="font-mono text-xs text-[var(--vnsg-text-muted)]">
                  {document.itemCode}
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[var(--vnsg-text-secondary)]">
                {document.previewSummary}
              </p>

              {document.extractedFields && Object.keys(document.extractedFields).length > 0 && (
                <div className="mt-6 rounded-lg border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] p-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--vnsg-brand-primary)]">
                    Dữ liệu OCR Zero-Reentry đã ánh xạ từ bản gốc
                  </p>
                  <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Object.entries(document.extractedFields).map(([k, v]) => (
                      <div key={k} className="rounded bg-white px-3 py-2 border border-[var(--vnsg-border-default)]">
                        <dt className="text-[11px] font-medium text-[var(--vnsg-text-muted)]">{k}</dt>
                        <dd className="mt-0.5 font-mono text-xs font-semibold text-[var(--vnsg-text-primary)]">
                          {v}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>

            {/* Dynamic Watermark Layer — chống chụp màn hình & rò rỉ dữ liệu */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-around overflow-hidden opacity-20"
            >
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="-rotate-24 whitespace-nowrap font-mono text-xs font-bold tracking-wider text-[#0F4C81]"
                >
                  {`${watermarkText}   •   ${watermarkText}`}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[var(--vnsg-border-default)] bg-[var(--vnsg-shield-badge-bg)] px-4 py-2 text-[11px] font-mono text-[var(--vnsg-shield-badge-text)]">
        <span>VNSG-Shield Dynamic Watermark Active</span>
        <span>{watermarkText}</span>
      </div>
    </section>
  );
}
