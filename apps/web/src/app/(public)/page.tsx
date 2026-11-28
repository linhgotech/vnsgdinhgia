import type { Metadata } from 'next';
import Link from 'next/link';
import {
  buildCanonicalUrl,
  buildFaqJsonLd,
  buildOrganizationAndSoftwareJsonLd,
  VNSG_CHECKLIST_RULES,
} from '@valuos/valuation-rules';
import { ShieldCheck, CheckCircle2, FileCheck2, MapPin, Lock, QrCode, ArrowRight } from 'lucide-react';
import { AiSalesWidget } from '@/components/growth/ai-sales-widget';

export const metadata: Metadata = {
  title: 'Phần mềm Thẩm định giá Chuẩn Luật Giá 16/2023 & Hệ Thông tư 2024',
  description:
    'VALUOS-VN tự động hóa toàn trình 7 giai đoạn thẩm định giá cho 5 nhóm tài sản, tính giá Decimal không dùng Excel, lưu trữ WORM 10 năm và bảo mật VNSG-Shield Core.',
  alternates: {
    canonical: buildCanonicalUrl('/'),
  },
};

const PUBLIC_FAQS = [
  {
    question: 'Thời hạn hiệu lực tối đa của Chứng thư thẩm định giá theo Luật Giá 16/2023 là bao lâu?',
    answer:
      'Theo Luật Giá 16/2023/QH15 và Thông tư 30/2024/TT-BTC, Chứng thư thẩm định giá có thời hạn hiệu lực tối đa 06 tháng kể từ thời điểm thẩm định giá.',
  },
  {
    question: 'Cần tối thiểu bao nhiêu Tài sản so sánh có chứng cứ theo Thông tư 31/2024/TT-BTC?',
    answer:
      'Hệ thống VALUOS-VN cưỡng chế tối thiểu 03 Tài sản so sánh có bằng chứng kiểm chứng nguồn tin (ảnh chụp, URL, tọa độ, phiếu khảo sát) trước khi mở khóa chốt giá.',
  },
  {
    question: 'Hồ sơ thẩm định giá trên VALUOS-VN được lưu trữ bao lâu?',
    answer:
      '100% hồ sơ, ảnh khảo sát GPS, chứng cứ TSSS và chuỗi băm SHA-256 được đóng gói bất biến WORM lưu trữ tối thiểu 10 năm theo Thông tư 30/2024/TT-BTC.',
  },
];

export default function PublicHomePage() {
  const orgSoftwareSchema = buildOrganizationAndSoftwareJsonLd();
  const faqSchema = buildFaqJsonLd(PUBLIC_FAQS);

  return (
    <div className="min-h-screen bg-[var(--vnsg-bg-canvas)] text-[var(--vnsg-text-primary)]">
      <script
        type="application/ld+json"
        // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(orgSoftwareSchema).replace(/</g, '\\u003c'),
        }}
      />
      <script
        type="application/ld+json"
        // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqSchema).replace(/</g, '\\u003c'),
        }}
      />

      <header className="sticky top-0 z-30 border-b border-[var(--vnsg-border-default)] bg-white/95 backdrop-blur">
        <nav
          aria-label="Điều hướng chính"
          className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4"
        >
          <Link href="/" className="flex items-center gap-2 text-xl font-extrabold text-[var(--vnsg-brand-primary)]">
            <ShieldCheck className="h-6 w-6" />
            <span>VALUOS-VN</span>
          </Link>
          <div className="hidden items-center gap-6 text-sm font-semibold text-[var(--vnsg-text-secondary)] md:flex">
            <a href="#giai-phap" className="hover:text-[var(--vnsg-brand-primary)]">7 Giai đoạn</a>
            <a href="#checklist-5-nhom" className="hover:text-[var(--vnsg-brand-primary)]">5 Nhóm Tài sản</a>
            <a href="#vnsg-shield" className="hover:text-[var(--vnsg-brand-primary)]">VNSG-Shield Core</a>
            <Link href="/verify" className="hover:text-[var(--vnsg-brand-primary)]">Tra cứu QR Chứng thư</Link>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href="/dashboard"
              className="rounded-lg border border-[var(--vnsg-border-strong)] px-3.5 py-2 text-xs font-bold text-[var(--vnsg-text-primary)] hover:bg-[var(--vnsg-bg-subtle)]"
            >
              Mở Workspace
            </Link>
            <Link
              href="/cases/case-re-001"
              className="rounded-lg bg-[var(--vnsg-brand-primary)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--vnsg-brand-primary-hover)]"
            >
              Dùng thử 10 Credit
            </Link>
          </div>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-6 py-16 lg:py-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--vnsg-shield-badge-text)]/20 bg-[var(--vnsg-shield-badge-bg)] px-3 py-1 text-xs font-bold text-[var(--vnsg-shield-badge-text)]">
              Tuân thủ cứng Luật Giá 16/2023/QH15 • NĐ 78/2024 • TT 30–42/2024/TT-BTC
            </span>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[var(--vnsg-text-primary)] sm:text-5xl">
              Hệ điều hành Thẩm định giá Chuẩn Pháp lý &amp; Tự động hóa cho Việt Nam
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[var(--vnsg-text-secondary)]">
              Giảm trên 65% thời gian lập hồ sơ, loại bỏ 100% lỗi copy-paste Excel bằng Calculation Engine số học Decimal, cưỡng chế Hard Gate Checklist 5 nhóm tài sản, khảo sát hiện trường PWA ngoại tuyến và lưu trữ bất biến WORM 10 năm.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--vnsg-brand-primary)] px-6 py-3 text-sm font-bold text-white hover:bg-[var(--vnsg-brand-primary-hover)]"
              >
                Trải nghiệm Kanban &amp; Workspace <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/verify"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--vnsg-border-strong)] bg-white px-6 py-3 text-sm font-bold text-[var(--vnsg-text-primary)] hover:bg-[var(--vnsg-bg-subtle)]"
              >
                <QrCode className="h-4 w-4 text-[var(--vnsg-brand-primary)]" />
                Xác thực Chứng thư QR
              </Link>
            </div>
          </div>
        </section>

        <section id="giai-phap" className="border-y border-[var(--vnsg-border-default)] bg-white py-14">
          <div className="mx-auto max-w-7xl px-6">
            <h2 className="text-2xl font-extrabold">Khung Compliance-by-Design &amp; Zero-Reentry</h2>
            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
              <article className="rounded-xl border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] p-6">
                <FileCheck2 className="h-6 w-6 text-[var(--vnsg-brand-primary)]" />
                <h3 className="mt-3 text-base font-bold">Hard Gates Luật Giá 16/2023</h3>
                <p className="mt-2 text-sm text-[var(--vnsg-text-secondary)]">
                  Chặn tự động xung đột lợi ích, khóa chuyển bước khi thiếu tài liệu bắt buộc, kiểm tra thẻ TĐV hành nghề NĐ 78/2024 và khóa hiệu lực Chứng thư tối đa 06 tháng.
                </p>
              </article>
              <article className="rounded-xl border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] p-6">
                <MapPin className="h-6 w-6 text-[var(--vnsg-brand-primary)]" />
                <h3 className="mt-3 text-base font-bold">PWA Khảo sát &amp; GIS PostGIS</h3>
                <p className="mt-2 text-sm text-[var(--vnsg-text-secondary)]">
                  Khảo sát ngoại tuyến gắn Watermark GPS/UTC lên ảnh gốc, tìm TSSS theo bán kính PostGIS và yêu cầu tối thiểu 03 TSSS có bằng chứng theo TT 31/2024.
                </p>
              </article>
              <article id="vnsg-shield" className="rounded-xl border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] p-6">
                <Lock className="h-6 w-6 text-[var(--vnsg-brand-primary)]" />
                <h3 className="mt-3 text-base font-bold">VNSG-Shield Core Tự cập nhật</h3>
                <p className="mt-2 text-sm text-[var(--vnsg-text-secondary)]">
                  Mã hóa Envelope AES-256-GCM xoay vòng khóa HKDF, Argon2id, chuỗi băm SHA-256 bất biến 10 năm, Dynamic Watermark và Adaptive Rule Engine hot-reload qua Redis.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section id="checklist-5-nhom" className="mx-auto max-w-7xl px-6 py-14">
          <h2 className="text-2xl font-extrabold">Ma trận Dynamic Checklist 5 Nhóm Tài sản chuẩn 2024</h2>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Object.values(VNSG_CHECKLIST_RULES.templates).map((tpl) => (
              <article
                key={tpl.asset_class}
                className="rounded-xl border border-[var(--vnsg-border-default)] bg-white p-5 shadow-[var(--vnsg-shadow-card)]"
              >
                <span className="rounded bg-[var(--vnsg-shield-badge-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--vnsg-shield-badge-text)]">
                  {tpl.circular_ref}
                </span>
                <h3 className="mt-2 text-base font-bold">{tpl.display_name}</h3>
                <ul className="mt-3 space-y-1.5 text-xs text-[var(--vnsg-text-secondary)]">
                  {tpl.items.slice(0, 4).map((it) => (
                    <li key={it.code} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vnsg-sla-ok-text)]" />
                      <span>{it.name}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="border-t border-[var(--vnsg-border-default)] bg-white py-14">
          <div className="mx-auto max-w-4xl px-6">
            <h2 className="text-2xl font-extrabold">Câu hỏi Thường gặp về Tuân thủ Pháp lý 2024</h2>
            <div className="mt-6 space-y-4">
              {PUBLIC_FAQS.map((faq) => (
                <article
                  key={faq.question}
                  className="rounded-xl border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] p-5"
                >
                  <h3 className="text-sm font-bold text-[var(--vnsg-text-primary)]">{faq.question}</h3>
                  <p className="mt-2 text-sm text-[var(--vnsg-text-secondary)]">{faq.answer}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      <AiSalesWidget />
    </div>
  );
}
