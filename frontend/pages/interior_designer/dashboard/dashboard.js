import { apiFetch, requireDashboardSession, logoutUser, resolveAssetUrl } from "../../../shared/auth.js";

const PROJECT_STAGES = [
    "Initial Consultation",
    "Requirement Gathering",
    "Design Planning",
    "Design Approval",
    "Execution",
    "Final Review",
    "Project Completed"
];

let currentUser = null;
let activeConversationId = null;
let allConversations = [];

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
        profile: loadProfile,
        portfolio: loadPortfolio,
        requests: loadRequests,
        messages: loadConversations,
        consultations: loadConsultations,
        projects: loadProjects,
        services: loadServices,
        availability: loadAvailability,
        reviews: loadReviews,
        notifications: loadNotifications
    };
    if (loaders[panelName]) loaders[panelName]();
}

async function loadOverview() {
    const { response, data } = await apiFetch("/api/designer/overview");
    if (!response.ok || !data.success) return;

    const s = data.stats;
    document.getElementById("overview-stats").innerHTML = [
        ["Profile Views", s.profileViews],
        ["Total Inquiries", s.totalInquiries],
        ["Pending Requests", s.pendingRequests],
        ["Confirmed Consultations", s.confirmedConsultations],
        ["Active Projects", s.activeProjects],
        ["Completed Projects", s.completedProjects],
        ["Average Rating", s.reviewCount ? `${s.averageRating} ★ (${s.reviewCount})` : "No reviews yet"]
    ].map(([label, val]) => `
        <div class="stat-card">
            <div class="stat-label">${label}</div>
            <div class="stat-value">${val}</div>
        </div>
    `).join("");

    const reqBadge = document.getElementById("badge-requests");
    reqBadge.textContent = s.pendingRequests;
    reqBadge.hidden = s.pendingRequests === 0;

    const msgBox = document.getElementById("overview-messages");
    if (data.recentMessages.length) {
        msgBox.className = "";
        msgBox.innerHTML = data.recentMessages.map((m) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--dash-border);">
                <strong>${escapeHtml(m.sender_name)}</strong>
                <p style="margin:4px 0 0;color:var(--dash-muted);font-size:13px;">${escapeHtml(m.content)}</p>
            </div>
        `).join("");
    } else {
        msgBox.className = "empty-box";
        msgBox.textContent = "No recent messages.";
    }

    const consBox = document.getElementById("overview-consultations");
    if (data.upcomingConsultations.length) {
        consBox.className = "";
        consBox.innerHTML = data.upcomingConsultations.map((c) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--dash-border);display:flex;justify-content:space-between;align-items:center;">
                <div>
                    <strong>${escapeHtml(c.customer_name)}</strong>
                    <div style="font-size:13px;color:var(--dash-muted);">${escapeHtml(c.consultation_date)} · ${escapeHtml(c.consultation_time)} (${escapeHtml(c.consultation_type)})</div>
                </div>
                <span class="pill">${escapeHtml(c.status)}</span>
            </div>
        `).join("");
    } else {
        consBox.className = "empty-box";
        consBox.textContent = "No upcoming consultations.";
    }
}

async function loadProfile() {
    const { response, data } = await apiFetch("/api/designer/profile");
    if (!response.ok || !data.success) return;
    const p = data.profile;
    document.getElementById("prof-name").value = p.full_name || "";
    document.getElementById("prof-title").value = p.professional_title || "";
    document.getElementById("prof-email").value = p.email || "";
    document.getElementById("prof-phone").value = p.phone || "";
    document.getElementById("prof-city").value = p.city || "";
    document.getElementById("prof-location").value = p.location || "";
    document.getElementById("prof-exp").value = p.years_experience ?? 0;
    document.getElementById("prof-qual").value = p.qualifications || "";
    document.getElementById("prof-cert").value = p.certifications || "";
    document.getElementById("prof-lang").value = (p.languages || []).join(", ");
    document.getElementById("prof-spec").value = (p.specializations || []).join(", ");
    document.getElementById("prof-styles").value = (p.design_styles || []).join(", ");
    document.getElementById("prof-photo").value = p.profile_photo || "";
    document.getElementById("prof-intro").value = p.short_intro || "";
    document.getElementById("prof-bio").value = p.biography || "";
}

document.getElementById("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
        const uploadedPhoto = await uploadFileInput(document.getElementById("prof-photo-file"));
        const payload = {
            full_name: document.getElementById("prof-name").value,
            professional_title: document.getElementById("prof-title").value,
            phone: document.getElementById("prof-phone").value,
            city: document.getElementById("prof-city").value,
            location: document.getElementById("prof-location").value,
            years_experience: Number(document.getElementById("prof-exp").value) || 0,
            qualifications: document.getElementById("prof-qual").value,
            certifications: document.getElementById("prof-cert").value,
            languages: document.getElementById("prof-lang").value,
            specializations: document.getElementById("prof-spec").value,
            design_styles: document.getElementById("prof-styles").value,
            profile_photo: uploadedPhoto || document.getElementById("prof-photo").value,
            short_intro: document.getElementById("prof-intro").value,
            biography: document.getElementById("prof-bio").value
        };
        const { response, data } = await apiFetch("/api/designer/profile", {
            method: "PUT",
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(data.message);
        document.getElementById("user-display-name").textContent = payload.full_name;
        showToast("Profile updated successfully.");
    } catch (err) {
        showToast(err.message || "Failed to update profile.", true);
    }
});

async function loadPortfolio() {
    const { response, data } = await apiFetch("/api/designer/portfolio");
    if (!response.ok || !data.success) return;
    const grid = document.getElementById("portfolio-grid");
    if (!data.items.length) {
        grid.innerHTML = `<div class="card empty-box" style="grid-column:1/-1;">No portfolio projects yet. Add your first project above!</div>`;
        return;
    }
    grid.innerHTML = data.items.map((item) => {
        const img = resolveAssetUrl(item.images?.[0] || item.after_image || "../../../asset/IMAGES/home_image/DECORA_IMAGE_AI.png");
        return `
            <article class="card portfolio-card">
                <img src="${escapeHtml(img)}" alt="${escapeHtml(item.title)}">
                <h3 style="margin:12px 0 4px;">${escapeHtml(item.title)}</h3>
                <p style="margin:0 0 8px;color:var(--dash-muted);font-size:13px;">${escapeHtml(item.room_category)} · ${escapeHtml(item.design_style)}</p>
                <p style="margin:0 0 12px;font-size:13px;">${escapeHtml(item.description)}</p>
                <button class="btn btn-danger btn-sm" data-del-port="${item.id}">Delete</button>
            </article>
        `;
    }).join("");

    grid.querySelectorAll("[data-del-port]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const { response: r } = await apiFetch(`/api/designer/portfolio/${btn.dataset.delPort}`, { method: "DELETE" });
            if (r.ok) { showToast("Portfolio entry deleted."); loadPortfolio(); }
        });
    });
}

document.getElementById("portfolio-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
        const uploadedUrl = await uploadFileInput(document.getElementById("port-image-file"));
        const imgUrl = uploadedUrl || document.getElementById("port-image").value.trim();
        const payload = {
            title: document.getElementById("port-title").value,
            room_category: document.getElementById("port-room").value,
            design_style: document.getElementById("port-style").value,
            location: document.getElementById("port-location").value,
            completion_date: document.getElementById("port-date").value,
            images: imgUrl ? [imgUrl] : [],
            before_image: document.getElementById("port-before").value,
            after_image: document.getElementById("port-after").value,
            description: document.getElementById("port-desc").value
        };
        const { response, data } = await apiFetch("/api/designer/portfolio", {
            method: "POST",
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(data.message);
        e.target.reset();
        showToast("Portfolio project added.");
        loadPortfolio();
    } catch (err) {
        showToast(err.message || "Could not add portfolio project.", true);
    }
});

async function loadRequests() {
    const { response, data } = await apiFetch("/api/designer/requests");
    if (!response.ok || !data.success) return;
    const container = document.getElementById("requests-container");
    if (!data.requests.length) {
        container.innerHTML = `<div class="empty-box">No client requests yet.</div>`;
        return;
    }

    container.innerHTML = `
        <table>
            <thead>
                <tr><th>Client</th><th>Room / Style</th><th>Budget</th><th>Requirements</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
                ${data.requests.map((r) => `
                    <tr>
                        <td><strong>${escapeHtml(r.customer_name)}</strong><br><small>${escapeHtml(r.customer_email)}</small></td>
                        <td>${escapeHtml(r.room_type || "-")} · ${escapeHtml(r.preferred_style || "-")}</td>
                        <td>${escapeHtml(r.budget || "-")}</td>
                        <td style="max-width:260px;">
                            ${escapeHtml(r.requirements)}
                            ${r.ai_generated_image ? `<div><a href="${escapeHtml(resolveAssetUrl(r.ai_generated_image))}" target="_blank" style="font-size:12px;">View AI Design</a></div>` : ""}
                        </td>
                        <td><span class="pill">${escapeHtml(r.status)}</span></td>
                        <td>
                            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                <button class="btn btn-sm btn-primary" data-req-status="Accepted" data-id="${r.id}">Accept</button>
                                <button class="btn btn-sm" data-req-chat="${r.customer_user_id}">Message</button>
                                <button class="btn btn-sm" data-req-convert="${r.id}">Convert to Project</button>
                                <button class="btn btn-sm btn-danger" data-req-status="Rejected" data-id="${r.id}">Reject</button>
                            </div>
                        </td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;

    container.querySelectorAll("[data-req-status]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const { response: r, data: d } = await apiFetch(`/api/designer/requests/${btn.dataset.id}`, {
                method: "PATCH",
                body: JSON.stringify({ status: btn.dataset.reqStatus })
            });
            if (r.ok) { showToast(`Request marked ${btn.dataset.reqStatus}.`); loadRequests(); }
            else showToast(d.message || "Update failed", true);
        });
    });

    container.querySelectorAll("[data-req-convert]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const { response: r, data: d } = await apiFetch(`/api/designer/requests/${btn.dataset.reqConvert}/convert`, {
                method: "POST",
                body: JSON.stringify({})
            });
            if (r.ok) { showToast("Converted to project!"); loadRequests(); }
            else showToast(d.message || "Failed to convert", true);
        });
    });

    container.querySelectorAll("[data-req-chat]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const { response: r, data: d } = await apiFetch("/api/messages/conversations", {
                method: "POST",
                body: JSON.stringify({ recipient_id: Number(btn.dataset.reqChat), context_type: "designer" })
            });
            if (r.ok && d.conversation) {
                activeConversationId = d.conversation.id;
                switchPanel("messages");
            }
        });
    });
}

async function loadConversations() {
    const { response, data } = await apiFetch("/api/messages/conversations");
    if (!response.ok || !data.success) return;
    allConversations = data.conversations || [];
    renderConversationList();
    if (activeConversationId) {
        openConversation(activeConversationId);
    }
}

function renderConversationList(filter = "") {
    const list = document.getElementById("chat-threads");
    const filtered = allConversations.filter((c) => c.other_user_name.toLowerCase().includes(filter.toLowerCase()));
    if (!filtered.length) {
        list.innerHTML = `<div class="empty-box">No conversations found.</div>`;
        return;
    }
    list.innerHTML = filtered.map((c) => `
        <button class="chat-thread-btn ${c.id === activeConversationId ? "active" : ""}" data-conv="${c.id}">
            <div style="display:flex;justify-content:space-between;">
                <strong>${escapeHtml(c.other_user_name)}</strong>
                ${c.unread_count ? `<span class="nav-badge">${c.unread_count}</span>` : ""}
            </div>
            <div style="font-size:12px;color:var(--dash-muted);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(c.last_message || "Start chatting...")}
            </div>
        </button>
    `).join("");

    list.querySelectorAll("[data-conv]").forEach((btn) => {
        btn.addEventListener("click", () => openConversation(Number(btn.dataset.conv)));
    });
}

document.getElementById("chat-search-input").addEventListener("input", (e) => {
    renderConversationList(e.target.value);
});

async function openConversation(convId) {
    activeConversationId = convId;
    renderConversationList(document.getElementById("chat-search-input").value);
    const { response, data } = await apiFetch(`/api/messages/conversations/${convId}`);
    if (!response.ok || !data.success) return;

    const meta = allConversations.find((c) => c.id === convId);
    document.getElementById("active-chat-title").textContent = meta ? `${meta.other_user_name} (${meta.other_user_role})` : "Conversation";
    document.getElementById("chat-compose-form").hidden = false;

    const msgContainer = document.getElementById("chat-messages");
    if (!data.messages.length) {
        msgContainer.innerHTML = `<div class="empty-box">No messages yet. Say hello!</div>`;
    } else {
        msgContainer.innerHTML = data.messages.map((m) => `
            <div class="msg-bubble ${m.sender_id === currentUser.id ? "mine" : "theirs"}">
                <div>${escapeHtml(m.content)}</div>
                ${m.attachment_url ? `<div style="margin-top:6px;"><a href="${escapeHtml(resolveAssetUrl(m.attachment_url))}" target="_blank" style="color:inherit;text-decoration:underline;">View Attachment</a></div>` : ""}
                <div class="msg-meta">${escapeHtml(m.created_at)}</div>
            </div>
        `).join("");
        msgContainer.scrollTop = msgContainer.scrollHeight;
    }
}

document.getElementById("chat-compose-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeConversationId) return;
    const input = document.getElementById("chat-input");
    const fileInput = document.getElementById("chat-file");
    try {
        const attachmentUrl = await uploadFileInput(fileInput);
        const content = input.value.trim();
        if (!content && !attachmentUrl) return;
        const { response, data } = await apiFetch(`/api/messages/conversations/${activeConversationId}`, {
            method: "POST",
            body: JSON.stringify({ content, attachment_url: attachmentUrl })
        });
        if (!response.ok) throw new Error(data.message);
        input.value = "";
        fileInput.value = "";
        openConversation(activeConversationId);
    } catch (err) {
        showToast(err.message || "Failed to send message.", true);
    }
});

async function loadConsultations() {
    const { response, data } = await apiFetch("/api/designer/consultations");
    if (!response.ok || !data.success) return;
    const container = document.getElementById("consultations-container");
    if (!data.consultations.length) {
        container.innerHTML = `<div class="empty-box">No consultation bookings yet.</div>`;
        return;
    }
    container.innerHTML = `
        <table>
            <thead><tr><th>Customer</th><th>Date & Time</th><th>Type</th><th>Requirements</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
                ${data.consultations.map((c) => `
                    <tr>
                        <td><strong>${escapeHtml(c.customer_name)}</strong><br><small>${escapeHtml(c.customer_email)}</small></td>
                        <td>${escapeHtml(c.consultation_date)}<br><small>${escapeHtml(c.consultation_time)}</small></td>
                        <td>${escapeHtml(c.consultation_type)}</td>
                        <td>${escapeHtml(c.requirements || "-")}</td>
                        <td><span class="pill">${escapeHtml(c.status)}</span></td>
                        <td>
                            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                <button class="btn btn-sm btn-primary" data-cons="Confirmed" data-id="${c.id}">Confirm</button>
                                <button class="btn btn-sm" data-cons="Completed" data-id="${c.id}">Complete</button>
                                <button class="btn btn-sm btn-danger" data-cons="Cancelled" data-id="${c.id}">Cancel</button>
                            </div>
                        </td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
    container.querySelectorAll("[data-cons]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const { response: r, data: d } = await apiFetch(`/api/designer/consultations/${btn.dataset.id}`, {
                method: "PATCH",
                body: JSON.stringify({ status: btn.dataset.cons })
            });
            if (r.ok) { showToast(`Consultation ${btn.dataset.cons}.`); loadConsultations(); }
            else showToast(d.message || "Could not update consultation.", true);
        });
    });
}

async function loadProjects() {
    const { response, data } = await apiFetch("/api/designer/projects");
    if (!response.ok || !data.success) return;
    const container = document.getElementById("projects-container");
    if (!data.projects.length) {
        container.innerHTML = `<div class="empty-box">No projects yet. Convert an accepted client request to create a project.</div>`;
        return;
    }
    container.innerHTML = data.projects.map((p) => `
        <div class="card" style="margin-bottom:14px;">
            <div class="card-header">
                <div>
                    <h3>#${p.id} · ${escapeHtml(p.title)}</h3>
                    <small style="color:var(--dash-muted);">Client: ${escapeHtml(p.customer_name)} · Room: ${escapeHtml(p.room_type || "-")} · Budget: ${escapeHtml(p.budget || "-")}</small>
                </div>
                <span class="pill ${p.status === "Completed" ? "success" : ""}">${escapeHtml(p.current_stage)}</span>
            </div>
            <p style="font-size:14px;margin:0 0 12px;">${escapeHtml(p.description)}</p>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <select data-stage-select="${p.id}" style="padding:8px 10px;border:1px solid var(--dash-border);border-radius:8px;">
                    ${PROJECT_STAGES.map((st) => `<option value="${st}" ${st === p.current_stage ? "selected" : ""}>${st}</option>`).join("")}
                </select>
                <button class="btn btn-sm btn-primary" data-save-project="${p.id}">Update Stage</button>
            </div>
        </div>
    `).join("");

    container.querySelectorAll("[data-save-project]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.saveProject;
            const stage = container.querySelector(`[data-stage-select="${id}"]`).value;
            const { response: r } = await apiFetch(`/api/designer/projects/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ current_stage: stage })
            });
            if (r.ok) { showToast("Project stage updated."); loadProjects(); }
        });
    });
}

async function loadServices() {
    const { response, data } = await apiFetch("/api/designer/services");
    if (!response.ok || !data.success) return;
    const grid = document.getElementById("services-grid");
    if (!data.services.length) {
        grid.innerHTML = `<div class="card empty-box" style="grid-column:1/-1;">No service packages added yet.</div>`;
        return;
    }
    grid.innerHTML = data.services.map((s) => `
        <article class="card">
            <h3 style="margin:0 0 6px;">${escapeHtml(s.name)}</h3>
            <p style="margin:0 0 8px;font-weight:700;color:var(--dash-primary);">Starting ₹${Number(s.starting_price).toLocaleString("en-IN")}</p>
            <p style="margin:0 0 8px;font-size:13px;color:var(--dash-muted);">${escapeHtml(s.room_category)} · ${escapeHtml(s.delivery_time)}</p>
            <p style="margin:0 0 12px;font-size:13px;">${escapeHtml(s.description)}</p>
            <button class="btn btn-sm btn-danger" data-del-srv="${s.id}">Delete</button>
        </article>
    `).join("");
    grid.querySelectorAll("[data-del-srv]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const { response: r } = await apiFetch(`/api/designer/services/${btn.dataset.delSrv}`, { method: "DELETE" });
            if (r.ok) { showToast("Service deleted."); loadServices(); }
        });
    });
}

document.getElementById("service-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { response, data } = await apiFetch("/api/designer/services", {
        method: "POST",
        body: JSON.stringify({
            name: document.getElementById("srv-name").value,
            room_category: document.getElementById("srv-room").value,
            service_type: document.getElementById("srv-type").value,
            starting_price: Number(document.getElementById("srv-price").value),
            delivery_time: document.getElementById("srv-delivery").value,
            included_features: document.getElementById("srv-features").value,
            description: document.getElementById("srv-desc").value
        })
    });
    if (response.ok) { e.target.reset(); showToast("Service added."); loadServices(); }
    else showToast(data.message || "Error adding service", true);
});

async function loadAvailability() {
    const { response, data } = await apiFetch("/api/designer/availability");
    if (!response.ok || !data.success) return;
    const a = data.availability || {};
    document.getElementById("avail-days").value = (a.days || []).join(", ");
    document.getElementById("avail-start").value = a.startHour || "10:00";
    document.getElementById("avail-end").value = a.endHour || "18:00";
    document.getElementById("avail-slot").value = a.slotDuration || 60;
    document.getElementById("avail-unavail").value = (a.unavailableDates || []).join(", ");
    document.getElementById("avail-leave").checked = Boolean(a.onLeave);
}

document.getElementById("availability-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
        days: document.getElementById("avail-days").value.split(",").map((s) => s.trim()).filter(Boolean),
        startHour: document.getElementById("avail-start").value,
        endHour: document.getElementById("avail-end").value,
        slotDuration: Number(document.getElementById("avail-slot").value) || 60,
        unavailableDates: document.getElementById("avail-unavail").value.split(",").map((s) => s.trim()).filter(Boolean),
        onLeave: document.getElementById("avail-leave").checked
    };
    const { response } = await apiFetch("/api/designer/availability", { method: "PUT", body: JSON.stringify(payload) });
    if (response.ok) showToast("Availability saved.");
});

async function loadReviews() {
    const { response, data } = await apiFetch("/api/designer/reviews");
    if (!response.ok || !data.success) return;
    const container = document.getElementById("reviews-container");
    if (!data.reviews.length) {
        container.innerHTML = `<div class="empty-box">No customer reviews yet.</div>`;
        return;
    }
    container.innerHTML = data.reviews.map((r) => `
        <div style="padding:14px 0;border-bottom:1px solid var(--dash-border);">
            <strong>${escapeHtml(r.reviewer_name)}</strong> · <span>${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span>
            <p style="margin:6px 0;">${escapeHtml(r.comment)}</p>
            ${r.reply ? `<div style="background:#f7f8f5;padding:10px;border-radius:8px;font-size:13px;"><strong>Your reply:</strong> ${escapeHtml(r.reply)}</div>` : `
                <div style="display:flex;gap:8px;margin-top:8px;">
                    <input type="text" placeholder="Write a response..." data-reply-input="${r.id}" style="flex:1;padding:8px;border:1px solid var(--dash-border);border-radius:6px;">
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
            const { response: res } = await apiFetch(`/api/designer/reviews/${id}/reply`, {
                method: "POST",
                body: JSON.stringify({ reply })
            });
            if (res.ok) { showToast("Reply posted."); loadReviews(); }
        });
    });
}

async function loadNotifications() {
    const { response, data } = await apiFetch("/api/notifications");
    if (!response.ok || !data.success) return;
    const unread = data.notifications.filter((n) => !n.is_read).length;
    const badge = document.getElementById("badge-notif");
    badge.textContent = unread;
    badge.hidden = unread === 0;

    const container = document.getElementById("notifications-container");
    if (!data.notifications.length) {
        container.innerHTML = `<div class="empty-box">No notifications.</div>`;
        return;
    }
    container.innerHTML = data.notifications.map((n) => `
        <div style="padding:12px 0;border-bottom:1px solid var(--dash-border);opacity:${n.is_read ? 0.65 : 1};">
            <strong>${escapeHtml(n.title)}</strong>
            <p style="margin:4px 0 0;font-size:13px;color:var(--dash-muted);">${escapeHtml(n.message)} · ${escapeHtml(n.created_at)}</p>
        </div>
    `).join("");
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
    currentUser = await requireDashboardSession("interior_designer");
    if (!currentUser) return;
    document.getElementById("user-display-name").textContent = currentUser.name;
    document.getElementById("settings-summary").textContent =
        `Signed in as ${currentUser.name} (${currentUser.email}) · Role: Interior Designer · Status: ${currentUser.approval_status}`;
    loadOverview();
    loadNotifications();
})();
