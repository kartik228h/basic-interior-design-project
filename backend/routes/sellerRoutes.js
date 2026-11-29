import express from "express";
import crypto from "node:crypto";
import db from "../db/database.js";
import { requireAuth, requireRole, requireApprovedProfessional } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(requireAuth, requireRole("furniture_owner"), requireApprovedProfessional);

function parseJsonSafe(str, fallback) {
    try {
        return JSON.parse(str);
    } catch {
        return fallback;
    }
}

function getOrCreateStore(userId) {
    let store = db.prepare("SELECT * FROM furniture_stores WHERE owner_user_id = ?").get(userId);
    if (!store) {
        const user = db.prepare("SELECT name, email, phone, approval_status FROM users WHERE id = ?").get(userId);
        db.prepare("INSERT INTO furniture_stores (owner_user_id, store_name, owner_name, email, phone, approval_status) VALUES (?, ?, ?, ?, ?, ?)")
            .run(userId, `${user.name}'s Store`, user.name, user.email, user.phone || "", user.approval_status);
        store = db.prepare("SELECT * FROM furniture_stores WHERE owner_user_id = ?").get(userId);
    }
    return store;
}

router.get("/overview", (req, res) => {
    const uid = req.user.id;
    const totalProducts = db.prepare("SELECT COUNT(*) AS c FROM products WHERE owner_user_id = ? AND status != 'archived'").get(uid).c;
    const activeProducts = db.prepare("SELECT COUNT(*) AS c FROM products WHERE owner_user_id = ? AND status = 'active'").get(uid).c;
    const outOfStockProducts = db.prepare("SELECT COUNT(*) AS c FROM products WHERE owner_user_id = ? AND stock_quantity <= 0 AND status != 'archived'").get(uid).c;
    const totalOrders = db.prepare("SELECT COUNT(DISTINCT order_id) AS c FROM order_items WHERE owner_user_id = ?").get(uid).c;
    const pendingOrders = db.prepare("SELECT COUNT(*) AS c FROM order_items WHERE owner_user_id = ? AND item_status IN ('New','Confirmed','Processing','Packed')").get(uid).c;
    const completedOrders = db.prepare("SELECT COUNT(*) AS c FROM order_items WHERE owner_user_id = ? AND item_status = 'Delivered'").get(uid).c;
    const salesAgg = db.prepare("SELECT COALESCE(SUM(quantity), 0) AS units, COALESCE(SUM(quantity * unit_price), 0) AS revenue FROM order_items WHERE owner_user_id = ? AND item_status != 'Cancelled'").get(uid);

    const recentOrders = db.prepare(`
        SELECT oi.*, o.customer_name, o.created_at AS order_date, o.payment_status
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.owner_user_id = ?
        ORDER BY o.created_at DESC
        LIMIT 5
    `).all(uid);

    const bestSelling = db.prepare(`
        SELECT id, name, category, price, stock_quantity, sold_quantity
        FROM products
        WHERE owner_user_id = ? AND status != 'archived'
        ORDER BY sold_quantity DESC, created_at DESC
        LIMIT 5
    `).all(uid);

    res.json({
        success: true,
        stats: {
            totalProducts,
            activeProducts,
            outOfStockProducts,
            totalOrders,
            pendingOrders,
            completedOrders,
            totalSales: salesAgg.units || 0,
            revenue: Number((salesAgg.revenue || 0).toFixed(2))
        },
        recentOrders,
        bestSelling
    });
});

router.get("/store", (req, res) => {
    const store = getOrCreateStore(req.user.id);
    res.json({ success: true, store });
});

router.put("/store", (req, res) => {
    const store = getOrCreateStore(req.user.id);
    const b = req.body || {};
    db.prepare(`
        UPDATE furniture_stores SET
            store_name = ?, owner_name = ?, logo = COALESCE(NULLIF(?, ''), logo),
            banner = COALESCE(NULLIF(?, ''), banner), description = ?,
            email = ?, phone = ?, address = ?, city = ?, state = ?, pin_code = ?,
            business_type = ?, registration_info = ?, support_info = ?, shipping_info = ?,
            updated_at = datetime('now')
        WHERE id = ? AND owner_user_id = ?
    `).run(
        String(b.store_name || store.store_name).trim(),
        String(b.owner_name || store.owner_name).trim(),
        String(b.logo || "").trim(),
        String(b.banner || "").trim(),
        String(b.description ?? store.description).trim(),
        String(b.email ?? store.email).trim(),
        String(b.phone ?? store.phone).trim(),
        String(b.address ?? store.address).trim(),
        String(b.city ?? store.city).trim(),
        String(b.state ?? store.state).trim(),
        String(b.pin_code ?? store.pin_code).trim(),
        String(b.business_type ?? store.business_type).trim(),
        String(b.registration_info ?? store.registration_info).trim(),
        String(b.support_info ?? store.support_info).trim(),
        String(b.shipping_info ?? store.shipping_info).trim(),
        store.id,
        req.user.id
    );
    res.json({ success: true, message: "Store profile updated." });
});

router.get("/products", (req, res) => {
    const rows = db.prepare("SELECT * FROM products WHERE owner_user_id = ? AND status != 'archived' ORDER BY created_at DESC").all(req.user.id);
    res.json({
        success: true,
        products: rows.map((p) => ({ ...p, images: parseJsonSafe(p.images_json, []) }))
    });
});

router.post("/products", (req, res) => {
    const store = getOrCreateStore(req.user.id);
    const b = req.body || {};
    const name = String(b.name || "").trim();
    const category = String(b.category || "").trim().toLowerCase();
    const price = Number(b.price);
    const discountPrice = b.discount_price !== undefined && b.discount_price !== "" && b.discount_price !== null
        ? Number(b.discount_price)
        : null;

    if (!name || !category || Number.isNaN(price) || price <= 0) {
        return res.status(400).json({ success: false, message: "Product name, category, and valid price are required." });
    }
    if (discountPrice !== null && (Number.isNaN(discountPrice) || discountPrice < 0 || discountPrice >= price)) {
        return res.status(400).json({ success: false, message: "Discount price must be non-negative and less than the regular price." });
    }

    const images = Array.isArray(b.images) ? b.images : String(b.images || "").split(",").map((s) => s.trim()).filter(Boolean);
    const primaryImage = String(b.image || images[0] || "../../../asset/IMAGES/home_image/DECORA_IMAGE_AI.png").trim();
    const id = `seller-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

    db.prepare(`
        INSERT INTO products (
            id, store_id, owner_user_id, name, description, category, subcategory,
            price, discount_price, sku, stock_quantity, material, color, dimensions,
            weight, brand, specifications, delivery_info, images_json, image, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        id,
        store.id,
        req.user.id,
        name,
        String(b.description || "").trim(),
        category,
        String(b.subcategory || category).trim().toLowerCase(),
        price,
        discountPrice,
        String(b.sku || `SKU-${Date.now().toString().slice(-6)}`).trim(),
        Math.max(0, Math.floor(Number(b.stock_quantity ?? 10))),
        String(b.material || "Wood").trim(),
        String(b.color || "").trim(),
        String(b.dimensions || "").trim(),
        String(b.weight || "").trim(),
        String(b.brand || store.store_name).trim(),
        String(b.specifications || "").trim(),
        String(b.delivery_info || "Standard delivery in 5-7 business days").trim(),
        JSON.stringify(images.length ? images : [primaryImage]),
        primaryImage,
        b.status === "inactive" ? "inactive" : "active"
    );

    res.status(201).json({ success: true, id, message: "Product added to marketplace." });
});

router.put("/products/:id", (req, res) => {
    const existing = db.prepare("SELECT * FROM products WHERE id = ? AND owner_user_id = ?").get(req.params.id, req.user.id);
    if (!existing) return res.status(404).json({ success: false, message: "Product not found." });

    const b = req.body || {};
    const price = b.price !== undefined ? Number(b.price) : existing.price;
    const discountPrice = b.discount_price !== undefined
        ? (b.discount_price === "" || b.discount_price === null ? null : Number(b.discount_price))
        : existing.discount_price;

    if (Number.isNaN(price) || price <= 0) {
        return res.status(400).json({ success: false, message: "Invalid regular price." });
    }
    if (discountPrice !== null && (Number.isNaN(discountPrice) || discountPrice < 0 || discountPrice >= price)) {
        return res.status(400).json({ success: false, message: "Discount price must be less than regular price." });
    }

    const images = Array.isArray(b.images) ? b.images : parseJsonSafe(existing.images_json, []);
    const primaryImage = String(b.image || images[0] || existing.image).trim();

    db.prepare(`
        UPDATE products SET
            name = ?, description = ?, category = ?, price = ?, discount_price = ?,
            sku = ?, stock_quantity = ?, material = ?, color = ?, dimensions = ?,
            weight = ?, brand = ?, specifications = ?, delivery_info = ?,
            images_json = ?, image = ?, status = ?, updated_at = datetime('now')
        WHERE id = ? AND owner_user_id = ?
    `).run(
        String(b.name || existing.name).trim(),
        String(b.description ?? existing.description).trim(),
        String(b.category || existing.category).trim().toLowerCase(),
        price,
        discountPrice,
        String(b.sku ?? existing.sku).trim(),
        Math.max(0, Math.floor(Number(b.stock_quantity ?? existing.stock_quantity))),
        String(b.material ?? existing.material).trim(),
        String(b.color ?? existing.color).trim(),
        String(b.dimensions ?? existing.dimensions).trim(),
        String(b.weight ?? existing.weight).trim(),
        String(b.brand ?? existing.brand).trim(),
        String(b.specifications ?? existing.specifications).trim(),
        String(b.delivery_info ?? existing.delivery_info).trim(),
        JSON.stringify(images),
        primaryImage,
        ["active", "inactive", "archived"].includes(b.status) ? b.status : existing.status,
        existing.id,
        req.user.id
    );

    res.json({ success: true, message: "Product updated." });
});

router.delete("/products/:id", (req, res) => {
    const result = db.prepare("UPDATE products SET status = 'archived', updated_at = datetime('now') WHERE id = ? AND owner_user_id = ?")
        .run(req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ success: false, message: "Product not found." });
    res.json({ success: true, message: "Product archived." });
});

router.get("/inventory", (req, res) => {
    const rows = db.prepare(`
        SELECT id, name, sku, category, price, stock_quantity, sold_quantity, status
        FROM products
        WHERE owner_user_id = ? AND status != 'archived'
        ORDER BY stock_quantity ASC
    `).all(req.user.id);

    res.json({
        success: true,
        inventory: rows.map((p) => ({
            ...p,
            stock_status: p.stock_quantity <= 0 ? "Out of Stock" : p.stock_quantity <= 5 ? "Low Stock" : "In Stock"
        }))
    });
});

router.patch("/inventory/:id", (req, res) => {
    const qty = Number(req.body?.stock_quantity);
    if (Number.isNaN(qty) || qty < 0) {
        return res.status(400).json({ success: false, message: "Valid non-negative stock quantity required." });
    }
    const result = db.prepare("UPDATE products SET stock_quantity = ?, updated_at = datetime('now') WHERE id = ? AND owner_user_id = ?")
        .run(Math.floor(qty), req.params.id, req.user.id);
    if (!result.changes) return res.status(404).json({ success: false, message: "Product not found." });
    res.json({ success: true, message: "Stock updated." });
});

router.get("/orders", (req, res) => {
    const rows = db.prepare(`
        SELECT oi.*, o.customer_name, o.delivery_address, o.payment_status, o.created_at AS order_date
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.owner_user_id = ?
        ORDER BY o.created_at DESC
    `).all(req.user.id);
    res.json({ success: true, orders: rows });
});

router.patch("/orders/:itemId", (req, res) => {
    const existing = db.prepare(`
        SELECT oi.*, o.customer_user_id
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.id = ? AND oi.owner_user_id = ?
    `).get(req.params.itemId, req.user.id);
    if (!existing) return res.status(404).json({ success: false, message: "Order item not found." });

    const validStatuses = new Set(["New", "Confirmed", "Processing", "Packed", "Shipped", "Out for Delivery", "Delivered", "Cancelled", "Returned"]);
    const b = req.body || {};
    const itemStatus = b.item_status || existing.item_status;
    if (!validStatuses.has(itemStatus)) return res.status(400).json({ success: false, message: "Invalid order status." });

    db.prepare(`
        UPDATE order_items SET
            item_status = ?, shipping_status = ?, delivery_partner = ?,
            tracking_id = ?, dispatch_date = ?, expected_delivery_date = ?, updated_at = datetime('now')
        WHERE id = ? AND owner_user_id = ?
    `).run(
        itemStatus,
        String(b.shipping_status ?? itemStatus).trim(),
        String(b.delivery_partner ?? existing.delivery_partner).trim(),
        String(b.tracking_id ?? existing.tracking_id).trim(),
        String(b.dispatch_date ?? existing.dispatch_date).trim(),
        String(b.expected_delivery_date ?? existing.expected_delivery_date).trim(),
        existing.id,
        req.user.id
    );

    db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
        .run(existing.customer_user_id, "Order Update", `Item '${existing.product_name}' is now '${itemStatus}'.`, "/pages/user/purchase_addToCart/index.html");

    res.json({ success: true, message: "Order item updated." });
});

router.get("/customers", (req, res) => {
    const rows = db.prepare(`
        SELECT
            o.customer_user_id,
            o.customer_name,
            COUNT(DISTINCT o.id) AS total_orders,
            SUM(oi.quantity) AS total_items,
            SUM(oi.quantity * oi.unit_price) AS total_spent,
            MAX(o.created_at) AS last_order_date,
            MAX(oi.item_status) AS latest_status
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.owner_user_id = ?
        GROUP BY o.customer_user_id, o.customer_name
        ORDER BY last_order_date DESC
    `).all(req.user.id);
    res.json({ success: true, customers: rows });
});

router.get("/reviews", (req, res) => {
    const reviews = db.prepare(`
        SELECT r.*, p.name AS product_name, u.name AS reviewer_name
        FROM reviews r
        JOIN products p ON p.id = r.target_id
        JOIN users u ON u.id = r.reviewer_user_id
        WHERE r.target_type = 'product' AND p.owner_user_id = ?
        ORDER BY r.created_at DESC
    `).all(req.user.id);
    res.json({ success: true, reviews });
});

router.post("/reviews/:id/reply", (req, res) => {
    const reply = String(req.body?.reply || "").trim();
    if (!reply) return res.status(400).json({ success: false, message: "Reply text is required." });

    const review = db.prepare(`
        SELECT r.id
        FROM reviews r
        JOIN products p ON p.id = r.target_id
        WHERE r.id = ? AND r.target_type = 'product' AND p.owner_user_id = ?
    `).get(req.params.id, req.user.id);
    if (!review) return res.status(404).json({ success: false, message: "Review not found." });

    db.prepare("UPDATE reviews SET reply = ?, replied_at = datetime('now') WHERE id = ?").run(reply, review.id);
    res.json({ success: true, message: "Reply posted." });
});

router.get("/offers", (req, res) => {
    const offers = db.prepare(`
        SELECT o.*, p.name AS product_name, p.price AS regular_price
        FROM offers o
        JOIN products p ON p.id = o.product_id
        WHERE o.owner_user_id = ?
        ORDER BY o.created_at DESC
    `).all(req.user.id);
    res.json({ success: true, offers });
});

router.post("/offers", (req, res) => {
    const b = req.body || {};
    const product = db.prepare("SELECT * FROM products WHERE id = ? AND owner_user_id = ?").get(b.product_id, req.user.id);
    if (!product) return res.status(404).json({ success: false, message: "Product not found." });

    let discountPrice = Number(b.discount_price);
    let discountPercent = Number(b.discount_percent || 0);
    if (!discountPrice && discountPercent > 0 && discountPercent < 100) {
        discountPrice = Math.round(product.price * (1 - discountPercent / 100));
    }
    if (Number.isNaN(discountPrice) || discountPrice <= 0 || discountPrice >= product.price) {
        return res.status(400).json({ success: false, message: "Discount price must be greater than 0 and less than regular price." });
    }
    if (!discountPercent) {
        discountPercent = Math.round(((product.price - discountPrice) / product.price) * 100);
    }

    const result = db.prepare(`
        INSERT INTO offers (owner_user_id, product_id, discount_percent, discount_price, start_date, end_date, status)
        VALUES (?, ?, ?, ?, ?, ?, 'active')
    `).run(req.user.id, product.id, discountPercent, discountPrice, String(b.start_date || ""), String(b.end_date || ""));

    db.prepare("UPDATE products SET discount_price = ?, updated_at = datetime('now') WHERE id = ?").run(discountPrice, product.id);
    res.status(201).json({ success: true, id: Number(result.lastInsertRowid), message: "Offer created and applied." });
});

router.delete("/offers/:id", (req, res) => {
    const offer = db.prepare("SELECT * FROM offers WHERE id = ? AND owner_user_id = ?").get(req.params.id, req.user.id);
    if (!offer) return res.status(404).json({ success: false, message: "Offer not found." });

    db.prepare("DELETE FROM offers WHERE id = ?").run(offer.id);
    db.prepare("UPDATE products SET discount_price = NULL WHERE id = ?").run(offer.product_id);
    res.json({ success: true, message: "Offer removed." });
});

router.get("/analytics", (req, res) => {
    const uid = req.user.id;
    const statusBreakdown = db.prepare(`
        SELECT item_status, COUNT(*) AS count
        FROM order_items WHERE owner_user_id = ?
        GROUP BY item_status
    `).all(uid);

    const productSales = db.prepare(`
        SELECT p.id, p.name, p.category, p.stock_quantity, p.sold_quantity,
               COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS revenue
        FROM products p
        LEFT JOIN order_items oi ON oi.product_id = p.id AND oi.item_status != 'Cancelled'
        WHERE p.owner_user_id = ? AND p.status != 'archived'
        GROUP BY p.id
        ORDER BY revenue DESC
    `).all(uid);

    const dailySales = db.prepare(`
        SELECT substr(o.created_at, 1, 10) AS day, COUNT(DISTINCT o.id) AS orders, SUM(oi.quantity * oi.unit_price) AS revenue
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.owner_user_id = ? AND oi.item_status != 'Cancelled'
        GROUP BY day
        ORDER BY day ASC
        LIMIT 30
    `).all(uid);

    res.json({ success: true, statusBreakdown, productSales, dailySales });
});

export default router;
