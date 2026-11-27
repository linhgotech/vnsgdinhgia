import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { VnsgProviders } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://valuos.vn'),
  title: {
    default: 'VALUOS-VN | Hệ điều hành Thẩm định giá Chuẩn Pháp lý Luật Giá 16/2023',
    template: '%s | VALUOS-VN',
  },
  description:
    'Nền tảng tự động hóa thẩm định giá tuân thủ Luật Giá 16/2023/QH15, NĐ 78/2024 và Hệ Thông tư 30–42/2024/TT-BTC với lưu trữ bất biến 10 năm và VNSG-Shield Core.',
  manifest: '/manifest.json',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-[var(--vnsg-bg-canvas)] text-[var(--vnsg-text-primary)] antialiased">
        <VnsgProviders>{children}</VnsgProviders>
      </body>
    </html>
  );
}
