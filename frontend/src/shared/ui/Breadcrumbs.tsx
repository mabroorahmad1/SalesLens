import { Home, ChevronRight, PanelLeft } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  onHomeClick?: () => void;
  onToggleSidebar?: () => void;
  showBrandLogo?: boolean;
}

export function Breadcrumbs({
  items,
  onHomeClick,
  onToggleSidebar,
  showBrandLogo = false,
}: BreadcrumbsProps) {
  const handleHomeClick = () => {
    if (onHomeClick) {
      onHomeClick();
    } else {
      window.dispatchEvent(
        new CustomEvent("saleslens:navigate", { detail: { nav: "dashboard" } })
      );
    }
  };

  const handleToggleSidebar = () => {
    if (onToggleSidebar) {
      onToggleSidebar();
    } else {
      window.dispatchEvent(new CustomEvent("saleslens:toggle-sidebar"));
    }
  };

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-2 sm:gap-2.5 text-xs text-slate-500 overflow-x-auto whitespace-nowrap py-0.5"
    >
      {/* Sidebar Toggle Button for all UI's */}
      <button
        type="button"
        onClick={handleToggleSidebar}
        title="Toggle sidebar (Ctrl+B)"
        aria-label="Toggle navigation menu"
        className="p-1.5 -ml-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--primary)] active:scale-95 flex items-center justify-center shrink-0"
      >
        <PanelLeft className="w-4 h-4" />
      </button>

      {/* SalesLens text with logo button shown when sidebar is hidden */}
      {showBrandLogo && (
        <>
          <div className="h-3.5 w-px bg-slate-200 shrink-0" />
          <button
            type="button"
            onClick={handleHomeClick}
            title="SalesLens Dashboard"
            className="flex items-center gap-2 px-1.5 py-1 -my-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer group focus-visible:outline-2 focus-visible:outline-[var(--primary)] shrink-0 active:scale-95"
          >
            <img
              src="/logo-mark.png"
              alt="SalesLens logo"
              className="w-5 h-5 object-contain group-hover:scale-105 transition-transform shrink-0"
            />
            <span className="font-bold text-xs tracking-tight text-slate-900 font-heading group-hover:text-[var(--primary)] transition-colors">
              SalesLens
            </span>
          </button>
        </>
      )}

      <div className="h-3.5 w-px bg-slate-200 shrink-0" />

      {/* Clickable Home button jumps to Dashboard */}
      <button
        type="button"
        onClick={handleHomeClick}
        title="Go to Dashboard"
        className="p-1 rounded-md text-slate-400 hover:text-[var(--primary)] hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--primary)] active:scale-95 flex items-center justify-center shrink-0"
      >
        <Home className="w-3.5 h-3.5" />
      </button>

      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        return (
          <div key={item.label} className="flex items-center gap-1.5 shrink-0">
            <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
            {isLast ? (
              <span className="font-semibold text-slate-900 text-xs truncate max-w-[150px] sm:max-w-none">
                {item.label}
              </span>
            ) : item.onClick ? (
              <button
                type="button"
                onClick={item.onClick}
                className="hover:text-slate-900 transition-colors cursor-pointer text-xs truncate max-w-[120px] sm:max-w-none"
              >
                {item.label}
              </button>
            ) : (
              <span className="text-xs text-slate-500 truncate max-w-[120px] sm:max-w-none">
                {item.label}
              </span>
            )}
          </div>
        );
      })}
    </nav>
  );
}
