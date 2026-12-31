import type { InputHTMLAttributes } from "react";
import { Search } from "lucide-react";
import { cn } from "@/shared/lib/cn";

export interface SearchInputProps extends InputHTMLAttributes<HTMLInputElement> {
  shortcut?: string;
  wrapperClassName?: string;
}

export function SearchInput({
  shortcut,
  wrapperClassName,
  className,
  placeholder = "Search",
  "aria-label": ariaLabel,
  ...props
}: SearchInputProps) {
  return (
    <div
      className={cn(
        "relative flex items-center bg-white border border-slate-200 rounded-lg transition-colors focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/15",
        wrapperClassName
      )}
    >
      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
      <input
        type="text"
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className={cn(
          "w-full bg-transparent pl-8 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none",
          shortcut ? "pr-14" : "",
          className
        )}
        {...props}
      />
      {shortcut && (
        <kbd className="absolute right-2.5 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded pointer-events-none select-none">
          {shortcut}
        </kbd>
      )}
    </div>
  );
}
