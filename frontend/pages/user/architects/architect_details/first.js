const apiBase = window.location.port === "5000" ? "" : "http://localhost:5000";
const architectId = new URLSearchParams(window.location.search).get("id");
const profile = document.getElementById("architect-profile");
const errorMessage = document.getElementById("profile-error");
let architect = null;

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function resolveImageUrl(image) {
  if (!image) return "";
  if (/^(https?:|data:|blob:)/i.test(image)) return image;
  return image.startsWith("/") ? `${apiBase}${image}` : image;
}

function renderPortfolio(portfolio) {
  const workSection = document.getElementById("work");
  const workTitle = document.getElementById("work-title");
  const workDescription = document.getElementById("work-description");
  const portfolioEmpty = document.getElementById("portfolio-empty");
  const workGallery = document.getElementById("work-gallery");
  if (!portfolio || (Array.isArray(portfolio) && portfolio.length === 0)) return;

  workSection.hidden = false;
  workGallery.replaceChildren();
  let projects = [];
  if (Array.isArray(portfolio)) {
    workTitle.textContent = "Portfolio";
    projects = portfolio.flatMap((item) =>
      (item.images || []).map((image) => ({ image, title: item.title, alt: item.title }))
    );
    workDescription.textContent = portfolio.map((item) => item.description).filter(Boolean).join(" ");
  } else {
    workTitle.textContent = portfolio.title || "Portfolio";
    workDescription.textContent = portfolio.description || "";
    projects = portfolio.projects || [];
  }

  workDescription.hidden = !workDescription.textContent;
  portfolioEmpty.hidden = projects.length > 0;
  workGallery.hidden = projects.length === 0;
  projects.forEach((project) => {
    const figure = document.createElement("figure");
    figure.className = "work-project";
    const image = document.createElement("img");
    image.src = resolveImageUrl(project.image);
    image.alt = project.alt || project.title || "Architect portfolio project";
    image.loading = "lazy";
    const caption = document.createElement("figcaption");
    caption.textContent = project.title || "";
    figure.append(image, caption);
    workGallery.appendChild(figure);
  });
}

function renderReviews(reviews) {
  const reviewList = document.getElementById("review-list");
  const emptyReviews = document.getElementById("empty-reviews");
  reviewList.replaceChildren();
  emptyReviews.hidden = reviews.length > 0;
  reviews.forEach((item) => {
    const article = document.createElement("article");
    article.className = "review-item";
    const heading = document.createElement("div");
    heading.className = "review-heading";
    const reviewer = document.createElement("strong");
    reviewer.textContent = item.reviewer_name || "Customer";
    const stars = document.createElement("span");
    stars.className = "review-stars";
    stars.textContent = `${"★".repeat(Number(item.rating) || 0)}${"☆".repeat(5 - (Number(item.rating) || 0))}`;
    heading.append(reviewer, stars);
    const comment = document.createElement("p");
    comment.textContent = item.comment || "";
    article.append(heading, comment);
    reviewList.appendChild(article);
  });
}

async function loadArchitect() {
  if (!architectId) throw new Error("Please return to the architect list and select a profile.");
  const response = await fetch(`${apiBase}/api/marketplace/designers/${encodeURIComponent(architectId)}`);
  const data = await response.json();
  if (!response.ok || !data.success || !data.designer) {
    throw new Error(data.message || "Architect details are not available.");
  }

  architect = data.designer;
  const specializations = Array.isArray(architect.specializations)
    ? architect.specializations.join(", ")
    : architect.specializations || "Interior design";
  const image = document.getElementById("architect-image");
  image.src = resolveImageUrl(architect.profile_photo || "/asset/IMAGES/architects_images/architect_identity_images/architect_01.png");
  image.alt = `${architect.name}'s profile`;
  setText("architect-name", architect.name);
  setText("details-title", architect.name);
  setText("architect-experience", `${Number(architect.years_experience) || 0} years`);
  const reviews = architect.reviews || [];
  const averageRating = architect.avg_rating ?? (
    reviews.length
      ? reviews.reduce((total, review) => total + Number(review.rating || 0), 0) / reviews.length
      : 0
  );
  setText("architect-rating", `${Number(averageRating).toFixed(1)}/5`);
  setText("architect-location", architect.city || architect.location || "Location not provided");
  setText("architect-specialization", specializations);
  document.title = `${architect.name} | Architect Details`;
  profile.hidden = false;
  errorMessage.hidden = true;
  renderPortfolio(architect.portfolio);
  renderReviews(reviews);
}

loadArchitect().catch((error) => {
  errorMessage.textContent = error.message || "Architect details are not available.";
  errorMessage.hidden = false;
});

const addReviewButton = document.getElementById("add-review-button");
const reviewForm = document.getElementById("review-form");
const reviewList = document.getElementById("review-list");
const emptyReviews = document.getElementById("empty-reviews");

addReviewButton.addEventListener("click", () => {
  reviewForm.hidden = !reviewForm.hidden;
  addReviewButton.setAttribute("aria-expanded", String(!reviewForm.hidden));
});

reviewForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(reviewForm);
  const reviewerName = String(formData.get("reviewer") || "").trim();
  const rating = Number(formData.get("rating"));
  const comment = String(formData.get("comment") || "").trim();

  const review = document.createElement("article");
  review.className = "review-item";
  const heading = document.createElement("div");
  heading.className = "review-heading";
  const reviewer = document.createElement("strong");
  reviewer.textContent = reviewerName;
  const stars = document.createElement("span");
  stars.className = "review-stars";
  stars.textContent = `${"★".repeat(rating)}${"☆".repeat(5 - rating)}`;
  stars.setAttribute("aria-label", `${rating} out of 5 stars`);
  heading.append(reviewer, stars);
  const reviewText = document.createElement("p");
  reviewText.textContent = comment;
  review.append(heading, reviewText);
  reviewList.prepend(review);
  emptyReviews.hidden = true;
  reviewForm.reset();
  reviewForm.hidden = true;
  addReviewButton.setAttribute("aria-expanded", "false");
});

const contactArchBtn = document.getElementById("contact-architect-btn");
contactArchBtn.addEventListener("click", async () => {
  if (!architect) return;
  const token = localStorage.getItem("decora_auth_token") || "";
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const requirements = window.prompt(`Send a project inquiry to ${architect.name}:`);
  if (!requirements || !requirements.trim()) return;

  try {
    const isCatalogProfile = String(architect.id).startsWith("catalog-");
    const response = await fetch(`${apiBase}/api/customer/requests`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({
        ...(isCatalogProfile ? {} : { professional_user_id: Number(architect.id) }),
        architect_name: architect.name,
        project_type: "Architecture & Interior",
        requirements: requirements.trim()
      })
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      alert("Please login as a customer to send a project inquiry.");
      window.location.href = "../../../../login/login.html";
      return;
    }
    if (!response.ok) {
      alert(data.message || "Could not send inquiry.");
      return;
    }
    alert(`Project inquiry sent to ${architect.name}!`);
  } catch {
    alert("Unable to reach backend server.");
  }
});
