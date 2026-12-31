import { useState, useEffect, useCallback } from "react";
import {
  Download,
  Rows3,
  ChevronDown,
  RefreshCw,
  ShoppingCart,
} from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { StatusChip } from "@/shared/ui/StatusChip";
import { SearchInput } from "@/shared/ui/SearchInput";
import { TableSkeleton } from "@/shared/ui/TableSkeleton";
import { PageHeader } from "@/shared/ui/PageHeader";
import { EmptyState } from "@/shared/ui/EmptyState";
import { OrderDetailModal } from "@/features/orders/OrderDetailModal";
import { notify } from "@/shared/lib/notify";
import { api, type OrderLine, type CursorPage } from "@/shared/lib/api";
import {
  formatCurrency,
  formatDate,
  mapOrderStatusToChip,
} from "@/shared/lib/format";
import { useDebounce } from "@/shared/lib/useDebounce";

export interface OrdersViewProps {
  onNavigate?: (nav: string) => void;
}

export function OrdersView({ onNavigate: _onNavigate }: OrdersViewProps = {}) {
  const [orders, setOrders] = useState<OrderLine[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [regionFilter, setRegionFilter] = useState("all");
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable"
  );

  // Selected order for detailed modal inspection
  const [selectedOrder, setSelectedOrder] = useState<OrderLine | null>(null);

  // Pagination cursor state
  const [cursor, setCursor] = useState<string | null>(null);
  const [cursorHistory, setCursorHistory] = useState<(string | null)[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState<number | null>(null);

  const fetchOrders = useCallback(
    async (targetCursor: string | null = null) => {
      setIsLoading(true);
      try {
        const params: {
          cursor?: string | null;
          limit: number;
          status?: string;
          channel?: string;
          region?: string;
          search?: string;
        } = {
          limit: 25,
          cursor: targetCursor,
        };

        if (statusFilter !== "all") params.status = statusFilter;
        if (channelFilter !== "all") params.channel = channelFilter;
        if (regionFilter !== "all") params.region = regionFilter;
        if (debouncedSearch.trim()) params.search = debouncedSearch.trim();

        const res: CursorPage<OrderLine> = await api.orders.list(params);
        setOrders(res.items || []);
        setNextCursor(res.next_cursor || null);
        setHasMore(res.has_more);
        if (res.total_count !== undefined) {
          setTotalCount(res.total_count);
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Failed to load orders.";
        notify.error(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [statusFilter, channelFilter, regionFilter, debouncedSearch]
  );

  // Re-fetch when filters or debounced search change, resetting to first page
  useEffect(() => {
    setCursor(null);
    setCursorHistory([]);
    fetchOrders(null);
  }, [fetchOrders]);

  const handleNextPage = () => {
    if (!hasMore || !nextCursor) return;
    setCursorHistory((prev) => [...prev, cursor]);
    setCursor(nextCursor);
    fetchOrders(nextCursor);
  };

  const handlePrevPage = () => {
    if (cursorHistory.length === 0) return;
    const newHistory = [...cursorHistory];
    const prevCursor = newHistory.pop() || null;
    setCursorHistory(newHistory);
    setCursor(prevCursor);
    fetchOrders(prevCursor);
  };

  const handleExportOrders = () => {
    const sp = new URLSearchParams();
    if (regionFilter !== "all") sp.set("region", regionFilter);
    if (channelFilter !== "all") sp.set("channel", channelFilter);
    if (statusFilter !== "all") sp.set("status", statusFilter);
    if (searchQuery.trim()) sp.set("search", searchQuery.trim());
    const qs = sp.toString();
    const url = `/api/v1/orders/export.csv${qs ? `?${qs}` : ""}`;
    window.open(url, "_blank");
    notify.success("Exporting orders list CSV");
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--canvas-bg)]">
      <div className="p-4 sm:p-6 space-y-5 w-full">
        <PageHeader
          title="Orders Explorer"
          description="Browse line-item order records with cursor pagination and multi-dimension filtering."
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fetchOrders(cursor)}
                title="Refresh orders"
                disabled={isLoading}
                leftIcon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
                  />
                }
              >
                Refresh
              </Button>

              <Button
                variant="secondary"
                size="md"
                leftIcon={<Download className="w-3.5 h-3.5 text-slate-500" />}
                onClick={handleExportOrders}
              >
                Export CSV
              </Button>
            </>
          }
        />

        {/* Filters Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter */}
            <div className="relative">
              <select
                aria-label="Filter orders by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="appearance-none bg-white border border-slate-200 text-sm font-medium text-slate-800 rounded-lg pl-3 pr-7 py-1.5 focus:outline-none focus:border-[var(--primary)] cursor-pointer shadow-2xs"
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="pending">Pending</option>
                <option value="refunded">Refunded</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Channel Filter */}
            <div className="relative">
              <select
                aria-label="Filter orders by channel"
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="appearance-none bg-white border border-slate-200 text-sm font-medium text-slate-800 rounded-lg pl-3 pr-7 py-1.5 focus:outline-none focus:border-[var(--primary)] cursor-pointer shadow-2xs"
              >
                <option value="all">All Channels</option>
                <option value="online">Online</option>
                <option value="store">Retail Store</option>
                <option value="marketplace">Marketplace</option>
                <option value="phone">Phone Order</option>
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Region Filter */}
            <div className="relative">
              <select
                aria-label="Filter orders by region"
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="appearance-none bg-white border border-slate-200 text-sm font-medium text-slate-800 rounded-lg pl-3 pr-7 py-1.5 focus:outline-none focus:border-[var(--primary)] cursor-pointer shadow-2xs"
              >
                <option value="all">All Regions</option>
                <option value="North America">North America</option>
                <option value="Europe">Europe</option>
                <option value="Asia Pacific">Asia Pacific</option>
                <option value="Latin America">Latin America</option>
                <option value="Middle East">Middle East</option>
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Density Toggle */}
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Rows3 className="w-3.5 h-3.5 text-slate-500" />}
              onClick={() =>
                setDensity((prev) =>
                  prev === "comfortable" ? "compact" : "comfortable"
                )
              }
            >
              {density === "comfortable" ? "Comfortable" : "Compact"}
            </Button>
          </div>

          <div className="w-full sm:w-72">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Order ID, SKU, customer..."
            />
          </div>
        </div>

        {/* Data Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <TableSkeleton
                rows={8}
                columns={11}
                rowHeightClass={density === "compact" ? "py-2" : "py-3"}
              />
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="px-4 py-2.5">Order ID & Line</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Unit Price</th>
                    <th className="px-4 py-2.5 text-right">Discount</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5">Region</th>
                    <th className="px-4 py-2.5">Channel</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4">
                        <EmptyState
                          icon={<ShoppingCart className="w-5 h-5" />}
                          title="No orders found"
                          description="Try adjusting your filter criteria or import an order CSV file."
                        />
                      </td>
                    </tr>
                  ) : (
                    orders.map((ord) => {
                      const isCompact = density === "compact";
                      const cellPy = isCompact ? "py-2" : "py-3";
                      return (
                        <tr
                          key={ord.id}
                          onClick={() => setSelectedOrder(ord)}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                        >
                          <td
                            className={`px-4 font-calibri text-sm font-normal text-slate-900 whitespace-nowrap group-hover:text-[var(--primary)] ${cellPy}`}
                          >
                            {ord.order_id}{" "}
                            <span className="text-slate-400">
                              #{ord.line_number}
                            </span>
                          </td>
                          <td
                            className={`px-4 text-slate-500 tabular-nums whitespace-nowrap ${cellPy}`}
                          >
                            {formatDate(ord.ordered_at)}
                          </td>
                          <td className={`px-4 whitespace-nowrap ${cellPy}`}>
                            <p className="font-medium text-slate-900">
                              {ord.customer_name}
                            </p>
                            <p className="text-[11px] text-slate-400 font-calibri">
                              {ord.customer_id}
                            </p>
                          </td>
                          <td className={`px-4 whitespace-nowrap ${cellPy}`}>
                            <p className="font-medium text-slate-900">
                              {ord.product_name}
                            </p>
                            <p className="font-calibri text-[11px] text-slate-400 font-normal">
                              {ord.product_sku}
                            </p>
                          </td>
                          <td
                            className={`px-4 text-right font-medium tabular-nums text-slate-900 ${cellPy}`}
                          >
                            {ord.quantity.toLocaleString()}
                          </td>
                          <td
                            className={`px-4 text-right tabular-nums text-slate-500 ${cellPy}`}
                          >
                            {formatCurrency(ord.unit_price, 2)}
                          </td>
                          <td
                            className={`px-4 text-right tabular-nums text-slate-500 ${cellPy}`}
                          >
                            {formatCurrency(ord.discount, 2)}
                          </td>
                          <td
                            className={`px-4 text-right font-bold tabular-nums text-[var(--primary)] whitespace-nowrap ${cellPy}`}
                          >
                            {formatCurrency(ord.line_total, 2)}
                          </td>
                          <td
                            className={`px-4 text-slate-600 whitespace-nowrap ${cellPy}`}
                          >
                            {ord.region}
                          </td>
                          <td className={`px-4 whitespace-nowrap ${cellPy}`}>
                            <StatusChip status="tag" label={ord.channel} />
                          </td>
                          <td className={`px-4 whitespace-nowrap ${cellPy}`}>
                            <StatusChip
                              status={mapOrderStatusToChip(ord.status)}
                              label={ord.status}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 text-xs text-slate-500">
            <span className="tabular-nums font-body text-slate-600">
              Showing{" "}
              <strong className="font-semibold text-slate-900">
                {orders.length}
              </strong>{" "}
              records on this page of{" "}
              <strong className="font-semibold text-slate-900">
                {totalCount !== null && totalCount !== undefined
                  ? totalCount.toLocaleString()
                  : "..."}
              </strong>{" "}
              total orders
            </span>
            <div className="flex items-center gap-1.5 self-end sm:self-auto">
              <Button
                variant="secondary"
                size="sm"
                disabled={cursorHistory.length === 0 || isLoading}
                onClick={handlePrevPage}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!hasMore || !nextCursor || isLoading}
                onClick={handleNextPage}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      </div>

      <OrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
      />
    </div>
  );
}
