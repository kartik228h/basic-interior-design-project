import express from "express";
import multer from "multer";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import db from "../db/database.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, "../uploads");

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
        cb(null, `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
        if (allowed.includes(file.mimetype)) cb(null, true);
        else cb(new Error("Only PNG, JPG, WEBP images and PDF files up to 5 MB are allowed."));
    }
});

const router = express.Router();

function parseJsonSafe(str, fallback) {
    try {
        return JSON.parse(str);
    } catch {
        return fallback;
    }
}

/* ==================== FILE UPLOAD ==================== */
router.post("/upload", requireAuth, upload.single("file"), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: "No file uploaded." });
    }
    res.status(201).json({
        success: true,
        url: `/uploads/${req.file.filename}`,
        filename: req.file.originalname
    });
});

/* ==================== PUBLIC MARKETPLACE ==================== */
router.get("/marketplace/designers", (_req, res) => {
    const rows = db.prepare(`
        SELECT u.id, u.name, u.email, u.phone, dp.*,
               COALESCE((SELECT AVG(rating) FROM reviews r WHERE r.target_type = 'designer' AND r.target_id = CAST(u.id AS TEXT)), 0) AS avg_rating,
               (SELECT COUNT(*) FROM reviews r WHERE r.target_type = 'designer' AND r.target_id = CAST(u.id AS TEXT)) AS review_count
        FROM users u
        JOIN designer_profiles dp ON dp.user_id = u.id
        WHERE u.role = 'interior_designer' AND u.approval_status = 'approved' AND u.account_status != 'suspended'
        ORDER BY dp.years_experience DESC, u.created_at DESC
    `).all();

    const designers = rows.map((d) => ({
            id: d.user_id,
            name: d.name,
            professional_title: d.professional_title,
            short_intro: d.short_intro,
            biography: d.biography,
            profile_photo: d.profile_photo,
            city: d.city,
            location: d.location,
            years_experience: d.years_experience,
            qualifications: d.qualifications,
            specializations: parseJsonSafe(d.specializations, []),
            design_styles: parseJsonSafe(d.design_styles, []),
            languages: parseJsonSafe(d.languages, []),
            working_hours: d.working_hours,
            consultation_available: Boolean(d.consultation_available),
            availability: parseJsonSafe(d.availability_json, {}),
            avg_rating: Number((d.avg_rating || 0).toFixed(1)),
            review_count: d.review_count || 0
        }));
    const catalogDesigners = db.prepare("SELECT * FROM catalog_architects ORDER BY experience DESC, name ASC").all();

    res.json({
        success: true,
        designers: [
            ...designers,
            ...catalogDesigners.map((d) => ({
                id: `catalog-${d.id}`,
                name: d.name,
                years_experience: d.experience,
                avg_rating: d.rating,
                city: d.location,
                specializations: [d.specialization],
                profile_photo: d.image,
                is_catalog: true
            }))
        ]
    });
});

router.get("/marketplace/designers/:id", (req, res) => {
    if (String(req.params.id).startsWith("catalog-")) {
        const catalogId = String(req.params.id).slice("catalog-".length);
        const d = db.prepare("SELECT * FROM catalog_architects WHERE id = ?").get(catalogId);
        if (!d) return res.status(404).json({ success: false, message: "Architect not found." });

        let portfolio = null;
        try {
            portfolio = JSON.parse(d.portfolio_json);
        } catch {
            portfolio = null;
        }
        return res.json({
            success: true,
            designer: {
                id: `catalog-${d.id}`,
                name: d.name,
                years_experience: d.experience,
                avg_rating: d.rating,
                city: d.location,
                specializations: [d.specialization],
                profile_photo: d.image,
                portfolio: portfolio ? {
                    ...portfolio,
                    projects: portfolio.projects.map((project) => ({
                        ...project,
                        image: `/asset/IMAGES/architects_images/architect_work_experience/${portfolio.directory}/${encodeURIComponent(project.image)}`
                    }))
                } : null,
                services: [],
                reviews: []
            }
        });
    }

    const d = db.prepare(`
        SELECT u.id, u.name, dp.*
        FROM users u
        JOIN designer_profiles dp ON dp.user_id = u.id
        WHERE u.id = ? AND u.role = 'interior_designer' AND u.approval_status = 'approved' AND u.account_status != 'suspended'
    `).get(req.params.id);

    if (!d) return res.status(404).json({ success: false, message: "Interior designer not found." });

    db.prepare("UPDATE designer_profiles SET profile_views = profile_views + 1 WHERE user_id = ?").run(d.user_id);

    const portfolio = db.prepare("SELECT * FROM designer_portfolio WHERE designer_user_id = ? AND published = 1 ORDER BY created_at DESC").all(d.user_id);
    const services = db.prepare("SELECT * FROM designer_services WHERE designer_user_id = ? ORDER BY starting_price ASC").all(d.user_id);
    const reviews = db.prepare(`
        SELECT r.*, u.name AS reviewer_name
        FROM reviews r JOIN users u ON u.id = r.reviewer_user_id
        WHERE r.target_type = 'designer' AND r.target_id = ?
        ORDER BY r.created_at DESC
    `).all(String(d.user_id));

    res.json({
        success: true,
        designer: {
            id: d.user_id,
            name: d.name,
            professional_title: d.professional_title,
            short_intro: d.short_intro,
            biography: d.biography,
            profile_photo: d.profile_photo,
            city: d.city,
            location: d.location,
            years_experience: d.years_experience,
            qualifications: d.qualifications,
            certifications: d.certifications,
            specializations: parseJsonSafe(d.specializations, []),
            design_styles: parseJsonSafe(d.design_styles, []),
            languages: parseJsonSafe(d.languages, []),
            working_hours: d.working_hours,
            consultation_available: Boolean(d.consultation_available),
            availability: parseJsonSafe(d.availability_json, {}),
            portfolio: portfolio.map((p) => ({ ...p, images: parseJsonSafe(p.images_json, []) })),
            services,
            reviews
        }
    });
});

router.get("/marketplace/products", (_req, res) => {
    const rows = db.prepare(`
        SELECT p.*, fs.store_name
        FROM products p
        JOIN furniture_stores fs ON fs.id = p.store_id
        JOIN users u ON u.id = p.owner_user_id
        WHERE p.status = 'active' AND u.approval_status = 'approved' AND u.account_status != 'suspended'
        ORDER BY p.created_at DESC
    `).all();

    const sellerProducts = rows.map((p) => ({
            ...p,
            images: parseJsonSafe(p.images_json, []),
            effective_price: p.discount_price !== null && p.discount_price < p.price ? p.discount_price : p.price
        }));
    const catalogProducts = db.prepare("SELECT * FROM catalog_products WHERE status = 'active' ORDER BY rowid DESC").all()
        .map((p) => ({
            ...p,
            store_name: "Decora Collection",
            images: p.image ? [p.image] : [],
            effective_price: p.price,
            is_catalog: true
        }));

    res.json({ success: true, products: [...sellerProducts, ...catalogProducts] });
});

router.get("/marketplace/products/:id", (req, res) => {
    const catalogProduct = db.prepare("SELECT * FROM catalog_products WHERE id = ? AND status = 'active'").get(req.params.id);
    if (catalogProduct) {
        return res.json({
            success: true,
            product: {
                ...catalogProduct,
                store_name: "Decora Collection",
                images: catalogProduct.image ? [catalogProduct.image] : [],
                effective_price: catalogProduct.price,
                is_catalog: true
            },
            reviews: []
        });
    }

    const p = db.prepare(`
        SELECT p.*, fs.store_name, fs.city AS store_city
        FROM products p
        JOIN furniture_stores fs ON fs.id = p.store_id
        JOIN users u ON u.id = p.owner_user_id
        WHERE p.id = ? AND p.status = 'active' AND u.approval_status = 'approved'
    `).get(req.params.id);

    if (!p) return res.status(404).json({ success: false, message: "Product not found." });

    const reviews = db.prepare(`
        SELECT r.*, u.name AS reviewer_name
        FROM reviews r JOIN users u ON u.id = r.reviewer_user_id
        WHERE r.target_type = 'product' AND r.target_id = ?
        ORDER BY r.created_at DESC
    `).all(p.id);

    res.json({
        success: true,
        product: {
            ...p,
            images: parseJsonSafe(p.images_json, []),
            effective_price: p.discount_price !== null && p.discount_price < p.price ? p.discount_price : p.price
        },
        reviews
    });
});

/* ==================== CUSTOMER CHECKOUT & ORDERS ==================== */
router.post("/marketplace/orders", requireAuth, requireRole("customer"), (req, res) => {
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items : [];
    const deliveryAddress = String(b.delivery_address || "").trim();

    if (!items.length) return res.status(400).json({ success: false, message: "Cart is empty." });
    if (!deliveryAddress) return res.status(400).json({ success: false, message: "Delivery address is required." });

    let totalAmount = 0;
    const resolvedItems = [];

    for (const item of items) {
        const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const dbProd = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'active'").get(item.id);
        if (dbProd) {
            if (dbProd.stock_quantity < qty) {
                return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for '${dbProd.name}'. Available: ${dbProd.stock_quantity}.`
                });
            }
            const unitPrice = dbProd.discount_price !== null && dbProd.discount_price < dbProd.price
                ? dbProd.discount_price
                : dbProd.price;
            totalAmount += unitPrice * qty;
            resolvedItems.push({
                product_id: dbProd.id,
                store_id: dbProd.store_id,
                owner_user_id: dbProd.owner_user_id,
                product_name: dbProd.name,
                quantity: qty,
                unit_price: unitPrice,
                isDbProduct: true
            });
        } else {
            const catalogProduct = db.prepare("SELECT * FROM catalog_products WHERE id = ? AND status = 'active'").get(item.id);
            if (!catalogProduct) {
                return res.status(400).json({ success: false, message: "Product is no longer available." });
            }
            if (catalogProduct.stock_quantity < qty) {
                return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for '${catalogProduct.name}'. Available: ${catalogProduct.stock_quantity}.`
                });
            }
            const unitPrice = catalogProduct.price;
            totalAmount += unitPrice * qty;
            resolvedItems.push({
                product_id: catalogProduct.id,
                store_id: null,
                owner_user_id: null,
                product_name: catalogProduct.name,
                quantity: qty,
                unit_price: unitPrice,
                isDbProduct: false,
                isCatalogProduct: true
            });
        }
    }

    const orderRes = db.prepare(`
        INSERT INTO orders (customer_user_id, customer_name, customer_email, delivery_address, total_amount, payment_status)
        VALUES (?, ?, ?, ?, ?, 'Paid')
    `).run(req.user.id, req.user.name, req.user.email, deliveryAddress, totalAmount);
    const orderId = Number(orderRes.lastInsertRowid);

    for (const ri of resolvedItems) {
        db.prepare(`
            INSERT INTO order_items (order_id, product_id, store_id, owner_user_id, product_name, quantity, unit_price, item_status, shipping_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'New', 'Pending')
        `).run(orderId, ri.product_id, ri.store_id, ri.owner_user_id, ri.product_name, ri.quantity, ri.unit_price);

        if (ri.isDbProduct) {
            db.prepare("UPDATE products SET stock_quantity = stock_quantity - ?, sold_quantity = sold_quantity + ? WHERE id = ?")
                .run(ri.quantity, ri.quantity, ri.product_id);
        } else if (ri.isCatalogProduct) {
            db.prepare("UPDATE catalog_products SET stock_quantity = stock_quantity - ?, sold_quantity = sold_quantity + ? WHERE id = ?")
                .run(ri.quantity, ri.quantity, ri.product_id);
        }
        if (ri.owner_user_id) {
            db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
                .run(ri.owner_user_id, "New Order Received", `Order #${orderId}: ${ri.quantity}x ${ri.product_name}`, "/pages/furniture_owner/dashboard/index.html");
        }
    }

    res.status(201).json({ success: true, orderId, totalAmount, message: "Order placed successfully." });
});

router.get("/customer/orders", requireAuth, requireRole("customer"), (req, res) => {
    const orders = db.prepare("SELECT * FROM orders WHERE customer_user_id = ? ORDER BY created_at DESC").all(req.user.id);
    const enriched = orders.map((o) => {
        const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(o.id);
        return { ...o, items };
    });
    res.json({ success: true, orders: enriched });
});

/* ==================== CUSTOMER REQUESTS, CONSULTATIONS & PROJECTS ==================== */
router.get("/customer/requests", requireAuth, requireRole("customer"), (req, res) => {
    const rows = db.prepare(`
        SELECT r.*, u.name AS designer_name
        FROM client_requests r
        LEFT JOIN users u ON u.id = r.professional_user_id
        WHERE r.customer_user_id = ?
        ORDER BY r.created_at DESC
    `).all(req.user.id);
    res.json({ success: true, requests: rows });
});

router.post("/customer/requests", requireAuth, requireRole("customer"), (req, res) => {
    const b = req.body || {};
    const requirements = String(b.requirements || "").trim();
    if (!requirements) return res.status(400).json({ success: false, message: "Project requirements are required." });

    let profId = b.professional_user_id ? Number(b.professional_user_id) : null;
    if (profId) {
        const prof = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'interior_designer' AND approval_status = 'approved'").get(profId);
        if (!prof) return res.status(404).json({ success: false, message: "Selected interior designer is not available." });
    }

    const result = db.prepare(`
        INSERT INTO client_requests (
            customer_user_id, professional_user_id, architect_name, project_type,
            room_type, budget, preferred_style, location, requirements,
            shared_images_json, ai_generated_image, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New')
    `).run(
        req.user.id,
        profId,
        String(b.architect_name || "").trim(),
        String(b.project_type || "Interior Design").trim(),
        String(b.room_type || "").trim(),
        String(b.budget || "").trim(),
        String(b.preferred_style || "").trim(),
        String(b.location || "").trim(),
        requirements,
        JSON.stringify(Array.isArray(b.shared_images) ? b.shared_images : []),
        String(b.ai_generated_image || "").trim()
    );

    if (profId) {
        db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
            .run(profId, "New Client Request", `${req.user.name} sent a project request.`, "/pages/interior_designer/dashboard/index.html");
    }

    res.status(201).json({ success: true, id: Number(result.lastInsertRowid), message: "Project request sent." });
});

router.get("/customer/consultations", requireAuth, requireRole("customer"), (req, res) => {
    const rows = db.prepare(`
        SELECT c.*, u.name AS designer_name
        FROM consultations c
        JOIN users u ON u.id = c.designer_user_id
        WHERE c.customer_user_id = ?
        ORDER BY c.consultation_date ASC
    `).all(req.user.id);
    res.json({ success: true, consultations: rows });
});

router.post("/customer/consultations", requireAuth, requireRole("customer"), (req, res) => {
    const b = req.body || {};
    const designerId = Number(b.designer_user_id);
    const date = String(b.consultation_date || "").trim();
    const time = String(b.consultation_time || "").trim();
    const type = b.consultation_type === "In-person" ? "In-person" : "Online";

    if (!designerId || !date || !time) {
        return res.status(400).json({ success: false, message: "Designer, date, and time are required." });
    }

    const designer = db.prepare(`
        SELECT u.id, dp.availability_json, dp.consultation_available
        FROM users u JOIN designer_profiles dp ON dp.user_id = u.id
        WHERE u.id = ? AND u.role = 'interior_designer' AND u.approval_status = 'approved'
    `).get(designerId);
    if (!designer) return res.status(404).json({ success: false, message: "Interior designer not found." });

    const availability = parseJsonSafe(designer.availability_json, {});
    if (availability.onLeave || (Array.isArray(availability.unavailableDates) && availability.unavailableDates.includes(date))) {
        return res.status(409).json({ success: false, message: "Designer is unavailable on the selected date." });
    }

    const conflict = db.prepare(`
        SELECT id FROM consultations
        WHERE designer_user_id = ? AND consultation_date = ? AND consultation_time = ?
        AND status IN ('Confirmed', 'Rescheduled')
    `).get(designerId, date, time);
    if (conflict) {
        return res.status(409).json({ success: false, message: "This time slot is already booked." });
    }

    const result = db.prepare(`
        INSERT INTO consultations (customer_user_id, designer_user_id, consultation_date, consultation_time, consultation_type, requirements, status)
        VALUES (?, ?, ?, ?, ?, ?, 'Pending')
    `).run(req.user.id, designerId, date, time, type, String(b.requirements || "").trim());

    db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
        .run(designerId, "New Consultation Request", `${req.user.name} requested a ${type} consultation on ${date} at ${time}.`, "/pages/interior_designer/dashboard/index.html");

    res.status(201).json({ success: true, id: Number(result.lastInsertRowid), message: "Consultation requested." });
});

router.get("/customer/projects", requireAuth, requireRole("customer"), (req, res) => {
    const rows = db.prepare(`
        SELECT p.*, u.name AS designer_name
        FROM projects p
        JOIN users u ON u.id = p.designer_user_id
        WHERE p.customer_user_id = ?
        ORDER BY p.updated_at DESC
    `).all(req.user.id);
    res.json({ success: true, projects: rows });
});

router.post("/customer/reviews", requireAuth, requireRole("customer"), (req, res) => {
    const b = req.body || {};
    const targetType = b.target_type;
    const targetId = String(b.target_id || "").trim();
    const rating = Number(b.rating);
    const comment = String(b.comment || "").trim();

    if (!["designer", "product"].includes(targetType) || !targetId || !comment || Number.isNaN(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ success: false, message: "Valid target, rating (1-5), and comment are required." });
    }

    if (targetType === "designer") {
        const hasCompleted = db.prepare(`
            SELECT id FROM consultations WHERE customer_user_id = ? AND designer_user_id = ? AND status = 'Completed'
            UNION
            SELECT id FROM projects WHERE customer_user_id = ? AND designer_user_id = ?
            LIMIT 1
        `).get(req.user.id, targetId, req.user.id, targetId);
        if (!hasCompleted) {
            return res.status(403).json({ success: false, message: "Only customers with a project or completed consultation can review this designer." });
        }
    }

    const result = db.prepare(`
        INSERT INTO reviews (reviewer_user_id, target_type, target_id, rating, comment)
        VALUES (?, ?, ?, ?, ?)
    `).run(req.user.id, targetType, targetId, Math.round(rating), comment);

    res.status(201).json({ success: true, id: Number(result.lastInsertRowid), message: "Review submitted." });
});

/* ==================== DIRECT MESSAGING (ALL THREE ROLES) ==================== */
router.get("/messages/conversations", requireAuth, (req, res) => {
    const uid = req.user.id;
    const rows = db.prepare(`
        SELECT c.*,
               u1.name AS p1_name, u1.role AS p1_role,
               u2.name AS p2_name, u2.role AS p2_role,
               (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
               (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_at,
               (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.recipient_id = ? AND m.is_read = 0) AS unread_count
        FROM conversations c
        JOIN users u1 ON u1.id = c.participant_one_id
        JOIN users u2 ON u2.id = c.participant_two_id
        WHERE c.participant_one_id = ? OR c.participant_two_id = ?
        ORDER BY c.updated_at DESC
    `).all(uid, uid, uid);

    const conversations = rows.map((c) => {
        const otherIsOne = c.participant_one_id !== uid;
        return {
            id: c.id,
            other_user_id: otherIsOne ? c.participant_one_id : c.participant_two_id,
            other_user_name: otherIsOne ? c.p1_name : c.p2_name,
            other_user_role: otherIsOne ? c.p1_role : c.p2_role,
            context_type: c.context_type,
            context_ref: c.context_ref,
            last_message: c.last_message || "",
            last_message_at: c.last_message_at || c.created_at,
            unread_count: c.unread_count || 0
        };
    });

    res.json({ success: true, conversations });
});

router.post("/messages/conversations", requireAuth, (req, res) => {
    const recipientId = Number(req.body?.recipient_id);
    const contextType = String(req.body?.context_type || "general").trim();
    const contextRef = String(req.body?.context_ref || "").trim();

    if (!recipientId || recipientId === req.user.id) {
        return res.status(400).json({ success: false, message: "Valid recipient is required." });
    }
    const recipient = db.prepare("SELECT id, name, role FROM users WHERE id = ?").get(recipientId);
    if (!recipient) return res.status(404).json({ success: false, message: "Recipient not found." });

    const p1 = Math.min(req.user.id, recipientId);
    const p2 = Math.max(req.user.id, recipientId);

    let conv = db.prepare(`
        SELECT * FROM conversations
        WHERE participant_one_id = ? AND participant_two_id = ? AND context_type = ?
    `).get(p1, p2, contextType);

    if (!conv) {
        const result = db.prepare(`
            INSERT INTO conversations (participant_one_id, participant_two_id, context_type, context_ref)
            VALUES (?, ?, ?, ?)
        `).run(p1, p2, contextType, contextRef);
        conv = db.prepare("SELECT * FROM conversations WHERE id = ?").get(result.lastInsertRowid);
    }

    res.status(201).json({ success: true, conversation: conv });
});

router.get("/messages/conversations/:id", requireAuth, (req, res) => {
    const conv = db.prepare("SELECT * FROM conversations WHERE id = ?").get(req.params.id);
    if (!conv) return res.status(404).json({ success: false, message: "Conversation not found." });
    if (conv.participant_one_id !== req.user.id && conv.participant_two_id !== req.user.id) {
        return res.status(403).json({ success: false, message: "You do not have access to this conversation." });
    }

    db.prepare("UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND recipient_id = ?").run(conv.id, req.user.id);

    const messages = db.prepare(`
        SELECT m.*, u.name AS sender_name, u.role AS sender_role
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = ?
        ORDER BY m.created_at ASC
    `).all(conv.id);

    res.json({ success: true, conversation: conv, messages });
});

router.post("/messages/conversations/:id", requireAuth, (req, res) => {
    const conv = db.prepare("SELECT * FROM conversations WHERE id = ?").get(req.params.id);
    if (!conv) return res.status(404).json({ success: false, message: "Conversation not found." });
    if (conv.participant_one_id !== req.user.id && conv.participant_two_id !== req.user.id) {
        return res.status(403).json({ success: false, message: "You do not have access to this conversation." });
    }

    const content = String(req.body?.content || "").trim();
    const attachmentUrl = String(req.body?.attachment_url || "").trim();
    if (!content && !attachmentUrl) {
        return res.status(400).json({ success: false, message: "Message content or attachment is required." });
    }

    const recipientId = conv.participant_one_id === req.user.id ? conv.participant_two_id : conv.participant_one_id;
    const result = db.prepare(`
        INSERT INTO messages (conversation_id, sender_id, recipient_id, content, attachment_url)
        VALUES (?, ?, ?, ?, ?)
    `).run(conv.id, req.user.id, recipientId, content || "[Attachment]", attachmentUrl);

    db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(conv.id);
    db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
        .run(recipientId, "New Message", `${req.user.name}: ${content.slice(0, 60)}`, "");

    const created = db.prepare("SELECT * FROM messages WHERE id = ?").get(result.lastInsertRowid);
    res.status(201).json({ success: true, message: created });
});

/* ==================== NOTIFICATIONS ==================== */
router.get("/notifications", requireAuth, (req, res) => {
    const rows = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30").all(req.user.id);
    res.json({ success: true, notifications: rows });
});

router.patch("/notifications/:id/read", requireAuth, (req, res) => {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ success: true });
});

router.patch("/notifications/read-all", requireAuth, (req, res) => {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(req.user.id);
    res.json({ success: true });
});

export default router;
