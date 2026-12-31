import { cn } from "@/shared/lib/cn";

export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
  className?: string;
  rowHeightClass?: string;
}

export function TableSkeleton({
  rows = 5,
  columns = 5,
  className,
  rowHeightClass = "py-3",
}: TableSkeletonProps) {
  return (
    <div className={cn("w-full animate-pulse divide-y divide-slate-100", className)}>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className={cn("flex items-center px-4 gap-4", rowHeightClass)}>
          {Array.from({ length: columns }).map((_, cIdx) => (
            <div
              key={cIdx}
              className={cn(
                "h-3.5 bg-slate-100 rounded",
                cIdx === 0
                  ? "w-28 flex-1 max-w-[200px]"
                  : cIdx === columns - 1
                  ? "w-16 ml-auto"
                  : "w-20"
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

