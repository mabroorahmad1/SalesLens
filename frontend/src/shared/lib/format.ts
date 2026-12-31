import type { StatusType } from "@/shared/ui/StatusChip";

export function getDateRange(range: string): { date_from: string; date_to: string } {
  const now = new Date();
  const date_to = now.toISOString();

  if (range === "7d") {
    const from = new Date(now.getTime() - 7 * 86400 * 1000);
    return { date_from: from.toISOString(), date_to };
  }
  if (range === "30d") {
    const from = new Date(now.getTime() - 30 * 86400 * 1000);
    return { date_from: from.toISOString(), date_to };
  }
  if (range === "90d") {
    const from = new Date(now.getTime() - 90 * 86400 * 1000);
    return { date_from: from.toISOString(), date_to };
  }

  // Yearly range (e.g., "2026")
  const year = parseInt(range, 10) || now.getFullYear();
  const from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
  const to = new Date(Date.UTC(year, 11, 31, 23, 59, 59));
  return { date_from: from.toISOString(), date_to: to.toISOString() };
}

export function formatPeriodLabel(period: string): string {
  if (!period) return "";
  const match = period.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, , month, day] = match;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mName = months[parseInt(month, 10) - 1] || month;
    const dNum = parseInt(day, 10);
    return `${mName} ${dNum}`;
  }
  const monthMatch = period.match(/^(\d{4})-(\d{2})/);
  if (monthMatch) {
    const [, , month] = monthMatch;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return months[parseInt(month, 10) - 1] || month;
  }
  return period;
}

export function formatCompactCurrency(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}k`;
  if (val > 0) return `$${Math.round(val)}`;
  return "$0";
}

export function formatCurrency(val: number, decimals = 2): string {
  return `$${val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatDate(isoStr?: string | null): string {
  if (!isoStr) return "—";
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return isoStr;
  }
}

export function formatShortDateTime(isoStr?: string | null): string {
  if (!isoStr) return "—";
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

export function formatDateTime(isoStr?: string | null): string {
  if (!isoStr) return "—";
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

export function mapJobStatusToChip(status: string): StatusType {
  if (status === "completed") return "completed";
  if (status === "running") return "active";
  if (status === "completed_with_errors" || status === "queued" || status === "pending") return "pending";
  if (status === "failed") return "failed";
  return "tag";
}

export function mapOrderStatusToChip(status: string): StatusType {
  const s = (status || "").toLowerCase();
  if (s === "completed") return "completed";
  if (s === "active") return "active";
  if (s === "pending" || s === "shipped") return "pending";
  if (s === "cancelled" || s === "refunded" || s === "failed") return "failed";
  return "tag";
}
