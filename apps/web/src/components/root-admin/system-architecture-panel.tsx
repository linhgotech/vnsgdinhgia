'use client';

import { useState } from 'react';
import { VNSG_CHECKLIST_RULES } from '@valuos/valuation-rules';
import {
  CheckCircle2,
  ShieldCheck,
  Layers,
  Building2,
  Lock,
  FileCheck2,
  MapPin,
  Cpu,
} from 'lucide-react';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';

const SEVEN_STAGES = [
  {
    no: '01',
    title: 'Tiếp nhận & Kiểm tra Xung đột lợi ích',
    sla: 'SLA ≤ 30 phút',
    law: 'Luật Giá 16/2023/QH15',
    detail:
      'Quét tự động CCCD/MST các bên liên quan qua hàm băm SHA-256 trên bảng vnsg_conflict_entities. Chặn cứng khởi tạo hồ sơ nếu phát hiện xung đột lợi ích.',
  },
  {
    no: '02',
    title: 'Dynamic Checklist & Trích xuất OCR',
    sla: 'Hard Gate Pháp lý',
    law: 'Thông tư 30/2024/TT-BTC',
    detail:
      'Tự sinh bộ tài liệu bắt buộc theo 5 nhóm tài sản. Khóa chuyển bước khi thiếu tài liệu bắt buộc; chỉ Giám đốc kèm MFA TOTP được miễn trừ tài liệu có điều kiện.',
  },
  {
    no: '03',
    title: 'Khảo sát Hiện trường PWA Ngoại tuyến',
    sla: 'GPS + ≥ 3 Ảnh Watermark',
    law: 'Thông tư 30/2024/TT-BTC',
    detail:
      'Check-in WGS84 GPS thực tế, đóng dấu tọa độ + UTC + SHA-256 lên ảnh gốc, thu chữ ký cảm ứng người dẫn khảo sát và lưu đệm an toàn IndexedDB.',
  },
  {
    no: '04',
    title: 'Thu thập Tài sản So sánh & Bản đồ GIS',
    sla: 'Tối thiểu 03 TSSS',
    law: 'Thông tư 31/2024/TT-BTC',
    detail:
      'Tìm kiếm TSSS lân cận theo bán kính PostGIS, cưỡng chế tối thiểu 03 TSSS có đầy đủ bằng chứng nguồn tin (ảnh chụp, URL, phiếu khảo sát) và thời điểm kiểm chứng.',
  },
  {
    no: '05',
    title: 'Bảng tính No-Excel (Decimal) & Auto-Doc',
    sla: '4 Phương pháp chuẩn 2024',
    law: 'Thông tư 32, 36, 37, 42/2024',
    detail:
      'Loại bỏ 100% sai số dấu phẩy động Excel: So sánh BĐS (cảnh báo Gộp > 30%, Thuần > ±15%), Chi phí thay thế MMTB/PTVT, DCF/NAV Doanh nghiệp, Tiền bản quyền Vô hình.',
  },
  {
    no: '06',
    title: 'Kiểm soát Chất lượng 3 Tầng & Ký số Chứng thư',
    sla: 'SoD • Thẻ TĐV NĐ 78',
    law: 'NĐ 78/2024 • Luật Giá 16/2023',
    detail:
      'Tầng 1 AI Auditor quét chéo sai lệch; Tầng 2 QC Manager soát xét độc lập (cấm tự duyệt); Tầng 3 Ký số TĐV hành nghề còn hạn, khóa hiệu lực Chứng thư tối đa 06 tháng.',
  },
  {
    no: '07',
    title: 'Lưu trữ Bất biến WORM 10 Năm & Xác thực QR',
    sla: 'WORM ≥ 3.653 ngày',
    law: 'Thông tư 30/2024/TT-BTC',
    detail:
      'Đóng gói bất biến toàn bộ hồ sơ + chuỗi băm SHA-256 Merkle Audit Chain + mã QR ký số Ed25519 chống giả mạo và kho dữ liệu Flywheel phục vụ tra cứu.',
  },
];

const SHIELD_LAYERS = [
  {
    title: 'Mã hóa Envelope AES-256-GCM (128-bit Tag) & HKDF',
    desc: 'Mỗi bản ghi PII (CCCD, MST, bí mật MFA) được mã hóa bằng DEK riêng 256-bit, bọc bởi KEK dẫn xuất HKDF-SHA256 theo từng Tenant và hỗ trợ xoay vòng khóa v1 → v2 không gián đoạn.',
  },
  {
    title: 'Chuỗi băm Bất biến SHA-256 Merkle Audit Chain',
    desc: 'Mọi bước duyệt checklist, chốt bảng tính, phê duyệt QA và phát hành Chứng thư đều nối chuỗi hash SHA-256 và khóa Trigger cấm UPDATE/DELETE trong 10 năm.',
  },
  {
    title: 'Phân quyền Zero-Trust RBAC & Tách biệt Trách nhiệm (SoD)',
    desc: 'Cô lập dữ liệu 23/23 bảng vnsg_* bằng PostgreSQL FORCE Row Level Security, xác thực Argon2id/scrypt, OTP Gmail 6 số, MFA TOTP và chặn tuyệt đối người lập tự duyệt/tự ký.',
  },
  {
    title: 'Chứng thư QR Chống giả mạo Ed25519 & Adaptive WAF',
    desc: 'Mỗi Chứng thư mang chữ ký mật mã Ed25519 xác minh công khai trong 3 giây, kèm tường lửa Prompt Injection, chống SQLi, Dynamic Watermark và hot-reload luật bảo mật.',
  },
];

export function SystemArchitecturePanel() {
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);
  const [subTab, setSubTab] = useState<'stages' | 'assets' | 'shield'>('stages');

  return (
    <div className="space-y-5">
      <div className="vnsg-glass-card flex flex-wrap gap-2 rounded-2xl p-2">
        {[
          { id: 'stages', label: '7 Giai đoạn Tự Động Toàn Trình', icon: Layers },
          { id: 'assets', label: '5 Nhóm Tài sản (TT 2024)', icon: Building2 },
          { id: 'shield', label: 'VNSG-Shield Core', icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                pulseStepTransition();
                setSubTab(t.id as typeof subTab);
              }}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                active ? 'vnsg-cobalt-btn' : 'text-slate-600 hover:bg-white/80 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'stages' && (
        <section className="space-y-4">
          <div className="vnsg-hologram-card rounded-3xl p-6">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#8c672b]">
              Compliance-by-Design &amp; Zero-Reentry (Chỉ Root Admin)
            </p>
            <h3 className="mt-1 text-xl font-black text-slate-900">
              Quy trình 7 Giai đoạn Thẩm định giá Khép kín
            </h3>
            <p className="mt-1.5 max-w-3xl text-xs text-slate-600">
              Nhập liệu một lần duy nhất, dữ liệu tự động kế thừa xuyên suốt từ Stage 1 đến Stage 7
              với các cổng khóa pháp lý (Hard Gates) được cưỡng chế trực tiếp tại tầng Database &amp; API.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {SEVEN_STAGES.map((st) => (
              <article key={st.no} className="vnsg-glass-card rounded-2xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#4f88f8] to-[#2f6fed] font-mono text-sm font-black text-white shadow-sm">
                      {st.no}
                    </span>
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900">{st.title}</h4>
                      <p className="text-[11px] font-bold text-[#8c672b]">{st.law}</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-blue-200 bg-blue-50/90 px-2.5 py-0.5 text-[10px] font-bold text-[#2f6fed]">
                    {st.sla}
                  </span>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">{st.detail}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {subTab === 'assets' && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Object.values(VNSG_CHECKLIST_RULES.templates).map((tpl) => (
            <article key={tpl.asset_class} className="vnsg-glass-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#2f6fed]">
                  {tpl.circular_ref}
                </span>
                <span className="font-mono text-[10px] font-bold text-slate-400">
                  {tpl.asset_class}
                </span>
              </div>
              <h4 className="mt-2.5 text-base font-extrabold text-slate-900">{tpl.display_name}</h4>
              <p className="mt-1 text-[11px] font-semibold text-[#8c672b]">
                Phương pháp: {tpl.allowed_methods.join(', ')}
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                {tpl.items.map((it) => (
                  <li key={it.code} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>
                      <strong className="font-mono text-[11px] text-slate-800">{it.code}</strong>:{' '}
                      {it.name}{' '}
                      {it.is_mandatory && (
                        <span className="ml-1 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                          BẮT BUỘC
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}

      {subTab === 'shield' && (
        <section className="space-y-4">
          <div className="vnsg-hologram-card rounded-3xl p-6">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#2f6fed]">
              <Lock className="h-4 w-4" />
              VNSG-Shield Core Defense-in-Depth
            </div>
            <h3 className="mt-1 text-xl font-black text-slate-900">
              Kiến trúc Bảo mật Cấp Ngân hàng &amp; Tự cập nhật Luật
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {SHIELD_LAYERS.map((layer, idx) => (
              <article key={layer.title} className="vnsg-glass-card rounded-2xl p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#2f6fed]">
                    {idx === 0 ? (
                      <Lock className="h-5 w-5" />
                    ) : idx === 1 ? (
                      <FileCheck2 className="h-5 w-5" />
                    ) : idx === 2 ? (
                      <MapPin className="h-5 w-5" />
                    ) : (
                      <Cpu className="h-5 w-5" />
                    )}
                  </span>
                  <h4 className="text-sm font-extrabold text-slate-900">{layer.title}</h4>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">{layer.desc}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
