'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';

export const VNSG_PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;
export type VnsgPageSize = (typeof VNSG_PAGE_SIZE_OPTIONS)[number];

interface DataTablePaginationProps {
  totalItems: number;
  page: number;
  pageSize: VnsgPageSize;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: VnsgPageSize) => void;
}

/**
 * Thanh phân trang chuẩn toàn hệ thống:
 * - Tùy chọn số lượng dòng: 5, 10, 20, 50
 * - TRONG TÙY CHỌN CHỈ HIỂN THỊ SỐ THUẦN, KHÔNG ĐỂ TEXT
 */
export function DataTablePagination({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: DataTablePaginationProps) {
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);

  function goTo(p: number) {
    const clamped = Math.min(Math.max(1, p), totalPages);
    if (clamped !== safePage) {
      pulseStepTransition();
      onPageChange(clamped);
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/80 pt-3 text-xs text-slate-600">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-semibold text-slate-500">
          Hiển thị <strong className="font-mono text-slate-800">{startIdx}–{endIdx}</strong> /{' '}
          <strong className="font-mono text-slate-800">{totalItems}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Số dòng mỗi trang"
            value={pageSize}
            onChange={(e) => {
              pulseStepTransition();
              onPageSizeChange(Number(e.target.value) as VnsgPageSize);
              onPageChange(1);
            }}
            className="vnsg-glass-input rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold text-slate-800"
          >
            {VNSG_PAGE_SIZE_OPTIONS.map((num) => (
              <option key={num} value={num}>
                {num}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => goTo(safePage - 1)}
            aria-label="Trang trước"
            className="vnsg-glass-pill inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-700 hover:text-[#2f6fed] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 font-mono text-xs font-bold text-slate-800">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => goTo(safePage + 1)}
            aria-label="Trang sau"
            className="vnsg-glass-pill inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-700 hover:text-[#2f6fed] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function usePaginatedList<T>(items: T[], defaultSize: VnsgPageSize = 10) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<VnsgPageSize>(defaultSize);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));

  useEffect(() => {
    if (page > totalPages) {
      setPage(1);
    }
  }, [page, totalPages]);

  const pageItems = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize, totalPages]);

  return {
    page: Math.min(page, totalPages),
    pageSize,
    totalItems: items.length,
    pageItems,
    setPage,
    setPageSize,
  };
}
