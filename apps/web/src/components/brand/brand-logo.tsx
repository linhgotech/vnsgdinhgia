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
      ? 'h-16 w-16'
      : size === 'sm'
        ? 'h-10 w-10'
        : 'h-12 w-12';
  const px = size === 'lg' ? 64 : size === 'sm' ? 40 : 48;
  const titleCls =
    size === 'lg'
      ? 'text-2xl tracking-[0.1em]'
      : size === 'sm'
        ? 'text-base tracking-[0.07em]'
        : 'text-xl tracking-[0.09em]';
  const sloganCls =
    size === 'lg'
      ? 'px-2.5 py-0.5 text-[10px] tracking-[0.18em]'
      : size === 'sm'
        ? 'px-1.5 py-0.5 text-[8px] tracking-[0.12em]'
        : 'px-2 py-0.5 text-[9px] tracking-[0.15em]';

  const content = (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className={`relative flex shrink-0 items-center justify-center bg-transparent ${imgDims}`}>
        <Image
          src={size === 'lg' ? '/brand/logo-dinh-gia.png' : '/brand/logo-icon-192.png'}
          alt="Logo Rồng Vàng ĐỊNH GIÁ Tự Động Toàn Trình"
          width={px}
          height={px}
          priority
          className="h-full w-full object-contain drop-shadow-[0_6px_14px_rgba(180,124,24,0.44)]"
        />
      </div>
      <div className="flex flex-col items-start leading-none">
        <span className={`vnsg-gold-title font-black uppercase ${titleCls}`}>
          ĐỊNH GIÁ
        </span>
        {showSlogan && (
          <span
            className={`vnsg-slogan-badge mt-1 inline-flex items-center rounded-lg font-extrabold uppercase ${sloganCls}`}
          >
            Tự Động Toàn Trình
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
