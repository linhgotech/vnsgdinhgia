'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Clock,
  Globe2,
  Users,
  X,
} from 'lucide-react';

export interface AdminOrgColumnRow {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  taxCode: string;
  isActive: boolean;
  totalCases: number;
  completedCases: number;
  inProgressCases: number;
  overdueCases: number;
  usersCount: number;
  byAssetGroup: Array<{
    code: string;
    shortCode: string;
    name: string;
    colorHex: string;
    count: number;
  }>;
}

export interface AdminTrafficHourPoint {
  hourIso: string;
  hourLabel: string;
  totalRequests: number;
  activeUsers: number;
  activeOrgs: number;
  sampleUsers: Array<{ fullName: string; tenantName: string }>;
}

export interface AdminLiveSessionRow {
  userId: string;
  fullName: string;
  email: string;
  role: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  lastPath: string;
  lastMethod: string;
  maskedIp: string;
  requestCount: number;
  lastSeenAt: string;
}

interface OrgAssetColumnChartProps {
  data: AdminOrgColumnRow[];
  assetGroups: Array<{ code: string; shortCode: string; name: string; colorHex: string }>;
  onSelectOrg?: (tenantId: string) => void;
}

/**
 * Sơ đồ Cột trực quan: Số lượng hồ sơ theo từng Nhóm Tài sản pháp lý của từng Tổ chức.
 * Rê chuột (hover) hoặc bấm/chọn (click) lên cột xuất hiện popup chi tiết các thông số.
 */
export function OrgAssetColumnChart({
  data,
  assetGroups,
  onSelectOrg,
}: OrgAssetColumnChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  const activeId = pinnedId ?? hoveredId;
  const activeOrg = useMemo(
    () => data.find((d) => d.tenantId === activeId) ?? null,
    [data, activeId],
  );

  const maxTotal = useMemo(
    () => Math.max(1, ...data.map((d) => d.totalCases)),
    [data],
  );

  const yTicks = useMemo(() => {
    const top = Math.max(4, Math.ceil(maxTotal / 4) * 4);
    return [top, Math.round((top * 3) / 4), Math.round(top / 2), Math.round(top / 4), 0];
  }, [maxTotal]);
  const chartScaleMax = yTicks[0];

  return (
    <div className="vnsg-glass-card relative rounded-[26px] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
            <BarChart3 className="h-4 w-4 text-[#2f6fed]" />
            Biểu đồ Cột: Hồ sơ theo Nhóm Tài sản Pháp lý của từng Tổ chức
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Rê chuột hoặc bấm trực tiếp vào bất kỳ cột tổ chức nào để mở bảng popup chi tiết theo nhóm tài sản &amp; trạng thái SLA.
          </p>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-2">
          {assetGroups.map((ag) => (
            <span
              key={ag.code}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/85 px-2.5 py-1 text-[10px] font-bold text-slate-700"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: ag.colorHex }}
              />
              {ag.shortCode} ({ag.name})
            </span>
          ))}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white/70 p-10 text-center text-xs font-semibold text-slate-500">
          Chưa có dữ liệu hồ sơ phù hợp với bộ lọc Tổ chức / Nhóm Tài sản / Khoảng ngày đã chọn.
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Interactive Stacked Column Plot */}
          <div className="overflow-x-auto pb-2 xl:col-span-8">
            <div className="relative flex min-w-[460px] gap-3 pt-4">
              {/* Y-Axis Scale */}
              <div className="flex h-[240px] w-9 shrink-0 flex-col justify-between pb-1 text-right font-mono text-[10px] font-bold text-slate-400">
                {yTicks.map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>

              {/* Plot Area */}
              <div className="relative flex-1">
                {/* Gridlines */}
                <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[240px] flex-col justify-between">
                  {yTicks.map((t) => (
                    <div key={t} className="w-full border-t border-dashed border-slate-200/90" />
                  ))}
                </div>

                {/* Columns */}
                <div className="relative z-10 flex h-[240px] items-end justify-around gap-3 px-2">
                  {data.map((org) => {
                    const isFocused = activeId === org.tenantId;
                    const heightPct =
                      org.totalCases === 0
                        ? 3
                        : Math.max(8, Math.round((org.totalCases / chartScaleMax) * 100));
                    const nonZeroSegments = org.byAssetGroup.filter((g) => g.count > 0);

                    return (
                      <button
                        key={org.tenantId}
                        type="button"
                        onMouseEnter={() => setHoveredId(org.tenantId)}
                        onMouseLeave={() => setHoveredId(null)}
                        onFocus={() => setHoveredId(org.tenantId)}
                        onClick={() =>
                          setPinnedId((prev) => (prev === org.tenantId ? null : org.tenantId))
                        }
                        className={`group flex h-full min-w-[66px] max-w-[110px] flex-1 flex-col items-center justify-end focus:outline-none`}
                      >
                        <span
                          className={`mb-1.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-black transition ${
                            isFocused
                              ? 'bg-[#2f6fed] text-white shadow-sm'
                              : 'bg-white/90 text-slate-800'
                          }`}
                        >
                          {org.totalCases}
                        </span>

                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`flex w-11 flex-col-reverse overflow-hidden rounded-t-xl border transition-all duration-200 sm:w-14 ${
                            isFocused
                              ? 'scale-[1.04] border-[#2f6fed] shadow-[0_12px_26px_-8px_rgba(47,111,237,0.55)] ring-2 ring-[#2f6fed]/35'
                              : 'border-white/90 shadow-sm hover:brightness-105'
                          }`}
                        >
                          {nonZeroSegments.length === 0 ? (
                            <div className="h-full w-full bg-slate-200/80" />
                          ) : (
                            nonZeroSegments.map((seg) => {
                              const segPct = (seg.count / Math.max(1, org.totalCases)) * 100;
                              return (
                                <div
                                  key={seg.code}
                                  style={{
                                    height: `${segPct}%`,
                                    backgroundColor: seg.colorHex,
                                  }}
                                  title={`${seg.name}: ${seg.count} hồ sơ`}
                                  className="w-full border-t border-white/40 first:border-t-0"
                                />
                              );
                            })
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* X-Axis Labels */}
                <div className="mt-2.5 flex items-start justify-around gap-3 px-2">
                  {data.map((org) => {
                    const isFocused = activeId === org.tenantId;
                    return (
                      <div
                        key={org.tenantId}
                        className="min-w-[66px] max-w-[110px] flex-1 text-center"
                      >
                        <p
                          className={`truncate font-mono text-[10px] font-extrabold ${
                            isFocused ? 'text-[#2f6fed]' : 'text-slate-700'
                          }`}
                        >
                          {org.tenantCode}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-slate-500">
                          {org.tenantName}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Detail Popup Panel (appears on Hover / Click / Selection) */}
          <div className="xl:col-span-4">
            {activeOrg ? (
              <div className="relative rounded-[22px] border border-[#6ea2ff]/70 bg-gradient-to-br from-white via-[#f8fbff] to-[#fffaf0] p-4 shadow-[0_18px_38px_-14px_rgba(30,58,138,0.22)]">
                <div className="flex items-start justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#1d4ed8]">
                      <Building2 className="h-3 w-3" />
                      {activeOrg.tenantCode}
                    </span>
                    <h3 className="mt-1 break-words text-xs font-black text-slate-900">
                      {activeOrg.tenantName}
                    </h3>
                    <p className="font-mono text-[10px] text-slate-500">
                      MST: {activeOrg.taxCode} • Nhân sự: {activeOrg.usersCount}
                    </p>
                  </div>
                  {pinnedId && (
                    <button
                      type="button"
                      onClick={() => setPinnedId(null)}
                      title="Bỏ ghim"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-xl bg-blue-50/80 p-2">
                    <p className="font-mono text-base font-black text-[#1d4ed8]">
                      {activeOrg.totalCases}
                    </p>
                    <p className="text-[10px] font-bold text-slate-600">Tổng hồ sơ</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/80 p-2">
                    <p className="font-mono text-base font-black text-emerald-700">
                      {activeOrg.completedCases}
                    </p>
                    <p className="text-[10px] font-bold text-slate-600">Hoàn thành</p>
                  </div>
                  <div className="rounded-xl bg-rose-50/80 p-2">
                    <p className="font-mono text-base font-black text-rose-700">
                      {activeOrg.overdueCases}
                    </p>
                    <p className="text-[10px] font-bold text-slate-600">Quá hạn</p>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    Chi tiết theo Nhóm Tài sản pháp lý
                  </p>
                  {activeOrg.byAssetGroup.map((ag) => (
                    <div
                      key={ag.code}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white/90 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: ag.colorHex }}
                        />
                        <span className="truncate">{ag.name}</span>
                      </span>
                      <span className="font-mono font-black text-slate-900">{ag.count}</span>
                    </div>
                  ))}
                </div>

                {onSelectOrg && (
                  <button
                    type="button"
                    onClick={() => onSelectOrg(activeOrg.tenantId)}
                    className="vnsg-cobalt-btn mt-3 w-full rounded-xl py-2 text-[11px] font-bold"
                  >
                    Xem Chi tiết Tổ chức &amp; Hồ sơ
                  </button>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-[22px] border border-dashed border-slate-300 bg-white/65 p-5 text-center">
                <BarChart3 className="mb-2 h-7 w-7 text-[#2f6fed]/60" />
                <p className="text-xs font-extrabold text-slate-700">
                  Popup Chi tiết Số liệu Hồ sơ
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Rê chuột hoặc bấm chọn bất kỳ cột Tổ chức nào bên trái để xem tức thì cơ cấu nhóm tài sản pháp lý và tình trạng SLA.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface RealtimeTrafficLineChartProps {
  hourlySeries: AdminTrafficHourPoint[];
  liveSessions: AdminLiveSessionRow[];
  liveUsersCount: number;
  liveOrgsCount: number;
  totalRequests24h: number;
}

/**
 * Sơ đồ Line lưu lượng truy cập thực tế 24 giờ + Danh sách người dùng đang truy cập thực tế (ai, thuộc tổ chức nào).
 */
export function RealtimeTrafficLineChart({
  hourlySeries,
  liveSessions,
  liveUsersCount,
  liveOrgsCount,
  totalRequests24h,
}: RealtimeTrafficLineChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);

  const activeIdx = pinnedIdx ?? hoveredIdx ?? Math.max(0, hourlySeries.length - 1);
  const activePoint = hourlySeries[activeIdx] ?? null;

  const width = 680;
  const height = 210;
  const padX = 36;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxY = useMemo(
    () => Math.max(4, ...hourlySeries.map((p) => Math.max(p.totalRequests, p.activeUsers))),
    [hourlySeries],
  );

  const coords = useMemo(() => {
    const count = Math.max(1, hourlySeries.length - 1);
    return hourlySeries.map((pt, idx) => {
      const x = padX + (idx / count) * plotW;
      const yReq = padY + plotH - (pt.totalRequests / maxY) * plotH;
      const yUsers = padY + plotH - (pt.activeUsers / maxY) * plotH;
      return { x, yReq, yUsers, pt, idx };
    });
  }, [hourlySeries, maxY, plotW, plotH]);

  const reqLinePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yReq.toFixed(1)}`)
    .join(' ');
  const reqAreaPath =
    coords.length > 0
      ? `${reqLinePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : '';
  const userLinePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.yUsers.toFixed(1)}`)
    .join(' ');

  return (
    <div className="vnsg-glass-card rounded-[26px] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
            <Activity className="h-4 w-4 text-emerald-600" />
            Lưu lượng Truy cập Thực tế 24h &amp; Phiên Đang Hoạt động
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Biểu đồ Line ghi nhận lượt truy cập thật theo từng giờ — rê chuột hoặc bấm vào điểm nút để xem chi tiết người dùng &amp; tổ chức.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-extrabold text-emerald-800">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
            Đang online: {liveUsersCount} tài khoản ({liveOrgsCount} tổ chức)
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 font-mono text-[11px] font-extrabold text-[#1d4ed8]">
            24h: {totalRequests24h} lượt truy cập
          </span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* SVG Interactive Line Chart */}
        <div className="xl:col-span-8">
          <div className="overflow-x-auto rounded-2xl border border-white/90 bg-white/75 p-3">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-[220px] w-full min-w-[520px] select-none"
              role="img"
              aria-label="Sơ đồ line lượt truy cập thực tế 24 giờ"
            >
              <defs>
                <linearGradient id="vnsgTrafficArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2F6FED" stopOpacity="0.30" />
                  <stop offset="100%" stopColor="#2F6FED" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                const y = padY + plotH * (1 - r);
                const labelVal = Math.round(maxY * r);
                return (
                  <g key={r}>
                    <line
                      x1={padX}
                      x2={width - padX}
                      y1={y}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={padX - 8}
                      y={y + 3}
                      textAnchor="end"
                      fill="#94A3B8"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {labelVal}
                    </text>
                  </g>
                );
              })}

              {/* Area + Lines */}
              {reqAreaPath && <path d={reqAreaPath} fill="url(#vnsgTrafficArea)" />}
              {reqLinePath && (
                <path
                  d={reqLinePath}
                  fill="none"
                  stroke="#2F6FED"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {userLinePath && (
                <path
                  d={userLinePath}
                  fill="none"
                  stroke="#C58E24"
                  strokeWidth="2.2"
                  strokeDasharray="5 3"
                  strokeLinecap="round"
                />
              )}

              {/* Interactive Nodes */}
              {coords.map((c) => {
                const isSelected = c.idx === activeIdx;
                return (
                  <g
                    key={c.pt.hourIso}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(c.idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onClick={() => setPinnedIdx((prev) => (prev === c.idx ? null : c.idx))}
                  >
                    {isSelected && (
                      <line
                        x1={c.x}
                        x2={c.x}
                        y1={padY}
                        y2={padY + plotH}
                        stroke="#2F6FED"
                        strokeOpacity="0.35"
                        strokeWidth="1.5"
                      />
                    )}
                    {/* Wide invisible hit target */}
                    <rect
                      x={c.x - 12}
                      y={padY}
                      width="24"
                      height={plotH}
                      fill="transparent"
                    />
                    <circle
                      cx={c.x}
                      cy={c.yReq}
                      r={isSelected ? 5.5 : 3.5}
                      fill={isSelected ? '#2F6FED' : '#FFFFFF'}
                      stroke="#2F6FED"
                      strokeWidth="2.2"
                    />
                    <circle
                      cx={c.x}
                      cy={c.yUsers}
                      r={isSelected ? 4.5 : 2.8}
                      fill={isSelected ? '#C58E24' : '#FFFFFF'}
                      stroke="#C58E24"
                      strokeWidth="2"
                    />
                    {c.idx % 3 === 0 && (
                      <text
                        x={c.x}
                        y={height - 4}
                        textAnchor="middle"
                        fill={isSelected ? '#1D4ED8' : '#64748B'}
                        fontSize="10"
                        fontWeight={isSelected ? '700' : '500'}
                        fontFamily="monospace"
                      >
                        {c.pt.hourLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-2 text-[10px] font-bold text-slate-500">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-4 rounded-full bg-[#2f6fed]" /> Lượt yêu cầu truy cập
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-4 rounded-full bg-[#c58e24]" /> Số người dùng hoạt động
                </span>
              </div>
              <span>Múi giờ Việt Nam (GMT+7)</span>
            </div>
          </div>
        </div>

        {/* Hover/Click Hour Detail Popup */}
        <div className="xl:col-span-4">
          {activePoint && (
            <div className="rounded-[22px] border border-emerald-200/80 bg-gradient-to-br from-white via-[#f3fcf7] to-[#f4f8ff] p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black text-slate-900">
                  <Clock className="h-3.5 w-3.5 text-emerald-600" />
                  Khung giờ {activePoint.hourLabel}
                </span>
                {pinnedIdx !== null && (
                  <button
                    type="button"
                    onClick={() => setPinnedIdx(null)}
                    className="rounded-lg p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-xl bg-blue-50 p-2">
                  <p className="font-mono text-base font-black text-[#1d4ed8]">
                    {activePoint.totalRequests}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600">Lượt truy cập</p>
                </div>
                <div className="rounded-xl bg-amber-50 p-2">
                  <p className="font-mono text-base font-black text-[#9a6714]">
                    {activePoint.activeUsers}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600">Người dùng</p>
                </div>
                <div className="rounded-xl bg-emerald-50 p-2">
                  <p className="font-mono text-base font-black text-emerald-700">
                    {activePoint.activeOrgs}
                  </p>
                  <p className="text-[10px] font-bold text-slate-600">Tổ chức</p>
                </div>
              </div>

              <div className="mt-3">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Tài khoản hoạt động trong khung giờ
                </p>
                {activePoint.sampleUsers.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Không ghi nhận phiên người dùng trong khung giờ này.
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {activePoint.sampleUsers.map((u, i) => (
                      <li
                        key={`${u.fullName}-${i}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/90 px-2.5 py-1 text-[11px]"
                      >
                        <span className="truncate font-bold text-slate-800">{u.fullName}</span>
                        <span className="truncate text-[10px] text-slate-500">{u.tenantName}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live Active Users Right Now Table */}
      <div className="mt-5 rounded-2xl border border-white/90 bg-white/80 p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-black text-slate-900">
            <Users className="h-3.5 w-3.5 text-emerald-600" />
            Ai đang truy cập hệ thống hiện tại (15 phút gần nhất)
          </h3>
          <span className="font-mono text-[10px] font-bold text-slate-500">
            {liveSessions.length} phiên đang hoạt động
          </span>
        </div>

        {liveSessions.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-500">
            Chưa ghi nhận phiên truy cập nào khác trong 15 phút gần nhất.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {liveSessions.map((s) => (
              <div
                key={s.userId}
                className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    <p className="truncate font-extrabold text-slate-900">{s.fullName}</p>
                  </div>
                  <p className="truncate text-[10px] text-slate-500">{s.email}</p>
                  <p className="mt-1 flex items-center gap-1 truncate text-[10px] font-bold text-[#1d4ed8]">
                    <Building2 className="h-3 w-3 shrink-0" />
                    {s.tenantName} ({s.tenantCode})
                  </p>
                </div>
                <div className="shrink-0 text-right font-mono text-[10px] text-slate-500">
                  <p className="font-bold text-emerald-700">{s.requestCount} req</p>
                  <p className="inline-flex items-center gap-0.5">
                    <Globe2 className="h-2.5 w-2.5" /> {s.maskedIp}
                  </p>
                  <p>{new Date(s.lastSeenAt).toLocaleTimeString('vi-VN')}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
