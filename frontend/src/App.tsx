import { useState, useEffect, useCallback } from "react";
import { Toaster } from "sonner";
import { LogOut } from "lucide-react";
import { notify } from "@/shared/lib/notify";
import { api, startAutoTokenRefresh, type UserSummary } from "@/shared/lib/api";
import {
  getBreadcrumbItems,
  parseLocation,
  syncUrl,
  validateRouteAccess,
} from "@/shared/lib/router";
import { Sidebar, type NavItemKey } from "@/shared/layout/Sidebar";
import { Breadcrumbs } from "@/shared/ui/Breadcrumbs";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { OrdersView } from "@/features/orders/OrdersView";
import { ReportsView } from "@/features/reports/ReportsView";
import { ImportsView } from "@/features/imports/ImportsView";
import { ImportDetailView } from "@/features/imports/ImportDetailView";
import { UsersView } from "@/features/users/UsersView";
import { LoginView } from "@/features/auth/LoginView";

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserSummary | null>(null);
  const initialRoute = parseLocation();
  const [currentNav, setCurrentNav] = useState<NavItemKey>(initialRoute.nav);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(
    initialRoute.jobId
  );
  const [isInitializing, setIsInitializing] = useState(true);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isSidebarHidden = isDesktop ? isDesktopCollapsed : !isMobileOpen;

  const toggleSidebar = useCallback(() => {
    if (window.innerWidth < 1024) {
      setIsMobileOpen((prev) => !prev);
    } else {
      setIsDesktopCollapsed((prev) => !prev);
    }
  }, []);

  // Global toggle sidebar listener (e.g. from breadcrumbs button or keyboard shortcut)
  useEffect(() => {
    const handleToggle = () => toggleSidebar();
    window.addEventListener("saleslens:toggle-sidebar", handleToggle);
    return () =>
      window.removeEventListener("saleslens:toggle-sidebar", handleToggle);
  }, [toggleSidebar]);

  // Keyboard shortcut: Ctrl+B or Cmd+B to toggle sidebar anywhere
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar]);

  const handleSecurityBreach = useCallback((reason: string) => {
    notify.error(reason);
    setCurrentUser(null);
    setSelectedJobId(null);
    setCurrentNav("login");
    syncUrl("login", null, true);
    api.auth.logout().catch(() => {});
  }, []);

  const handleNavigate = useCallback(
    (key: NavItemKey, jobId: string | null = null, replace = false) => {
      const check = validateRouteAccess(key, jobId, currentUser);
      if (!check.allowed) {
        handleSecurityBreach(
          check.reason || "Unauthorized route access detected."
        );
        return;
      }
      setCurrentNav(key);
      setSelectedJobId(jobId);
      syncUrl(key, jobId, replace);
    },
    [currentUser, handleSecurityBreach]
  );

  // Listen for browser Back/Forward navigation & direct URL modifications
  useEffect(() => {
    const handlePopState = () => {
      const loc = parseLocation();
      const check = validateRouteAccess(loc.nav, loc.jobId, currentUser);
      if (!check.allowed) {
        handleSecurityBreach(
          check.reason || "Unauthorized URL navigation detected."
        );
        return;
      }
      setCurrentNav(loc.nav);
      setSelectedJobId(loc.jobId);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [currentUser, handleSecurityBreach]);

  // Proactive background session auto-refresh (every 15 minutes)
  useEffect(() => {
    if (currentUser) {
      return startAutoTokenRefresh();
    }
  }, [currentUser]);

  // Listen for global custom navigation events (e.g. Breadcrumb Home button)
  useEffect(() => {
    const handleCustomNav = (e: Event) => {
      const custom = e as CustomEvent<{
        nav: NavItemKey;
        jobId?: string | null;
      }>;
      if (custom.detail?.nav) {
        handleNavigate(custom.detail.nav, custom.detail.jobId || null);
      }
    };
    window.addEventListener("saleslens:navigate", handleCustomNav);
    return () =>
      window.removeEventListener("saleslens:navigate", handleCustomNav);
  }, [handleNavigate]);

  // Check existing session on mount and preserve exact active page on refresh
  useEffect(() => {
    let isMounted = true;
    const initial = parseLocation();

    api.auth
      .getMe()
      .then((user) => {
        if (isMounted && user && user.is_active) {
          const targetNav = initial.nav === "login" ? "dashboard" : initial.nav;
          const check = validateRouteAccess(targetNav, initial.jobId, user);
          if (!check.allowed) {
            handleSecurityBreach(
              check.reason || "Unauthorized URL access attempt detected."
            );
            return;
          }
          setCurrentUser(user);
          setCurrentNav(targetNav);
          setSelectedJobId(initial.jobId);
          syncUrl(targetNav, initial.jobId, true);
        } else if (isMounted) {
          setCurrentUser(null);
          setCurrentNav("login");
          syncUrl("login", null, true);
        }
      })
      .catch(() => {
        if (isMounted) {
          setCurrentUser(null);
          setCurrentNav("login");
          syncUrl("login", null, true);
        }
      })
      .finally(() => {
        if (isMounted) setIsInitializing(false);
      });

    return () => {
      isMounted = false;
    };
  }, [handleSecurityBreach]);

  // Listen for unauthorized 401 events from any API call across the application
  useEffect(() => {
    const unsubscribe = api.auth.onUnauthorized(() => {
      setCurrentUser(null);
      setCurrentNav("login");
      setSelectedJobId(null);
      syncUrl("login", null, true);
      notify.error("Session expired or unauthorized. Please sign in.");
    });
    return unsubscribe;
  }, []);

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setSelectedJobId(null);
    setCurrentNav("login");
    syncUrl("login", null, true);
    notify.success("You have been signed out.");
  };

  const handleLoginSuccess = (user?: UserSummary) => {
    if (user && user.is_active) {
      setCurrentUser(user);
      handleNavigate("dashboard", null, true);
    } else {
      notify.error("User account is inactive or invalid.");
      setCurrentUser(null);
      setCurrentNav("login");
      syncUrl("login", null, true);
    }
  };

  if (isInitializing) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--canvas-bg)]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-[var(--primary)] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Verifying authentication...
          </p>
        </div>
      </div>
    );
  }

  // Strict Authentication Guard
  if (!currentUser || !currentUser.is_active || currentNav === "login") {
    return (
      <div className="flex h-screen w-screen overflow-hidden bg-[var(--canvas-bg)] font-sans antialiased text-[var(--text-primary)]">
        <Toaster position="top-right" richColors />
        <LoginView onLoginSuccess={handleLoginSuccess} />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--canvas-bg)] font-sans antialiased text-[var(--text-primary)]">
      {/* Toast Notification Container */}
      <Toaster position="top-right" richColors />

      {/* Left Sidebar Navigation */}
      <Sidebar
        currentKey={currentNav}
        currentUser={currentUser}
        onLogout={handleLogout}
        onSelect={(key) => {
          handleNavigate(key, null);
          setIsMobileOpen(false);
        }}
        isOpen={isMobileOpen}
        onClose={() => setIsMobileOpen(false)}
        isDesktopCollapsed={isDesktopCollapsed}
        onToggleDesktop={() => setIsDesktopCollapsed((prev) => !prev)}
      />

      {/* Main View Area with permanently fixed top toolbar */}
      <main className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        {/* Fixed Top Toolbar */}
        <header className="shrink-0 bg-white border-b border-slate-200 px-4 py-2.5 sm:px-6 sm:py-3 z-30 shadow-2xs flex items-center justify-between gap-3">
          <Breadcrumbs
            items={getBreadcrumbItems(currentNav, selectedJobId, () =>
              handleNavigate("imports", null)
            )}
            onHomeClick={() => handleNavigate("dashboard", null)}
            onToggleSidebar={toggleSidebar}
            showBrandLogo={isSidebarHidden}
          />
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out of your account"
            aria-label="Sign out"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-rose-500 active:scale-95 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </header>

        {/* Scrollable View Content beneath Fixed Top Toolbar */}
        <div className="flex-1 min-w-0 overflow-y-auto bg-[var(--canvas-bg)] flex flex-col">
          {currentNav === "dashboard" && (
            <DashboardView
              onNavigate={(view) => handleNavigate(view as NavItemKey, null)}
            />
          )}
          {currentNav === "orders" && (
            <OrdersView
              onNavigate={(view) => handleNavigate(view as NavItemKey, null)}
            />
          )}
          {currentNav === "reports" && (
            <ReportsView
              onNavigate={(view) => handleNavigate(view as NavItemKey, null)}
            />
          )}
          {currentNav === "imports" && !selectedJobId && (
            <ImportsView
              onSelectJob={(id) => handleNavigate("imports", id)}
              onNavigate={(view) => handleNavigate(view as NavItemKey, null)}
            />
          )}
          {currentNav === "imports" && selectedJobId && (
            <ImportDetailView
              jobId={selectedJobId}
              onBack={() => handleNavigate("imports", null)}
              onNavigate={(view) => handleNavigate(view as NavItemKey, null)}
            />
          )}
          {currentNav === "users" && (
            <UsersView
              currentUser={currentUser}
              onNavigate={(view) => handleNavigate(view as NavItemKey, null)}
            />
          )}
        </div>
      </main>
    </div>
  );
}
