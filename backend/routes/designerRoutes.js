import express from "express";
import db from "../db/database.js";
import { requireAuth, requireRole, requireApprovedProfessional } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(requireAuth, requireRole("interior_designer"), requireApprovedProfessional);

function parseJsonSafe(str, fallback) {
    try {
        return JSON.parse(str);
    } catch {
        return fallback;
    }
}

router.get("/overview", (req, res) => {
    const uid = req.user.id;
    const profile = db.prepare("SELECT profile_views FROM designer_profiles WHERE user_id = ?").get(uid);
    const totalInquiries = db.prepare("SELECT COUNT(*) AS count FROM client_requests WHERE professional_user_id = ?").get(uid).count;
    const pendingRequests = db.prepare("SELECT COUNT(*) AS count FROM client_requests WHERE professional_user_id = ? AND status IN ('New', 'Pending')").get(uid).count;
    const confirmedConsultations = db.prepare("SELECT COUNT(*) AS count FROM consultations WHERE designer_user_id = ? AND status = 'Confirmed'").get(uid).count;
    const activeProjects = db.prepare("SELECT COUNT(*) AS count FROM projects WHERE designer_user_id = ? AND current_stage != 'Project Completed'").get(uid).count;
    const completedProjects = db.prepare("SELECT COUNT(*) AS count FROM projects WHERE designer_user_id = ? AND current_stage = 'Project Completed'").get(uid).count;
    const ratingStats = db.prepare("SELECT COALESCE(AVG(rating), 0) AS avg_rating, COUNT(*) AS review_count FROM reviews WHERE target_type = 'designer' AND target_id = ?").get(String(uid));

    const recentMessages = db.prepare(`
        SELECT m.id, m.conversation_id, m.content, m.created_at, m.is_read, u.name AS sender_name
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.recipient_id = ?
        ORDER BY m.created_at DESC
        LIMIT 5
    `).all(uid);

    const upcomingConsultations = db.prepare(`
        SELECT c.*, u.name AS customer_name, u.email AS customer_email
        FROM consultations c
        JOIN users u ON u.id = c.customer_user_id
        WHERE c.designer_user_id = ? AND c.status IN ('Pending', 'Confirmed', 'Rescheduled')
        ORDER BY c.consultation_date ASC, c.consultation_time ASC
        LIMIT 5
    `).all(uid);

    res.json({
        success: true,
        stats: {
            profileViews: profile?.profile_views || 0,
            totalInquiries,
            pendingRequests,
            confirmedConsultations,
            activeProjects,
            completedProjects,
            averageRating: Number((ratingStats.avg_rating || 0).toFixed(1)),
            reviewCount: ratingStats.review_count || 0
        },
        recentMessages,
        upcomingConsultations
    });
});

router.get("/profile", (req, res) => {
    const uid = req.user.id;
    const user = db.prepare("SELECT id, name, email, phone, approval_status FROM users WHERE id = ?").get(uid);
    let profile = db.prepare("SELECT * FROM designer_profiles WHERE user_id = ?").get(uid);
    if (!profile) {
        db.prepare("INSERT INTO designer_profiles (user_id, verification_status) VALUES (?, ?)").run(uid, user.approval_status);
        profile = db.prepare("SELECT * FROM designer_profiles WHERE user_id = ?").get(uid);
    }

    res.json({
        success: true,
        profile: {
            ...profile,
            full_name: user.name,
            email: user.email,
            phone: user.phone,
            specializations: parseJsonSafe(profile.specializations, []),
            design_styles: parseJsonSafe(profile.design_styles, []),
            languages: parseJsonSafe(profile.languages, []),
            availability: parseJsonSafe(profile.availability_json, {})
        }
    });
});

router.put("/profile", (req, res) => {
    const uid = req.user.id;
    const b = req.body || {};

    if (b.full_name && String(b.full_name).trim().length >= 2) {
        db.prepare("UPDATE users SET name = ?, phone = COALESCE(?, phone), updated_at = datetime('now') WHERE id = ?")
            .run(String(b.full_name).trim(), b.phone !== undefined ? String(b.phone).trim() : null, uid);
    } else if (b.phone !== undefined) {
        db.prepare("UPDATE users SET phone = ?, updated_at = datetime('now') WHERE id = ?")
            .run(String(b.phone).trim(), uid);
    }

    const toJson = (val) => JSON.stringify(Array.isArray(val) ? val : String(val || "").split(",").map((s) => s.trim()).filter(Boolean));

    db.prepare(`
        UPDATE designer_profiles SET
            professional_title = ?,
            short_intro = ?,
            biography = ?,
            profile_photo = COALESCE(NULLIF(?, ''), profile_photo),
            city = ?,
            location = ?,
            years_experience = ?,
            qualifications = ?,
            certifications = ?,
            specializations = ?,
            design_styles = ?,
            languages = ?,
            working_hours = ?,
            consultation_available = ?,
            updated_at = datetime('now')
        WHERE user_id = ?
    `).run(
        String(b.professional_title || "").trim(),
        String(b.short_intro || "").trim(),
        String(b.biography || "").trim(),
        String(b.profile_photo || "").trim(),
        String(b.city || "").trim(),
        String(b.location || "").trim(),
        Math.max(0, Number(b.years_experience) || 0),
        String(b.qualifications || "").trim(),
        String(b.certifications || "").trim(),
        toJson(b.specializations),
        toJson(b.design_styles),
        toJson(b.languages),
        String(b.working_hours || "").trim(),
        b.consultation_available ? 1 : 0,
        uid
    );

    res.json({ success: true, message: "Designer profile updated." });
});

router.get("/portfolio", (req, res) => {
    const items = db.prepare("SELECT * FROM designer_portfolio WHERE designer_user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json({
        success: true,
        items: items.map((item) => ({ ...item, images: parseJsonSafe(item.images_json, []) }))
    });
});

router.post("/portfolio", (req, res) => {
    const b = req.body || {};
    const title = String(b.title || "").trim();
    if (!title) return res.status(400).json({ success: false, message: "Project title is required." });

    const images = Array.isArray(b.images) ? b.images : String(b.images || "").split(",").map((s) => s.trim()).filter(Boolean);
    const result = db.prepare(`
        INSERT INTO designer_portfolio (
            designer_user_id, title, description, room_category, design_style,
            location, completion_date, images_json, before_image, after_image, published
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        req.user.id,
        title,
        String(b.description || "").trim(),
        String(b.room_category || "").trim(),
        String(b.design_style || "").trim(),
        String(b.location || "").trim(),
        String(b.completion_date || "").trim(),
        JSON.stringify(images),
        String(b.before_image || "").trim(),
        String(b.after_image || "").trim(),
        b.published === false ? 0 : 1
    );

    res.status(201).json({ success: true, id: Number(result.lastInsertRowid), message: "Portfolio project added." });
});

router.put("/portfolio/:id", (req, res) => {
    const existing = db.prepare("SELECT * FROM designer_portfolio WHERE id = ? AND designer_user_id = ?").get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ success: false, message: "Portfolio entry not found." });

    const b = req.body || {};
    const images = Array.isArray(b.images) ? b.images : parseJsonSafe(existing.images_json, []);
    db.prepare(`
        UPDATE designer_portfolio SET
            title = ?, description = ?, room_category = ?, design_style = ?,
            location = ?, completion_date = ?, images_json = ?,
            before_image = ?, after_image = ?, published = ?
        WHERE id = ? AND designer_user_id = ?
    `).run(
        String(b.title || existing.title).trim(),
        String(b.description ?? existing.description).trim(),
        String(b.room_category ?? existing.room_category).trim(),
        String(b.design_style ?? existing.design_style).trim(),
        String(b.location ?? existing.location).trim(),
        String(b.completion_date ?? existing.completion_date).trim(),
        JSON.stringify(images),
        String(b.before_image ?? existing.before_image).trim(),
        String(b.after_image ?? existing.after_image).trim(),
        b.published === undefined ? existing.published : (b.published ? 1 : 0),
        req.params.id,
        req.user.id
    );

    res.json({ success: true, message: "Portfolio project updated." });
});

router.delete("/portfolio/:id", (req, res) => {
    const result = db.prepare("DELETE FROM designer_portfolio WHERE id = ? AND designer_user_id = ?").run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ success: false, message: "Portfolio entry not found." });
    res.json({ success: true, message: "Portfolio project deleted." });
});

router.get("/requests", (req, res) => {
    const rows = db.prepare(`
        SELECT r.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
        FROM client_requests r
        JOIN users u ON u.id = r.customer_user_id
        WHERE r.professional_user_id = ?
        ORDER BY r.created_at DESC
    `).all(req.user.id);

    res.json({
        success: true,
        requests: rows.map((r) => ({ ...r, shared_images: parseJsonSafe(r.shared_images_json, []) }))
    });
});

router.patch("/requests/:id", (req, res) => {
    const existing = db.prepare("SELECT * FROM client_requests WHERE id = ? AND professional_user_id = ?").get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ success: false, message: "Client request not found." });

    const validStatuses = new Set(["New", "Pending", "Accepted", "Rejected", "In Discussion", "Converted to Project", "Completed"]);
    const status = req.body.status || existing.status;
    if (!validStatuses.has(status)) return res.status(400).json({ success: false, message: "Invalid request status." });

    db.prepare("UPDATE client_requests SET status = ?, designer_notes = ?, updated_at = datetime('now') WHERE id = ? AND professional_user_id = ?")
        .run(status, String(req.body.designer_notes ?? existing.designer_notes).trim(), req.params.id, req.user.id);

    db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
        .run(existing.customer_user_id, "Request Updated", `Your design request #${existing.id} is now '${status}'.`, "/pages/user/home/index.html");

    res.json({ success: true, message: "Request updated." });
});

router.post("/requests/:id/convert", (req, res) => {
    const existing = db.prepare("SELECT * FROM client_requests WHERE id = ? AND professional_user_id = ?").get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ success: false, message: "Client request not found." });

    const title = String(req.body.title || `${existing.room_type || "Interior"} Design Project`).trim();
    const result = db.prepare(`
        INSERT INTO projects (
            customer_user_id, designer_user_id, request_id, title, description,
            room_type, budget, start_date, current_stage, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, date('now'), 'Initial Consultation', 'Active')
    `).run(
        existing.customer_user_id,
        req.user.id,
        existing.id,
        title,
        existing.requirements,
        existing.room_type,
        existing.budget
    );

    db.prepare("UPDATE client_requests SET status = 'Converted to Project', updated_at = datetime('now') WHERE id = ?").run(existing.id);
    db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
        .run(existing.customer_user_id, "Project Created", `Your request was converted into project '${title}'.`, "/pages/user/home/index.html");

    res.status(201).json({ success: true, projectId: Number(result.lastInsertRowid), message: "Converted to project." });
});

router.get("/consultations", (req, res) => {
    const rows = db.prepare(`
        SELECT c.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
        FROM consultations c
        JOIN users u ON u.id = c.customer_user_id
        WHERE c.designer_user_id = ?
        ORDER BY c.consultation_date ASC, c.consultation_time ASC
    `).all(req.user.id);
    res.json({ success: true, consultations: rows });
});

router.patch("/consultations/:id", (req, res) => {
    const existing = db.prepare("SELECT * FROM consultations WHERE id = ? AND designer_user_id = ?").get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ success: false, message: "Consultation not found." });

    const validStatuses = new Set(["Pending", "Confirmed", "Rescheduled", "Completed", "Cancelled", "Rejected"]);
    const status = req.body.status || existing.status;
    if (!validStatuses.has(status)) return res.status(400).json({ success: false, message: "Invalid consultation status." });

    const newDate = String(req.body.consultation_date || existing.consultation_date).trim();
    const newTime = String(req.body.consultation_time || existing.consultation_time).trim();

    if (status === "Confirmed" || status === "Rescheduled") {
        const conflict = db.prepare(`
            SELECT id FROM consultations
            WHERE designer_user_id = ? AND id != ? AND consultation_date = ? AND consultation_time = ?
            AND status IN ('Confirmed', 'Rescheduled')
        `).get(req.user.id, existing.id, newDate, newTime);
        if (conflict) {
            return res.status(409).json({ success: false, message: "You already have a confirmed consultation at this date and time." });
        }
    }

    db.prepare("UPDATE consultations SET status = ?, consultation_date = ?, consultation_time = ? WHERE id = ? AND designer_user_id = ?")
        .run(status, newDate, newTime, existing.id, req.user.id);

    db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
        .run(existing.customer_user_id, "Consultation Update", `Your consultation on ${newDate} at ${newTime} is now '${status}'.`, "/pages/user/home/index.html");

    res.json({ success: true, message: "Consultation updated." });
});

router.get("/projects", (req, res) => {
    const rows = db.prepare(`
        SELECT p.*, u.name AS customer_name, u.email AS customer_email
        FROM projects p
        JOIN users u ON u.id = p.customer_user_id
        WHERE p.designer_user_id = ?
        ORDER BY p.updated_at DESC
    `).all(req.user.id);
    res.json({ success: true, projects: rows.map((p) => ({ ...p, photos: parseJsonSafe(p.photos_json, []) })) });
});

router.post("/projects", (req, res) => {
    const b = req.body || {};
    if (!b.customer_user_id || !b.title) {
        return res.status(400).json({ success: false, message: "Customer and project title are required." });
    }
    const customer = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'customer'").get(b.customer_user_id);
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found." });

    const result = db.prepare(`
        INSERT INTO projects (
            customer_user_id, designer_user_id, title, description, room_type,
            budget, start_date, expected_completion_date, current_stage, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)
    `).run(
        customer.id,
        req.user.id,
        String(b.title).trim(),
        String(b.description || "").trim(),
        String(b.room_type || "").trim(),
        String(b.budget || "").trim(),
        String(b.start_date || "").trim(),
        String(b.expected_completion_date || "").trim(),
        String(b.current_stage || "Initial Consultation").trim(),
        String(b.notes || "").trim()
    );
    res.status(201).json({ success: true, id: Number(result.lastInsertRowid), message: "Project created." });
});

router.patch("/projects/:id", (req, res) => {
    const existing = db.prepare("SELECT * FROM projects WHERE id = ? AND designer_user_id = ?").get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ success: false, message: "Project not found." });

    const b = req.body || {};
    const stage = String(b.current_stage || existing.current_stage).trim();
    const status = stage === "Project Completed" ? "Completed" : String(b.status || existing.status).trim();
    const photos = Array.isArray(b.photos) ? JSON.stringify(b.photos) : existing.photos_json;

    db.prepare(`
        UPDATE projects SET
            title = ?, description = ?, current_stage = ?, status = ?,
            expected_completion_date = ?, notes = ?, photos_json = ?, updated_at = datetime('now')
        WHERE id = ? AND designer_user_id = ?
    `).run(
        String(b.title || existing.title).trim(),
        String(b.description ?? existing.description).trim(),
        stage,
        status,
        String(b.expected_completion_date ?? existing.expected_completion_date).trim(),
        String(b.notes ?? existing.notes).trim(),
        photos,
        existing.id,
        req.user.id
    );

    res.json({ success: true, message: "Project updated." });
});

router.get("/services", (req, res) => {
    const services = db.prepare("SELECT * FROM designer_services WHERE designer_user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json({ success: true, services });
});

router.post("/services", (req, res) => {
    const b = req.body || {};
    if (!b.name) return res.status(400).json({ success: false, message: "Service name is required." });

    const result = db.prepare(`
        INSERT INTO designer_services (
            designer_user_id, name, description, room_category, service_type,
            starting_price, delivery_time, included_features, consultation_required
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        req.user.id,
        String(b.name).trim(),
        String(b.description || "").trim(),
        String(b.room_category || "").trim(),
        String(b.service_type || "").trim(),
        Math.max(0, Number(b.starting_price) || 0),
        String(b.delivery_time || "").trim(),
        String(b.included_features || "").trim(),
        b.consultation_required === false ? 0 : 1
    );
    res.status(201).json({ success: true, id: Number(result.lastInsertRowid), message: "Service added." });
});

router.delete("/services/:id", (req, res) => {
    const result = db.prepare("DELETE FROM designer_services WHERE id = ? AND designer_user_id = ?").run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ success: false, message: "Service not found." });
    res.json({ success: true, message: "Service deleted." });
});

router.get("/availability", (req, res) => {
    const profile = db.prepare("SELECT availability_json, working_hours, consultation_available FROM designer_profiles WHERE user_id = ?").get(req.user.id);
    res.json({
        success: true,
        availability: parseJsonSafe(profile?.availability_json, {}),
        working_hours: profile?.working_hours || "",
        consultation_available: Boolean(profile?.consultation_available)
    });
});

router.put("/availability", (req, res) => {
    const b = req.body || {};
    const availability = {
        days: Array.isArray(b.days) ? b.days : [],
        startHour: String(b.startHour || "10:00"),
        endHour: String(b.endHour || "18:00"),
        slotDuration: Math.max(15, Number(b.slotDuration) || 60),
        unavailableDates: Array.isArray(b.unavailableDates) ? b.unavailableDates : [],
        onLeave: Boolean(b.onLeave)
    };
    db.prepare("UPDATE designer_profiles SET availability_json = ?, working_hours = ?, consultation_available = ?, updated_at = datetime('now') WHERE user_id = ?")
        .run(JSON.stringify(availability), `${availability.startHour} - ${availability.endHour}`, availability.onLeave ? 0 : 1, req.user.id);
    res.json({ success: true, message: "Availability updated.", availability });
});

router.get("/reviews", (req, res) => {
    const reviews = db.prepare(`
        SELECT r.*, u.name AS reviewer_name
        FROM reviews r
        JOIN users u ON u.id = r.reviewer_user_id
        WHERE r.target_type = 'designer' AND r.target_id = ?
        ORDER BY r.created_at DESC
    `).all(String(req.user.id));
    res.json({ success: true, reviews });
});

router.post("/reviews/:id/reply", (req, res) => {
    const reply = String(req.body?.reply || "").trim();
    if (!reply) return res.status(400).json({ success: false, message: "Reply text is required." });

    const result = db.prepare("UPDATE reviews SET reply = ?, replied_at = datetime('now') WHERE id = ? AND target_type = 'designer' AND target_id = ?")
        .run(reply, req.params.id, String(req.user.id));
    if (!result.changes) return res.status(404).json({ success: false, message: "Review not found." });
    res.json({ success: true, message: "Reply posted." });
});

export default router;
