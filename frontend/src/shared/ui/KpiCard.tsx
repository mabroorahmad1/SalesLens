import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

export interface KpiCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  className?: string;
}

export function KpiCard({ label, value, icon, trend, className }: KpiCardProps) {
  const isNumeric = trend ? /^[+-]?\d/.test(trend.value.trim()) : false;

  return (
    <div
      className={cn(
        "flex items-center gap-3.5 p-4 rounded-xl bg-white border border-slate-200/80 shadow-2xs hover:border-slate-300 transition-colors duration-150",
        className
      )}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
        <div className="flex items-baseline gap-2 mt-0.5">
          <span className="text-xl font-bold tracking-tight text-slate-900 tabular-nums font-heading">
            {value}
          </span>
          {trend && (
            isNumeric ? (
              <span
                className={cn(
                  "text-[11px] font-semibold tabular-nums",
                  trend.isPositive ? "text-emerald-700" : "text-rose-700"
                )}
              >
                {!trend.value.trim().startsWith("+") && !trend.value.trim().startsWith("-") && trend.isPositive ? "+" : ""}
                {trend.value}
              </span>
            ) : (
              <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded whitespace-nowrap">
                {trend.value}
              </span>
            )
          )}
        </div>
      </div>
    </div>
  );
}
