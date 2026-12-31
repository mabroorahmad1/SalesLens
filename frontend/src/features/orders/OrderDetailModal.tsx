import { useEffect, useState } from "react";
import { Calendar, Check, Copy, Package, Tag, X } from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { StatusChip } from "@/shared/ui/StatusChip";
import type { OrderLine } from "@/shared/lib/api";
import {
  formatCurrency,
  formatDateTime,
  mapOrderStatusToChip,
} from "@/shared/lib/format";
import { notify } from "@/shared/lib/notify";

export interface OrderDetailModalProps {
  order: OrderLine | null;
  onClose: () => void;
}

export function OrderDetailModal({ order, onClose }: OrderDetailModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [order, onClose]);

  if (!order) return null;

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    notify.success(`Copied ${label} to clipboard`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-detail-title"
    >
      <div
        className="w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-xl p-6 space-y-5 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="order-detail-title"
                className="text-lg font-bold text-slate-900 font-calibri"
              >
                {order.order_id}
              </h2>
              <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                Line #{order.line_number}
              </span>
              <StatusChip
                status={mapOrderStatusToChip(order.status)}
                label={order.status}
              />
            </div>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
              <Calendar className="w-3 h-3 text-slate-400" />
              <span>{formatDateTime(order.ordered_at)}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Financial Card */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
              Quantity
            </span>
            <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
              {order.quantity.toLocaleString()}
            </p>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
              Unit Price
            </span>
            <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
              {formatCurrency(order.unit_price, 2)}
            </p>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
              Discount
            </span>
            <p className="text-base font-bold text-slate-500 tabular-nums mt-0.5">
              {formatCurrency(order.discount, 2)}
            </p>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-[var(--primary)] tracking-wider">
              Net Line Total
            </span>
            <p className="text-base font-extrabold text-[var(--primary)] tabular-nums mt-0.5">
              {formatCurrency(order.line_total, 2)}
            </p>
          </div>
        </div>

        {/* Product & Customer Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 font-heading">
              <Package className="w-4 h-4 text-[var(--primary)]" />
              <span>Product Information</span>
            </div>
            <div>
              <p className="font-bold text-slate-900 text-sm">
                {order.product_name}
              </p>
              <p className="text-slate-500 text-[11px] mt-0.5">
                SKU:{" "}
                <span className="font-calibri text-slate-700 font-normal">
                  {order.product_sku}
                </span>
              </p>
            </div>
            <div className="pt-1">
              <span className="text-[11px] text-slate-500">Category: </span>
              <StatusChip status="tag" label={order.category} />
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 font-heading">
              <Tag className="w-4 h-4 text-[var(--primary)]" />
              <span>Customer & Channel</span>
            </div>
            <div>
              <p className="font-bold text-slate-900 text-sm">
                {order.customer_name}
              </p>
              <p className="font-calibri text-slate-500 text-[11px] mt-0.5">
                Customer ID: {order.customer_id}
              </p>
            </div>
            <div className="flex items-center gap-3 pt-1 text-[11px] text-slate-500">
              <span>
                Channel:{" "}
                <strong className="text-slate-900 capitalize">
                  {order.channel}
                </strong>
              </span>
              <span>
                Region: <strong className="text-slate-900">{order.region}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Natural Key & Traceability */}
        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs flex items-center justify-between">
          <div className="min-w-0 pr-3">
            <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
              Deterministic Natural Key (Composite)
            </span>
            <p className="font-calibri text-slate-900 font-normal text-sm tracking-wide truncate mt-0.5">
              {order.natural_key}
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleCopy(order.natural_key, "Natural Key")}
            className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
            title="Copy Natural Key"
            aria-label="Copy natural key"
          >
            {copiedKey === "Natural Key" ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end pt-2 border-t border-slate-200">
          <Button variant="secondary" size="md" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

