import { useMemo, type ReactNode } from "react";
import { BarChart2 } from "lucide-react";
import type { SalesTrendPoint } from "@/shared/lib/api";
import {
  formatCompactCurrency,
  formatPeriodLabel,
} from "@/shared/lib/format";
import { EmptyState } from "@/shared/ui/EmptyState";

export interface RevenueTrendChartProps {
  title?: string;
  subtitle?: string;
  trend: SalesTrendPoint[];
  loading?: boolean;
  headerRight?: ReactNode;
  maxPoints?: number;
  className?: string;
}

export function RevenueTrendChart({
  title = "Revenue Trend",
  subtitle,
  trend,
  loading = false,
  headerRight,
  maxPoints,
  className = "",
}: RevenueTrendChartProps) {
  const visibleTrend = useMemo(
    () => (maxPoints ? trend.slice(-maxPoints) : trend),
    [trend, maxPoints]
  );

  const maxTrendRevenue = useMemo(() => {
    if (!visibleTrend.length) return 1;
    const maxVal = Math.max(...visibleTrend.map((d) => d.revenue));
    return maxVal > 0 ? maxVal : 1;
  }, [visibleTrend]);

  const trendSummary = useMemo(() => {
    if (! trend.length) return null;
    const total = trend.reduce((sum, d) => sum + d.revenue, 0);
    const avg = total / trend.length;
    let peak = trend[0];
    for (const d of trend) {
      if (d.revenue > peak.revenue) peak = d;
    }
    return {
      total,
      avg,
      peakDate: formatPeriodLabel(peak.period),
      peakRevenue: peak.revenue,
    };
  }, [trend]);

  return (
    <div
      className={`rounded-xl bg-white border border-slate-200 p-5 shadow-2xs space-y-3 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 font-heading">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        {headerRight}
      </div>

      {/* Metric Summary Ribbon */}
      {trendSummary && (
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 py-2 px-3 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
          <span className="text-slate-500">
            Period Total:{" "}
            <strong className="text-slate-900 font-semibold tabular-nums font-body">
              ${Math.round(trendSummary.total).toLocaleString()}
            </strong>
          </span>
          <span className="text-slate-300">•</span>
          <span className="text-slate-500">
            Peak:{" "}
            <strong className="text-[var(--primary)] font-semibold tabular-nums font-body">
              ${Math.round(trendSummary.peakRevenue).toLocaleString()}
            </strong>{" "}
            <span className="text-slate-600 font-medium">
              ({trendSummary.peakDate})
            </span>
          </span>
          <span className="text-slate-300">•</span>
          <span className="text-slate-500">
            Daily Avg:{" "}
            <strong className="text-slate-900 font-semibold tabular-nums font-body">
              ${Math.round(trendSummary.avg).toLocaleString()}
            </strong>
          </span>
        </div>
      )}

      {/* Bar Visualization */}
      <div className="pt-2 pb-1">
        {loading ? (
          <div className="h-48 flex items-center justify-center">
            <div className="w-6 h-6 border-2 border-[var(--primary)] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : visibleTrend.length === 0 ? (
          <EmptyState
            variant="compact"
            icon={<BarChart2 className="w-5 h-5" />}
            title="No revenue recorded for this period"
            description="Try selecting a different timeframe or importing orders."
          />
        ) : (
          <div className="flex gap-2 pt-2">
            {/* Dedicated Left Y-Axis Scale Column */}
            <div className="w-12 shrink-0 flex flex-col justify-between text-right pr-2.5 h-36 select-none text-[10px] text-slate-400 font-medium tabular-nums font-body">
              <span className="leading-none">
                {formatCompactCurrency(maxTrendRevenue)}
              </span>
              <span className="leading-none">
                {formatCompactCurrency(maxTrendRevenue / 2)}
              </span>
              <span className="leading-none">$0</span>
            </div>

            {/* Horizontal Scrollable Plotting Area */}
            <div className="flex-1 min-w-0 overflow-x-auto pb-1">
              <div
                style={{
                  minWidth: `${Math.max(480, visibleTrend.length * 44)}px`,
                }}
              >
                {/* Plotting area with guidelines & bars */}
                <div className="relative h-36">
                  {/* Subtle Horizontal Guidelines */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                    <div className="border-b border-dashed border-slate-200/80 w-full" />
                    <div className="border-b border-dashed border-slate-100 w-full" />
                    <div className="border-b border-slate-200 w-full" />
                  </div>

                  {/* Bars Column */}
                  <div className="absolute inset-0 flex items-end justify-between gap-2 px-1 z-10">
                    {visibleTrend.map((d) => {
                      const heightPercent =
                        d.revenue > 0
                          ? `${Math.max(
                              8,
                              Math.round((d.revenue / maxTrendRevenue) * 100)
                            )}%`
                          : "4px";

                      return (
                        <div
                          key={d.period}
                          className="flex-1 min-w-[34px] flex flex-col items-center gap-1.5 h-full justify-end group"
                        >
                          <span className="text-[10px] font-semibold text-slate-600 group-hover:text-[var(--primary)] tabular-nums transition-colors whitespace-nowrap font-body">
                            {formatCompactCurrency(d.revenue)}
                          </span>
                          <div
                            className="w-full max-w-[40px] bg-emerald-100 group-hover:bg-[var(--primary)] rounded-t-md transition-colors duration-150 cursor-pointer"
                            style={{ height: heightPercent }}
                            title={`${formatPeriodLabel(d.period)}: $${d.revenue.toLocaleString()} (${d.units} units, ${d.distinct_orders} orders)`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Horizontal Month & Date Axis */}
                <div className="flex justify-between gap-2 px-1 pt-2">
                  {visibleTrend.map((d) => (
                    <div
                      key={d.period}
                      className="flex-1 min-w-[34px] text-center"
                    >
                      <span
                        className="text-[11px] font-medium text-slate-600 block whitespace-nowrap"
                        title={d.period}
                      >
                        {formatPeriodLabel(d.period)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
