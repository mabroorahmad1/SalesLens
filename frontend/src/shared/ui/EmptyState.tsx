import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  variant?: "default" | "success" | "compact";
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = "default",
  className,
}: EmptyStateProps) {
  const isSuccess = variant === "success";
  const isCompact = variant === "compact";

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        isCompact ? "py-10 px-4" : "py-14 px-6",
        className
      )}
    >
      <div
        className={cn(
          "rounded-full flex items-center justify-center mb-3 border",
          isCompact ? "w-10 h-10" : "w-12 h-12",
          isSuccess
            ? "bg-emerald-50 border-emerald-200 text-emerald-600"
            : "bg-slate-100 border-slate-200 text-slate-400"
        )}
      >
        {icon}
      </div>
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {description && (
        <p className="text-xs text-slate-500 mt-1 max-w-sm leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

