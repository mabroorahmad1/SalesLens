import { useState, useEffect, useMemo, useCallback } from "react";
import {
  DollarSign,
  ShoppingCart,
  Package,
  TrendingUp,
  Download,
  ChevronRight,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import { KpiCard } from "@/shared/ui/KpiCard";
import { Button } from "@/shared/ui/Button";
import { StatusChip } from "@/shared/ui/StatusChip";
import { TableSkeleton } from "@/shared/ui/TableSkeleton";
import { PageHeader } from "@/shared/ui/PageHeader";
import { RevenueTrendChart } from "@/shared/ui/RevenueTrendChart";
import { notify } from "@/shared/lib/notify";
import {
  api,
  type DashboardKpis,
  type SalesTrendPoint,
  type TopProduct,
  type RegionBreakdown,
  type ImportJob,
} from "@/shared/lib/api";
import {
  formatCurrency,
  getDateRange,
  mapJobStatusToChip,
} from "@/shared/lib/format";

export interface DashboardViewProps {
  onNavigate?: (view: string) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const currentYear = new Date().getFullYear();
  const [timeRange, setTimeRange] = useState<string>(currentYear.toString());
  const [isLoading, setIsLoading] = useState(true);

  // Live state from MongoDB backend
  const [kpis, setKpis] = useState<DashboardKpis>({
    revenue: 0,
    distinct_orders: 0,
    total_units: 0,
    average_order_value: 0,
    refunds: 0,
    cancelled_lines: 0,
  });
  const [trendData, setTrendData] = useState<SalesTrendPoint[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [regions, setRegions] = useState<RegionBreakdown[]>([]);
  const [recentJob, setRecentJob] = useState<ImportJob | null>(null);

  const { date_from, date_to } = useMemo(
    () => getDateRange(timeRange),
    [timeRange]
  );
  const isYearSelected = !["7d", "30d", "90d"].includes(timeRange);

  const periodLabel =
    timeRange === "7d"
      ? "Last 7 days"
      : timeRange === "30d"
      ? "Last 30 days"
      : timeRange === "90d"
      ? "Last 90 days"
      : `Year ${timeRange}`;

  const loadDashboardData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [kpiRes, trendRes, prodRes, regRes, jobsRes] = await Promise.all([
        api.reports.getKpis({ date_from, date_to }),
        api.reports.getTrend({ date_from, date_to, granularity: "day" }),
        api.reports.getProducts({ date_from, date_to, limit: 5 }),
        api.reports.getRegions({ date_from, date_to }),
        api.imports.list(1).catch(() => []),
      ]);

      setKpis(
        kpiRes || {
          revenue: 0,
          distinct_orders: 0,
          total_units: 0,
          average_order_value: 0,
          refunds: 0,
          cancelled_lines: 0,
        }
      );
      setTrendData(trendRes || []);
      setTopProducts(prodRes || []);
      setRegions(regRes || []);
      setRecentJob(jobsRes && jobsRes.length > 0 ? jobsRes[0] : null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to load dashboard data.";
      notify.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, [date_from, date_to]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const handleExportCsv = () => {
    const url = `/api/v1/reports/export.csv?report_type=products&date_from=${encodeURIComponent(
      date_from
    )}&date_to=${encodeURIComponent(date_to)}`;
    window.open(url, "_blank");
    notify.success("Export initiated.");
  };

  const totalRegionalRevenue = useMemo(
    () => regions.reduce((sum, r) => sum + r.revenue, 0),
    [regions]
  );

  const topRegions = useMemo(
    () => [...regions].sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    [regions]
  );

  const totalProductRevenue = useMemo(
    () => topProducts.reduce((sum, p) => sum + p.revenue, 0),
    [topProducts]
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--canvas-bg)]">
      <div className="p-4 sm:p-6 space-y-6 w-full">
        <PageHeader
          title="Sales Dashboard"
          description="Financial performance, volume metrics, and real-time revenue breakdowns."
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={loadDashboardData}
                title="Refresh data"
                disabled={isLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                  />
                }
              >
                Refresh
              </Button>

              {/* Timeframe Filter Segmented Control */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs items-center">
                {(["7d", "30d", "90d"] as const).map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setTimeRange(period)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      timeRange === period
                        ? "bg-[var(--primary)] text-white shadow-xs font-semibold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {period.toUpperCase()}
                  </button>
                ))}

                {/* Year Selection */}
                <div className="relative">
                  <select
                    aria-label="Select Year"
                    value={isYearSelected ? timeRange : currentYear.toString()}
                    onChange={(e) => setTimeRange(e.target.value)}
                    className={`appearance-none pl-2.5 pr-6 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors border-0 focus:outline-none ${
                      isYearSelected
                        ? "bg-[var(--primary)] text-white shadow-xs font-semibold"
                        : "bg-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
                    }`}
                  >
                    {[
                      currentYear,
                      currentYear - 1,
                      currentYear - 2,
                      currentYear - 3,
                    ].map((yr) => (
                      <option
                        key={yr}
                        value={yr.toString()}
                        className="bg-white text-slate-900 font-sans"
                      >
                        Year {yr}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className={`w-3 h-3 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                      isYearSelected ? "text-white" : "text-slate-400"
                    }`}
                  />
                </div>
              </div>

              <Button
                variant="secondary"
                size="md"
                leftIcon={<Download className="w-3.5 h-3.5 text-slate-500" />}
                onClick={handleExportCsv}
              >
                Export CSV
              </Button>
            </>
          }
        />

        {/* 4 KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Revenue"
            value={formatCurrency(kpis.revenue, 2)}
            icon={<DollarSign className="w-5 h-5 text-[var(--primary)]" />}
            trend={{ value: periodLabel, isPositive: true }}
          />
          <KpiCard
            label="Distinct Orders"
            value={kpis.distinct_orders.toLocaleString()}
            icon={<ShoppingCart className="w-5 h-5 text-slate-600" />}
            trend={{ value: "Confirmed", isPositive: true }}
          />
          <KpiCard
            label="Units Sold"
            value={kpis.total_units.toLocaleString()}
            icon={<Package className="w-5 h-5 text-slate-600" />}
            trend={{ value: "Fulfilled", isPositive: true }}
          />
          <KpiCard
            label="Average Order Value"
            value={formatCurrency(kpis.average_order_value, 2)}
            icon={<TrendingUp className="w-5 h-5 text-[var(--primary)]" />}
            trend={{ value: "Per Order", isPositive: true }}
          />
        </div>

        {/* Visual Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <RevenueTrendChart
            className="lg:col-span-2"
            title="Revenue Trend"
            subtitle={`Daily gross revenue for ${periodLabel}`}
            trend={trendData}
            loading={isLoading}
            maxPoints={14}
            headerRight={
              <button
                type="button"
                onClick={() => onNavigate?.("reports")}
                className="text-xs font-semibold text-[var(--primary)] hover:underline flex items-center gap-0.5 cursor-pointer self-start sm:self-auto"
              >
                View full report <ChevronRight className="w-3.5 h-3.5" />
              </button>
            }
          />

          {/* Regional Share (1 Col) */}
          <div className="rounded-xl bg-white border border-slate-200 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 font-heading">
                  Sales by Region
                </h2>
                <p className="text-xs text-slate-500">Top regions by revenue</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onNavigate?.("reports")}
              >
                View all
              </Button>
            </div>
            <div className="space-y-3.5 pt-1">
              {isLoading ? (
                <div className="py-8 flex items-center justify-center">
                  <div className="w-5 h-5 border-2 border-[var(--primary)] border-t-transparent rounded-full animate-spin" />
                </div>
              ) : topRegions.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No regional sales data available.
                </p>
              ) : (
                <>
                  {topRegions.map((reg) => {
                    const share =
                      totalRegionalRevenue > 0
                        ? Math.round((reg.revenue / totalRegionalRevenue) * 100)
                        : 0;

                    return (
                      <div key={reg.region} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">
                            {reg.region}
                          </span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            ${reg.revenue.toLocaleString()}
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-[var(--primary)] h-full rounded-full transition-all duration-300"
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {regions.length > 5 && (
                    <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100">
                      <span>+{regions.length - 5} more regions</span>
                      <button
                        type="button"
                        onClick={() => onNavigate?.("reports")}
                        className="font-medium text-[var(--primary)] hover:underline cursor-pointer"
                      >
                        View all in Reports &rarr;
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Section: Top Products & Ingestion Status */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Top Products Table (2 Cols) */}
          <div className="lg:col-span-2 rounded-xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 font-heading">
                  Top Products
                </h2>
                <p className="text-xs text-slate-500">Ranked by total revenue</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onNavigate?.("reports")}
              >
                View all
              </Button>
            </div>

            <div className="overflow-x-auto">
              {isLoading ? (
                <TableSkeleton rows={5} columns={5} />
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-4 py-2.5 text-right">Units</th>
                      <th className="px-4 py-2.5 text-right">Revenue</th>
                      <th className="px-4 py-2.5 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topProducts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-xs text-slate-400"
                        >
                          No product sales recorded in this timeframe.
                        </td>
                      </tr>
                    ) : (
                      topProducts.map((p) => {
                        const share =
                          totalProductRevenue > 0
                            ? Math.round(
                                (p.revenue / totalProductRevenue) * 100
                              )
                            : 0;

                        return (
                          <tr
                            key={p.product_sku}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {p.product_name}
                              </p>
                              <p className="font-calibri text-[11px] text-slate-500 font-normal">
                                {p.product_sku}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <StatusChip status="tag" label={p.category} />
                            </td>
                            <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900">
                              {p.units.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900">
                              ${p.revenue.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                              {share}%
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Quick Actions & Recent Import Summary */}
          <div className="rounded-xl bg-white border border-slate-200 p-5 shadow-2xs space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 font-heading">
              Recent Ingestion
            </h2>
            {recentJob ? (
              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className="text-xs font-semibold text-slate-900 truncate max-w-[170px]"
                    title={recentJob.original_filename}
                  >
                    {recentJob.original_filename}
                  </span>
                  <StatusChip
                    status={mapJobStatusToChip(recentJob.status)}
                    label={recentJob.status.replace(/_/g, " ")}
                  />
                </div>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {recentJob.rows_imported.toLocaleString()} of{" "}
                  {recentJob.total_rows.toLocaleString()} rows imported (
                  {recentJob.percentage}%)
                </p>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      recentJob.status === "failed"
                        ? "bg-rose-600"
                        : "bg-[var(--primary)]"
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(recentJob.percentage, 5)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg border border-dashed border-slate-300 text-center space-y-1">
                <p className="text-xs font-medium text-slate-600">
                  No imports processed yet
                </p>
                <p className="text-[11px] text-slate-400">
                  Upload sales CSV feeds to populate metrics.
                </p>
              </div>
            )}

            <Button
              variant="primary"
              size="md"
              className="w-full"
              onClick={() => onNavigate?.("imports")}
            >
              Open Ingestion Center
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
