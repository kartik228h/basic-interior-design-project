import { apiFetch, setStoredToken, resolveFrontendRoute } from "../shared/auth.js";

const authBox = document.getElementById("auth-box");
const authAlert = document.getElementById("auth-alert");
const loginView = document.getElementById("login-view");
const registerView = document.getElementById("register-view");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const showSignupLink = document.getElementById("show-signup");
const showLoginLink = document.getElementById("show-login");
const rolePills = document.querySelectorAll(".role-pill");
const designerFields = document.getElementById("designer-fields");
const sellerFields = document.getElementById("seller-fields");
const regNameLabel = document.getElementById("reg-name-label");
const regPhoneInput = document.getElementById("reg-phone");

let selectedRole = "customer";
let loginRole = "customer";

function showAlert(message, type = "error") {
    authAlert.textContent = message;
    authAlert.className = `auth-alert${type === "info" ? " info" : ""}`;
    authAlert.hidden = !message;
}

function setMode(mode) {
    showAlert("");
    const isRegister = mode === "register";
    loginView.hidden = isRegister;
    registerView.hidden = !isRegister;
    authBox.classList.toggle("register-mode", isRegister);
}

function updateRoleFields(role) {
    selectedRole = role;
    rolePills.forEach((pill) => {
        pill.classList.toggle("active", pill.dataset.role === role);
    });
    designerFields.hidden = role !== "interior_designer";
    sellerFields.hidden = role !== "furniture_owner";

    regNameLabel.textContent = role === "furniture_owner" ? "Owner name" : "Full name";
    regPhoneInput.required = role !== "customer";
    document.getElementById("reg-prof-title").required = role === "interior_designer";
    document.getElementById("reg-designer-city").required = role === "interior_designer";
    document.getElementById("reg-specializations").required = role === "interior_designer";
    document.getElementById("reg-store-name").required = role === "furniture_owner";
    document.getElementById("reg-seller-city").required = role === "furniture_owner";
}

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("expired") === "1") {
    showAlert("Your session expired. Please login again.");
} else if (urlParams.get("auth") === "required") {
    showAlert("Please login to access that page.");
} else if (urlParams.get("mode") === "register") {
    setMode("register");
}

showSignupLink.addEventListener("click", (e) => {
    e.preventDefault();
    setMode("register");
});

showLoginLink.addEventListener("click", (e) => {
    e.preventDefault();
    setMode("login");
});

rolePills.forEach((pill) => {
    pill.addEventListener("click", () => updateRoleFields(pill.dataset.role));
});

document.querySelectorAll("[data-login-role]").forEach((pill) => {
    pill.addEventListener("click", () => {
        loginRole = pill.dataset.loginRole;
        document.querySelectorAll("[data-login-role]").forEach((item) => item.classList.toggle("active", item === pill));
    });
});

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showAlert("");

    const submitBtn = document.getElementById("login-submit");
    submitBtn.disabled = true;
    submitBtn.textContent = "Signing in...";

    try {
        const email = document.getElementById("login-email").value.trim();
        const password = document.getElementById("login-password").value;

        const { response, data } = await apiFetch("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ email, password, role: loginRole })
        });

        if (!response.ok || !data.success) {
            showAlert(data.message || "Invalid email or password.");
            return;
        }

        if (data.token) {
            setStoredToken(data.token);
        }

        window.location.href = resolveFrontendRoute(data.redirectTo || "/pages/user/home/index.html");
    } catch {
        showAlert("Cannot reach the Decora server. Make sure the backend is running on port 5000.");
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Login";
    }
});

registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showAlert("");

    const submitBtn = document.getElementById("register-submit");
    submitBtn.disabled = true;
    submitBtn.textContent = "Creating account...";

    try {
        const payload = {
            role: selectedRole,
            name: document.getElementById("reg-name").value.trim(),
            email: document.getElementById("reg-email").value.trim(),
            password: document.getElementById("reg-password").value,
            phone: document.getElementById("reg-phone").value.trim()
        };

        if (selectedRole === "interior_designer") {
            payload.professional_title = document.getElementById("reg-prof-title").value.trim();
            payload.city = document.getElementById("reg-designer-city").value.trim();
            payload.years_experience = document.getElementById("reg-experience").value;
            payload.location = document.getElementById("reg-location").value.trim();
            payload.qualifications = document.getElementById("reg-qualifications").value.trim();
            payload.specializations = document.getElementById("reg-specializations").value.trim();
            payload.short_intro = document.getElementById("reg-intro").value.trim();
        } else if (selectedRole === "furniture_owner") {
            payload.store_name = document.getElementById("reg-store-name").value.trim();
            payload.business_type = document.getElementById("reg-business-type").value;
            payload.city = document.getElementById("reg-seller-city").value.trim();
            payload.business_address = document.getElementById("reg-business-address").value.trim();
            payload.business_description = document.getElementById("reg-business-desc").value.trim();
        }

        const { response, data } = await apiFetch("/api/auth/register", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        if (!response.ok || !data.success) {
            showAlert(data.message || "Registration failed.");
            return;
        }

        if (data.token) {
            setStoredToken(data.token);
        }

        window.location.href = resolveFrontendRoute(data.redirectTo || "/pages/user/home/index.html");
    } catch {
        showAlert("Cannot reach the Decora server. Make sure the backend is running on port 5000.");
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Create account";
    }
});
