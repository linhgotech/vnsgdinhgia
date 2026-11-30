import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { VnsgProviders } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://valuos.vn'),
  title: {
    default: 'ĐỊNH GIÁ | Tự Động Toàn Trình — Hệ điều hành Thẩm định giá Chuẩn Pháp lý',
    template: '%s | ĐỊNH GIÁ Tự Động Toàn Trình',
  },
  description:
    'Hệ thống ĐỊNH GIÁ Tự Động Toàn Trình — Tự động hóa quy trình 7 giai đoạn thẩm định giá tuân thủ Luật Giá 16/2023/QH15, NĐ 78/2024 và Hệ Thông tư 30–42/2024/TT-BTC.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/brand/logo-icon-64.png?v=2', sizes: '64x64', type: 'image/png' },
      { url: '/brand/logo-icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/brand/logo-icon-192.png?v=2', sizes: '192x192', type: 'image/png' }],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-screen text-[var(--vnsg-text-primary)] antialiased">
        <VnsgProviders>{children}</VnsgProviders>
      </body>
    </html>
  );
}
