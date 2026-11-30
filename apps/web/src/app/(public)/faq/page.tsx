'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, HelpCircle, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import {
  DataTablePagination,
  usePaginatedList,
} from '@/components/ui/data-table-pagination';

const LEGAL_FAQS = [
  {
    q: 'Thời hạn hiệu lực tối đa của Chứng thư thẩm định giá theo Luật Giá 16/2023 là bao lâu?',
    a: 'Theo Luật Giá 16/2023/QH15 và Thông tư 30/2024/TT-BTC, Chứng thư thẩm định giá có thời hạn hiệu lực tối đa 06 tháng kể từ thời điểm thẩm định giá.',
  },
  {
    q: 'Cần tối thiểu bao nhiêu Tài sản so sánh có chứng cứ theo Thông tư 31/2024/TT-BTC?',
    a: 'Hệ thống ĐỊNH GIÁ Tự Động Toàn Trình yêu cầu tối thiểu 03 Tài sản so sánh đã kiểm chứng đầy đủ nguồn tin (URL/ảnh chụp bằng chứng và ghi chú phiếu khảo sát tối thiểu 10 ký tự) trước khi chuyển sang bước tính giá.',
  },
  {
    q: 'Khi nào Bảng tính No-Excel yêu cầu giải trình chuyên môn bắt buộc?',
    a: 'Theo Chuẩn mực Thông tư 32 & Thông tư 42/2024/TT-BTC, nếu tổng tỷ lệ điều chỉnh gộp vượt 30% hoặc tỷ lệ điều chỉnh thuần vượt ±15%, hệ thống sẽ hiển thị cảnh báo và yêu cầu nhập lập luận giải trình tối thiểu 50 ký tự trước khi chốt bảng tính.',
  },
  {
    q: 'Hồ sơ và Chứng thư thẩm định giá được lưu trữ trong thời gian bao lâu?',
    a: 'Toàn bộ hồ sơ pháp lý, ảnh khảo sát GPS có Watermark, bảng tính, báo cáo kết quả và Chứng thư thẩm định giá được lưu trữ bất biến tối thiểu 10 năm theo quy định của Thông tư 30/2024/TT-BTC.',
  },
  {
    q: 'Làm thế nào để khôi phục mật khẩu khi quên tài khoản đăng nhập?',
    a: 'Tại màn hình Đăng nhập, chọn mục Quên mật khẩu, nhập địa chỉ Gmail đã đăng ký để nhận mã OTP 6 chữ số (hiệu lực 5 phút, tối đa 5 lần nhập sai), sau đó đặt mật khẩu mới an toàn.',
  },
  {
    q: 'Làm sao để Ngân hàng hoặc khách hàng xác thực tính hợp lệ của Chứng thư thẩm định giá?',
    a: 'Người nhận chỉ cần quét mã QR in trên Chứng thư hoặc truy cập mục Tra cứu QR Chứng thư và nhập Mã xác thực (dạng VNSG-XXXXXX) để kiểm chứng tức thì tình trạng hiệu lực và chữ ký số.',
  },
];

export default function FaqAndStandardsPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [openQuestion, setOpenQuestion] = useState<string>(LEGAL_FAQS[0].q);

  const filteredFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return LEGAL_FAQS;
    return LEGAL_FAQS.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const pagination = usePaginatedList(filteredFaqs, 10);

  return (
    <AppShell
      requireAuth={false}
      title="Câu hỏi thường gặp (FAQ)"
      subtitle="Giải đáp chuẩn mực pháp lý Luật Giá 16/2023/QH15, Hệ Thông tư 2024 và hướng dẫn sử dụng ĐỊNH GIÁ Tự Động Toàn Trình"
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="vnsg-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-[#9c6b19]">
              <HelpCircle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Danh sách Câu hỏi thường gặp ({filteredFaqs.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Tra cứu nhanh các câu hỏi nghiệp vụ thẩm định giá và thao tác tài khoản
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nhanh câu hỏi..."
              className="vnsg-glass-input w-full rounded-xl py-2 pl-9 pr-3 text-xs text-slate-900"
            />
          </div>
        </div>

        <section className="vnsg-glass-card rounded-[24px] p-5">
          {pagination.pageItems.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Không tìm thấy câu hỏi phù hợp với từ khóa của bạn.
            </p>
          ) : (
            <div className="space-y-3">
              {pagination.pageItems.map((item) => {
                const isOpen = openQuestion === item.q;
                return (
                  <article
                    key={item.q}
                    className="overflow-hidden rounded-2xl border border-white/90 bg-white/75 transition hover:border-[#2f6fed]/40"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenQuestion(isOpen ? '' : item.q)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                    >
                      <span className="text-sm font-bold text-slate-900">{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#2f6fed] transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-white/80 bg-white/60 px-5 py-4 text-xs leading-relaxed text-slate-600">
                        {item.a}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <DataTablePagination
            totalItems={pagination.totalItems}
            page={pagination.page}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </section>
      </div>
    </AppShell>
  );
}
