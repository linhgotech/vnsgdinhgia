'use client';

import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Camera, MapPin, Wifi, WifiOff, CheckCircle2, Trash2, UploadCloud } from 'lucide-react';
import {
  listOfflineSurveyDrafts,
  markSurveyDraftStatus,
  saveOfflineSurveyDraft,
  sha256HexBrowser,
  type OfflineSurveyDraft,
  type OfflineSurveyPhoto,
} from '@/lib/offline-survey-db';
import { vnsgApiRequest } from '@/lib/api-client';

export default function FieldSurveyPwaPage() {
  const params = useParams<{ caseId: string }>();
  const caseId = params?.caseId ?? 'case-re-001';

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [guideName, setGuideName] = useState<string>('');
  const [fieldNotes, setFieldNotes] = useState<string>('');
  const [photos, setPhotos] = useState<OfflineSurveyPhoto[]>([]);
  const [hasSignature, setHasSignature] = useState<boolean>(false);
  const [savedDrafts, setSavedDrafts] = useState<OfflineSurveyDraft[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<boolean>(false);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    void listOfflineSurveyDrafts(caseId)
      .then((rows) => setSavedDrafts(rows))
      .catch(() => undefined);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [caseId]);

  function handleCheckInGps() {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setCoords({ lat: 10.77521, lng: 106.68814, accuracy: 18 });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        });
      },
      () => {
        setGpsError('Không lấy được GPS trình duyệt — đã dùng tọa độ giả lập kiểm thử (10.77521, 106.68814).');
        setCoords({ lat: 10.77521, lng: 106.68814, accuracy: 22 });
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  async function handlePhotoCapture(angleCode: string, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const lat = coords?.lat ?? 10.77521;
    const lng = coords?.lng ?? 106.68814;
    const capturedAtIso = new Date().toISOString();

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = async () => {
      const canvas = document.createElement('canvas');
      const maxW = 1024;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(0, canvas.height - 62, canvas.width, 62);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(
          `ĐỊNH GIÁ TOÀN TRÌNH | CASE: ${caseId} | ANGLE: ${angleCode}`,
          12,
          canvas.height - 36,
        );
        ctx.font = '13px monospace';
        ctx.fillText(
          `GPS: ${lat}, ${lng} | UTC: ${capturedAtIso}`,
          12,
          canvas.height - 14,
        );
      }
      URL.revokeObjectURL(objectUrl);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const sha256 = await sha256HexBrowser(dataUrl);
      setPhotos((prev) => [
        ...prev.filter((p) => p.angleCode !== angleCode),
        {
          id: `${angleCode}-${Date.now()}`,
          angleCode,
          dataUrl,
          sha256,
          latitude: lat,
          longitude: lng,
          capturedAtIso,
          watermarkApplied: true,
        },
      ]);
    };
    img.src = objectUrl;
  }

  function startSign(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#0F172A';
    ctx.lineCap = 'round';
  }

  function moveSign(e: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
    setHasSignature(true);
  }

  function endSign() {
    drawingRef.current = false;
  }

  function clearSignature() {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  }

  async function handleSaveAndSync() {
    if (!coords) {
      setStatusMessage('Bắt buộc Check-in tọa độ GPS trước khi lưu biên bản khảo sát.');
      return;
    }
    if (photos.length < 3) {
      setStatusMessage(`Hard Gate Stage 3: Cần tối thiểu 03 ảnh góc có Watermark (hiện có ${photos.length}/3).`);
      return;
    }
    if (!guideName.trim() || !hasSignature || !sigCanvasRef.current) {
      setStatusMessage('Bắt buộc nhập tên và thu chữ ký cảm ứng của người dẫn khảo sát.');
      return;
    }

    const idempotencyKey = `survey-${caseId}-${Date.now()}`;
    const signatureDataUrl = sigCanvasRef.current.toDataURL('image/png');
    const draft: OfflineSurveyDraft = {
      idempotencyKey,
      caseId,
      latitude: coords.lat,
      longitude: coords.lng,
      gpsAccuracyMeters: coords.accuracy,
      inspectedAtIso: new Date().toISOString(),
      guideFullName: guideName.trim(),
      guideSignatureDataUrl: signatureDataUrl,
      photos,
      fieldNotes,
      syncStatus: 'PENDING_SYNC',
      updatedAtIso: new Date().toISOString(),
    };

    await saveOfflineSurveyDraft(draft);
    setSavedDrafts((prev) => [draft, ...prev]);

    if (!isOnline) {
      setStatusMessage('Đang ngoại tuyến: Đã lưu an toàn vào IndexedDB (SHA-256). Hệ thống sẽ tự đồng bộ khi có 4G/Wi-Fi.');
      return;
    }

    try {
      await vnsgApiRequest(`/cases/${caseId}/field-inspections`, {
        method: 'POST',
        idempotencyKey,
        body: {
          caseId,
          latitude: draft.latitude,
          longitude: draft.longitude,
          gpsAccuracyMeters: draft.gpsAccuracyMeters,
          inspectedAtIso: draft.inspectedAtIso,
          guideFullName: draft.guideFullName,
          guideSignatureDataUrl: draft.guideSignatureDataUrl,
          photos: draft.photos.map((p) => ({
            angleCode: p.angleCode,
            storageKey: `field/${caseId}/${p.angleCode}.jpg`,
            sha256: p.sha256,
            latitude: p.latitude,
            longitude: p.longitude,
            capturedAtIso: p.capturedAtIso,
            watermarkApplied: p.watermarkApplied,
          })),
          fieldNotes: draft.fieldNotes,
          idempotencyKey,
        },
      });
      await markSurveyDraftStatus(idempotencyKey, 'SYNCED');
      setStatusMessage('Đã đồng bộ Biên bản khảo sát hiện trường thành công và neo vào Audit Chain!');
    } catch {
      setStatusMessage('Đã lưu bản sao Offline vào IndexedDB (chờ đồng bộ lại khi kết nối máy chủ API sẵn sàng).');
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-[var(--vnsg-bg-canvas)] pb-12">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--vnsg-border-default)] bg-white px-4 py-3">
        <div>
          <p className="font-mono text-[11px] font-bold text-[var(--vnsg-brand-primary)]">
            FIELD SURVEY PWA • {caseId}
          </p>
          <h1 className="text-sm font-bold text-[var(--vnsg-text-primary)]">Khảo sát Hiện trường Offline-first</h1>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
              isOnline
                ? 'bg-[var(--vnsg-sla-ok-bg)] text-[var(--vnsg-sla-ok-text)]'
                : 'bg-[var(--vnsg-sla-warn-bg)] text-[var(--vnsg-sla-warn-text)]'
            }`}
          >
            {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {isOnline ? 'Online' : 'Offline Mode'}
          </span>
          <Link href={`/cases/${caseId}`} className="text-xs font-semibold text-[var(--vnsg-brand-primary)]">
            Hồ sơ
          </Link>
        </div>
      </header>

      <main className="space-y-4 p-4">
        {/* Bước 1: GPS Check-in */}
        <section className="rounded-xl border border-[var(--vnsg-border-default)] bg-white p-4 shadow-[var(--vnsg-shadow-card)]">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--vnsg-brand-primary)]">
            Bước 1 • Check-in Tọa độ GPS thực tế
          </h2>
          <button
            type="button"
            onClick={handleCheckInGps}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--vnsg-brand-primary)] py-2.5 text-xs font-bold text-white"
          >
            <MapPin className="h-4 w-4" />
            Lấy tọa độ GPS hiện tại
          </button>
          {coords && (
            <p className="mt-2 rounded bg-[var(--vnsg-sla-ok-bg)] px-3 py-2 font-mono text-xs font-semibold text-[var(--vnsg-sla-ok-text)]">
              WGS84: {coords.lat}, {coords.lng} (Sai số ±{coords.accuracy}m)
            </p>
          )}
          {gpsError && <p className="mt-1.5 text-[11px] text-[var(--vnsg-sla-warn-text)]">{gpsError}</p>}
        </section>

        {/* Bước 2: Chụp ảnh có đóng Watermark Canvas */}
        <section className="rounded-xl border border-[var(--vnsg-border-default)] bg-white p-4 shadow-[var(--vnsg-shadow-card)]">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--vnsg-brand-primary)]">
            Bước 2 • Chụp ảnh góc bắt buộc ({photos.length}/3 — Watermark GPS + UTC)
          </h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { code: 'FRONT_FACADE', label: 'Mặt tiền & Số nhà' },
              { code: 'STREET_ACCESS', label: 'Đường tiếp giáp' },
              { code: 'INTERIOR_MAIN', label: 'Hiện trạng bên trong' },
            ].map((slot) => {
              const captured = photos.find((p) => p.angleCode === slot.code);
              return (
                <label
                  key={slot.code}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[var(--vnsg-border-strong)] bg-[var(--vnsg-bg-canvas)] p-2.5 text-center"
                >
                  {captured ? (
                    <CheckCircle2 className="mb-1 h-5 w-5 text-[var(--vnsg-sla-ok-text)]" />
                  ) : (
                    <Camera className="mb-1 h-5 w-5 text-[var(--vnsg-text-muted)]" />
                  )}
                  <span className="text-[11px] font-semibold text-[var(--vnsg-text-primary)]">
                    {slot.label}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handlePhotoCapture(slot.code, e)}
                    className="hidden"
                  />
                </label>
              );
            })}
          </div>
        </section>

        {/* Bước 3: Chữ ký cảm ứng người dẫn khảo sát */}
        <section className="rounded-xl border border-[var(--vnsg-border-default)] bg-white p-4 shadow-[var(--vnsg-shadow-card)]">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--vnsg-brand-primary)]">
              Bước 3 • Chữ ký điện tử Người dẫn khảo sát
            </h2>
            <button
              type="button"
              onClick={clearSignature}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--vnsg-sla-breach-text)]"
            >
              <Trash2 className="h-3 w-3" /> Xóa ký
            </button>
          </div>

          <input
            value={guideName}
            onChange={(e) => setGuideName(e.target.value)}
            placeholder="Họ tên người dẫn khảo sát *"
            className="mt-2.5 w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2 text-xs"
          />

          <canvas
            ref={sigCanvasRef}
            width={420}
            height={140}
            onPointerDown={startSign}
            onPointerMove={moveSign}
            onPointerUp={endSign}
            onPointerLeave={endSign}
            className="mt-2.5 w-full touch-none rounded-lg border border-[var(--vnsg-border-strong)] bg-[#F8FAFC]"
          />

          <textarea
            rows={2}
            value={fieldNotes}
            onChange={(e) => setFieldNotes(e.target.value)}
            placeholder="Ghi chú hiện trạng kết cấu, ranh giới, tranh chấp (nếu có)..."
            className="mt-2.5 w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2 text-xs"
          />
        </section>

        {statusMessage && (
          <div className="rounded-lg border border-[var(--vnsg-shield-badge-text)]/30 bg-[var(--vnsg-shield-badge-bg)] p-3 text-xs font-semibold text-[var(--vnsg-shield-badge-text)]">
            {statusMessage}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleSaveAndSync()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--vnsg-brand-primary)] py-3 text-sm font-bold text-white shadow-sm hover:bg-[var(--vnsg-brand-primary-hover)]"
        >
          <UploadCloud className="h-4 w-4" />
          Lưu Offline IndexedDB &amp; Đồng bộ Biên bản
        </button>

        {savedDrafts.length > 0 && (
          <div className="rounded-xl border border-[var(--vnsg-border-default)] bg-white p-3 text-xs">
            <p className="font-bold text-[var(--vnsg-text-primary)]">
              Hàng đợi Offline IndexedDB ({savedDrafts.length} biên bản)
            </p>
            <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-[var(--vnsg-text-muted)]">
              {savedDrafts.slice(0, 3).map((d) => (
                <li key={d.idempotencyKey}>
                  {d.idempotencyKey} • {d.syncStatus} ({d.photos.length} ảnh)
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
