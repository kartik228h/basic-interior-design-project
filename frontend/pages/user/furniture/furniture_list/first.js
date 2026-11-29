const apiBase = window.location.port === "5000" ? "" : "http://localhost:5000";
let selectedCategory = "all";
let furnitureProducts = [];

window.getFurnitureProducts = () => [...furnitureProducts];

function resolveImageUrl(image) {
    if (!image) return "";
    if (/^(https?:|data:|blob:)/i.test(image)) return image;
    return image.startsWith("/") ? `${apiBase}${image}` : image;
}

function renderFurniture() {
    const container = document.getElementById("furniture");
    const count = document.getElementById("product-count");
    const sortSelect = document.getElementById("sort-furniture");
    if (!container) return;

    let products = furnitureProducts.filter((product) =>
        selectedCategory === "all" || product.category === selectedCategory
    );
    if (sortSelect?.value === "price-low") {
        products.sort((a, b) => a.price - b.price);
    } else if (sortSelect?.value === "price-high") {
        products.sort((a, b) => b.price - a.price);
    } else if (sortSelect?.value === "rating") {
        products.sort((a, b) => b.rating - a.rating);
    }

    container.replaceChildren();
    products.forEach((product) => {
        const card = document.createElement("article");
        card.className = "furniture-card";
        card.dataset.id = product.id;

        const image = document.createElement("img");
        image.src = resolveImageUrl(product.image);
        image.alt = product.name;
        image.className = "product-image";
        image.loading = "lazy";

        const details = document.createElement("div");
        details.className = "furniture-details";
        const category = document.createElement("p");
        category.className = "product-category";
        category.textContent = product.category;
        const name = document.createElement("h3");
        name.textContent = product.name;
        const price = document.createElement("p");
        price.className = "product-price";
        price.textContent = `₹${product.price.toLocaleString("en-IN")}`;
        const rating = document.createElement("p");
        rating.className = "product-rating";
        rating.textContent = `★ ${product.rating}`;
        const material = document.createElement("p");
        material.textContent = `Material: ${product.material || "Not specified"}`;
        details.append(category, name, price, rating, material);
        card.append(image, details);
        container.appendChild(card);
    });

    if (count) {
        count.textContent = `${products.length} ${products.length === 1 ? "product" : "products"}`;
    }
}

async function loadMarketplaceProducts() {
    const container = document.getElementById("furniture");
    try {
        const response = await fetch(`${apiBase}/api/marketplace/products`);
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.products)) {
            throw new Error(data.message || "Could not load furniture products.");
        }
        furnitureProducts = data.products.map((product) => ({
            ...product,
            price: Number(product.effective_price ?? product.price),
            image: product.image || product.images?.[0] || "",
            rating: Number(product.rating) || 4.5
        }));
        renderFurniture();
        window.dispatchEvent(new Event("catalog-products-loaded"));
    } catch (error) {
        if (container) {
            container.textContent = error.message || "Furniture products could not be loaded.";
        }
    }
}

document.querySelectorAll(".category-button").forEach((button) => {
    button.addEventListener("click", () => {
        document.querySelectorAll(".category-button").forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
        selectedCategory = button.dataset.category;
        renderFurniture();
    });
});

document.getElementById("sort-furniture")?.addEventListener("change", renderFurniture);

const furnitureContainer = document.getElementById("furniture");
furnitureContainer?.addEventListener("click", (event) => {
    const card = event.target.closest(".furniture-card");
    if (!card) return;

    const product = furnitureProducts.find((item) => item.id === card.dataset.id);
    if (!product) return;
    sessionStorage.setItem("selectedFurniture", JSON.stringify(product));
    const knownCategories = new Set(["bed", "chair", "chandelier", "fan", "sofa", "table", "vase"]);
    const detailsFolder = knownCategories.has(product.category) ? product.category : "table";
    window.location.href =
        `../furniture_details/${detailsFolder}/index.html?id=${encodeURIComponent(product.id)}`;
});

loadMarketplaceProducts();
