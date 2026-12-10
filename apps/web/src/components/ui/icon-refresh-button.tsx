'use client';

import { RefreshCw } from 'lucide-react';

interface IconRefreshButtonProps {
  onClick: () => void;
  loading?: boolean;
  title?: string;
  className?: string;
}

/**
 * Nút Icon Làm mới nổi bật (chỉ hiển thị icon không kèm text dài, kết hợp SystemProgressBar)
 */
export function IconRefreshButton({
  onClick,
  loading = false,
  title = 'Làm mới dữ liệu',
  className = '',
}: IconRefreshButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      title={title}
      aria-label={title}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#6ea2ff]/80 bg-gradient-to-br from-[#eff5ff] via-white to-[#dbeafe] text-[#1d4ed8] shadow-[0_6px_16px_-6px_rgba(43,104,230,0.45)] transition hover:scale-105 hover:border-[#2f6fed] hover:text-[#1e3a8a] disabled:opacity-60 ${className}`}
    >
      <RefreshCw className={`h-4 w-4 stroke-[2.4] ${loading ? 'animate-spin' : ''}`} />
    </button>
  );
}
