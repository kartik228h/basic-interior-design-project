import { apiFetch, logoutUser, resolveAssetUrl, resolveFrontendRoute } from "./auth.js";

let currentUser = null;
let lastGeneratedAiImage = "";
let cachedDesigners = [];

function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (m) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    })[m]);
}

window.decoraOnAiGenerated = function (imageDataUrl) {
    lastGeneratedAiImage = imageDataUrl || "";
    const banner = document.getElementById("ai-reality-banner");
    if (banner) banner.hidden = false;
};

async function initAuthHeader() {
    const loginBtn = document.querySelector(".login-button");
    const { response, data } = await apiFetch("/api/auth/me");
    if (!response.ok || !data.success || !data.user) {
        return;
    }
    currentUser = data.user;

    if (loginBtn) {
        if (currentUser.role === "customer") {
            loginBtn.href = "#customer-hub";
            loginBtn.querySelector("span").textContent = `${currentUser.name.split(" ")[0]} · Hub`;
            loginBtn.addEventListener("click", (e) => {
                e.preventDefault();
                openCustomerHub("designers");
            });

            const navLinks = document.querySelector(".nav-links");
            if (navLinks && !document.getElementById("nav-hub-link")) {
                const li = document.createElement("li");
                li.id = "nav-hub-link";
                li.innerHTML = `<a href="#customer-hub">Designers &amp; Orders</a>`;
                li.querySelector("a").addEventListener("click", (e) => {
                    e.preventDefault();
                    openCustomerHub("designers");
                });
                navLinks.appendChild(li);

                const logoutLi = document.createElement("li");
                logoutLi.innerHTML = `<a href="#" id="customer-logout-link">Logout</a>`;
                logoutLi.querySelector("a").addEventListener("click", (e) => {
                    e.preventDefault();
                    logoutUser();
                });
                navLinks.appendChild(logoutLi);
            }
        } else {
            loginBtn.href = resolveFrontendRoute(data.redirectTo || "/pages/status/index.html");
            loginBtn.querySelector("span").textContent = "My Dashboard";
        }
    }
}

function ensureHubModal() {
    if (document.getElementById("customer-hub-modal")) return;
    const modal = document.createElement("div");
    modal.id = "customer-hub-modal";
    modal.hidden = true;
    modal.style.cssText = "position:fixed;inset:0;z-index:200;background:rgba(15,23,18,0.55);display:grid;place-items:center;padding:20px;";
    modal.innerHTML = `
        <div style="background:#fff;width:min(960px,100%);max-height:88vh;border-radius:16px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.22);">
            <div style="padding:18px 24px;border-bottom:1px solid #dfe4de;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                <div style="display:flex;gap:8px;flex-wrap:wrap;" id="hub-tabs">
                    <button type="button" class="hub-tab active" data-tab="designers">Interior Designers</button>
                    <button type="button" class="hub-tab" data-tab="requests">My Requests</button>
                    <button type="button" class="hub-tab" data-tab="consultations">Consultations</button>
                    <button type="button" class="hub-tab" data-tab="projects">My Projects</button>
                    <button type="button" class="hub-tab" data-tab="orders">My Orders</button>
                    <button type="button" class="hub-tab" data-tab="messages">Messages</button>
                </div>
                <button type="button" id="hub-close" style="border:1px solid #dfe4de;background:#fff;border-radius:8px;padding:7px 14px;cursor:pointer;font-weight:600;">Close</button>
            </div>
            <div id="hub-body" style="padding:24px;overflow-y:auto;flex:1;"></div>
        </div>
    `;
    const style = document.createElement("style");
    style.textContent = `
        .hub-tab { border:1px solid #dfe4de;background:#f7f8f5;color:#1f2923;padding:8px 14px;border-radius:8px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer; }
        .hub-tab.active { background:#31483b;color:#fff;border-color:#31483b; }
        .hub-card { border:1px solid #dfe4de;border-radius:12px;padding:16px;margin-bottom:12px;background:#fff; }
        .hub-btn { padding:8px 14px;border-radius:8px;border:1px solid #dfe4de;background:#fff;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer; }
        .hub-btn-primary { background:#31483b;border-color:#31483b;color:#fff; }
    `;
    document.head.appendChild(style);
    document.body.appendChild(modal);

    modal.querySelector("#hub-close").addEventListener("click", () => {
        modal.hidden = true;
        document.body.style.overflow = "";
    });
    modal.querySelector("#hub-tabs").addEventListener("click", (e) => {
        const btn = e.target.closest(".hub-tab");
        if (!btn) return;
        modal.querySelectorAll(".hub-tab").forEach((t) => t.classList.remove("active"));
        btn.classList.add("active");
        loadHubTab(btn.dataset.tab);
    });
}

async function openCustomerHub(tab = "designers") {
    ensureHubModal();
    const modal = document.getElementById("customer-hub-modal");
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    modal.querySelectorAll(".hub-tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
    loadHubTab(tab);
}

async function loadHubTab(tab) {
    const body = document.getElementById("hub-body");
    body.innerHTML = `<p style="color:#59635c;">Loading...</p>`;

    if (tab === "designers") {
        const { response, data } = await apiFetch("/api/marketplace/designers");
        if (!response.ok) { body.innerHTML = "<p>Could not load designers.</p>"; return; }
        cachedDesigners = data.designers || [];
        if (!cachedDesigners.length) {
            body.innerHTML = `<p style="color:#59635c;">No approved interior designers are listed yet.</p>`;
            return;
        }
        body.innerHTML = cachedDesigners.map((d) => `
            <div class="hub-card" style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center;">
                <div>
                    <h3 style="margin:0 0 4px;">${escapeHtml(d.name)}</h3>
                    <div style="font-size:13px;color:#59635c;">${escapeHtml(d.professional_title || "Interior Designer")} · ${escapeHtml(d.city || "-")} · ${d.years_experience} yrs exp · ★ ${d.avg_rating || "New"}</div>
                    <p style="margin:6px 0 0;font-size:13px;">${escapeHtml(d.short_intro || "")}</p>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button class="hub-btn hub-btn-primary" data-send-req="${d.id}">Send Project Request</button>
                    <button class="hub-btn" data-book-cons="${d.id}">Book Consultation</button>
                    <button class="hub-btn" data-chat-des="${d.id}">Chat</button>
                </div>
            </div>
        `).join("");

        body.querySelectorAll("[data-send-req]").forEach((btn) => {
            btn.addEventListener("click", () => showRequestForm(Number(btn.dataset.sendReq)));
        });
        body.querySelectorAll("[data-book-cons]").forEach((btn) => {
            btn.addEventListener("click", () => showConsultForm(Number(btn.dataset.bookCons)));
        });
        body.querySelectorAll("[data-chat-des]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                if (!currentUser) { window.location.href = resolveFrontendRoute("/login/login.html"); return; }
                const { response: r, data: d } = await apiFetch("/api/messages/conversations", {
                    method: "POST",
                    body: JSON.stringify({ recipient_id: Number(btn.dataset.chatDes), context_type: "designer" })
                });
                if (r.ok && d.conversation) openHubTabMessages(d.conversation.id);
            });
        });
        return;
    }

    if (!currentUser) {
        body.innerHTML = `<p>Please <a href="${resolveFrontendRoute("/login/login.html")}">login as a customer</a> to view your ${tab}.</p>`;
        return;
    }

    if (tab === "requests") {
        const { data } = await apiFetch("/api/customer/requests");
        const list = data.requests || [];
        body.innerHTML = list.length ? list.map((r) => `
            <div class="hub-card">
                <div style="display:flex;justify-content:space-between;">
                    <strong>${escapeHtml(r.designer_name || r.architect_name || "Designer")}</strong>
                    <span style="font-size:12px;font-weight:700;">${escapeHtml(r.status)}</span>
                </div>
                <p style="margin:6px 0 0;font-size:13px;">${escapeHtml(r.requirements)}</p>
            </div>
        `).join("") : `<p style="color:#59635c;">No project requests sent yet.</p>`;
    } else if (tab === "consultations") {
        const { data } = await apiFetch("/api/customer/consultations");
        const list = data.consultations || [];
        body.innerHTML = list.length ? list.map((c) => `
            <div class="hub-card" style="display:flex;justify-content:space-between;">
                <div><strong>${escapeHtml(c.designer_name)}</strong><br><small>${escapeHtml(c.consultation_date)} at ${escapeHtml(c.consultation_time)} (${escapeHtml(c.consultation_type)})</small></div>
                <strong>${escapeHtml(c.status)}</strong>
            </div>
        `).join("") : `<p style="color:#59635c;">No consultations booked yet.</p>`;
    } else if (tab === "projects") {
        const { data } = await apiFetch("/api/customer/projects");
        const list = data.projects || [];
        body.innerHTML = list.length ? list.map((p) => `
            <div class="hub-card">
                <div style="display:flex;justify-content:space-between;">
                    <strong>${escapeHtml(p.title)}</strong>
                    <span style="font-size:12px;font-weight:700;color:#31483b;">Stage: ${escapeHtml(p.current_stage)}</span>
                </div>
                <p style="margin:6px 0 0;font-size:13px;">Designer: ${escapeHtml(p.designer_name)} · ${escapeHtml(p.description)}</p>
            </div>
        `).join("") : `<p style="color:#59635c;">No active design projects yet.</p>`;
    } else if (tab === "orders") {
        const { data } = await apiFetch("/api/customer/orders");
        const list = data.orders || [];
        body.innerHTML = list.length ? list.map((o) => `
            <div class="hub-card">
                <div style="display:flex;justify-content:space-between;">
                    <strong>Order #${o.id} · ₹${Number(o.total_amount).toLocaleString("en-IN")}</strong>
                    <small>${escapeHtml(o.created_at)}</small>
                </div>
                <div style="margin-top:8px;font-size:13px;">
                    ${o.items.map((i) => `<div>${escapeHtml(i.product_name)} × ${i.quantity} — <strong>${escapeHtml(i.item_status)}</strong> ${i.tracking_id ? `(Tracking: ${escapeHtml(i.tracking_id)})` : ""}</div>`).join("")}
                </div>
            </div>
        `).join("") : `<p style="color:#59635c;">No furniture orders yet.</p>`;
    } else if (tab === "messages") {
        openHubTabMessages();
    }
}

function showRequestForm(designerId) {
    if (!currentUser) { window.location.href = resolveFrontendRoute("/login/login.html"); return; }
    const body = document.getElementById("hub-body");
    body.innerHTML = `
        <h3>Send Project Request</h3>
        <form id="hub-req-form" style="display:grid;gap:12px;max-width:520px;">
            <input id="hr-room" placeholder="Room type (e.g. Living Room)" required style="padding:10px;border:1px solid #dfe4de;border-radius:8px;">
            <input id="hr-style" placeholder="Preferred style (e.g. Modern)" style="padding:10px;border:1px solid #dfe4de;border-radius:8px;">
            <input id="hr-budget" placeholder="Estimated budget (e.g. ₹1,50,000)" style="padding:10px;border:1px solid #dfe4de;border-radius:8px;">
            <textarea id="hr-req" rows="4" placeholder="Describe your requirements..." required style="padding:10px;border:1px solid #dfe4de;border-radius:8px;"></textarea>
            ${lastGeneratedAiImage ? `<label style="font-size:13px;"><input type="checkbox" id="hr-attach-ai" checked> Attach my AI-generated room design</label>` : ""}
            <div style="display:flex;gap:8px;">
                <button type="submit" class="hub-btn hub-btn-primary">Send Request</button>
                <button type="button" class="hub-btn" id="hr-back">Back</button>
            </div>
        </form>
    `;
    document.getElementById("hr-back").addEventListener("click", () => loadHubTab("designers"));
    document.getElementById("hub-req-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const attachAi = document.getElementById("hr-attach-ai")?.checked;
        const { response, data } = await apiFetch("/api/customer/requests", {
            method: "POST",
            body: JSON.stringify({
                professional_user_id: designerId,
                room_type: document.getElementById("hr-room").value,
                preferred_style: document.getElementById("hr-style").value,
                budget: document.getElementById("hr-budget").value,
                requirements: document.getElementById("hr-req").value,
                ai_generated_image: attachAi ? lastGeneratedAiImage : ""
            })
        });
        if (response.ok) { alert("Project request sent!"); loadHubTab("requests"); }
        else alert(data.message || "Could not send request.");
    });
}

function showConsultForm(designerId) {
    if (!currentUser) { window.location.href = resolveFrontendRoute("/login/login.html"); return; }
    const body = document.getElementById("hub-body");
    body.innerHTML = `
        <h3>Book Consultation</h3>
        <form id="hub-cons-form" style="display:grid;gap:12px;max-width:480px;">
            <input type="date" id="hc-date" required style="padding:10px;border:1px solid #dfe4de;border-radius:8px;">
            <input type="time" id="hc-time" value="11:00" required style="padding:10px;border:1px solid #dfe4de;border-radius:8px;">
            <select id="hc-type" style="padding:10px;border:1px solid #dfe4de;border-radius:8px;">
                <option value="Online">Online</option>
                <option value="In-person">In-person</option>
            </select>
            <textarea id="hc-req" rows="3" placeholder="What would you like to discuss?" style="padding:10px;border:1px solid #dfe4de;border-radius:8px;"></textarea>
            <div style="display:flex;gap:8px;">
                <button type="submit" class="hub-btn hub-btn-primary">Request Consultation</button>
                <button type="button" class="hub-btn" id="hc-back">Back</button>
            </div>
        </form>
    `;
    document.getElementById("hc-back").addEventListener("click", () => loadHubTab("designers"));
    document.getElementById("hub-cons-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const { response, data } = await apiFetch("/api/customer/consultations", {
            method: "POST",
            body: JSON.stringify({
                designer_user_id: designerId,
                consultation_date: document.getElementById("hc-date").value,
                consultation_time: document.getElementById("hc-time").value,
                consultation_type: document.getElementById("hc-type").value,
                requirements: document.getElementById("hc-req").value
            })
        });
        if (response.ok) { alert("Consultation requested!"); loadHubTab("consultations"); }
        else alert(data.message || "Could not book consultation.");
    });
}

async function openHubTabMessages(preselectConvId = null) {
    const body = document.getElementById("hub-body");
    const { data } = await apiFetch("/api/messages/conversations");
    const convs = data.conversations || [];
    if (!convs.length) {
        body.innerHTML = `<p style="color:#59635c;">No conversations yet. Start a chat from the Interior Designers tab.</p>`;
        return;
    }
    const activeId = preselectConvId || convs[0].id;
    const { data: msgData } = await apiFetch(`/api/messages/conversations/${activeId}`);
    body.innerHTML = `
        <div style="display:grid;grid-template-columns:220px 1fr;gap:16px;">
            <div>
                ${convs.map((c) => `<button class="hub-card" data-c="${c.id}" style="width:100%;text-align:left;cursor:pointer;${c.id === activeId ? "border-color:#31483b;background:#eef2ef;" : ""}"><strong>${escapeHtml(c.other_user_name)}</strong><br><small>${escapeHtml(c.other_user_role)}</small></button>`).join("")}
            </div>
            <div style="display:flex;flex-direction:column;height:360px;border:1px solid #dfe4de;border-radius:12px;padding:12px;">
                <div style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">
                    ${(msgData.messages || []).map((m) => `<div style="align-self:${m.sender_id === currentUser.id ? "flex-end" : "flex-start"};background:${m.sender_id === currentUser.id ? "#31483b" : "#f1f3f0"};color:${m.sender_id === currentUser.id ? "#fff" : "#1f2923"};padding:8px 12px;border-radius:10px;max-width:75%;font-size:13px;">${escapeHtml(m.content)}</div>`).join("")}
                </div>
                <form id="hub-msg-send" style="display:flex;gap:8px;margin-top:10px;">
                    <input id="hub-msg-input" placeholder="Type a message..." style="flex:1;padding:8px 12px;border:1px solid #dfe4de;border-radius:8px;">
                    <button type="submit" class="hub-btn hub-btn-primary">Send</button>
                </form>
            </div>
        </div>
    `;
    body.querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => openHubTabMessages(Number(b.dataset.c))));
    document.getElementById("hub-msg-send").addEventListener("submit", async (e) => {
        e.preventDefault();
        const val = document.getElementById("hub-msg-input").value.trim();
        if (!val) return;
        await apiFetch(`/api/messages/conversations/${activeId}`, { method: "POST", body: JSON.stringify({ content: val }) });
        openHubTabMessages(activeId);
    });
}

document.addEventListener("DOMContentLoaded", () => {
    initAuthHeader();
    document.getElementById("btn-find-designer")?.addEventListener("click", () => openCustomerHub("designers"));
    document.getElementById("btn-share-design")?.addEventListener("click", () => openCustomerHub("designers"));
    document.getElementById("btn-book-consult")?.addEventListener("click", () => openCustomerHub("designers"));
});
