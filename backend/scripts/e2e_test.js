import assert from "node:assert/strict";
import db from "../db/database.js";

const BASE = "http://localhost:5000";
const RUN_ID = Date.now();

const customerEmail = `cust_${RUN_ID}@test.local`;
const designerEmail = `des_${RUN_ID}@test.local`;
const designer2Email = `des2_${RUN_ID}@test.local`;
const sellerEmail = `sell_${RUN_ID}@test.local`;
const seller2Email = `sell2_${RUN_ID}@test.local`;

async function req(path, { method = "GET", token = "", body = null, redirect = "manual" } = {}) {
    const headers = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (body && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
    const res = await fetch(`${BASE}${path}`, {
        method,
        headers,
        body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
        redirect
    });
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch { /* HTML or redirect */ }
    return { status: res.status, headers: res.headers, data, text };
}

function setStatus(email, status, reason = "") {
    const user = db.prepare("SELECT id, role FROM users WHERE email = ?").get(email.toLowerCase());
    db.prepare("UPDATE users SET account_status = ?, approval_status = ?, rejection_reason = ? WHERE id = ?")
        .run(status === "approved" ? "approved" : status, status, reason, user.id);
    if (user.role === "interior_designer") {
        db.prepare("UPDATE designer_profiles SET verification_status = ? WHERE user_id = ?").run(status, user.id);
    } else if (user.role === "furniture_owner") {
        db.prepare("UPDATE furniture_stores SET approval_status = ? WHERE owner_user_id = ?").run(status, user.id);
    }
}

async function run() {
    console.log("Running Decora 3-Role E2E Test Suite...");

    // 1. Health check
    const health = await req("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.success, true);

    // Verify seeded catalogs are served from the backend
    const publicDesigners = await req("/api/marketplace/designers");
    assert.equal(publicDesigners.status, 200);
    assert.ok(publicDesigners.data.designers.some((designer) => designer.id === "catalog-adarsh"));

    const publicProducts = await req("/api/marketplace/products");
    assert.equal(publicProducts.status, 200);
    assert.ok(publicProducts.data.products.some((product) => product.id === "chair-wooden_chair-chair1"));
    const catalogProduct = await req("/api/marketplace/products/chair-wooden_chair-chair1");
    assert.equal(catalogProduct.status, 200);
    assert.equal(catalogProduct.data.product.price, 1500);

    // 2. Register Customer
    const regCust = await req("/api/auth/register", {
        method: "POST",
        body: { role: "customer", name: "Test Customer", email: customerEmail, password: "Password123!" }
    });
    assert.equal(regCust.status, 201);
    assert.equal(regCust.data.user.role, "customer");
    assert.equal(regCust.data.redirectTo, "/pages/user/home/index.html");
    const custToken = regCust.data.token;

    // 3. Register Interior Designer (starts pending!)
    const regDes = await req("/api/auth/register", {
        method: "POST",
        body: {
            role: "interior_designer",
            name: "Test Designer",
            email: designerEmail,
            password: "Password123!",
            phone: "9999999991",
            professional_title: "Lead Designer",
            city: "Mumbai",
            years_experience: 6,
            qualifications: "B.Des",
            specializations: ["Living Room", "Modern"],
            short_intro: "Modern residential specialist"
        }
    });
    assert.equal(regDes.status, 201);
    assert.equal(regDes.data.user.role, "interior_designer");
    assert.equal(regDes.data.user.approval_status, "pending");
    assert.equal(regDes.data.redirectTo, "/pages/status/index.html");
    let desToken = regDes.data.token;

    // Pending designer must NOT access full designer APIs or HTML
    const pendDesApi = await req("/api/designer/overview", { token: desToken });
    assert.equal(pendDesApi.status, 403);
    const pendDesHtml = await req("/pages/interior_designer/dashboard/index.html", { token: desToken });
    assert.equal(pendDesHtml.status, 302);
    assert.ok(pendDesHtml.headers.get("location").includes("/pages/status/index.html"));

    // 4. Register Furniture Owner (starts pending!)
    const regSell = await req("/api/auth/register", {
        method: "POST",
        body: {
            role: "furniture_owner",
            name: "Test Seller",
            email: sellerEmail,
            password: "Password123!",
            phone: "9999999992",
            store_name: "Oak & Craft",
            business_type: "Retail",
            city: "Bengaluru",
            business_address: "MG Road"
        }
    });
    assert.equal(regSell.status, 201);
    assert.equal(regSell.data.user.role, "furniture_owner");
    assert.equal(regSell.data.user.approval_status, "pending");
    assert.equal(regSell.data.redirectTo, "/pages/status/index.html");
    let sellToken = regSell.data.token;

    const pendSellApi = await req("/api/seller/overview", { token: sellToken });
    assert.equal(pendSellApi.status, 403);

    // 5. Invalid credentials & invalid role registration
    const badLogin = await req("/api/auth/login", {
        method: "POST",
        body: { email: customerEmail, password: "WrongPassword" }
    });
    assert.equal(badLogin.status, 401);

    const badRoleReg = await req("/api/auth/register", {
        method: "POST",
        body: { role: "superadmin", name: "Hacker", email: `hack_${RUN_ID}@test.local`, password: "Password123!" }
    });
    assert.equal(badRoleReg.status, 400);

    // 6. Test rejected & suspended statuses
    setStatus(designerEmail, "rejected", "Incomplete portfolio");
    const rejLogin = await req("/api/auth/login", { method: "POST", body: { email: designerEmail, password: "Password123!" } });
    assert.equal(rejLogin.data.redirectTo, "/pages/status/index.html");
    const rejApi = await req("/api/designer/overview", { token: rejLogin.data.token });
    assert.equal(rejApi.status, 403);

    setStatus(designerEmail, "suspended");
    const suspLogin = await req("/api/auth/login", { method: "POST", body: { email: designerEmail, password: "Password123!" } });
    assert.equal(suspLogin.data.redirectTo, "/pages/status/index.html");
    const suspApi = await req("/api/designer/overview", { token: suspLogin.data.token });
    assert.equal(suspApi.status, 403);

    // 7. Approve Designer & Seller and verify automatic role-based login redirection
    setStatus(designerEmail, "approved");
    setStatus(sellerEmail, "approved");

    const desLogin = await req("/api/auth/login", { method: "POST", body: { email: designerEmail, password: "Password123!" } });
    assert.equal(desLogin.status, 200);
    assert.equal(desLogin.data.redirectTo, "/pages/interior_designer/dashboard/index.html");
    desToken = desLogin.data.token;

    const sellLogin = await req("/api/auth/login", { method: "POST", body: { email: sellerEmail, password: "Password123!" } });
    assert.equal(sellLogin.status, 200);
    assert.equal(sellLogin.data.redirectTo, "/pages/furniture_owner/dashboard/index.html");
    sellToken = sellLogin.data.token;

    // 8. Cross-role access control & direct HTML URL protection
    assert.equal((await req("/api/designer/overview", { token: custToken })).status, 403);
    assert.equal((await req("/api/seller/overview", { token: custToken })).status, 403);
    assert.equal((await req("/api/seller/overview", { token: desToken })).status, 403);
    assert.equal((await req("/api/designer/overview", { token: sellToken })).status, 403);
    assert.equal((await req("/api/customer/orders", { token: desToken })).status, 403);

    const unauthHtml = await req("/pages/interior_designer/dashboard/index.html");
    assert.equal(unauthHtml.status, 302);
    assert.ok(unauthHtml.headers.get("location").includes("/login/login.html"));

    const custToDesHtml = await req("/pages/interior_designer/dashboard/index.html", { token: custToken });
    assert.equal(custToDesHtml.status, 302);
    assert.ok(custToDesHtml.headers.get("location").includes("/pages/user/home/index.html"));

    const desOwnHtml = await req("/pages/interior_designer/dashboard/index.html", { token: desToken });
    assert.equal(desOwnHtml.status, 200);

    const sellOwnHtml = await req("/pages/furniture_owner/dashboard/index.html", { token: sellToken });
    assert.equal(sellOwnHtml.status, 200);

    // 9. Designer Dashboard workflow: Portfolio, Services, Availability
    const addPort = await req("/api/designer/portfolio", {
        method: "POST",
        token: desToken,
        body: { title: "Minimal Loft", room_category: "Living Room", design_style: "Modern", description: "Clean oak & linen." }
    });
    assert.equal(addPort.status, 201);

    const addSrv = await req("/api/designer/services", {
        method: "POST",
        token: desToken,
        body: { name: "Full Room Makeover", starting_price: 25000, room_category: "Living Room" }
    });
    assert.equal(addSrv.status, 201);

    // 10. Seller Dashboard workflow: Add Product, Update Inventory, Create Offer
    const addProd = await req("/api/seller/products", {
        method: "POST",
        token: sellToken,
        body: { name: "Nordic Oak Sofa", category: "sofa", price: 32000, stock_quantity: 5, material: "Oak & Linen" }
    });
    assert.equal(addProd.status, 201);
    const prodId = addProd.data.id;

    // Verify product appears in public marketplace
    const pubProds = await req("/api/marketplace/products");
    assert.equal(pubProds.status, 200);
    assert.ok(pubProds.data.products.some((p) => p.id === prodId));

    // Verify another seller cannot modify this product
    const regSell2 = await req("/api/auth/register", {
        method: "POST",
        body: { role: "furniture_owner", name: "Seller Two", email: seller2Email, password: "Password123!", phone: "9999999993", store_name: "Store Two", city: "Delhi" }
    });
    setStatus(seller2Email, "approved");
    const sell2Token = regSell2.data.token;
    const crossEditProd = await req(`/api/seller/products/${prodId}`, { method: "PUT", token: sell2Token, body: { price: 1 } });
    assert.equal(crossEditProd.status, 404);

    // 11. Customer -> Designer Request, Consultation, Project Conversion & Messaging
    const desUserId = desLogin.data.user.id;
    const sendReq = await req("/api/customer/requests", {
        method: "POST",
        token: custToken,
        body: { professional_user_id: desUserId, room_type: "Living Room", budget: "200000", requirements: "Need warm modern redesign" }
    });
    assert.equal(sendReq.status, 201);

    const desReqs = await req("/api/designer/requests", { token: desToken });
    assert.equal(desReqs.status, 200);
    assert.equal(desReqs.data.requests.length, 1);

    const convertProj = await req(`/api/designer/requests/${sendReq.data.id}/convert`, { method: "POST", token: desToken, body: {} });
    assert.equal(convertProj.status, 201);

    const custProjects = await req("/api/customer/projects", { token: custToken });
    assert.equal(custProjects.data.projects.length, 1);

    // Messaging & privacy check
    const createConv = await req("/api/messages/conversations", {
        method: "POST",
        token: custToken,
        body: { recipient_id: desUserId, context_type: "designer" }
    });
    assert.equal(createConv.status, 201);
    const convId = createConv.data.conversation.id;

    const sendMsg = await req(`/api/messages/conversations/${convId}`, {
        method: "POST",
        token: custToken,
        body: { content: "Hi, excited to work together!" }
    });
    assert.equal(sendMsg.status, 201);

    // Another user must NOT read this private conversation
    const regDes2 = await req("/api/auth/register", {
        method: "POST",
        body: { role: "interior_designer", name: "Des Two", email: designer2Email, password: "Password123!", phone: "9999999994", professional_title: "Designer", city: "Pune" }
    });
    const snooping = await req(`/api/messages/conversations/${convId}`, { token: regDes2.data.token });
    assert.equal(snooping.status, 403);

    // 12. Customer places order -> Seller receives order & updates status
    const placeOrder = await req("/api/marketplace/orders", {
        method: "POST",
        token: custToken,
        body: { delivery_address: "123 Park Street, Mumbai", items: [{ id: prodId, quantity: 2 }] }
    });
    assert.equal(placeOrder.status, 201);
    assert.equal(placeOrder.data.totalAmount, 64000);

    const sellOrders = await req("/api/seller/orders", { token: sellToken });
    assert.equal(sellOrders.data.orders.length, 1);
    const itemId = sellOrders.data.orders[0].id;

    const updOrder = await req(`/api/seller/orders/${itemId}`, {
        method: "PATCH",
        token: sellToken,
        body: { item_status: "Shipped", tracking_id: "TRK12345" }
    });
    assert.equal(updOrder.status, 200);

    // 13. Logout invalidation & invalid token check
    const logoutRes = await req("/api/auth/logout", { method: "POST", token: custToken });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await req("/api/auth/me", { token: custToken });
    assert.equal(afterLogout.status, 401);

    const invalidTokenRes = await req("/api/auth/me", { token: "nonexistent-token-xyz" });
    assert.equal(invalidTokenRes.status, 401);

    // 14. Expired session test
    const expiredId = `expired-${RUN_ID}`;
    db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)")
        .run(expiredId, desUserId, new Date(Date.now() - 60_000).toISOString());
    const expiredRes = await req("/api/auth/me", { token: expiredId });
    assert.equal(expiredRes.status, 401);
    assert.equal(expiredRes.data.code, "SESSION_EXPIRED");

    console.log("ALL E2E TESTS PASSED SUCCESSFULLY!");
}

run().catch((err) => {
    console.error("E2E TEST FAILED:", err);
    process.exit(1);
});
