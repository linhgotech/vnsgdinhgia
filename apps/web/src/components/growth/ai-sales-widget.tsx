'use client';

import { useState, type FormEvent } from 'react';
import { MessageSquare, X, Send, Shield, Sparkles, CheckCircle2 } from 'lucide-react';
import { computeLeadScore, type VnsgLeadSegment } from '@valuos/valuation-rules';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { vnsgApiRequest } from '@/lib/api-client';

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  citations?: string[];
}

export function AiSalesWidget() {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'lead'>('chat');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      sender: 'ai',
      text: 'Xin chào Anh/Chị! Tôi là Trợ lý Chuyên môn VALUOS-VN chuẩn Luật Giá 16/2023/QH15 & Hệ Thông tư 2024. Anh/Chị muốn tìm hiểu phần mềm cho Công ty TĐG, tích hợp Ngân hàng hay kích hoạt 10 Credit dùng thử miễn phí?',
      citations: ['Luật Giá 16/2023/QH15', 'Hệ Thông tư 30–42/2024/TT-BTC'],
    },
  ]);

  const [leadSegment, setLeadSegment] = useState<VnsgLeadSegment>('APPRAISAL_FIRM');
  const [fullName, setFullName] = useState('');
  const [phoneZalo, setPhoneZalo] = useState('');
  const [email, setEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [monthlyCaseVolume, setMonthlyCaseVolume] = useState('120');
  const [leadSubmitted, setLeadSubmitted] = useState<{ tier: string; score: number; pkg: string } | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  async function sendChatMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed) return;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text: trimmed }]);
    setInput('');
    setSending(true);
    try {
      const res = await vnsgApiRequest<{ reply: string; citations: string[] }>('/public/chat', {
        method: 'POST',
        authenticated: false,
        body: {
          sessionId: 'web-public-session-01',
          message: trimmed,
          pageContextUrl: typeof window !== 'undefined' ? window.location.href : 'https://valuos.vn',
        },
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, sender: 'ai', text: res.reply, citations: res.citations },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối máy chủ AI ngay lúc này. Anh/Chị có thể để lại thông tin ở tab Dùng thử 10 Credit.';
      setMessages((prev) => [...prev, { id: `e-${Date.now()}`, sender: 'ai', text: msg }]);
    } finally {
      setSending(false);
    }
  }

  async function handleLeadSubmit(e: FormEvent) {
    e.preventDefault();
    setLeadError(null);
    const volNum = Number(monthlyCaseVolume) || 0;
    const localScore = computeLeadScore({
      leadSegment,
      email,
      taxCode,
      monthlyCaseVolume: volNum,
      requestedDemoOrEnterprise: true,
    });

    try {
      const apiRes = await vnsgApiRequest<{
        tier: string;
        score: number;
        recommendedPackage: string;
      }>('/public/leads', {
        method: 'POST',
        authenticated: false,
        body: {
          leadSegment,
          fullName,
          phoneZalo,
          email,
          companyName,
          taxCode: taxCode || undefined,
          monthlyCaseVolume: volNum,
          requestedDemoOrEnterprise: true,
          sourceUrl: typeof window !== 'undefined' ? window.location.href : 'https://valuos.vn',
        },
      });
      setLeadSubmitted({
        tier: apiRes.tier,
        score: apiRes.score,
        pkg: apiRes.recommendedPackage,
      });
    } catch {
      if (!fullName || !phoneZalo || !email.includes('@')) {
        setLeadError('Vui lòng nhập đầy đủ Họ tên, SĐT/Zalo hợp lệ và Email công việc.');
        return;
      }
      setLeadSubmitted({
        tier: localScore.tier,
        score: localScore.score,
        pkg: localScore.recommendedPackage,
      });
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-[var(--vnsg-brand-primary)] px-5 py-3 text-sm font-semibold text-white shadow-[var(--vnsg-shadow-floating)] hover:bg-[var(--vnsg-brand-primary-hover)]"
      >
        <MessageSquare className="h-4 w-4" />
        <span>Trợ lý AI VALUOS-VN • Dùng thử 10 Credit</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Trợ lý AI & Đăng ký dùng thử VALUOS-VN"
      className="fixed bottom-5 right-5 z-50 flex h-[540px] w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--vnsg-border-strong)] bg-white shadow-[var(--vnsg-shadow-floating)]"
    >
      <div className="flex items-center justify-between bg-[var(--vnsg-brand-primary)] px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4" />
          <div>
            <p className="text-sm font-bold">Trợ lý AI VALUOS-VN 24/7</p>
            <p className="text-[11px] text-blue-100">Bảo vệ bởi VNSG-Shield Prompt Firewall</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Đóng khung chat"
          className="rounded p-1 hover:bg-white/15"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 border-b border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-subtle)] text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`py-2.5 ${
            activeTab === 'chat'
              ? 'border-b-2 border-[var(--vnsg-brand-primary)] bg-white text-[var(--vnsg-brand-primary)]'
              : 'text-[var(--vnsg-text-muted)]'
          }`}
        >
          Hỏi đáp Pháp lý & AI
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('lead')}
          className={`py-2.5 ${
            activeTab === 'lead'
              ? 'border-b-2 border-[var(--vnsg-brand-primary)] bg-white text-[var(--vnsg-brand-primary)]'
              : 'text-[var(--vnsg-text-muted)]'
          }`}
        >
          Nhận 10 Credit Trial
        </button>
      </div>

      {activeTab === 'chat' ? (
        <>
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'ml-8 bg-[var(--vnsg-brand-primary)] text-white'
                    : 'mr-6 border border-[var(--vnsg-border-default)] bg-[var(--vnsg-bg-canvas)] text-[var(--vnsg-text-primary)]'
                }`}
              >
                <p>{m.text}</p>
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {m.citations.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 rounded bg-[var(--vnsg-shield-badge-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--vnsg-shield-badge-text)]"
                      >
                        <Shield className="h-2.5 w-2.5" />
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                'Thông tư 31/2024 yêu cầu gì về TSSS?',
                'Hiệu lực Chứng thư tối đa mấy tháng?',
                'Dữ liệu lên Cloud có sợ lộ kho giá không?',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendChatMessage(q)}
                  className="rounded-full border border-[var(--vnsg-border-strong)] bg-white px-2.5 py-1 text-[11px] font-medium text-[var(--vnsg-brand-primary)] hover:bg-[var(--vnsg-shield-badge-bg)]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChatMessage(input);
            }}
            className="flex items-center gap-2 border-t border-[var(--vnsg-border-default)] p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Hỏi về Luật Giá 16/2023, TT 30-42/2024..."
              className="flex-1 rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2 text-xs text-[var(--vnsg-text-primary)] focus:border-[var(--vnsg-brand-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--vnsg-brand-primary)] text-white disabled:opacity-50"
              aria-label="Gửi tin nhắn"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto p-4">
          {leadSubmitted ? (
            <div className="rounded-xl border border-[var(--vnsg-sla-ok-border)] bg-[var(--vnsg-sla-ok-bg)] p-4 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-[var(--vnsg-sla-ok-text)]" />
              <p className="text-sm font-bold text-[var(--vnsg-sla-ok-text)]">
                Đã tiếp nhận yêu cầu kích hoạt 10 Credit Trial!
              </p>
              <p className="mt-1 text-xs text-[var(--vnsg-text-secondary)]">
                Hạng ưu tiên: <strong>{leadSubmitted.tier}</strong> ({leadSubmitted.score}/100 điểm) • Gói đề xuất: <strong>{leadSubmitted.pkg}</strong>
              </p>
            </div>
          ) : (
            <form onSubmit={handleLeadSubmit} className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[var(--vnsg-text-primary)]">Phân khúc</label>
                <SearchableSelect
                  value={leadSegment}
                  onChange={(val) => setLeadSegment(val as VnsgLeadSegment)}
                  searchPlaceholder="Tìm nhanh phân khúc..."
                  options={[
                    { value: 'APPRAISAL_FIRM', label: 'Công ty Thẩm định giá (B2B SaaS)' },
                    { value: 'BANK', label: 'Khối Định giá Ngân hàng (Open API)' },
                    { value: 'ASSET_OWNER', label: 'Cần thuê thẩm định tài sản (B2B2C)' },
                  ]}
                />
              </div>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Họ và tên *"
                className="w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2"
              />
              <input
                required
                value={phoneZalo}
                onChange={(e) => setPhoneZalo(e.target.value)}
                placeholder="Số điện thoại / Zalo * (VD: 0909123456)"
                className="w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2"
              />
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email công việc *"
                className="w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Tên công ty"
                  className="w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2"
                />
                <input
                  value={taxCode}
                  onChange={(e) => setTaxCode(e.target.value)}
                  placeholder="Mã số thuế"
                  className="w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2"
                />
              </div>
              <input
                type="number"
                value={monthlyCaseVolume}
                onChange={(e) => setMonthlyCaseVolume(e.target.value)}
                placeholder="Số hồ sơ trung bình / tháng"
                className="w-full rounded-lg border border-[var(--vnsg-border-strong)] px-3 py-2"
              />
              {leadError && (
                <p className="rounded bg-[var(--vnsg-sla-breach-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--vnsg-sla-breach-text)]">
                  {leadError}
                </p>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-[var(--vnsg-brand-primary)] py-2.5 text-xs font-bold text-white hover:bg-[var(--vnsg-brand-primary-hover)]"
              >
                Kích hoạt 10 Credit miễn phí & Chấm điểm ưu tiên
              </button>
            </form>
          )}
        </div>
      )}
    </aside>
  );
}
