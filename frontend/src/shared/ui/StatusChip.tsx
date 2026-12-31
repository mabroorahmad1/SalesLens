import type { ReactNode } from "react";
import { CheckCircle2, XCircle, Clock } from "lucide-react";
import { cn } from "@/shared/lib/cn";

export type StatusType = "active" | "inactive" | "pending" | "failed" | "completed" | "tag";

export interface StatusChipProps {
  status: StatusType;
  label: string;
  icon?: ReactNode;
  className?: string;
}

export function StatusChip({ status, label, icon, className }: StatusChipProps) {
  switch (status) {
    case "active":
    case "completed":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-[var(--primary)] border border-emerald-200",
            className
          )}
        >
          {icon ?? <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)]" />}
          {label}
        </span>
      );

    case "inactive":
    case "failed":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200",
            className
          )}
        >
          {icon ?? <XCircle className="w-3.5 h-3.5 text-rose-600" />}
          {label}
        </span>
      );

    case "pending":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200",
            className
          )}
        >
          {icon ?? <Clock className="w-3.5 h-3.5 text-amber-600" />}
          {label}
        </span>
      );

    case "tag":
    default:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200",
            className
          )}
        >
          {icon}
          {label}
        </span>
      );
  }
}
