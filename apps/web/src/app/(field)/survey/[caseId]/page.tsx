'use client';

import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Camera,
  MapPin,
  Wifi,
  WifiOff,
  CheckCircle2,
  Trash2,
  UploadCloud,
  Compass,
  Plus,
  RotateCcw,
  Eye,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  listOfflineSurveyDrafts,
  markSurveyDraftStatus,
  saveOfflineSurveyDraft,
  sha256HexBrowser,
  type OfflineSurveyDraft,
  type OfflineSurveyPhoto,
} from '@/lib/offline-survey-db';
import { SystemProgressBar } from '@/components/ui/system-progress-bar';
import { vnsgApiRequest } from '@/lib/api-client';

interface ReverseGeocodeInfo {
  latitude: number;
  longitude: number;
  street: string;
  ward: string;
  district: string;
  province: string;
  fullAddress: string;
}

const MANDATORY_SLOTS = [
  { code: 'FRONT_FACADE', label: 'Mặt tiền & Số nhà' },
  { code: 'STREET_ACCESS', label: 'Đường tiếp giáp' },
  { code: 'INTERIOR_MAIN', label: 'Hiện trạng bên trong' },
] as const;

function degreesToVietnameseDirection(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return 'Chưa có la bàn';
  const normalized = ((deg % 360) + 360) % 360;
  const labels = [
    'Bắc',
    'Đông Bắc',
    'Đông',
    'Đông Nam',
    'Nam',
    'Tây Nam',
    'Tây',
    'Tây Bắc',
  ];
  const idx = Math.round(normalized / 45) % 8;
  return `${labels[idx]} (${Math.round(normalized)}°)`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function formatViDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export default function FieldSurveyPwaPage() {
  const params = useParams<{ caseId: string }>();
  const caseId = params?.caseId ?? '';

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [addressInfo, setAddressInfo] = useState<ReverseGeocodeInfo | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);
  const [compassActive, setCompassActive] = useState<boolean>(false);

  const [guideName, setGuideName] = useState<string>('');
  const [fieldNotes, setFieldNotes] = useState<string>('');
  const [photos, setPhotos] = useState<OfflineSurveyPhoto[]>([]);
  const [customPhotoName, setCustomPhotoName] = useState<string>('');

  // Pending photo review modal (freshly captured/uploaded OR inspecting saved photo)
  const [reviewPhoto, setReviewPhoto] = useState<{
    photo: OfflineSurveyPhoto;
    mode: 'NEW_CONFIRM' | 'INSPECT_SAVED';
  } | null>(null);

  const [hasSignature, setHasSignature] = useState<boolean>(false);
  const [savedDrafts, setSavedDrafts] = useState<OfflineSurveyDraft[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<'info' | 'error' | 'success'>('info');

  // In-app progress bar
  const [busyVisible, setBusyVisible] = useState(false);
  const [busyPercent, setBusyPercent] = useState(0);
  const [busyLabel, setBusyLabel] = useState('');
  const [busySubLabel, setBusySubLabel] = useState('');

  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<boolean>(false);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (caseId) {
      void listOfflineSurveyDrafts(caseId)
        .then((rows) => setSavedDrafts(rows))
        .catch(() => undefined);
    }

    const onOrientation = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        setHeadingDeg(Math.round(webkitHeading));
        setCompassActive(true);
      } else if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        setHeadingDeg(Math.round((360 - ev.alpha) % 360));
        setCompassActive(true);
      }
    };

    window.addEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
    window.addEventListener('deviceorientation', onOrientation, true);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [caseId]);

  async function requestCompassPermission() {
    const devOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        if (res === 'granted') {
          setCompassActive(true);
        }
      } catch {
        // ignore if unsupported
      }
    }
  }

  async function resolveRealAddress(lat: number, lng: number): Promise<ReverseGeocodeInfo | null> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return null;
    }
    try {
      const res = await vnsgApiRequest<ReverseGeocodeInfo>(
        `/comparables/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
        { suppressGlobalProgress: true },
      );
      setAddressInfo(res);
      return res;
    } catch {
      return null;
    }
  }

  function handleCheckInGps() {
    setGpsError(null);
    void requestCompassPermission();

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError(
        'Trình duyệt hoặc thiết bị này không hỗ trợ GPS (Geolocation). Vui lòng mở trên điện thoại hoặc bật quyền Định vị (HTTPS).',
      );
      return;
    }

    setBusyVisible(true);
    setBusyLabel('Đang khóa vệ tinh GPS WGS84 thực tế...');
    setBusySubLabel('Đảm bảo sai số vị trí thấp nhất cho Biên bản hiện trường');
    setBusyPercent(35);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCoords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        };
        setCoords(nextCoords);
        if (typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)) {
          setHeadingDeg(Math.round(pos.coords.heading));
          setCompassActive(true);
        }
        setBusyLabel('Đang định danh Tên đường, Phường/Xã, Tỉnh/TP từ tọa độ thực tế...');
        setBusyPercent(72);

        void resolveRealAddress(nextCoords.lat, nextCoords.lng).finally(() => {
          setBusyPercent(100);
          window.setTimeout(() => {
            setBusyVisible(false);
            setBusyPercent(0);
          }, 300);
        });
      },
      (err) => {
        setBusyVisible(false);
        setBusyPercent(0);
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Bạn đã từ chối quyền GPS. Vui lòng cấp quyền Vị trí (Location) cho trình duyệt rồi bấm Check-in lại — hệ thống không dùng tọa độ giả lập.'
            : 'Không bắt được tín hiệu GPS thực tế (hãy ra gần cửa sổ/ngoài trời hoặc bật Định vị chính xác cao rồi thử lại).',
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  async function handlePhotoCapture(
    angleCode: string,
    photoTitle: string,
    e: ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!coords) {
      setStatusType('error');
      setStatusMessage(
        'Bắt buộc Check-in tọa độ GPS thực tế ở Bước 1 trước khi chụp ảnh để đóng Watermark vị trí chuẩn.',
      );
      return;
    }

    setStatusMessage(null);
    setBusyVisible(true);
    setBusyLabel(`Đang xử lý & đóng Watermark góc trên bên phải cho ảnh "${photoTitle}"...`);
    setBusySubLabel('Gắn tên ảnh, tên đường, phường/xã, tỉnh/TP, tọa độ WGS84 & hướng thực tế');
    setBusyPercent(40);

    let resolvedAddr = addressInfo;
    if (!resolvedAddr && isOnline) {
      resolvedAddr = await resolveRealAddress(coords.lat, coords.lng);
    }

    const capturedAtIso = new Date().toISOString();
    const headingLabel = degreesToVietnameseDirection(headingDeg);
    const streetText = resolvedAddr?.street || (isOnline ? 'Đang cập nhật tuyến đường' : 'Ngoại tuyến (chỉ lưu GPS)');
    const wardText = resolvedAddr?.ward || resolvedAddr?.district || '—';
    const provinceText = resolvedAddr?.province || 'Việt Nam';
    const fullAddress =
      resolvedAddr?.fullAddress ||
      [streetText, wardText, provinceText].filter((s) => s && s !== '—').join(', ');

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        const maxW = 1280;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = Math.max(480, Math.round(img.width * scale));
        canvas.height = Math.max(360, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');

        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          // Top-Right Rounded Frosted Dark Watermark Box
          const padX = Math.max(14, Math.round(canvas.width * 0.018));
          const padY = Math.max(11, Math.round(canvas.width * 0.013));
          const fontSizeTitle = Math.max(13, Math.round(canvas.width * 0.016));
          const fontSizeBody = Math.max(11, Math.round(canvas.width * 0.0135));
          const lineHeight = Math.round(fontSizeBody * 1.48);

          const lines: Array<{ text: string; font: string; color: string }> = [
            {
              text: `ĐỊNH GIÁ • ${photoTitle}`,
              font: `800 ${fontSizeTitle}px system-ui, -apple-system, sans-serif`,
              color: '#FCD34D',
            },
            {
              text: `Đường: ${streetText}`,
              font: `700 ${fontSizeBody}px system-ui, -apple-system, sans-serif`,
              color: '#FFFFFF',
            },
            {
              text: `P/Xã: ${wardText} • Tỉnh/TP: ${provinceText}`,
              font: `600 ${fontSizeBody}px system-ui, -apple-system, sans-serif`,
              color: '#E2E8F0',
            },
            {
              text: `WGS84: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)} (±${coords.accuracy}m)`,
              font: `700 ${fontSizeBody}px ui-monospace, monospace`,
              color: '#7DD3FC',
            },
            {
              text: `Hướng: ${headingLabel} • ${formatViDateTime(capturedAtIso)}`,
              font: `600 ${fontSizeBody}px ui-monospace, monospace`,
              color: '#FDE68A',
            },
          ];

          let maxLineWidth = 0;
          for (const line of lines) {
            ctx.font = line.font;
            const w = ctx.measureText(line.text).width;
            if (w > maxLineWidth) maxLineWidth = w;
          }

          const maxBoxW = Math.round(canvas.width * 0.78);
          const boxW = Math.min(maxBoxW, Math.ceil(maxLineWidth + padX * 2));
          const boxH = Math.ceil(padY * 2 + lines.length * lineHeight);
          const margin = Math.max(12, Math.round(canvas.width * 0.018));
          const boxX = canvas.width - boxW - margin;
          const boxY = margin;

          ctx.save();
          drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 14);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
          ctx.stroke();

          ctx.beginPath();
          drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 14);
          ctx.clip();

          let curY = boxY + padY + fontSizeTitle;
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            ctx.font = line.font;
            ctx.fillStyle = line.color;
            ctx.fillText(line.text, boxX + padX, curY, boxW - padX * 2);
            curY += lineHeight;
          }
          ctx.restore();
        }

        URL.revokeObjectURL(objectUrl);
        setBusyPercent(85);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        const sha256 = await sha256HexBrowser(dataUrl);
        setBusyPercent(100);

        const preparedPhoto: OfflineSurveyPhoto = {
          id: `${angleCode}-${Date.now()}`,
          angleCode,
          customName: photoTitle,
          dataUrl,
          sha256,
          latitude: coords.lat,
          longitude: coords.lng,
          gpsAccuracyMeters: coords.accuracy,
          street: streetText,
          ward: wardText,
          district: resolvedAddr?.district,
          province: provinceText,
          addressText: fullAddress,
          headingDeg,
          headingLabel,
          capturedAtIso,
          watermarkApplied: true,
        };

        // Open Full Photo Review Modal immediately before committing!
        setReviewPhoto({ photo: preparedPhoto, mode: 'NEW_CONFIRM' });
      } finally {
        window.setTimeout(() => {
          setBusyVisible(false);
          setBusyPercent(0);
        }, 250);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setBusyVisible(false);
      setBusyPercent(0);
      setStatusType('error');
      setStatusMessage('Không thể đọc tệp ảnh vừa chọn. Vui lòng chụp lại bằng camera hoặc chọn ảnh JPG/PNG.');
    };
    img.src = objectUrl;
  }

  function handleConfirmReviewPhoto() {
    if (!reviewPhoto) return;
    const { photo, mode } = reviewPhoto;
    if (mode === 'NEW_CONFIRM') {
      const isMandatory = MANDATORY_SLOTS.some((s) => s.code === photo.angleCode);
      setPhotos((prev) =>
        isMandatory
          ? [...prev.filter((p) => p.angleCode !== photo.angleCode), photo]
          : [...prev, photo],
      );
      if (!isMandatory) {
        setCustomPhotoName('');
      }
      setStatusType('success');
      setStatusMessage(`Đã xác nhận lưu ảnh "${photo.customName}" có Watermark GPS & Hướng.`);
    }
    setReviewPhoto(null);
  }

  function handleDiscardOrDeleteReviewPhoto() {
    if (!reviewPhoto) return;
    if (reviewPhoto.mode === 'INSPECT_SAVED') {
      setPhotos((prev) => prev.filter((p) => p.id !== reviewPhoto.photo.id));
      setStatusType('info');
      setStatusMessage(`Đã xóa ảnh "${reviewPhoto.photo.customName}". Bạn có thể chụp lại ngay.`);
    } else {
      setStatusType('info');
      setStatusMessage(`Đã hủy ảnh "${reviewPhoto.photo.customName}" để chụp lại.`);
    }
    setReviewPhoto(null);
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
      setStatusType('error');
      setStatusMessage('Bắt buộc Check-in tọa độ GPS thực tế trước khi lưu biên bản khảo sát.');
      return;
    }
    if (photos.length < 3) {
      setStatusType('error');
      setStatusMessage(
        `Hard Gate Stage 3: Cần tối thiểu 03 ảnh hiện trường có Watermark đã xác nhận (hiện có ${photos.length}/3).`,
      );
      return;
    }
    if (!guideName.trim() || !hasSignature || !sigCanvasRef.current) {
      setStatusType('error');
      setStatusMessage('Bắt buộc nhập tên và thu chữ ký cảm ứng của người dẫn khảo sát.');
      return;
    }

    setBusyVisible(true);
    setBusyLabel('Đang niêm phong Biên bản khảo sát Offline IndexedDB (SHA-256)...');
    setBusySubLabel(`${photos.length} ảnh Watermark GPS`);
    setBusyPercent(40);

    const idempotencyKey = `survey-${caseId}-${Date.now()}`;
    const signatureDataUrl = sigCanvasRef.current.toDataURL('image/png');
    const draft: OfflineSurveyDraft = {
      idempotencyKey,
      caseId,
      latitude: coords.lat,
      longitude: coords.lng,
      gpsAccuracyMeters: coords.accuracy,
      addressText: addressInfo?.fullAddress,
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
      setBusyPercent(100);
      setStatusType('info');
      setStatusMessage(
        'Đang ngoại tuyến: Đã lưu an toàn vào IndexedDB (SHA-256). Hệ thống sẽ tự đồng bộ khi có 4G/Wi-Fi.',
      );
      window.setTimeout(() => {
        setBusyVisible(false);
        setBusyPercent(0);
      }, 300);
      return;
    }

    setBusyLabel('Đang đồng bộ Biên bản hiện trường lên máy chủ Hồ sơ...');
    setBusyPercent(75);
    try {
      await vnsgApiRequest(`/cases/${caseId}/field-inspections`, {
        method: 'POST',
        idempotencyKey,
        suppressGlobalProgress: true,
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
            customName: p.customName,
            addressText: p.addressText,
            headingDeg: p.headingDeg ?? undefined,
            headingLabel: p.headingLabel,
            storageKey: `field/${caseId}/${p.id}.jpg`,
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
      setSavedDrafts((prev) =>
        prev.map((d) => (d.idempotencyKey === idempotencyKey ? { ...d, syncStatus: 'SYNCED' } : d)),
      );
      setBusyPercent(100);
      setStatusType('success');
      setStatusMessage(
        `Đã đồng bộ Biên bản khảo sát hiện trường (${draft.photos.length} ảnh Watermark GPS) thành công và neo vào Audit Chain!`,
      );
    } catch {
      setStatusType('info');
      setStatusMessage(
        'Đã lưu bản sao Offline vào IndexedDB (chờ đồng bộ lại khi kết nối máy chủ API sẵn sàng).',
      );
    } finally {
      window.setTimeout(() => {
        setBusyVisible(false);
        setBusyPercent(0);
      }, 350);
    }
  }

  const customPhotos = photos.filter((p) => !MANDATORY_SLOTS.some((s) => s.code === p.angleCode));

  return (
    <div className="relative mx-auto min-h-screen max-w-xl overflow-x-hidden bg-gradient-to-br from-[#fdfbf5] via-[#f4f7fc] to-[#edf2f9] pb-14">
      <div
        aria-hidden="true"
        className="vnsg-trong-dong-layer vnsg-trong-dong-backdrop-workspace pointer-events-none fixed inset-0 z-0 select-none"
      />
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--vnsg-border-default)] bg-white/90 px-4 py-3 backdrop-blur-md">
        <div>
          <p className="font-mono text-[11px] font-bold text-[var(--vnsg-brand-primary)]">
            FIELD SURVEY PWA • {caseId.slice(0, 12)}
          </p>
          <h1 className="text-sm font-black text-[var(--vnsg-text-primary)]">
            Khảo sát Hiện trường Offline-first
          </h1>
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
          <Link
            href={`/cases/${caseId}`}
            className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-[var(--vnsg-brand-primary)]"
          >
            Về Hồ sơ
          </Link>
        </div>
      </header>

      <main className="relative z-10 space-y-4 p-4">
        <SystemProgressBar
          visible={busyVisible}
          progress={busyPercent}
          label={busyLabel}
          sublabel={busySubLabel}
        />

        {/* Bước 1: Real GPS + Reverse Geocode + Compass Heading */}
        <section className="rounded-2xl border border-[var(--vnsg-border-default)] bg-white p-4 shadow-[var(--vnsg-shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-black uppercase tracking-wide text-[var(--vnsg-brand-primary)]">
              Bước 1 • Check-in GPS Thực tế &amp; La bàn Hướng
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
              <Compass className={`h-3 w-3 ${compassActive ? 'text-emerald-600' : 'text-slate-400'}`} />
              {degreesToVietnameseDirection(headingDeg)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCheckInGps}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--vnsg-brand-primary)] py-2.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95"
          >
            <MapPin className="h-4 w-4" />
            {coords ? 'Cập nhật lại Tọa độ GPS & Địa chỉ thực tế' : 'Check-in Tọa độ GPS thực tế'}
          </button>

          {coords && (
            <div className="mt-2.5 space-y-1 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs">
              <p className="font-mono font-bold text-emerald-900">
                WGS84: {coords.lat}, {coords.lng} (Sai số ±{coords.accuracy}m)
              </p>
              {addressInfo ? (
                <div className="space-y-0.5 text-[11px] text-emerald-800">
                  <p>
                    <strong>Đường:</strong> {addressInfo.street || '—'}
                  </p>
                  <p>
                    <strong>Phường/Xã:</strong> {addressInfo.ward || addressInfo.district || '—'} •{' '}
                    <strong>Tỉnh/TP:</strong> {addressInfo.province || '—'}
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-emerald-700">
                  {isOnline
                    ? 'Đang lấy tên đường & địa chỉ hành chính từ OpenStreetMap...'
                    : 'Đang ngoại tuyến: Watermark sẽ ghi chuẩn tọa độ WGS84 & hướng la bàn.'}
                </p>
              )}
            </div>
          )}

          {gpsError && (
            <div className="mt-2 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{gpsError}</span>
            </div>
          )}
        </section>

        {/* Bước 2: Mandatory 3 Angles + Unlimited Custom Named Photos + Top-Right Watermark */}
        <section className="space-y-3 rounded-2xl border border-[var(--vnsg-border-default)] bg-white p-4 shadow-[var(--vnsg-shadow-card)]">
          <div>
            <h2 className="text-xs font-black uppercase tracking-wide text-[var(--vnsg-brand-primary)]">
              Bước 2 • Chụp ảnh Hiện trường ({photos.length} ảnh — tối thiểu 3 góc bắt buộc)
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Mỗi ảnh tự động đóng Watermark bo tròn ở <strong>góc trên bên phải</strong> (Tên ảnh, Đường, Phường/Xã, Tỉnh/TP, WGS84, Hướng) và bật màn hình xem lại để chọn <strong>Xóa &amp; Chụp lại</strong> hoặc <strong>Done</strong>.
            </p>
          </div>

          {/* 3 Mandatory Slots */}
          <div className="grid grid-cols-3 gap-2">
            {MANDATORY_SLOTS.map((slot) => {
              const captured = photos.find((p) => p.angleCode === slot.code);
              return (
                <div
                  key={slot.code}
                  className="flex flex-col overflow-hidden rounded-xl border-2 border-dashed border-[var(--vnsg-border-strong)] bg-[var(--vnsg-bg-canvas)]"
                >
                  {captured ? (
                    <button
                      type="button"
                      onClick={() => setReviewPhoto({ photo: captured, mode: 'INSPECT_SAVED' })}
                      className="group relative h-24 w-full overflow-hidden"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={captured.dataUrl}
                        alt={captured.customName}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40 text-[10px] font-extrabold text-white opacity-0 transition group-hover:opacity-100">
                        <Eye className="mr-1 h-3.5 w-3.5" /> Xem lại
                      </span>
                      <span className="absolute bottom-1 left-1 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                        ✓ Đã lưu
                      </span>
                    </button>
                  ) : (
                    <label className="flex h-24 cursor-pointer flex-col items-center justify-center p-2 text-center hover:bg-blue-50/60">
                      <Camera className="mb-1 h-5 w-5 text-[var(--vnsg-brand-primary)]" />
                      <span className="text-[11px] font-bold text-[var(--vnsg-text-primary)]">
                        {slot.label}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => void handlePhotoCapture(slot.code, slot.label, e)}
                        className="hidden"
                      />
                    </label>
                  )}
                  {captured && (
                    <div className="flex items-center justify-between bg-white px-2 py-1 text-[10px]">
                      <span className="truncate font-bold text-slate-700">{slot.label}</span>
                      <label className="cursor-pointer font-bold text-[#2f6fed]">
                        Đổi
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={(e) => void handlePhotoCapture(slot.code, slot.label, e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add Custom Named Survey Photo */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
            <p className="text-xs font-extrabold text-slate-800">
              + Thêm ảnh khảo sát mới tùy chọn (gắn tên riêng trên Watermark)
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                value={customPhotoName}
                onChange={(e) => setCustomPhotoName(e.target.value)}
                placeholder="Nhập tên ảnh (VD: Mặt hông trái, Sân thượng, Số máy CNC...)"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <label
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white transition ${
                  customPhotoName.trim().length >= 2
                    ? 'bg-[#2f6fed] hover:bg-blue-700'
                    : 'bg-slate-400 pointer-events-none'
                }`}
              >
                <Plus className="h-4 w-4" />
                Chụp / Tải ảnh mới
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={customPhotoName.trim().length < 2}
                  onChange={(e) =>
                    void handlePhotoCapture(
                      `CUSTOM_${Date.now()}`,
                      customPhotoName.trim(),
                      e,
                    )
                  }
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Custom Photos Gallery */}
          {customPhotos.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-bold text-slate-600">
                Ảnh bổ sung đã xác nhận ({customPhotos.length} ảnh — bấm vào ảnh để xem to hoặc xóa):
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {customPhotos.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setReviewPhoto({ photo: p, mode: 'INSPECT_SAVED' })}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.dataUrl}
                      alt={p.customName}
                      className="h-24 w-full object-cover"
                    />
                    <div className="px-2 py-1.5">
                      <p className="truncate text-[11px] font-extrabold text-slate-800">
                        {p.customName}
                      </p>
                      <p className="truncate font-mono text-[9px] text-slate-500">
                        {p.headingLabel}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Bước 3: Chữ ký cảm ứng người dẫn khảo sát */}
        <section className="rounded-2xl border border-[var(--vnsg-border-default)] bg-white p-4 shadow-[var(--vnsg-shadow-card)]">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-wide text-[var(--vnsg-brand-primary)]">
              Bước 3 • Chữ ký điện tử Người dẫn khảo sát
            </h2>
            <button
              type="button"
              onClick={clearSignature}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600"
            >
              <Trash2 className="h-3 w-3" /> Xóa ký
            </button>
          </div>

          <input
            value={guideName}
            onChange={(e) => setGuideName(e.target.value)}
            placeholder="Họ tên người dẫn khảo sát *"
            className="mt-2.5 w-full rounded-xl border border-[var(--vnsg-border-strong)] px-3 py-2 text-xs"
          />

          <canvas
            ref={sigCanvasRef}
            width={460}
            height={140}
            onPointerDown={startSign}
            onPointerMove={moveSign}
            onPointerUp={endSign}
            onPointerLeave={endSign}
            className="mt-2.5 w-full touch-none rounded-xl border border-[var(--vnsg-border-strong)] bg-[#F8FAFC]"
          />

          <textarea
            rows={2}
            value={fieldNotes}
            onChange={(e) => setFieldNotes(e.target.value)}
            placeholder="Ghi chú hiện trạng kết cấu, ranh giới, tranh chấp (nếu có)..."
            className="mt-2.5 w-full rounded-xl border border-[var(--vnsg-border-strong)] px-3 py-2 text-xs"
          />
        </section>

        {statusMessage && (
          <div
            className={`rounded-xl border p-3 text-xs font-bold ${
              statusType === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : statusType === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-blue-200 bg-blue-50 text-blue-900'
            }`}
          >
            {statusMessage}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleSaveAndSync()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--vnsg-brand-primary)] py-3.5 text-sm font-black text-white shadow-sm hover:opacity-95"
        >
          <UploadCloud className="h-4 w-4" />
          Lưu Offline IndexedDB &amp; Đồng bộ Biên bản ({photos.length} ảnh)
        </button>

        {savedDrafts.length > 0 && (
          <div className="rounded-2xl border border-[var(--vnsg-border-default)] bg-white p-3.5 text-xs">
            <p className="font-black text-[var(--vnsg-text-primary)]">
              Hàng đợi Offline IndexedDB ({savedDrafts.length} biên bản)
            </p>
            <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-[var(--vnsg-text-muted)]">
              {savedDrafts.slice(0, 4).map((d) => (
                <li key={d.idempotencyKey}>
                  {d.idempotencyKey} • {d.syncStatus} ({d.photos.length} ảnh)
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>

      {/* ================================================================= */}
      {/* FULL-SIZE WATERMARKED PHOTO REVIEW MODAL                          */}
      {/* ================================================================= */}
      {reviewPhoto && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm">
          <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-[26px] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#2f6fed]">
                  {reviewPhoto.mode === 'NEW_CONFIRM'
                    ? 'XEM LẠI ẢNH VỪA CHỤP TRƯỚC KHI LƯU'
                    : 'CHI TIẾT ẢNH KHẢO SÁT ĐÃ LƯU'}
                </p>
                <h3 className="text-sm font-black text-slate-900">
                  {reviewPhoto.photo.customName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewPhoto(null)}
                className="rounded-xl bg-slate-100 p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-950 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={reviewPhoto.photo.dataUrl}
                alt={reviewPhoto.photo.customName}
                className="mx-auto max-h-[58vh] w-auto rounded-xl object-contain"
              />
            </div>

            <div className="space-y-3 border-t border-slate-200 bg-slate-50 px-5 py-4 text-xs">
              <div className="grid grid-cols-1 gap-1.5 text-[11px] text-slate-700 sm:grid-cols-2">
                <p>
                  <strong>Địa chỉ:</strong> {reviewPhoto.photo.addressText || '—'}
                </p>
                <p className="font-mono">
                  <strong>WGS84:</strong> {reviewPhoto.photo.latitude}, {reviewPhoto.photo.longitude}
                </p>
                <p>
                  <strong>Hướng la bàn:</strong> {reviewPhoto.photo.headingLabel || '—'}
                </p>
                <p className="truncate font-mono text-[10px] text-slate-500">
                  <strong>SHA-256:</strong> {reviewPhoto.photo.sha256.slice(0, 24)}...
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDiscardOrDeleteReviewPhoto}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
                >
                  <RotateCcw className="h-4 w-4" />
                  {reviewPhoto.mode === 'NEW_CONFIRM' ? 'Xóa & Chụp lại' : 'Xóa ảnh này'}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReviewPhoto}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {reviewPhoto.mode === 'NEW_CONFIRM' ? 'Done — Xác nhận lưu ảnh' : 'Đóng'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
