import db, { ROLE_DESTINATIONS, STATUS_PAGE, getDestinationForUser } from "../db/database.js";

export const SESSION_COOKIE_NAME = "decora_session";
export const VALID_ROLES = new Set(["customer", "interior_designer", "furniture_owner"]);

export function parseCookies(cookieHeader) {
    const cookies = {};
    if (!cookieHeader || typeof cookieHeader !== "string") return cookies;
    for (const part of cookieHeader.split(";")) {
        const idx = part.indexOf("=");
        if (idx === -1) continue;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (key) {
            try {
                cookies[key] = decodeURIComponent(val);
            } catch {
                cookies[key] = val;
            }
        }
    }
    return cookies;
}

export function extractSessionToken(req) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
        const bearer = authHeader.slice(7).trim();
        if (bearer) return bearer;
    }
    const cookies = parseCookies(req.headers.cookie);
    return cookies[SESSION_COOKIE_NAME] || null;
}

export function lookupSessionUser(token) {
    if (!token || typeof token !== "string") return { user: null, reason: "missing" };

    const row = db.prepare(`
        SELECT
            s.id AS session_id,
            s.expires_at,
            s.revoked,
            u.id,
            u.name,
            u.email,
            u.phone,
            u.role,
            u.account_status,
            u.approval_status,
            u.rejection_reason,
            u.created_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.id = ?
    `).get(token);

    if (!row) return { user: null, reason: "invalid" };
    if (row.revoked) return { user: null, reason: "revoked" };

    const expiresMs = Date.parse(row.expires_at);
    if (Number.isNaN(expiresMs) || expiresMs <= Date.now()) {
        return { user: null, reason: "expired" };
    }

    if (!VALID_ROLES.has(row.role)) {
        return { user: null, reason: "invalid_role" };
    }

    return {
        user: {
            id: row.id,
            name: row.name,
            email: row.email,
            phone: row.phone,
            role: row.role,
            account_status: row.account_status,
            approval_status: row.approval_status,
            rejection_reason: row.rejection_reason,
            created_at: row.created_at,
            sessionId: row.session_id
        },
        reason: null
    };
}

export function attachOptionalUser(req, _res, next) {
    const token = extractSessionToken(req);
    if (token) {
        const { user, reason } = lookupSessionUser(token);
        req.user = user;
        req.authErrorReason = reason;
    } else {
        req.user = null;
        req.authErrorReason = "missing";
    }
    next();
}

export function requireAuth(req, res, next) {
    const token = extractSessionToken(req);
    const { user, reason } = lookupSessionUser(token);

    if (!user) {
        const message = reason === "expired"
            ? "Your session has expired. Please login again."
            : "Authentication required. Please login.";
        return res.status(401).json({
            success: false,
            code: reason === "expired" ? "SESSION_EXPIRED" : "UNAUTHORIZED",
            message
        });
    }

    if (user.account_status === "suspended") {
        return res.status(403).json({
            success: false,
            code: "ACCOUNT_SUSPENDED",
            message: "Your account has been suspended."
        });
    }

    req.user = user;
    next();
}

export function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                code: "UNAUTHORIZED",
                message: "Authentication required."
            });
        }
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                code: "FORBIDDEN_ROLE",
                message: "You do not have permission to access this resource."
            });
        }
        next();
    };
}

export function requireApprovedProfessional(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ success: false, code: "UNAUTHORIZED", message: "Authentication required." });
    }
    if (req.user.role === "customer") {
        return next();
    }
    if (req.user.account_status === "suspended" || req.user.approval_status === "suspended") {
        return res.status(403).json({
            success: false,
            code: "ACCOUNT_SUSPENDED",
            message: "Your professional account is suspended."
        });
    }
    if (req.user.approval_status !== "approved") {
        return res.status(403).json({
            success: false,
            code: "APPROVAL_REQUIRED",
            approval_status: req.user.approval_status,
            message: `Your account status is '${req.user.approval_status}'. Approved status is required for dashboard access.`
        });
    }
    next();
}

/**
 * Server-side HTML route protection for direct URL access when served by Express.
 */
export function protectFrontendPages(req, res, next) {
    const reqPath = req.path;

    const isDesignerPage = reqPath.startsWith("/pages/interior_designer/");
    const isSellerPage = reqPath.startsWith("/pages/furniture_owner/");
    const isStatusPage = reqPath.startsWith("/pages/status/");

    if (!isDesignerPage && !isSellerPage && !isStatusPage) {
        return next();
    }

    const token = extractSessionToken(req);
    const { user, reason } = lookupSessionUser(token);

    if (!user) {
        const query = reason === "expired" ? "?expired=1" : "?auth=required";
        return res.redirect(`/login/login.html${query}`);
    }

    if (isStatusPage) {
        if (user.role === "customer" || (user.approval_status === "approved" && user.account_status !== "suspended")) {
            return res.redirect(getDestinationForUser(user) || "/login/login.html");
        }
        return next();
    }

    if (isDesignerPage) {
        if (user.role !== "interior_designer") {
            return res.redirect(getDestinationForUser(user) || "/login/login.html");
        }
        if (user.approval_status !== "approved" || user.account_status === "suspended") {
            return res.redirect(STATUS_PAGE);
        }
        return next();
    }

    if (isSellerPage) {
        if (user.role !== "furniture_owner") {
            return res.redirect(getDestinationForUser(user) || "/login/login.html");
        }
        if (user.approval_status !== "approved" || user.account_status === "suspended") {
            return res.redirect(STATUS_PAGE);
        }
        return next();
    }

    next();
}
