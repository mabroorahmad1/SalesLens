import type { UserSummary } from "@/shared/lib/api";
import type { NavItemKey } from "@/shared/layout/Sidebar";
import type { BreadcrumbItem } from "@/shared/ui/Breadcrumbs";

export const VALID_NAV_KEYS: NavItemKey[] = [
  "dashboard",
  "orders",
  "reports",
  "imports",
  "users",
  "login",
];

export const ROLE_PERMISSIONS: Record<
  NavItemKey,
  ("owner" | "admin" | "analyst")[]
> = {
  dashboard: ["owner", "admin", "analyst"],
  orders: ["owner", "admin", "analyst"],
  reports: ["owner", "admin", "analyst"],
  imports: ["owner", "admin", "analyst"],
  users: ["owner", "admin"],
  login: ["owner", "admin", "analyst"],
};

export function isSuspiciousUrl(path: string, search: string): boolean {
  try {
    const combined = decodeURIComponent(`${path}?${search}`).toLowerCase();
    const patterns = [
      "<script",
      "javascript:",
      "onerror=",
      "onload=",
      "$where",
      "$gt",
      "$ne",
      "union select",
      "drop table",
      "document.cookie",
    ];
    return patterns.some((p) => combined.includes(p));
  } catch {
    return true; // malformed URI encoding is treated as suspicious
  }
}

export function validateRouteAccess(
  nav: NavItemKey,
  jobId: string | null,
  user: UserSummary | null
): { allowed: boolean; reason?: string } {
  const rawPath = window.location.pathname;
  const rawSearch = window.location.search;

  // 1. Check for URL script injection / XSS payload
  if (isSuspiciousUrl(rawPath, rawSearch)) {
    return {
      allowed: false,
      reason:
        "Security Alert: Script injection or malicious payload detected in URL. Access blocked.",
    };
  }

  // 2. Strict path validation: reject unknown or tampered routes
  const cleanPath = rawPath.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (
    cleanPath &&
    cleanPath !== "login" &&
    !VALID_NAV_KEYS.includes(cleanPath as NavItemKey)
  ) {
    return {
      allowed: false,
      reason: `Security Alert: Unknown or tampered route '/${cleanPath}'. Access rejected.`,
    };
  }

  // 3. ID Parameter Tampering: jobs must match valid 24-character hexadecimal BSON ObjectId
  if (jobId && !/^[0-9a-fA-F]{24}$/.test(jobId)) {
    return {
      allowed: false,
      reason: "Security Alert: Malformed resource identifier in URL.",
    };
  }

  // 4. Role-based Route Protection
  if (user) {
    const allowedRoles = ROLE_PERMISSIONS[nav];
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      return {
        allowed: false,
        reason: `Access Denied: Your role ('${user.role}') is not authorized to access '${nav}'. Session terminated.`,
      };
    }
  }

  return { allowed: true };
}

export function parseLocation(): { nav: NavItemKey; jobId: string | null } {
  let path = window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  let jobId = searchParams.get("job");

  // Fallback support for hash routing
  if (!path && window.location.hash) {
    const rawHash = window.location.hash.replace(/^#\/?/, "");
    const [hPath, hQuery] = rawHash.split("?");
    path = (hPath || "").toLowerCase();
    if (hQuery) {
      const hParams = new URLSearchParams(hQuery);
      if (hParams.get("job")) jobId = hParams.get("job");
    }
  }

  const matched = VALID_NAV_KEYS.find((k) => k === path);
  if (matched && matched !== "login") {
    return { nav: matched, jobId: matched === "imports" ? jobId : null };
  }
  if (path === "login") {
    return { nav: "login", jobId: null };
  }
  return { nav: "dashboard", jobId: null };
}

export function syncUrl(
  nav: NavItemKey,
  jobId: string | null = null,
  replace = false
) {
  let targetPath = nav === "dashboard" ? "/" : `/${nav}`;
  if (nav === "imports" && jobId) {
    targetPath = `/imports?job=${encodeURIComponent(jobId)}`;
  }
  const current = window.location.pathname + window.location.search;
  if (current !== targetPath) {
    if (replace) {
      window.history.replaceState({ nav, jobId }, "", targetPath);
    } else {
      window.history.pushState({ nav, jobId }, "", targetPath);
    }
  }
}

export function getBreadcrumbItems(
  nav: NavItemKey,
  jobId: string | null,
  onNavigateImports?: () => void
): BreadcrumbItem[] {
  switch (nav) {
    case "dashboard":
      return [{ label: "Analytics" }, { label: "Sales Dashboard" }];
    case "orders":
      return [{ label: "Data" }, { label: "Orders Explorer" }];
    case "reports":
      return [{ label: "Analytics" }, { label: "Reports Studio" }];
    case "imports":
      if (jobId) {
        return [
          { label: "Data Ingestion", onClick: onNavigateImports },
          { label: "CSV Ingestion", onClick: onNavigateImports },
          { label: `Job #${jobId.slice(-6)}` },
        ];
      }
      return [{ label: "Data Ingestion" }, { label: "CSV Ingestion" }];
    case "users":
      return [{ label: "Administration" }, { label: "Users & Roles" }];
    default:
      return [{ label: "Analytics" }, { label: "Sales Dashboard" }];
  }
}

