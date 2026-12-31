import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Download,
  Calendar,
  Table as TableIcon,
  BarChart2,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { StatusChip } from "@/shared/ui/StatusChip";
import { TableSkeleton } from "@/shared/ui/TableSkeleton";
import { PageHeader } from "@/shared/ui/PageHeader";
import { RevenueTrendChart } from "@/shared/ui/RevenueTrendChart";
import { notify } from "@/shared/lib/notify";
import {
  api,
  type TopProduct,
  type SalesTrendPoint,
  type RegionBreakdown,
  type ChannelBreakdown,
  type DashboardKpis,
} from "@/shared/lib/api";
import {
  formatCurrency,
  formatPeriodLabel,
  getDateRange,
  mapOrderStatusToChip,
} from "@/shared/lib/format";

export type ReportType =
  | "products"
  | "trend"
  | "regions"
  | "channels"
  | "status";

export interface ReportsViewProps {
  onNavigate?: (nav: string) => void;
}

export function ReportsView({ onNavigate: _onNavigate }: ReportsViewProps = {}) {
  const currentYear = new Date().getFullYear();
  const [activeReport, setActiveReport] = useState<ReportType>("products");
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");
  const [timeRange, setTimeRange] = useState<string>(currentYear.toString());
  const [isLoading, setIsLoading] = useState(true);

  // Live state
  const [products, setProducts] = useState<TopProduct[]>([]);
  const [trends, setTrends] = useState<SalesTrendPoint[]>([]);
  const [regions, setRegions] = useState<RegionBreakdown[]>([]);
  const [channels, setChannels] = useState<ChannelBreakdown[]>([]);
  const [statusList, setStatusList] = useState<
    { status: string; count: number; revenue: number; amount?: number }[]
  >([]);
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);

  const { date_from, date_to } = useMemo(
    () => getDateRange(timeRange),
    [timeRange]
  );

  const fetchReportData = useCallback(async () => {
    setIsLoading(true);
    try {
      const kpiPromise = api.reports
        .getKpis({ date_from, date_to })
        .catch(() => null);

      if (activeReport === "products") {
        const [prodRes, kpiRes] = await Promise.all([
          api.reports.getProducts({ date_from, date_to, limit: 20 }),
          kpiPromise,
        ]);
        setProducts(prodRes || []);
        setKpis(kpiRes);
      } else if (activeReport === "trend") {
        const [trendRes, kpiRes] = await Promise.all([
          api.reports.getTrend({ date_from, date_to, granularity: "day" }),
          kpiPromise,
        ]);
        setTrends(trendRes || []);
        setKpis(kpiRes);
      } else if (activeReport === "regions") {
        const [regRes, kpiRes] = await Promise.all([
          api.reports.getRegions({ date_from, date_to }),
          kpiPromise,
        ]);
        setRegions(regRes || []);
        setKpis(kpiRes);
      } else if (activeReport === "channels") {
        const [chanRes, kpiRes] = await Promise.all([
          api.reports.getChannels({ date_from, date_to }),
          kpiPromise,
        ]);
        setChannels(chanRes || []);
        setKpis(kpiRes);
      } else if (activeReport === "status") {
        const [statusRes, kpiRes] = await Promise.all([
          api.reports.getStatus({ date_from, date_to }),
          kpiPromise,
        ]);
        setStatusList(statusRes || []);
        setKpis(kpiRes);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to load report data.";
      notify.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, [activeReport, date_from, date_to]);

  useEffect(() => {
    fetchReportData();
  }, [fetchReportData]);

  const handleExport = () => {
    const url = `/api/v1/reports/export.csv?report_type=${encodeURIComponent(
      activeReport
    )}&date_from=${encodeURIComponent(date_from)}&date_to=${encodeURIComponent(
      date_to
    )}`;
    window.open(url, "_blank");
    notify.success(`Exporting ${activeReport} report CSV`);
  };

  const totalProductRev = useMemo(
    () => products.reduce((s, p) => s + p.revenue, 0),
    [products]
  );
  const totalRegionRev = useMemo(
    () => regions.reduce((s, r) => s + r.revenue, 0),
    [regions]
  );
  const totalChannelRev = useMemo(
    () => channels.reduce((s, c) => s + c.revenue, 0),
    [channels]
  );
  const totalStatusRev = useMemo(
    () => statusList.reduce((s, st) => s + (st.revenue ?? st.amount ?? 0), 0),
    [statusList]
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--canvas-bg)]">
      <div className="p-4 sm:p-6 space-y-6 w-full">
        <PageHeader
          title="Reports Studio"
          description="Multi-dimensional analytical reports with accessible tabular data and formula-safe export."
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={fetchReportData}
                title="Refresh report"
                disabled={isLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                  />
                }
              >
                Refresh
              </Button>

              {/* View Mode Toggle */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setViewMode("chart")}
                  className={`p-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    viewMode === "chart"
                      ? "bg-[var(--primary)] text-white shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                  aria-label="Chart view"
                >
                  <BarChart2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`p-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    viewMode === "table"
                      ? "bg-[var(--primary)] text-white shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                  aria-label="Table view"
                >
                  <TableIcon className="w-4 h-4" />
                </button>
              </div>

              <Button
                variant="secondary"
                size="md"
                leftIcon={<Download className="w-3.5 h-3.5 text-slate-500" />}
                onClick={handleExport}
              >
                Export Report
              </Button>
            </>
          }
        />

        {/* Report Selector Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
          {[
            { id: "products", label: "Top Products" },
            { id: "trend", label: "Sales Trend" },
            { id: "regions", label: "Regional Breakdown" },
            { id: "channels", label: "Channel Breakdown" },
            { id: "status", label: "Status Breakdown" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReport(tab.id as ReportType)}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors cursor-pointer select-none whitespace-nowrap ${
                activeReport === tab.id
                  ? "bg-emerald-50 border border-emerald-200/80 text-[var(--primary)] font-semibold shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-medium text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" /> Timeframe:
            </span>

            <div className="relative">
              <select
                aria-label="Select Timeframe"
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="appearance-none bg-slate-50 border border-slate-200 text-sm font-medium text-slate-800 rounded-md pl-2.5 pr-7 py-1 focus:outline-none focus:border-[var(--primary)] cursor-pointer"
              >
                <option value={currentYear.toString()}>Year {currentYear}</option>
                <option value={(currentYear - 1).toString()}>
                  Year {currentYear - 1}
                </option>
                <option value={(currentYear - 2).toString()}>
                  Year {currentYear - 2}
                </option>
                <option value={(currentYear - 3).toString()}>
                  Year {currentYear - 3}
                </option>
                <option value="90d">Last 90 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <span className="text-[11px] text-slate-500 tabular-nums font-medium">
            Aggregated over{" "}
            <strong className="text-slate-900">
              {kpis ? kpis.distinct_orders.toLocaleString() : "..."}
            </strong>{" "}
            orders (
            <strong className="text-[var(--primary)]">
              {kpis ? formatCurrency(kpis.revenue, 2) : "$0.00"}
            </strong>{" "}
            gross)
          </span>
        </div>

        {/* Content Section */}
        {isLoading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs">
            <TableSkeleton rows={8} columns={5} />
          </div>
        ) : (
          <>
            {/* Products Tab */}
            {activeReport === "products" && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 font-heading">
                  Product Revenue & Share
                </h2>

                {products.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No products found for this period.
                  </p>
                ) : viewMode === "chart" ? (
                  <div className="space-y-3.5 pt-1">
                    {products.map((p) => {
                      const share =
                        totalProductRev > 0
                          ? Math.round((p.revenue / totalProductRev) * 100)
                          : 0;
                      return (
                        <div key={p.product_sku} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <div>
                              <span className="font-semibold text-slate-900">
                                {p.product_name}
                              </span>
                              <span className="text-[11px] text-slate-400 font-calibri ml-2">
                                {p.product_sku}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 tabular-nums">
                              <span className="text-slate-500">
                                {p.units.toLocaleString()} units
                              </span>
                              <span className="font-bold text-[var(--primary)]">
                                {formatCurrency(p.revenue, 2)}
                              </span>
                              <span className="text-[11px] text-slate-400 w-9 text-right">
                                {share}%
                              </span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-[var(--primary)] h-full rounded-full transition-all duration-300"
                              style={{ width: `${share}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="px-4 py-2.5">Product SKU</th>
                          <th className="px-4 py-2.5">Product Name</th>
                          <th className="px-4 py-2.5">Category</th>
                          <th className="px-4 py-2.5 text-right">Units</th>
                          <th className="px-4 py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {products.map((p) => (
                          <tr
                            key={p.product_sku}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="px-4 py-3 font-calibri text-[11px] text-slate-500 font-normal">
                              {p.product_sku}
                            </td>
                            <td className="px-4 py-3 font-medium text-slate-900">
                              {p.product_name}
                            </td>
                            <td className="px-4 py-3">
                              <StatusChip status="tag" label={p.category} />
                            </td>
                            <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900">
                              {p.units.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-right font-bold tabular-nums text-[var(--primary)]">
                              {formatCurrency(p.revenue, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Sales Trend Tab */}
            {activeReport === "trend" &&
              (viewMode === "chart" ? (
                <RevenueTrendChart
                  title="Daily Revenue Trend"
                  subtitle="Gross revenue performance and volume across the selected timeframe."
                  trend={trends}
                  loading={isLoading}
                />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 font-heading">
                      Daily Revenue Trend
                    </h2>
                    <p className="text-xs text-slate-500">
                      Gross revenue performance and volume across the selected timeframe.
                    </p>
                  </div>
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="px-4 py-2.5">Date Period</th>
                          <th className="px-4 py-2.5 text-right">Orders</th>
                          <th className="px-4 py-2.5 text-right">Units</th>
                          <th className="px-4 py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {trends.map((t) => (
                          <tr
                            key={t.period}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="px-4 py-3 text-slate-900 font-medium whitespace-nowrap">
                              {formatPeriodLabel(t.period)}{" "}
                              <span className="font-calibri text-xs text-slate-400 ml-1.5 font-normal">
                                ({t.period})
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-900">
                              {t.distinct_orders}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-900">
                              {t.units}
                            </td>
                            <td className="px-4 py-3 text-right font-bold tabular-nums text-[var(--primary)]">
                              {formatCurrency(t.revenue, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

            {/* Regions Tab */}
            {activeReport === "regions" && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 font-heading">
                  Regional Performance Breakdown
                </h2>
                {regions.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No regional sales recorded.
                  </p>
                ) : viewMode === "chart" ? (
                  <div className="space-y-4 pt-1">
                    {regions.map((r) => {
                      const share =
                        totalRegionRev > 0
                          ? Math.round((r.revenue / totalRegionRev) * 100)
                          : 0;
                      return (
                        <div key={r.region} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-900">
                              {r.region}
                            </span>
                            <div className="flex items-center gap-3 tabular-nums">
                              <span className="text-slate-500">
                                {r.distinct_orders} orders
                              </span>
                              <span className="font-bold text-[var(--primary)]">
                                {formatCurrency(r.revenue, 2)}
                              </span>
                              <span className="text-[11px] text-slate-400 w-9 text-right">
                                {share}%
                              </span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-[var(--primary)] h-full rounded-full transition-all duration-300"
                              style={{ width: `${share}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="px-4 py-2.5">Region</th>
                          <th className="px-4 py-2.5 text-right">Orders</th>
                          <th className="px-4 py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {regions.map((r) => (
                          <tr
                            key={r.region}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="px-4 py-3 font-medium text-slate-900">
                              {r.region}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-900">
                              {r.distinct_orders}
                            </td>
                            <td className="px-4 py-3 text-right font-bold tabular-nums text-[var(--primary)]">
                              {formatCurrency(r.revenue, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Channels Tab */}
            {activeReport === "channels" && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 font-heading">
                  Sales Channels Breakdown
                </h2>
                {channels.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No channel sales recorded.
                  </p>
                ) : viewMode === "chart" ? (
                  <div className="space-y-4 pt-1">
                    {channels.map((c) => {
                      const share =
                        totalChannelRev > 0
                          ? Math.round((c.revenue / totalChannelRev) * 100)
                          : 0;
                      return (
                        <div key={c.channel} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-900 capitalize">
                              {c.channel}
                            </span>
                            <div className="flex items-center gap-3 tabular-nums">
                              <span className="text-slate-500">
                                {c.distinct_orders} orders
                              </span>
                              <span className="font-bold text-[var(--primary)]">
                                {formatCurrency(c.revenue, 2)}
                              </span>
                              <span className="text-[11px] text-slate-400 w-9 text-right">
                                {share}%
                              </span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-[var(--primary)] h-full rounded-full transition-all duration-300"
                              style={{ width: `${share}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="px-4 py-2.5">Channel</th>
                          <th className="px-4 py-2.5 text-right">Orders</th>
                          <th className="px-4 py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {channels.map((c) => (
                          <tr
                            key={c.channel}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="px-4 py-3 font-medium text-slate-900 capitalize">
                              {c.channel}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-900">
                              {c.distinct_orders}
                            </td>
                            <td className="px-4 py-3 text-right font-bold tabular-nums text-[var(--primary)]">
                              {formatCurrency(c.revenue, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Status Breakdown Tab */}
            {activeReport === "status" && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 font-heading">
                  Order Status Breakdown
                </h2>
                {statusList.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No order status data available.
                  </p>
                ) : viewMode === "chart" ? (
                  <div className="space-y-4 pt-1">
                    {statusList.map((st) => {
                      const stRev = st.revenue ?? st.amount ?? 0;
                      const share =
                        totalStatusRev > 0
                          ? Math.round((stRev / totalStatusRev) * 100)
                          : 0;
                      return (
                        <div key={st.status} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2">
                              <StatusChip
                                status={mapOrderStatusToChip(st.status)}
                                label={st.status}
                              />
                            </div>
                            <div className="flex items-center gap-3 tabular-nums">
                              <span className="text-slate-500">
                                {st.count} lines
                              </span>
                              <span className="font-bold text-[var(--primary)] font-body">
                                {formatCurrency(stRev, 2)}
                              </span>
                              <span className="text-[11px] text-slate-400 w-9 text-right font-body">
                                {share}%
                              </span>
                            </div>
                          </div>
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-[var(--primary)] h-full rounded-full transition-all duration-300"
                              style={{ width: `${share}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Line Count</th>
                          <th className="px-4 py-2.5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {statusList.map((st) => {
                          const stRev = st.revenue ?? st.amount ?? 0;
                          return (
                            <tr
                              key={st.status}
                              className="hover:bg-slate-50/80 transition-colors"
                            >
                              <td className="px-4 py-3">
                                <StatusChip
                                  status={mapOrderStatusToChip(st.status)}
                                  label={st.status}
                                />
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-900">
                                {st.count}
                              </td>
                              <td className="px-4 py-3 text-right font-bold tabular-nums text-[var(--primary)]">
                                {formatCurrency(stRev, 2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
