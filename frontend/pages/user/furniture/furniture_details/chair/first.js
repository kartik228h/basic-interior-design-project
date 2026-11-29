import("../catalog-details.js")
    .then(({ initializeFurnitureDetails }) => initializeFurnitureDetails())
    .catch((error) => console.error("Could not initialize product details:", error));
