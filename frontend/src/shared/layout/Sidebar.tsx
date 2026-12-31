import { useEffect } from "react";
import {
  LayoutDashboard,
  ShoppingCart,
  FileSpreadsheet,
  Users2,
  FileCheck,
  LogOut,
  X,
  PanelLeftClose,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/lib/cn";
import type { UserSummary } from "@/shared/lib/api";

export type NavItemKey =
  | "dashboard"
  | "orders"
  | "reports"
  | "imports"
  | "users"
  | "login";

export interface SidebarProps {
  currentKey: NavItemKey;
  onSelect: (key: NavItemKey) => void;
  currentUser?: UserSummary | null;
  onLogout?: () => void;
  isOpen?: boolean;
  onClose?: () => void;
  isDesktopCollapsed?: boolean;
  onToggleDesktop?: () => void;
}

interface NavSection {
  group: string;
  items: {
    key: NavItemKey;
    label: string;
    icon: LucideIcon;
  }[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    group: "Analytics & Overview",
    items: [
      { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
      { key: "orders", label: "Orders Explorer", icon: ShoppingCart },
      { key: "reports", label: "Reports Studio", icon: FileCheck },
    ],
  },
  {
    group: "Data Ingestion",
    items: [
      { key: "imports", label: "CSV Ingestion", icon: FileSpreadsheet },
    ],
  },
  {
    group: "Administration",
    items: [
      { key: "users", label: "Users & Roles", icon: Users2 },
    ],
  },
];

function getInitials(name?: string, email?: string): string {
  if (name && name.trim()) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return "US";
}

export function Sidebar({
  currentKey,
  onSelect,
  currentUser,
  onLogout,
  isOpen = false,
  onClose,
  isDesktopCollapsed = false,
  onToggleDesktop,
}: SidebarProps) {
  // Mobile drawer escape listener & body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs lg:hidden animate-in fade-in duration-150"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Main Sidebar (Drawer on mobile, collapsible pane on desktop) */}
      <aside
        className={cn(
          "bg-white flex flex-col select-none z-50 transition-all duration-200 ease-out",
          // Mobile Drawer styling
          "fixed inset-y-0 left-0 w-72 max-w-[85vw] h-full shadow-2xl overflow-y-auto",
          isOpen ? "translate-x-0" : "-translate-x-full",
          // Desktop Collapsible styling
          "lg:static lg:h-screen lg:shadow-none lg:translate-x-0",
          isDesktopCollapsed
            ? "lg:w-0 lg:overflow-hidden lg:border-none lg:opacity-0"
            : "lg:w-60 lg:border-r lg:border-slate-200 lg:opacity-100 lg:shrink-0"
        )}
      >
        {/* Workspace Profile Header with Close & Collapse Controls */}
        <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelect("dashboard");
              onClose?.();
            }}
            title="Go to Dashboard"
            className="flex items-center gap-2.5 min-w-0 flex-1 hover:opacity-85 transition-opacity cursor-pointer text-left group focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
          >
            <img
              src="/logo-mark.png"
              alt="SalesLens"
              className="h-8 w-8 object-contain shrink-0 group-hover:scale-105 transition-transform"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900 truncate leading-tight font-heading group-hover:text-[var(--primary)] transition-colors">
                SalesLens
              </p>
              <p className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
                {currentUser?.org_name || "Workspace"}
              </p>
            </div>
          </button>

          {/* Close Button on Mobile Screen */}
          <button
            type="button"
            onClick={onClose}
            title="Close sidebar menu"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer lg:hidden shrink-0"
            aria-label="Close sidebar menu"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Collapse Button on Desktop */}
          {onToggleDesktop && (
            <button
              type="button"
              onClick={onToggleDesktop}
              title="Collapse sidebar (Ctrl+B)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer hidden lg:flex shrink-0"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Nav List */}
        <div className="flex-1 px-3 space-y-4 pt-3 pb-4 overflow-y-auto">
          {NAV_SECTIONS.map((section) => ({
            ...section,
            items: section.items.filter((item) => {
              if (item.key === "users") {
                return currentUser?.role === "owner" || currentUser?.role === "admin";
              }
              return true;
            }),
          }))
            .filter((section) => section.items.length > 0)
            .map((section) => (
            <div key={section.group}>
              <p className="px-2.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 font-heading">
                {section.group}
              </p>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const isActive = currentKey === item.key;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        onSelect(item.key);
                        onClose?.();
                      }}
                      className={cn(
                        "w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer text-left",
                        isActive
                          ? "bg-emerald-50 text-[var(--primary)] font-semibold border border-emerald-200/80 shadow-2xs"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                    >
                      <Icon
                        className={cn(
                          "w-4 h-4 transition-colors shrink-0",
                          isActive ? "text-[var(--primary)]" : "text-slate-400"
                        )}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* User Footer with Dynamic Real User Profile & Logout */}
        <div className="p-3 border-t border-slate-200 space-y-1 shrink-0">
          <div className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-slate-50 transition-colors">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-7 w-7 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[10px] font-bold text-[var(--primary)] shrink-0 font-heading">
                {getInitials(currentUser?.display_name, currentUser?.email)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-900 text-xs leading-tight">
                  {currentUser?.display_name || "User"}
                </p>
                <p className="truncate text-[10px] text-slate-500 capitalize leading-tight mt-0.5">
                  {currentUser?.role || "Member"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="p-1.5 rounded-md hover:bg-slate-100 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer shrink-0"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
