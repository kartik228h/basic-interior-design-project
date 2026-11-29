const apiBase = window.location.port === "5000" ? "" : "http://localhost:5000";
const architectCount = document.getElementById("architect-count");
const architectList = document.getElementById("architect-list");
const sortSelect = document.getElementById("sort-architects");
let architects = [];

function renderArchitects() {
    const sortBy = sortSelect.value;
    const sortedArchitects = [...architects].sort((a, b) => {
        if (sortBy === "rating") return b.rating - a.rating;
        return b.experience - a.experience;
    });

    architectList.replaceChildren();
    sortedArchitects.forEach((item) => {
        const card = document.createElement("a");
        card.className = "architect-card";
        const detailsUrl = new URL("../architect_details/index.html", window.location.href);
        detailsUrl.search = new URLSearchParams({ id: item.id }).toString();
        card.href = detailsUrl.toString();

        const image = document.createElement("img");
        image.src = item.image.startsWith("/") ? `${apiBase}${item.image}` : item.image;
        image.alt = item.name;
        image.className = "architect-image";
        image.loading = "lazy";

        const details = document.createElement("div");
        details.className = "architect-details";
        const name = document.createElement("h3");
        name.textContent = item.name;
        const experience = document.createElement("p");
        experience.textContent = `${item.experience} years experience`;
        const rating = document.createElement("p");
        rating.textContent = `Rating ${item.rating}/5`;
        const location = document.createElement("p");
        location.textContent = item.location;
        const specialization = document.createElement("p");
        specialization.textContent = item.specialization;
        details.append(name, experience, rating, location, specialization);
        card.append(image, details);
        architectList.appendChild(card);
    });

    architectCount.textContent = `${architects.length} ${architects.length === 1 ? "architect" : "architects"}`;
}

async function loadArchitects() {
    try {
        const response = await fetch(`${apiBase}/api/marketplace/designers`);
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.designers)) {
            throw new Error(data.message || "Could not load architects.");
        }
        architects = data.designers.map((designer) => ({
            id: String(designer.id),
            name: designer.name || "Interior designer",
            experience: Number(designer.years_experience) || 0,
            rating: Number(designer.avg_rating) || 0,
            location: designer.city || designer.location || "Location not provided",
            specialization: Array.isArray(designer.specializations)
                ? designer.specializations.join(", ")
                : designer.specializations || "Interior design",
            image: designer.profile_photo || "/asset/IMAGES/architects_images/architect_identity_images/architect_01.png"
        }));
        renderArchitects();
    } catch (error) {
        architectList.textContent = error.message || "Architects could not be loaded.";
        architectCount.textContent = "0 architects";
    }
}

sortSelect.addEventListener("change", renderArchitects);
loadArchitects();
