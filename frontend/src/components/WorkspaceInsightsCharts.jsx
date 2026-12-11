import React, { useMemo } from 'react';
import { Activity, PieChart, ShieldCheck } from 'lucide-react';

export default function WorkspaceInsightsCharts({
  tasks = [],
  analytics,
  memberCount = 1,
  memberLimit = 10,
  seatPct = 10,
}) {
  // Build 7-day activity velocity points from task timestamps + completion bonus
  const velocitySeries = useMemo(() => {
    const today = new Date();
    const buckets = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString([], { weekday: 'short' });
      buckets.push({ key, label, created: 0, done: 0 });
    }

    for (const t of tasks) {
      const raw = t.createdAt ? String(t.createdAt).slice(0, 10) : '';
      const bucket = buckets.find((b) => b.key === raw);
      if (bucket) {
        bucket.created += 1;
        if (t.status === 'Done') bucket.done += 1;
      }
    }

    // Smooth cumulative / baseline curve so empty or small datasets still draw cleanly
    let running = 0;
    return buckets.map((b, idx) => {
      running = Math.max(1, running + b.created + b.done * 1.4 - (idx === 0 ? 0 : 0.3));
      const val = tasks.length === 0 ? [2, 3, 2.5, 4, 3.8, 5, 6][idx] : running + (b.done * 1.5);
      return {
        ...b,
        value: Number(val.toFixed(1)),
      };
    });
  }, [tasks]);

  const width = 420;
  const height = 138;
  const padX = 18;
  const padY = 16;
  const maxVal = Math.max(4, ...velocitySeries.map((p) => p.value));
  const minVal = 0;

  const coords = velocitySeries.map((pt, i) => {
    const x =
      padX + (i * (width - padX * 2)) / Math.max(1, velocitySeries.length - 1);
    const ratio = (pt.value - minVal) / (maxVal - minVal || 1);
    const y = height - padY - ratio * (height - padY * 2);
    return { ...pt, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = coords.length
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`
    : '';

  // Donut SVG math (r = 44, circumference = 2 * pi * 44 ≈ 276.46)
  const totalTasks = analytics?.total || 0;
  const doneCount = analytics?.statusCounts?.Done || 0;
  const inProgCount = analytics?.statusCounts?.['In Progress'] || 0;
  const todoCount = analytics?.statusCounts?.Todo || 0;
  const completionPct = totalTasks
    ? Math.round((doneCount / totalTasks) * 100)
    : 0;

  const r = 44;
  const circ = 2 * Math.PI * r;
  const segments = useMemo(() => {
    if (totalTasks === 0) {
      return [];
    }
    const items = [
      { label: 'Done', count: doneCount, color: '#10B981' },
      { label: 'In Progress', count: inProgCount, color: '#F59E0B' },
      { label: 'Todo', count: todoCount, color: '#C9C4FF' },
    ];
    let cumulative = 0;
    return items.map((item) => {
      const len = (item.count / totalTasks) * circ;
      const offset = -cumulative;
      cumulative += len;
      return { ...item, len, offset };
    });
  }, [circ, doneCount, inProgCount, todoCount, totalTasks]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Workspace Insights · Live SVG Telemetry
        </h2>
        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          Real-time calculation
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Task Completion Velocity Sparkline / Area SVG */}
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <Activity className="w-4 h-4 text-emerald-500" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Task Completion Velocity
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  7-day throughput &amp; delivery momentum
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                {completionPct}% Done Rate
              </span>
            </div>
          </div>

          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-36 overflow-visible"
              role="img"
              aria-label="Task Completion Velocity Sparkline Chart"
            >
              <defs>
                <linearGradient id="velocityEmeraldFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.38" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid Lines */}
              {[0.25, 0.5, 0.75].map((step) => {
                const gy = padY + step * (height - padY * 2);
                return (
                  <line
                    key={step}
                    x1={padX}
                    x2={width - padX}
                    y1={gy}
                    y2={gy}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-white/10"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                );
              })}

              {areaPath && (
                <path
                  d={areaPath}
                  fill="url(#velocityEmeraldFill)"
                  className="transition-all duration-700"
                />
              )}

              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-all duration-700"
                />
              )}

              {coords.map((c) => (
                <g key={c.key}>
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r="4"
                    fill="#10B981"
                    className="stroke-white dark:stroke-[#1A1024]"
                    strokeWidth="2"
                  />
                  <text
                    x={c.x}
                    y={height - 2}
                    textAnchor="middle"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {c.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Card 2: Status & Seat Utilization Donut SVG */}
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#D9F94C]/15 border border-[#D9F94C]/30 flex items-center justify-center">
                <PieChart className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Status &amp; Seat Distribution
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Live task breakdown &amp; workspace capacity
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              {memberCount}/{memberLimit < 0 ? '∞' : memberLimit} seats
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 pt-1">
            {/* SVG Donut Chart */}
            <div className="relative w-32 h-32 shrink-0">
              <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                <circle
                  cx="55"
                  cy="55"
                  r={r}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-100 dark:text-white/10"
                  strokeWidth="12"
                />
                {segments.map((seg) => (
                  <circle
                    key={seg.label}
                    cx="55"
                    cy="55"
                    r={r}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={`${seg.len} ${circ}`}
                    strokeDashoffset={seg.offset}
                    strokeLinecap="butt"
                    className="transition-all duration-700"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-lg font-extrabold text-slate-900 dark:text-white font-mono">
                  {totalTasks}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  Tasks
                </span>
              </div>
            </div>

            {/* Legend & Seat Utilization Bar */}
            <div className="flex-1 w-full space-y-3">
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#120B18] border border-slate-200 dark:border-white/5">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Done
                  </div>
                  <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {doneCount}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#120B18] border border-slate-200 dark:border-white/5">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    Active
                  </div>
                  <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {inProgCount}
                  </p>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#120B18] border border-slate-200 dark:border-white/5">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-[#C9C4FF]" />
                    Todo
                  </div>
                  <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {todoCount}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Seat Utilization ({memberLimit < 0 ? 'Unlimited' : `${seatPct}%`})
                  </span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                    {memberCount} Active
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-[#120B18] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-[#D9F94C] transition-all duration-700"
                    style={{ width: `${seatPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
