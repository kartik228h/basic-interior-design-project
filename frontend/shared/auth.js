/**
 * Decora shared authentication & API helper.
 * Relies on backend-verified sessions (HttpOnly cookie + Bearer token fallback for Live Server).
 * Never trusts client-side role values for authorization; always verifies with /api/auth/me.
 */
const API_BASE = (window.location.port === "5000")
    ? ""
    : "http://localhost:5000";

const TOKEN_KEY = "decora_auth_token";

export function getApiBase() {
    return API_BASE;
}

export function getStoredToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
}

export function setStoredToken(token) {
    if (token) {
        localStorage.setItem(TOKEN_KEY, token);
    } else {
        localStorage.removeItem(TOKEN_KEY);
    }
}

export async function apiFetch(path, options = {}) {
    const token = getStoredToken();
    const headers = new Headers(options.headers || {});
    if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
        credentials: "include"
    });

    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && data?.code === "SESSION_EXPIRED") {
        setStoredToken("");
    }
    return { response, data };
}

export function resolveAssetUrl(url) {
    if (!url) return "";
    if (/^https?:\/\//i.test(url) || url.startsWith("data:") || url.startsWith("blob:")) {
        return url;
    }
    if (url.startsWith("/uploads/")) {
        return `${API_BASE}${url}`;
    }
    return url;
}

export function resolveFrontendRoute(routePath) {
    if (window.location.port === "5000") {
        return routePath;
    }
    // Map absolute /pages/... or /login/... routes relative to /frontend/
    const idx = window.location.pathname.indexOf("/frontend/");
    if (idx >= 0) {
        const prefix = window.location.pathname.slice(0, idx + "/frontend".length);
        return `${prefix}${routePath}`;
    }
    return routePath;
}

export async function requireDashboardSession(expectedRole) {
    const { response, data } = await apiFetch("/api/auth/me");
    if (!response.ok || !data.success || !data.user) {
        setStoredToken("");
        const loginUrl = resolveFrontendRoute("/login/login.html");
        window.location.replace(`${loginUrl}${data?.code === "SESSION_EXPIRED" ? "?expired=1" : "?auth=required"}`);
        return null;
    }

    const user = data.user;
    if (expectedRole && user.role !== expectedRole) {
        window.location.replace(resolveFrontendRoute(data.redirectTo || "/login/login.html"));
        return null;
    }
    if (user.role !== "customer" && (user.approval_status !== "approved" || user.account_status === "suspended")) {
        window.location.replace(resolveFrontendRoute("/pages/status/index.html"));
        return null;
    }
    return user;
}

export async function logoutUser() {
    try {
        await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
        // Ignore network errors on logout
    }
    setStoredToken("");
    window.location.replace(resolveFrontendRoute("/login/login.html"));
}
