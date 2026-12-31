/**
 * SalesLens API Client
 * Connects frontend features to the FastAPI backend with session cookie management.
 */

const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, "")}/api/v1`
  : "/api/v1";

export interface UserSummary {
  id: string;
  email: string;
  display_name: string;
  role: "owner" | "admin" | "analyst";
  is_active: boolean;
  org_id?: string;
  is_owner?: boolean;
  org_name?: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug?: string;
  owner_user_id?: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: UserSummary;
  organization?: OrganizationSummary;
}

export interface OrderLine {
  id: string;
  natural_key: string;
  order_id: string;
  line_number: number;
  ordered_at: string;
  customer_id: string;
  customer_name: string;
  product_sku: string;
  product_name: string;
  category: string;
  quantity: number;
  unit_price: number;
  discount: number;
  line_total: number;
  region: string;
  channel: string;
  status: string;
}

export interface CursorPage<T> {
  items: T[];
  next_cursor?: string | null;
  has_more: boolean;
  total_count?: number | null;
}

export interface ImportJob {
  id: string;
  original_filename: string;
  status: "queued" | "pending" | "running" | "completed" | "completed_with_errors" | "failed";
  phase: "queued" | "scanning" | "importing" | "done" | "failed";
  total_rows: number;
  rows_read: number;
  rows_imported: number;
  rows_duplicate: number;
  rows_failed: number;
  percentage: number;
  duration_seconds?: number | null;
  rows_per_second?: number | null;
  failure_code?: string | null;
  failure_message?: string | null;
  warnings?: string[];
  created_at: string;
  finished_at?: string | null;
}

export interface ImportErrorItem {
  id?: string;
  import_job_id?: string;
  row_number: number;
  column: string;
  code: string;
  message: string;
  column_name?: string | null;
  error_code?: string;
  error_message?: string;
  raw_row?: string | null;
  created_at?: string;
}

export interface UserItem {
  id: string;
  email: string;
  display_name: string;
  role: "owner" | "admin" | "analyst";
  is_active: boolean;
  org_id?: string;
  is_owner: boolean;
  created_at?: string;
}

export interface DashboardKpis {
  revenue: number;
  distinct_orders: number;
  total_units: number;
  average_order_value: number;
  refunds: number;
  cancelled_lines: number;
}

export interface SalesTrendPoint {
  period: string;
  revenue: number;
  units: number;
  distinct_orders: number;
}

export interface TopProduct {
  product_sku: string;
  product_name: string;
  category: string;
  units: number;
  revenue: number;
}

export interface RegionBreakdown {
  region: string;
  revenue: number;
  distinct_orders: number;
}

export interface ChannelBreakdown {
  channel: string;
  revenue: number;
  distinct_orders: number;
}

type UnauthorizedCallback = () => void;
const unauthorizedListeners: Set<UnauthorizedCallback> = new Set();

const TOKEN_STORAGE_KEY = "saleslens_session_token";

let activeAccessToken: string | null = null;
try {
  activeAccessToken = localStorage.getItem(TOKEN_STORAGE_KEY);
} catch {
  // localStorage might be unavailable or restricted in some sandbox modes
}

export function setAccessToken(token: string | null) {
  activeAccessToken = token;
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getAccessToken(): string | null {
  if (!activeAccessToken) {
    try {
      activeAccessToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return activeAccessToken;
}

export function onUnauthorized(callback: UnauthorizedCallback): () => void {
  unauthorizedListeners.add(callback);
  return () => {
    unauthorizedListeners.delete(callback);
  };
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  // Attach stored JWT session token if available
  const token = getAccessToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
    credentials: "include", // send/receive session cookie
  });

  // Capture sliding auto-refreshed session token from server response headers and persist
  const refreshedToken = response.headers.get("x-session-token");
  if (refreshedToken) {
    setAccessToken(refreshedToken);
  }

  if (!response.ok) {
    // If 401 Unauthorized or 403 Forbidden (tampered/unauthorized role data), immediately terminate session
    // Exclude /auth/login and /auth/me on initial check so we don't treat pre-auth checks as a breach
    if (
      (response.status === 401 || response.status === 403) &&
      endpoint !== "/auth/login" &&
      endpoint !== "/auth/me"
    ) {
      setAccessToken(null);
      unauthorizedListeners.forEach((cb) => {
        try {
          cb();
        } catch {
          // ignore
        }
      });
    }

    let errorDetail = "An unexpected error occurred. Please try again.";
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) {
        errorDetail = errJson.error.message;
      } else if (typeof errJson?.detail === "string") {
        errorDetail = errJson.detail;
      } else if (errJson?.message) {
        errorDetail = errJson.message;
      } else if (Array.isArray(errJson?.detail) && errJson.detail[0]?.msg) {
        errorDetail = errJson.detail[0].msg;
      }
    } catch {
      if (response.status === 404) {
        errorDetail = "The requested resource was not found.";
      } else if (response.status === 403) {
        errorDetail = "You do not have permission to perform this action.";
      } else if (response.status === 401) {
        errorDetail = "Your session has expired. Please sign in again.";
      } else if (response.status === 429) {
        errorDetail = "Too many requests. Please wait a moment and try again.";
      } else if (response.status >= 500) {
        errorDetail = "Service is temporarily unavailable. Please try again shortly.";
      }
    }
    throw new Error(errorDetail);
  }

  // Check if content-type is json
  const contentType = response.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    return response.json();
  }
  return null as T;
}

export const api = {
  auth: {
    login: async (credentials: { email: string; password: string }) => {
      const res = await request<LoginResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify(credentials),
      });
      if (res?.access_token) {
        setAccessToken(res.access_token);
      }
      return res;
    },

    registerOrg: async (data: {
      org_name: string;
      display_name: string;
      email: string;
      password: string;
      confirm_password: string;
    }) => {
      const res = await request<LoginResponse>("/auth/register-organization", {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (res?.access_token) {
        setAccessToken(res.access_token);
      }
      return res;
    },

    logout: async () => {
      setAccessToken(null);
      return request<{ message: string }>("/auth/logout", {
        method: "POST",
      });
    },

    refresh: async () => {
      const res = await request<{ access_token: string; token_type: string; expires_in: number }>("/auth/refresh", {
        method: "POST",
      });
      if (res?.access_token) {
        setAccessToken(res.access_token);
      }
      return res;
    },

    getMe: () => request<UserSummary>("/auth/me"),
    onUnauthorized,
  },

  orders: {
    list: (params: {
      cursor?: string | null;
      limit?: number;
      order_id?: string;
      customer_id?: string;
      product_sku?: string;
      region?: string;
      channel?: string;
      status?: string;
      search?: string;
    } = {}) => {
      const sp = new URLSearchParams();
      if (params.cursor) sp.set("cursor", params.cursor);
      if (params.limit) sp.set("limit", params.limit.toString());
      if (params.order_id) sp.set("order_id", params.order_id);
      if (params.customer_id) sp.set("customer_id", params.customer_id);
      if (params.product_sku) sp.set("product_sku", params.product_sku);
      if (params.region && params.region !== "all") sp.set("region", params.region);
      if (params.channel && params.channel !== "all") sp.set("channel", params.channel);
      if (params.status && params.status !== "all") sp.set("status", params.status);
      if (params.search && params.search.trim()) sp.set("search", params.search.trim());

      const qs = sp.toString();
      return request<CursorPage<OrderLine>>(`/orders${qs ? `?${qs}` : ""}`);
    },

    getDetail: (orderId: string) => request<OrderLine>(`/orders/${orderId}`),
  },

  reports: {
    getKpis: (params: {
      date_from?: string;
      date_to?: string;
      region?: string;
      channel?: string;
      category?: string;
    } = {}) => {
      const sp = new URLSearchParams();
      if (params.date_from) sp.set("date_from", params.date_from);
      if (params.date_to) sp.set("date_to", params.date_to);
      if (params.region && params.region !== "all") sp.set("region", params.region);
      if (params.channel && params.channel !== "all") sp.set("channel", params.channel);
      if (params.category && params.category !== "all") sp.set("category", params.category);

      const qs = sp.toString();
      return request<DashboardKpis>(`/reports/kpis${qs ? `?${qs}` : ""}`);
    },

    getTrend: (params: {
      date_from?: string;
      date_to?: string;
      granularity?: string;
      region?: string;
      channel?: string;
    } = {}) => {
      const sp = new URLSearchParams();
      if (params.date_from) sp.set("date_from", params.date_from);
      if (params.date_to) sp.set("date_to", params.date_to);
      if (params.granularity) sp.set("granularity", params.granularity);
      if (params.region && params.region !== "all") sp.set("region", params.region);
      if (params.channel && params.channel !== "all") sp.set("channel", params.channel);

      const qs = sp.toString();
      return request<SalesTrendPoint[]>(`/reports/trend${qs ? `?${qs}` : ""}`);
    },

    getProducts: (params: {
      date_from?: string;
      date_to?: string;
      limit?: number;
    } = {}) => {
      const sp = new URLSearchParams();
      if (params.date_from) sp.set("date_from", params.date_from);
      if (params.date_to) sp.set("date_to", params.date_to);
      if (params.limit) sp.set("limit", params.limit.toString());

      const qs = sp.toString();
      return request<TopProduct[]>(`/reports/products${qs ? `?${qs}` : ""}`);
    },

    getRegions: (params: { date_from?: string; date_to?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.date_from) sp.set("date_from", params.date_from);
      if (params.date_to) sp.set("date_to", params.date_to);

      const qs = sp.toString();
      return request<RegionBreakdown[]>(`/reports/regions${qs ? `?${qs}` : ""}`);
    },

    getChannels: (params: { date_from?: string; date_to?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.date_from) sp.set("date_from", params.date_from);
      if (params.date_to) sp.set("date_to", params.date_to);

      const qs = sp.toString();
      return request<ChannelBreakdown[]>(`/reports/channels${qs ? `?${qs}` : ""}`);
    },

    getStatus: (params: { date_from?: string; date_to?: string } = {}) => {
      const sp = new URLSearchParams();
      if (params.date_from) sp.set("date_from", params.date_from);
      if (params.date_to) sp.set("date_to", params.date_to);

      const qs = sp.toString();
      return request<{ status: string; count: number; revenue: number; amount?: number }[]>(
        `/reports/status${qs ? `?${qs}` : ""}`
      );
    },
  },

  imports: {
    list: (limit: number = 50) => request<ImportJob[]>(`/imports?limit=${limit}`),

    getDetail: (jobId: string) => request<ImportJob>(`/imports/${jobId}`),

    getErrors: async (
      jobId: string,
      params: { code?: string; column?: string; skip?: number; limit?: number } = {}
    ): Promise<ImportErrorItem[]> => {
      const sp = new URLSearchParams();
      if (params.code && params.code !== "all") sp.set("code", params.code);
      if (params.column) sp.set("column", params.column);
      if (params.skip) sp.set("skip", params.skip.toString());
      if (params.limit) sp.set("limit", params.limit.toString());

      const qs = sp.toString();
      const raw = await request<ImportErrorItem[]>(`/imports/${jobId}/errors${qs ? `?${qs}` : ""}`);
      return (raw || []).map((item, idx) => {
        const column = item.column || item.column_name || "row";
        const code = item.code || item.error_code || "VALIDATION_ERROR";
        const message = item.message || item.error_message || "";
        return {
          ...item,
          id: item.id || `${jobId}-${item.row_number}-${column}-${idx}`,
          import_job_id: item.import_job_id || jobId,
          column,
          code,
          message,
          column_name: column,
          error_code: code,
          error_message: message,
        };
      });
    },

    upload: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      return request<{ job_id: string; message: string; filename: string }>("/imports/upload", {
        method: "POST",
        body: formData,
      });
    },

    retry: (jobId: string) =>
      request<ImportJob>(`/imports/${jobId}/retry`, {
        method: "POST",
      }),
  },

  users: {
    list: () => request<UserItem[]>("/users"),

    create: (data: {
      email: string;
      display_name: string;
      role: string;
      password: string;
      confirm_password?: string;
      overwrite_if_exists?: boolean;
    }) =>
      request<UserItem>("/users", {
        method: "POST",
        body: JSON.stringify(data),
      }),

    update: (userId: string, data: { display_name?: string; role?: string; is_active?: boolean }) =>
      request<UserItem>(`/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    delete: (userId: string) =>
      request<void>(`/users/${userId}`, {
        method: "DELETE",
      }),
  },
};

export function startAutoTokenRefresh(): () => void {
  // Automatically refresh session token every 15 minutes while user is active
  const interval = setInterval(async () => {
    try {
      const res = await api.auth.refresh();
      if (res?.access_token) {
        setAccessToken(res.access_token);
      }
    } catch {
      // If refresh fails due to 401/403, onUnauthorized already handles redirection
    }
  }, 15 * 60 * 1000);

  return () => clearInterval(interval);
}
