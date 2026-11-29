import express from "express";
import crypto from "node:crypto";
import db, {
    hashPassword,
    verifyPassword,
    getDestinationForUser,
    ROLE_DESTINATIONS,
    STATUS_PAGE
} from "../db/database.js";
import {
    SESSION_COOKIE_NAME,
    VALID_ROLES,
    extractSessionToken,
    requireAuth
} from "../middleware/authMiddleware.js";

const router = express.Router();
const SESSION_TTL_HOURS = 24 * 7; // 7 days

function createSession(userId) {
    const sessionId = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000).toISOString();
    db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").run(
        sessionId,
        userId,
        expiresAt
    );
    return { sessionId, expiresAt };
}

function setSessionCookie(res, sessionId) {
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: SESSION_TTL_HOURS * 60 * 60 * 1000,
        path: "/"
    });
}

function sanitizeUser(user) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || "",
        role: user.role,
        account_status: user.account_status,
        approval_status: user.approval_status,
        rejection_reason: user.rejection_reason || "",
        created_at: user.created_at
    };
}

router.post("/register", (req, res) => {
    try {
        const body = req.body || {};
        const name = String(body.name || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const phone = String(body.phone || "").trim();
        const role = String(body.role || "customer").trim();

        if (!name || name.length < 2) {
            return res.status(400).json({ success: false, message: "Full name is required (at least 2 characters)." });
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ success: false, message: "Please enter a valid email address." });
        }
        if (!password || password.length < 6) {
            return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
        }
        if (!VALID_ROLES.has(role)) {
            return res.status(400).json({ success: false, message: "Invalid account role selected." });
        }

        const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
        if (existing) {
            return res.status(409).json({ success: false, message: "An account with this email already exists." });
        }

        // Validate role-specific required fields
        if (role === "interior_designer") {
            if (!phone) {
                return res.status(400).json({ success: false, message: "Contact number is required for interior designers." });
            }
            if (!String(body.professional_title || "").trim() || !String(body.city || "").trim()) {
                return res.status(400).json({ success: false, message: "Professional title and city are required for interior designers." });
            }
        } else if (role === "furniture_owner") {
            if (!phone) {
                return res.status(400).json({ success: false, message: "Contact number is required for furniture owners." });
            }
            if (!String(body.store_name || "").trim() || !String(body.city || "").trim()) {
                return res.status(400).json({ success: false, message: "Store name and city are required for furniture owners." });
            }
        }

        const passwordHash = hashPassword(password);
        const isCustomer = role === "customer";
        const accountStatus = isCustomer ? "active" : "pending";
        const approvalStatus = isCustomer ? "approved" : "pending";

        const insertUser = db.prepare(`
            INSERT INTO users (name, email, password_hash, phone, role, account_status, approval_status)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        const result = insertUser.run(name, email, passwordHash, phone, role, accountStatus, approvalStatus);
        const userId = Number(result.lastInsertRowid);

        if (role === "interior_designer") {
            const specializations = Array.isArray(body.specializations)
                ? body.specializations
                : String(body.specializations || "").split(",").map((s) => s.trim()).filter(Boolean);
            db.prepare(`
                INSERT INTO designer_profiles (
                    user_id, professional_title, short_intro, city, location,
                    years_experience, qualifications, specializations, verification_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
            `).run(
                userId,
                String(body.professional_title || "").trim(),
                String(body.short_intro || "").trim(),
                String(body.city || "").trim(),
                String(body.location || body.city || "").trim(),
                Math.max(0, Number(body.years_experience) || 0),
                String(body.qualifications || "").trim(),
                JSON.stringify(specializations)
            );
        } else if (role === "furniture_owner") {
            db.prepare(`
                INSERT INTO furniture_stores (
                    owner_user_id, store_name, owner_name, description, email, phone,
                    address, city, business_type, approval_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
            `).run(
                userId,
                String(body.store_name || "").trim(),
                name,
                String(body.business_description || "").trim(),
                email,
                phone,
                String(body.business_address || "").trim(),
                String(body.city || "").trim(),
                String(body.business_type || "Retail").trim()
            );
        }

        const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
        const { sessionId, expiresAt } = createSession(userId);
        setSessionCookie(res, sessionId);

        return res.status(201).json({
            success: true,
            message: isCustomer
                ? "Account created successfully."
                : "Application submitted! Your professional account is pending verification.",
            token: sessionId,
            expiresAt,
            user: sanitizeUser(user),
            redirectTo: getDestinationForUser(user)
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message || "Registration failed." });
    }
});

router.post("/login", (req, res) => {
    try {
        const { email, password } = req.body || {};
        const cleanEmail = String(email || "").trim().toLowerCase();
        const cleanPassword = String(password || "");

        if (!cleanEmail || !cleanPassword) {
            return res.status(400).json({ success: false, message: "Email and password are required." });
        }

        const user = db.prepare("SELECT * FROM users WHERE email = ?").get(cleanEmail);
        if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
            return res.status(401).json({ success: false, message: "Invalid email or password." });
        }

        if (!VALID_ROLES.has(user.role)) {
            return res.status(403).json({
                success: false,
                message: "Your account has an unrecognized role. Access denied."
            });
        }

        if (user.account_status === "suspended" || user.approval_status === "suspended") {
            const { sessionId, expiresAt } = createSession(user.id);
            setSessionCookie(res, sessionId);
            return res.status(200).json({
                success: true,
                token: sessionId,
                expiresAt,
                user: sanitizeUser(user),
                redirectTo: STATUS_PAGE
            });
        }

        const destination = getDestinationForUser(user);
        if (!destination) {
            return res.status(403).json({ success: false, message: "Unable to determine authorized dashboard." });
        }

        const { sessionId, expiresAt } = createSession(user.id);
        setSessionCookie(res, sessionId);

        return res.json({
            success: true,
            token: sessionId,
            expiresAt,
            user: sanitizeUser(user),
            redirectTo: destination
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message || "Login failed." });
    }
});

router.post("/logout", (req, res) => {
    const token = extractSessionToken(req);
    if (token) {
        db.prepare("UPDATE sessions SET revoked = 1 WHERE id = ?").run(token);
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    res.json({ success: true, message: "Logged out successfully.", redirectTo: "/login/login.html" });
});

router.get("/me", requireAuth, (req, res) => {
    const destination = getDestinationForUser(req.user);
    res.json({
        success: true,
        user: sanitizeUser(req.user),
        redirectTo: destination,
        roleDestinations: ROLE_DESTINATIONS
    });
});

export default router;
