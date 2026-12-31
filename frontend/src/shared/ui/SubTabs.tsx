import { cn } from "@/shared/lib/cn";

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export interface SubTabsProps {
  tabs: TabItem[];
  activeTabId: string;
  onChange: (id: string) => void;
  className?: string;
}

export function SubTabs({ tabs, activeTabId, onChange, className }: SubTabsProps) {
  return (
    <div className={cn("flex items-center gap-6 border-b border-slate-200", className)}>
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative pb-3 pt-1 text-sm font-medium transition-colors cursor-pointer select-none flex items-center gap-2",
              isActive ? "text-[var(--primary)] font-semibold" : "text-slate-500 hover:text-slate-900"
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded-full tabular-nums font-semibold border",
                  isActive
                    ? "bg-emerald-50 text-[var(--primary)] border-emerald-200"
                    : "bg-slate-100 text-slate-500 border-slate-200"
                )}
              >
                {tab.count}
              </span>
            )}
            {isActive && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-t-full bg-[var(--primary)]" />
            )}
          </button>
        );
      })}
    </div>
  );
}
