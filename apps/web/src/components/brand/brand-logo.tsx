'use client';

import Image from 'next/image';
import Link from 'next/link';

interface BrandLogoProps {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  showSlogan?: boolean;
}

export function BrandLogo({ href = '/', size = 'md', showSlogan = true }: BrandLogoProps) {
  const imgDims =
    size === 'lg'
      ? 'h-14 w-14'
      : size === 'sm'
        ? 'h-9 w-9'
        : 'h-11 w-11';
  const px = size === 'lg' ? 56 : size === 'sm' ? 36 : 44;
  const titleCls =
    size === 'lg'
      ? 'text-2xl tracking-[0.08em]'
      : size === 'sm'
        ? 'text-base tracking-[0.06em]'
        : 'text-lg tracking-[0.07em]';
  const sloganCls =
    size === 'lg'
      ? 'text-xs tracking-[0.26em]'
      : 'text-[10px] tracking-[0.22em]';

  const content = (
    <div className="inline-flex items-center gap-3 select-none">
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#d9be8b]/70 bg-white/95 p-1 shadow-[0_6px_18px_-6px_rgba(140,103,43,0.35)] ${imgDims}`}
      >
        <Image
          src={size === 'lg' ? '/brand/logo-dinh-gia.png' : '/brand/logo-icon-192.png'}
          alt="Logo ĐỊNH GIÁ Toàn Trình"
          width={px}
          height={px}
          priority
          className="h-full w-full object-contain"
        />
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={`bg-gradient-to-r from-[#0f172a] via-[#1e3a8a] to-[#8c672b] bg-clip-text font-black text-transparent ${titleCls}`}
        >
          ĐỊNH GIÁ
        </span>
        {showSlogan && (
          <span className={`mt-1 font-bold uppercase text-[#9a7438] ${sloganCls}`}>
            Toàn Trình
          </span>
        )}
      </div>
    </div>
  );

  if (!href) return content;
  return (
    <Link href={href} className="inline-flex items-center focus:outline-none">
      {content}
    </Link>
  );
}
