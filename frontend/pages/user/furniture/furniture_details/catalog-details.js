const apiBase = window.location.port === "5000" ? "" : "http://localhost:5000";

function resolveImageUrl(image) {
    if (!image) return "";
    if (/^(https?:|data:|blob:)/i.test(image)) return image;
    return image.startsWith("/") ? `${apiBase}${image}` : image;
}

function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
}

function renderReviews(reviews) {
    const container = document.getElementById("details-reviews");
    if (!container) return;
    container.replaceChildren();

    const heading = document.createElement("h3");
    heading.textContent = "Customer Reviews";
    container.appendChild(heading);
    if (!reviews.length) {
        const empty = document.createElement("p");
        empty.textContent = "No reviews yet.";
        container.appendChild(empty);
        return;
    }

    reviews.forEach((review) => {
        const card = document.createElement("article");
        card.className = "review-card";
        const reviewer = document.createElement("strong");
        reviewer.textContent = review.reviewer_name || "Customer";
        const rating = document.createElement("span");
        rating.className = "review-rating";
        rating.textContent = "★".repeat(Number(review.rating) || 0);
        const comment = document.createElement("p");
        comment.textContent = review.comment || "";
        card.append(reviewer, rating, comment);
        container.appendChild(card);
    });
}

export async function initializeFurnitureDetails() {
    const id = new URLSearchParams(window.location.search).get("id");
    const page = document.getElementById("details-page");
    try {
        if (!id) throw new Error("Furniture product not found.");
        const response = await fetch(`${apiBase}/api/marketplace/products/${encodeURIComponent(id)}`);
        const data = await response.json();
        if (!response.ok || !data.success || !data.product) {
            throw new Error(data.message || "Furniture product not found.");
        }

        const product = {
            ...data.product,
            price: Number(data.product.effective_price ?? data.product.price),
            image: data.product.image || data.product.images?.[0] || ""
        };
        sessionStorage.setItem("selectedFurniture", JSON.stringify(product));
        const image = document.getElementById("details-image");
        image.src = resolveImageUrl(product.image);
        image.alt = product.name;
        image.addEventListener("error", () => {
            image.src = `${apiBase}/asset/IMAGES/home_image/DECORA_IMAGE_AI.png`;
        }, { once: true });
        setText("details-name", product.name);
        setText("details-category", product.category);
        setText("details-price", `₹${product.price.toLocaleString("en-IN")}`);
        setText("details-rating", `Rating: ★ ${Number(product.rating) || 0}`);
        setText("details-material", `Material: ${product.material || "Not specified"}`);
        setText("details-id", `Product ID: ${product.id}`);
        renderReviews(data.reviews || []);

        document.getElementById("add-to-cart").addEventListener("click", () => {
            window.purchaseAddToCart.addToCart(product);
        });
        document.getElementById("purchase-now").addEventListener("click", () => {
            window.purchaseAddToCart.purchase(product);
        });
        document.title = `${product.name} | AI Decor`;
    } catch (error) {
        if (page) {
            page.replaceChildren();
            const heading = document.createElement("h1");
            heading.textContent = error.message || "Furniture product could not be loaded.";
            const backLink = document.createElement("a");
            backLink.href = "../../furniture_list/index.html";
            backLink.textContent = "Back to furniture";
            page.append(heading, backLink);
        }
    }
}
