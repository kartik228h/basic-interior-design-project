import { apiFetch, requireDashboardSession, logoutUser, resolveAssetUrl } from "../../../shared/auth.js";

const ORDER_STATUSES = ["New", "Confirmed", "Processing", "Packed", "Shipped", "Out for Delivery", "Delivered", "Cancelled"];

let currentUser = null;
let activeConversationId = null;
let allConversations = [];
let cachedProducts = [];

function showToast(msg, isError = false) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.className = `toast${isError ? " error" : ""}`;
    toast.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => { toast.hidden = true; }, 3200);
}

function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (m) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[m]);
}

async function uploadFileInput(fileInput) {
    const file = fileInput?.files?.[0];
    if (!file) return "";
    const fd = new FormData();
    fd.append("file", file);
    const { response, data } = await apiFetch("/api/upload", { method: "POST", body: fd });
    if (!response.ok || !data.success) throw new Error(data.message || "File upload failed.");
    return data.url;
}

function switchPanel(panelName) {
    document.querySelectorAll(".nav-item[data-panel]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.panel === panelName);
    });
    document.querySelectorAll(".panel").forEach((p) => {
        p.classList.toggle("active", p.id === `panel-${panelName}`);
    });
    const activeBtn = document.querySelector(`.nav-item[data-panel="${panelName}"]`);
    document.getElementById("panel-title").textContent = activeBtn ? activeBtn.childNodes[0].textContent.trim() : "Dashboard";
    document.getElementById("sidebar").classList.remove("open");

    const loaders = {
        overview: loadOverview,
        store: loadStore,
        products: loadProducts,
        inventory: loadInventory,
        orders: loadOrders,
        customers: loadCustomers,
        reviews: loadReviews,
        offers: loadOffers,
        analytics: loadAnalytics,
        shipping: loadShipping,
        messages: loadConversations,
        notifications: loadNotifications
    };
    if (loaders[panelName]) loaders[panelName]();
}

async function loadOverview() {
    const { response, data } = await apiFetch("/api/seller/overview");
    if (!response.ok || !data.success) return;
    const s = data.stats;

    document.getElementById("overview-stats").innerHTML = [
        ["Total Products", s.totalProducts],
        ["Active Products", s.activeProducts],
        ["Out of Stock", s.outOfStockProducts],
        ["Total Orders", s.totalOrders],
        ["Pending Orders", s.pendingOrders],
        ["Completed Orders", s.completedOrders],
        ["Units Sold", s.totalSales],
        ["Revenue", `₹${Number(s.revenue).toLocaleString("en-IN")}`]
    ].map(([label, val]) => `
        <div class="stat-card"><div class="stat-label">${label}</div><div class="stat-value">${val}</div></div>
    `).join("");

    const badge = document.getElementById("badge-orders");
    badge.textContent = s.pendingOrders;
    badge.hidden = s.pendingOrders === 0;

    const ordersBox = document.getElementById("overview-orders");
    if (data.recentOrders.length) {
        ordersBox.className = "";
        ordersBox.innerHTML = data.recentOrders.map((o) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--dash-border);display:flex;justify-content:space-between;">
                <div><strong>#${o.order_id} · ${escapeHtml(o.product_name)}</strong><br><small style="color:var(--dash-muted);">${escapeHtml(o.customer_name)} · Qty ${o.quantity}</small></div>
                <span class="pill">${escapeHtml(o.item_status)}</span>
            </div>
        `).join("");
    } else {
        ordersBox.className = "empty-box";
        ordersBox.textContent = "No orders yet.";
    }

    const bestBox = document.getElementById("overview-best");
    if (data.bestSelling.length) {
        bestBox.className = "";
        bestBox.innerHTML = data.bestSelling.map((p) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--dash-border);display:flex;justify-content:space-between;">
                <span>${escapeHtml(p.name)}</span>
                <strong>${p.sold_quantity} sold</strong>
            </div>
        `).join("");
    } else {
        bestBox.className = "empty-box";
        bestBox.textContent = "No products yet.";
    }
}

async function loadStore() {
    const { response, data } = await apiFetch("/api/seller/store");
    if (!response.ok || !data.success) return;
    const s = data.store;
    document.getElementById("store-name").value = s.store_name || "";
    document.getElementById("store-owner").value = s.owner_name || "";
    document.getElementById("store-email").value = s.email || "";
    document.getElementById("store-phone").value = s.phone || "";
    document.getElementById("store-type").value = s.business_type || "";
    document.getElementById("store-reg").value = s.registration_info || "";
    document.getElementById("store-city").value = s.city || "";
    document.getElementById("store-state").value = s.state || "";
    document.getElementById("store-pin").value = s.pin_code || "";
    document.getElementById("store-address").value = s.address || "";
    document.getElementById("store-logo").value = s.logo || "";
    document.getElementById("store-support").value = s.support_info || "";
    document.getElementById("store-shipping").value = s.shipping_info || "";
    document.getElementById("store-desc").value = s.description || "";
}

document.getElementById("store-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
        const logoUrl = await uploadFileInput(document.getElementById("store-logo-file"));
        const payload = {
            store_name: document.getElementById("store-name").value,
            owner_name: document.getElementById("store-owner").value,
            email: document.getElementById("store-email").value,
            phone: document.getElementById("store-phone").value,
            business_type: document.getElementById("store-type").value,
            registration_info: document.getElementById("store-reg").value,
            city: document.getElementById("store-city").value,
            state: document.getElementById("store-state").value,
            pin_code: document.getElementById("store-pin").value,
            address: document.getElementById("store-address").value,
            logo: logoUrl || document.getElementById("store-logo").value,
            support_info: document.getElementById("store-support").value,
            shipping_info: document.getElementById("store-shipping").value,
            description: document.getElementById("store-desc").value
        };
        const { response, data } = await apiFetch("/api/seller/store", { method: "PUT", body: JSON.stringify(payload) });
        if (!response.ok) throw new Error(data.message);
        showToast("Store profile saved.");
    } catch (err) {
        showToast(err.message || "Error saving store profile.", true);
    }
});

async function loadProducts() {
    const { response, data } = await apiFetch("/api/seller/products");
    if (!response.ok || !data.success) return;
    cachedProducts = data.products || [];
    const wrap = document.getElementById("products-table");
    if (!cachedProducts.length) {
        wrap.innerHTML = `<div class="empty-box">No products listed yet. Click "+ Add Product" to publish your first item!</div>`;
        return;
    }
    wrap.innerHTML = `
        <table>
            <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
                ${cachedProducts.map((p) => `
                    <tr>
                        <td><strong>${escapeHtml(p.name)}</strong><br><small style="color:var(--dash-muted);">${escapeHtml(p.sku)}</small></td>
                        <td>${escapeHtml(p.category)}</td>
                        <td>
                            ₹${Number(p.price).toLocaleString("en-IN")}
                            ${p.discount_price ? `<br><small style="color:#166534;">Offer: ₹${Number(p.discount_price).toLocaleString("en-IN")}</small>` : ""}
                        </td>
                        <td>${p.stock_quantity}</td>
                        <td><span class="pill ${p.status === "active" ? "success" : "warn"}">${escapeHtml(p.status)}</span></td>
                        <td>
                            <div style="display:flex;gap:6px;">
                                <button class="btn btn-sm" data-edit-prod="${p.id}">Edit</button>
                                <button class="btn btn-sm btn-danger" data-del-prod="${p.id}">Archive</button>
                            </div>
                        </td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;

    wrap.querySelectorAll("[data-edit-prod]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const prod = cachedProducts.find((p) => p.id === btn.dataset.editProd);
            if (!prod) return;
            document.getElementById("prod-edit-id").value = prod.id;
            document.getElementById("product-form-title").textContent = `Edit: ${prod.name}`;
            document.getElementById("prod-submit-btn").textContent = "Update Product";
            document.getElementById("prod-cancel-edit").hidden = false;
            document.getElementById("prod-name").value = prod.name;
            document.getElementById("prod-cat").value = prod.category;
            document.getElementById("prod-price").value = prod.price;
            document.getElementById("prod-discount").value = prod.discount_price ?? "";
            document.getElementById("prod-sku").value = prod.sku || "";
            document.getElementById("prod-stock").value = prod.stock_quantity;
            document.getElementById("prod-material").value = prod.material || "";
            document.getElementById("prod-color").value = prod.color || "";
            document.getElementById("prod-dim").value = prod.dimensions || "";
            document.getElementById("prod-weight").value = prod.weight || "";
            document.getElementById("prod-brand").value = prod.brand || "";
            document.getElementById("prod-status").value = prod.status;
            document.getElementById("prod-image").value = prod.image || "";
            document.getElementById("prod-delivery").value = prod.delivery_info || "";
            document.getElementById("prod-specs").value = prod.specifications || "";
            document.getElementById("prod-desc").value = prod.description || "";
            switchPanel("add-product");
        });
    });

    wrap.querySelectorAll("[data-del-prod]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const { response: r } = await apiFetch(`/api/seller/products/${btn.dataset.delProd}`, { method: "DELETE" });
            if (r.ok) { showToast("Product archived."); loadProducts(); }
        });
    });
}

function resetProductForm() {
    document.getElementById("product-form").reset();
    document.getElementById("prod-edit-id").value = "";
    document.getElementById("product-form-title").textContent = "Add New Furniture Product";
    document.getElementById("prod-submit-btn").textContent = "Publish Product";
    document.getElementById("prod-cancel-edit").hidden = true;
}

document.getElementById("prod-cancel-edit").addEventListener("click", resetProductForm);
document.getElementById("goto-add-product").addEventListener("click", () => { resetProductForm(); switchPanel("add-product"); });

document.getElementById("product-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
        const uploadedImg = await uploadFileInput(document.getElementById("prod-image-file"));
        const editId = document.getElementById("prod-edit-id").value;
        const payload = {
            name: document.getElementById("prod-name").value,
            category: document.getElementById("prod-cat").value,
            price: Number(document.getElementById("prod-price").value),
            discount_price: document.getElementById("prod-discount").value || null,
            sku: document.getElementById("prod-sku").value,
            stock_quantity: Number(document.getElementById("prod-stock").value),
            material: document.getElementById("prod-material").value,
            color: document.getElementById("prod-color").value,
            dimensions: document.getElementById("prod-dim").value,
            weight: document.getElementById("prod-weight").value,
            brand: document.getElementById("prod-brand").value,
            status: document.getElementById("prod-status").value,
            image: uploadedImg || document.getElementById("prod-image").value,
            delivery_info: document.getElementById("prod-delivery").value,
            specifications: document.getElementById("prod-specs").value,
            description: document.getElementById("prod-desc").value
        };

        const url = editId ? `/api/seller/products/${editId}` : "/api/seller/products";
        const method = editId ? "PUT" : "POST";
        const { response, data } = await apiFetch(url, { method, body: JSON.stringify(payload) });
        if (!response.ok) throw new Error(data.message);
        showToast(editId ? "Product updated." : "Product published to marketplace!");
        resetProductForm();
        switchPanel("products");
    } catch (err) {
        showToast(err.message || "Failed to save product.", true);
    }
});

async function loadInventory() {
    const { response, data } = await apiFetch("/api/seller/inventory");
    if (!response.ok || !data.success) return;
    const wrap = document.getElementById("inventory-table");
    if (!data.inventory.length) {
        wrap.innerHTML = `<div class="empty-box">No inventory records yet.</div>`;
        return;
    }
    wrap.innerHTML = `
        <table>
            <thead><tr><th>Product</th><th>SKU</th><th>Available</th><th>Sold</th><th>Status</th><th>Update Stock</th></tr></thead>
            <tbody>
                ${data.inventory.map((i) => `
                    <tr>
                        <td><strong>${escapeHtml(i.name)}</strong></td>
                        <td>${escapeHtml(i.sku)}</td>
                        <td>${i.stock_quantity}</td>
                        <td>${i.sold_quantity}</td>
                        <td><span class="pill ${i.stock_status === "Out of Stock" ? "danger" : i.stock_status === "Low Stock" ? "warn" : "success"}">${i.stock_status}</span></td>
                        <td>
                            <div style="display:flex;gap:6px;">
                                <input type="number" min="0" value="${i.stock_quantity}" data-stock-input="${i.id}" style="width:80px;padding:6px;border:1px solid var(--dash-border);border-radius:6px;">
                                <button class="btn btn-sm btn-primary" data-stock-save="${i.id}">Save</button>
                            </div>
                        </td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
    wrap.querySelectorAll("[data-stock-save]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.stockSave;
            const qty = Number(wrap.querySelector(`[data-stock-input="${id}"]`).value);
            const { response: r, data: d } = await apiFetch(`/api/seller/inventory/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ stock_quantity: qty })
            });
            if (r.ok) { showToast("Inventory updated."); loadInventory(); }
            else showToast(d.message || "Failed", true);
        });
    });
}

async function loadOrders() {
    const { response, data } = await apiFetch("/api/seller/orders");
    if (!response.ok || !data.success) return;
    const wrap = document.getElementById("orders-table");
    if (!data.orders.length) {
        wrap.innerHTML = `<div class="empty-box">No orders received yet.</div>`;
        return;
    }
    wrap.innerHTML = `
        <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Product & Qty</th><th>Amount</th><th>Status</th><th>Update</th></tr></thead>
            <tbody>
                ${data.orders.map((o) => `
                    <tr>
                        <td>#${o.order_id}<br><small>${escapeHtml(o.order_date)}</small></td>
                        <td><strong>${escapeHtml(o.customer_name)}</strong><br><small>${escapeHtml(o.delivery_address)}</small></td>
                        <td>${escapeHtml(o.product_name)} × ${o.quantity}</td>
                        <td>₹${(o.unit_price * o.quantity).toLocaleString("en-IN")}</td>
                        <td><span class="pill">${escapeHtml(o.item_status)}</span></td>
                        <td>
                            <div style="display:flex;gap:6px;">
                                <select data-order-status="${o.id}" style="padding:6px;border:1px solid var(--dash-border);border-radius:6px;">
                                    ${ORDER_STATUSES.map((st) => `<option value="${st}" ${st === o.item_status ? "selected" : ""}>${st}</option>`).join("")}
                                </select>
                                <button class="btn btn-sm btn-primary" data-order-save="${o.id}">Update</button>
                            </div>
                        </td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
    wrap.querySelectorAll("[data-order-save]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.orderSave;
            const status = wrap.querySelector(`[data-order-status="${id}"]`).value;
            const { response: r } = await apiFetch(`/api/seller/orders/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ item_status: status, shipping_status: status })
            });
            if (r.ok) { showToast("Order updated."); loadOrders(); }
        });
    });
}

async function loadShipping() {
    const { response, data } = await apiFetch("/api/seller/orders");
    if (!response.ok || !data.success) return;
    const wrap = document.getElementById("shipping-table");
    if (!data.orders.length) {
        wrap.innerHTML = `<div class="empty-box">No shipments yet.</div>`;
        return;
    }
    wrap.innerHTML = `
        <table>
            <thead><tr><th>Order</th><th>Product</th><th>Delivery Partner</th><th>Tracking ID</th><th>Expected Date</th><th>Action</th></tr></thead>
            <tbody>
                ${data.orders.map((o) => `
                    <tr>
                        <td>#${o.order_id}</td>
                        <td>${escapeHtml(o.product_name)}</td>
                        <td><input type="text" value="${escapeHtml(o.delivery_partner)}" data-ship-partner="${o.id}" placeholder="Partner" style="padding:6px;border:1px solid var(--dash-border);border-radius:6px;width:120px;"></td>
                        <td><input type="text" value="${escapeHtml(o.tracking_id)}" data-ship-track="${o.id}" placeholder="Tracking #" style="padding:6px;border:1px solid var(--dash-border);border-radius:6px;width:120px;"></td>
                        <td><input type="date" value="${escapeHtml(o.expected_delivery_date)}" data-ship-date="${o.id}" style="padding:6px;border:1px solid var(--dash-border);border-radius:6px;"></td>
                        <td><button class="btn btn-sm btn-primary" data-ship-save="${o.id}">Save</button></td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
    wrap.querySelectorAll("[data-ship-save]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.shipSave;
            const { response: r } = await apiFetch(`/api/seller/orders/${id}`, {
                method: "PATCH",
                body: JSON.stringify({
                    delivery_partner: wrap.querySelector(`[data-ship-partner="${id}"]`).value,
                    tracking_id: wrap.querySelector(`[data-ship-track="${id}"]`).value,
                    expected_delivery_date: wrap.querySelector(`[data-ship-date="${id}"]`).value,
                    item_status: "Shipped",
                    shipping_status: "Shipped"
                })
            });
            if (r.ok) showToast("Shipping details updated.");
        });
    });
}

async function loadCustomers() {
    const { response, data } = await apiFetch("/api/seller/customers");
    if (!response.ok || !data.success) return;
    const wrap = document.getElementById("customers-table");
    if (!data.customers.length) {
        wrap.innerHTML = `<div class="empty-box">No customers have purchased from your store yet.</div>`;
        return;
    }
    wrap.innerHTML = `
        <table>
            <thead><tr><th>Customer</th><th>Orders</th><th>Items</th><th>Total Spent</th><th>Latest Status</th></tr></thead>
            <tbody>
                ${data.customers.map((c) => `
                    <tr>
                        <td><strong>${escapeHtml(c.customer_name)}</strong></td>
                        <td>${c.total_orders}</td>
                        <td>${c.total_items}</td>
                        <td>₹${Number(c.total_spent).toLocaleString("en-IN")}</td>
                        <td><span class="pill">${escapeHtml(c.latest_status)}</span></td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
}

async function loadReviews() {
    const { response, data } = await apiFetch("/api/seller/reviews");
    if (!response.ok || !data.success) return;
    const container = document.getElementById("reviews-container");
    if (!data.reviews.length) {
        container.innerHTML = `<div class="empty-box">No product reviews yet.</div>`;
        return;
    }
    container.innerHTML = data.reviews.map((r) => `
        <div style="padding:14px 0;border-bottom:1px solid var(--dash-border);">
            <strong>${escapeHtml(r.product_name)}</strong> · ${escapeHtml(r.reviewer_name)} · ${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}
            <p style="margin:6px 0;">${escapeHtml(r.comment)}</p>
            ${r.reply ? `<div style="background:#f7f8f5;padding:10px;border-radius:8px;font-size:13px;"><strong>Your reply:</strong> ${escapeHtml(r.reply)}</div>` : `
                <div style="display:flex;gap:8px;">
                    <input type="text" placeholder="Respond to review..." data-reply-input="${r.id}" style="flex:1;padding:8px;border:1px solid var(--dash-border);border-radius:6px;">
                    <button class="btn btn-sm btn-primary" data-reply-btn="${r.id}">Reply</button>
                </div>
            `}
        </div>
    `).join("");
    container.querySelectorAll("[data-reply-btn]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.replyBtn;
            const reply = container.querySelector(`[data-reply-input="${id}"]`).value.trim();
            if (!reply) return;
            const { response: r } = await apiFetch(`/api/seller/reviews/${id}/reply`, { method: "POST", body: JSON.stringify({ reply }) });
            if (r.ok) { showToast("Reply posted."); loadReviews(); }
        });
    });
}

async function loadOffers() {
    const [prodRes, offRes] = await Promise.all([apiFetch("/api/seller/products"), apiFetch("/api/seller/offers")]);
    if (prodRes.response.ok) {
        const select = document.getElementById("offer-product");
        select.innerHTML = (prodRes.data.products || []).map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (₹${p.price})</option>`).join("");
    }
    if (offRes.response.ok) {
        const wrap = document.getElementById("offers-table");
        const offers = offRes.data.offers || [];
        if (!offers.length) {
            wrap.innerHTML = `<div class="empty-box">No active offers.</div>`;
            return;
        }
        wrap.innerHTML = `
            <table>
                <thead><tr><th>Product</th><th>Regular Price</th><th>Offer Price</th><th>Discount</th><th>Action</th></tr></thead>
                <tbody>
                    ${offers.map((o) => `
                        <tr>
                            <td>${escapeHtml(o.product_name)}</td>
                            <td>₹${Number(o.regular_price).toLocaleString("en-IN")}</td>
                            <td><strong>₹${Number(o.discount_price).toLocaleString("en-IN")}</strong></td>
                            <td><span class="pill success">${o.discount_percent}% OFF</span></td>
                            <td><button class="btn btn-sm btn-danger" data-del-offer="${o.id}">Remove</button></td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        `;
        wrap.querySelectorAll("[data-del-offer]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                const { response: r } = await apiFetch(`/api/seller/offers/${btn.dataset.delOffer}`, { method: "DELETE" });
                if (r.ok) { showToast("Offer removed."); loadOffers(); }
            });
        });
    }
}

document.getElementById("offer-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { response, data } = await apiFetch("/api/seller/offers", {
        method: "POST",
        body: JSON.stringify({
            product_id: document.getElementById("offer-product").value,
            discount_price: Number(document.getElementById("offer-price").value),
            start_date: document.getElementById("offer-start").value,
            end_date: document.getElementById("offer-end").value
        })
    });
    if (response.ok) { e.target.reset(); showToast("Offer applied."); loadOffers(); }
    else showToast(data.message || "Invalid offer.", true);
});

async function loadAnalytics() {
    const { response, data } = await apiFetch("/api/seller/analytics");
    if (!response.ok || !data.success) return;

    const statusBox = document.getElementById("analytics-status");
    statusBox.innerHTML = data.statusBreakdown.length
        ? data.statusBreakdown.map((s) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--dash-border);"><span>${escapeHtml(s.item_status)}</span><strong>${s.count}</strong></div>`).join("")
        : `<div class="empty-box">No order data yet.</div>`;

    const prodBox = document.getElementById("analytics-products");
    prodBox.innerHTML = data.productSales.length
        ? data.productSales.map((p) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--dash-border);"><span>${escapeHtml(p.name)} (${p.sold_quantity} sold)</span><strong>₹${Number(p.revenue).toLocaleString("en-IN")}</strong></div>`).join("")
        : `<div class="empty-box">No product sales yet.</div>`;
}

async function loadConversations() {
    const { response, data } = await apiFetch("/api/messages/conversations");
    if (!response.ok || !data.success) return;
    allConversations = data.conversations || [];
    const list = document.getElementById("chat-threads");
    if (!allConversations.length) {
        list.innerHTML = `<div class="empty-box">No customer inquiries yet.</div>`;
        return;
    }
    list.innerHTML = allConversations.map((c) => `
        <button class="chat-thread-btn ${c.id === activeConversationId ? "active" : ""}" data-conv="${c.id}">
            <strong>${escapeHtml(c.other_user_name)}</strong>
            <div style="font-size:12px;color:var(--dash-muted);margin-top:4px;">${escapeHtml(c.last_message || "Inquiry")}</div>
        </button>
    `).join("");
    list.querySelectorAll("[data-conv]").forEach((btn) => {
        btn.addEventListener("click", () => openConversation(Number(btn.dataset.conv)));
    });
}

async function openConversation(convId) {
    activeConversationId = convId;
    const { response, data } = await apiFetch(`/api/messages/conversations/${convId}`);
    if (!response.ok || !data.success) return;
    const meta = allConversations.find((c) => c.id === convId);
    document.getElementById("active-chat-title").textContent = meta ? meta.other_user_name : "Conversation";
    document.getElementById("chat-compose-form").hidden = false;
    const box = document.getElementById("chat-messages");
    box.innerHTML = data.messages.map((m) => `
        <div class="msg-bubble ${m.sender_id === currentUser.id ? "mine" : "theirs"}">
            <div>${escapeHtml(m.content)}</div>
            <div class="msg-meta">${escapeHtml(m.created_at)}</div>
        </div>
    `).join("") || `<div class="empty-box">No messages yet.</div>`;
    box.scrollTop = box.scrollHeight;
}

document.getElementById("chat-compose-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeConversationId) return;
    const input = document.getElementById("chat-input");
    const content = input.value.trim();
    if (!content) return;
    const { response } = await apiFetch(`/api/messages/conversations/${activeConversationId}`, {
        method: "POST",
        body: JSON.stringify({ content })
    });
    if (response.ok) { input.value = ""; openConversation(activeConversationId); }
});

async function loadNotifications() {
    const { response, data } = await apiFetch("/api/notifications");
    if (!response.ok || !data.success) return;
    const unread = data.notifications.filter((n) => !n.is_read).length;
    const badge = document.getElementById("badge-notif");
    badge.textContent = unread;
    badge.hidden = unread === 0;
    const container = document.getElementById("notifications-container");
    container.innerHTML = data.notifications.length
        ? data.notifications.map((n) => `<div style="padding:12px 0;border-bottom:1px solid var(--dash-border);opacity:${n.is_read ? 0.65 : 1};"><strong>${escapeHtml(n.title)}</strong><p style="margin:4px 0 0;font-size:13px;color:var(--dash-muted);">${escapeHtml(n.message)}</p></div>`).join("")
        : `<div class="empty-box">No notifications.</div>`;
}

document.getElementById("mark-all-read").addEventListener("click", async () => {
    await apiFetch("/api/notifications/read-all", { method: "PATCH" });
    loadNotifications();
});

document.getElementById("dash-nav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-item[data-panel]");
    if (btn) switchPanel(btn.dataset.panel);
});

document.getElementById("mobile-menu-btn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
});

document.getElementById("logout-btn").addEventListener("click", logoutUser);

(async function init() {
    currentUser = await requireDashboardSession("furniture_owner");
    if (!currentUser) return;
    document.getElementById("user-display-name").textContent = currentUser.name;
    document.getElementById("settings-summary").textContent =
        `Signed in as ${currentUser.name} (${currentUser.email}) · Role: Furniture Owner · Status: ${currentUser.approval_status}`;
    loadOverview();
    loadNotifications();
})();
