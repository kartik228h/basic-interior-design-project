import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { catalogArchitects, catalogArchitectPortfolios, catalogProducts } from "./catalogData.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, "../data");
const uploadsDir = path.resolve(__dirname, "../uploads");

fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadsDir, { recursive: true });

const dbPath = path.join(dataDir, "decora.db");
const db = new DatabaseSync(dbPath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

export function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.startsWith("scrypt:")) return false;
    const parts = storedHash.split(":");
    if (parts.length !== 3) return false;
    const [, salt, originalHex] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, "hex");
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
}

db.exec(`
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    phone TEXT DEFAULT '',
    role TEXT NOT NULL CHECK(role IN ('customer', 'interior_designer', 'furniture_owner')),
    account_status TEXT NOT NULL DEFAULT 'active' CHECK(account_status IN ('active', 'pending', 'approved', 'rejected', 'suspended')),
    approval_status TEXT NOT NULL DEFAULT 'approved' CHECK(approval_status IN ('pending', 'approved', 'rejected', 'suspended')),
    rejection_reason TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS designer_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    professional_title TEXT DEFAULT '',
    short_intro TEXT DEFAULT '',
    biography TEXT DEFAULT '',
    profile_photo TEXT DEFAULT '',
    city TEXT DEFAULT '',
    location TEXT DEFAULT '',
    years_experience INTEGER DEFAULT 0,
    qualifications TEXT DEFAULT '',
    certifications TEXT DEFAULT '',
    specializations TEXT DEFAULT '[]',
    design_styles TEXT DEFAULT '[]',
    languages TEXT DEFAULT '[]',
    working_hours TEXT DEFAULT '',
    consultation_available INTEGER DEFAULT 1,
    availability_json TEXT DEFAULT '{"days":["Mon","Tue","Wed","Thu","Fri"],"startHour":"10:00","endHour":"18:00","slotDuration":60,"unavailableDates":[],"onLeave":false}',
    profile_views INTEGER DEFAULT 0,
    verification_status TEXT NOT NULL DEFAULT 'pending',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS designer_portfolio (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    designer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    room_category TEXT DEFAULT '',
    design_style TEXT DEFAULT '',
    location TEXT DEFAULT '',
    completion_date TEXT DEFAULT '',
    images_json TEXT DEFAULT '[]',
    before_image TEXT DEFAULT '',
    after_image TEXT DEFAULT '',
    published INTEGER DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS designer_services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    designer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    room_category TEXT DEFAULT '',
    service_type TEXT DEFAULT '',
    starting_price REAL DEFAULT 0,
    delivery_time TEXT DEFAULT '',
    included_features TEXT DEFAULT '',
    consultation_required INTEGER DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS client_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    professional_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    architect_name TEXT DEFAULT '',
    project_type TEXT DEFAULT '',
    room_type TEXT DEFAULT '',
    budget TEXT DEFAULT '',
    preferred_style TEXT DEFAULT '',
    location TEXT DEFAULT '',
    requirements TEXT NOT NULL,
    shared_images_json TEXT DEFAULT '[]',
    ai_generated_image TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'New' CHECK(status IN ('New','Pending','Accepted','Rejected','In Discussion','Converted to Project','Completed')),
    designer_notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS consultations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    designer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    consultation_date TEXT NOT NULL,
    consultation_time TEXT NOT NULL,
    consultation_type TEXT NOT NULL CHECK(consultation_type IN ('Online', 'In-person')),
    requirements TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'Rejected')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    designer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_id INTEGER REFERENCES client_requests(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    room_type TEXT DEFAULT '',
    budget TEXT DEFAULT '',
    start_date TEXT DEFAULT '',
    expected_completion_date TEXT DEFAULT '',
    current_stage TEXT NOT NULL DEFAULT 'Initial Consultation',
    status TEXT NOT NULL DEFAULT 'Active',
    photos_json TEXT DEFAULT '[]',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS furniture_stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    store_name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    logo TEXT DEFAULT '',
    banner TEXT DEFAULT '',
    description TEXT DEFAULT '',
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    address TEXT DEFAULT '',
    city TEXT DEFAULT '',
    state TEXT DEFAULT '',
    pin_code TEXT DEFAULT '',
    business_type TEXT DEFAULT '',
    registration_info TEXT DEFAULT '',
    support_info TEXT DEFAULT '',
    shipping_info TEXT DEFAULT '',
    approval_status TEXT NOT NULL DEFAULT 'pending',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    store_id INTEGER REFERENCES furniture_stores(id) ON DELETE CASCADE,
    owner_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT NOT NULL,
    subcategory TEXT DEFAULT 'general',
    price REAL NOT NULL,
    discount_price REAL,
    sku TEXT DEFAULT '',
    stock_quantity INTEGER NOT NULL DEFAULT 10,
    sold_quantity INTEGER NOT NULL DEFAULT 0,
    material TEXT DEFAULT '',
    color TEXT DEFAULT '',
    dimensions TEXT DEFAULT '',
    weight TEXT DEFAULT '',
    brand TEXT DEFAULT '',
    specifications TEXT DEFAULT '',
    delivery_info TEXT DEFAULT '',
    images_json TEXT DEFAULT '[]',
    image TEXT DEFAULT '',
    rating REAL DEFAULT 4.5,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive', 'archived')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS catalog_architects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    experience INTEGER NOT NULL DEFAULT 0,
    rating REAL NOT NULL DEFAULT 0,
    location TEXT DEFAULT '',
    specialization TEXT DEFAULT '',
    image TEXT DEFAULT '',
    portfolio_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS catalog_products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    subcategory TEXT NOT NULL DEFAULT 'general',
    price REAL NOT NULL,
    rating REAL NOT NULL DEFAULT 4.5,
    material TEXT DEFAULT '',
    image TEXT DEFAULT '',
    stock_quantity INTEGER NOT NULL DEFAULT 10,
    sold_quantity INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive'))
);

CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    discount_percent REAL DEFAULT 0,
    discount_price REAL NOT NULL,
    start_date TEXT DEFAULT '',
    end_date TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    customer_name TEXT NOT NULL,
    customer_email TEXT DEFAULT '',
    delivery_address TEXT NOT NULL,
    total_amount REAL NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'Paid',
    razorpay_order_id TEXT DEFAULT '',
    razorpay_payment_id TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    store_id INTEGER REFERENCES furniture_stores(id) ON DELETE SET NULL,
    owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price REAL NOT NULL,
    item_status TEXT NOT NULL DEFAULT 'New' CHECK(item_status IN ('New','Confirmed','Processing','Packed','Shipped','Out for Delivery','Delivered','Cancelled','Returned')),
    shipping_status TEXT NOT NULL DEFAULT 'Pending',
    delivery_partner TEXT DEFAULT '',
    tracking_id TEXT DEFAULT '',
    dispatch_date TEXT DEFAULT '',
    expected_delivery_date TEXT DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    razorpay_order_id TEXT NOT NULL UNIQUE,
    razorpay_payment_id TEXT DEFAULT '',
    amount INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    receipt TEXT DEFAULT '',
    items_json TEXT NOT NULL,
    delivery_address TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'created' CHECK(status IN ('created', 'paid', 'failed')),
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    participant_one_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    participant_two_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    context_type TEXT DEFAULT 'general',
    context_ref TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    attachment_url TEXT DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reviewer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK(target_type IN ('designer', 'product')),
    target_id TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    reply TEXT DEFAULT '',
    replied_at TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link TEXT DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_products_owner ON products(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_catalog_products_category ON catalog_products(category, status);
CREATE INDEX IF NOT EXISTS idx_order_items_owner ON order_items(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_requests_prof ON client_requests(professional_user_id);
`);

const orderColumns = new Set(db.prepare("PRAGMA table_info(orders)").all().map((column) => column.name));
if (!orderColumns.has("razorpay_order_id")) {
    db.exec("ALTER TABLE orders ADD COLUMN razorpay_order_id TEXT DEFAULT '';");
}
if (!orderColumns.has("razorpay_payment_id")) {
    db.exec("ALTER TABLE orders ADD COLUMN razorpay_payment_id TEXT DEFAULT '';");
}

db.exec(`
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_payment_id
    ON orders(razorpay_payment_id) WHERE razorpay_payment_id <> '';
CREATE INDEX IF NOT EXISTS idx_payment_orders_user ON payment_orders(user_id);
`);

const insertCatalogArchitect = db.prepare(`
    INSERT OR IGNORE INTO catalog_architects
        (id, name, experience, rating, location, specialization, image, portfolio_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const architect of catalogArchitects) {
    insertCatalogArchitect.run(
        architect.id,
        architect.name,
        architect.experience,
        architect.rating,
        architect.location,
        architect.specialization,
        architect.image,
        JSON.stringify(catalogArchitectPortfolios[architect.id] || null)
    );
}

const insertCatalogProduct = db.prepare(`
    INSERT OR IGNORE INTO catalog_products
        (id, name, category, subcategory, price, rating, material, image)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
for (const product of catalogProducts) {
    insertCatalogProduct.run(
        product.id,
        product.name,
        product.category,
        product.subcategory,
        product.price,
        product.rating,
        product.material,
        product.image
    );
}

export const ROLE_DESTINATIONS = {
    customer: "/pages/user/home/index.html",
    interior_designer: "/pages/interior_designer/dashboard/index.html",
    furniture_owner: "/pages/furniture_owner/dashboard/index.html"
};

export const STATUS_PAGE = "/pages/status/index.html";

export function getDestinationForUser(user) {
    if (!user || !ROLE_DESTINATIONS[user.role]) {
        return null;
    }
    if (user.role !== "customer" && user.approval_status !== "approved") {
        return STATUS_PAGE;
    }
    if (user.account_status === "suspended" || user.account_status === "rejected") {
        return STATUS_PAGE;
    }
    return ROLE_DESTINATIONS[user.role];
}

export default db;
