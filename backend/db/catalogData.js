export const catalogArchitects = [
    { id: "adarsh", name: "adarsh", experience: 12, rating: 4.5, location: "delhi", specialization: "residential", image: "/asset/IMAGES/architects_images/architect_identity_images/aadarsh%20verma.jpg" },
    { id: "lakshi", name: "lakshi", experience: 8, rating: 4.2, location: "mumbai", specialization: "commercial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_02.png" },
    { id: "samit", name: "samit", experience: 15, rating: 4.4, location: "bangalore", specialization: "industrial", image: "/asset/IMAGES/architects_images/architect_identity_images/samit.jpg" },
    { id: "chavvi", name: "chavvi", experience: 10, rating: 4.8, location: "delhi", specialization: "residential", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_01.png" },
    { id: "priyanshi", name: "priyanshi", experience: 7, rating: 4.1, location: "mumbai", specialization: "commercial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_05.png" },
    { id: "siddharth", name: "siddharth", experience: 20, rating: 4, location: "bangalore", specialization: "industrial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_06.png" },
    { id: "rohit", name: "rohit", experience: 5, rating: 4, location: "delhi", specialization: "residential", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_07.png" },
    { id: "srishti", name: "srishti", experience: 12, rating: 4.6, location: "mumbai", specialization: "commercial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_08.png" },
    { id: "sandhya", name: "sandhya", experience: 9, rating: 4.4, location: "bangalore", specialization: "industrial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_09.png" },
    { id: "harshit", name: "harshit", experience: 11, rating: 4.5, location: "delhi", specialization: "residential", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_10.png" },
    { id: "sanyam", name: "sanyam", experience: 14, rating: 4.7, location: "pune", specialization: "residential", image: "/asset/IMAGES/architects_images/architect_identity_images/sanyam%20goel.jpg" },
    { id: "vikrami", name: "vikrami", experience: 18, rating: 4.7, location: "hyderabad", specialization: "commercial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_12.png" },
    { id: "neha", name: "neha", experience: 6, rating: 4.1, location: "delhi", specialization: "interior", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_13.png" },
    { id: "arya", name: "arya", experience: 13, rating: 4.5, location: "mumbai", specialization: "industrial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_14.png" },
    { id: "meera", name: "meera", experience: 16, rating: 4.7, location: "bangalore", specialization: "landscape", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_11.png" },
    { id: "riha", name: "riha", experience: 9, rating: 4.2, location: "pune", specialization: "commercial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_03.png" },
    { id: "isha", name: "isha", experience: 11, rating: 4.4, location: "hyderabad", specialization: "residential", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_17.png" },
    { id: "karan", name: "karan", experience: 22, rating: 4, location: "delhi", specialization: "industrial", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_18.png" },
    { id: "danav", name: "danav", experience: 8, rating: 4.3, location: "mumbai", specialization: "interior", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_19.png" },
    { id: "yash", name: "yash", experience: 10, rating: 4, location: "bangalore", specialization: "landscape", image: "/asset/IMAGES/architects_images/architect_identity_images/architect_20.png" }
];

export const catalogArchitectPortfolios = {
    adarsh: {
        label: "Featured project",
        title: "Hell Design",
        description: "Adarsh's Hell Design project turns Dante's Inferno into a striking visual world. Fiery landscapes, towering structures, and a dramatic entrance create an immersive journey through the nine circles. Carefully considered details and lighting give each scene its own atmosphere, showcasing his creativity and dedication.",
        directory: "adarsh_work",
        projects: [
            { image: "hell_design.jpg", alt: "Illustration of the nine circles of Hell", title: "The Nine Circles" },
            { image: "hell_design_1.jpg", alt: "Fiery interior landscape in the Hell Design project", title: "Infernal Landscape" },
            { image: "hell_design_2.jpg", alt: "Dark, towering architecture in a red sky", title: "Hellscape Architecture" },
            { image: "hell_design_3.jpg", alt: "A dramatic descent into a fiery underworld", title: "The Descent" },
            { image: "hell_gate.webp", alt: "A glowing gate surrounded by a dark stone archway", title: "The Hell Gate" }
        ]
    },
    samit: {
        label: "Portfolio",
        title: "Room Design Projects",
        description: "Samit creates distinctive interiors through thoughtful layouts, materials, lighting, and atmosphere, with work spanning intimate private spaces and larger institutional projects.",
        directory: "samit_work",
        projects: [
            { image: "bdsm_rooms.jpg", alt: "Dark private room with custom furniture and red accent lighting", title: "" },
            { image: "mallu_kotha.jpg", alt: "Red room interior with a bed and accent lighting", title: "" },
            { image: "shabnam_ka_kotha.jpg", alt: "Room interior with a bed and wall text", title: "" },
            { image: "amity_university.jpg", alt: "Amity University building", title: "Amity University" },
            { image: "galgotias_university.jpg", alt: "Galgotias University entrance", title: "Galgotias University" }
        ]
    }
};

const image = (category, subcategory, filename) =>
    `/asset/IMAGES/furniture_image/${category}/${subcategory}/${filename}`;

export const catalogProducts = [
    { id: "fan-ceiling_fan-fan1", category: "fan", subcategory: "ceiling_fan", name: "Tropical Leaf Ceiling Fan", price: 8500, rating: 4.7, material: "Metal and ABS", image: "https://youconstruct.in/wp-content/uploads/2026/06/ed396277-336f-4a4e-876a-28092304b3f5.jpg" },
    { id: "fan-ceiling_fan-fan2", category: "fan", subcategory: "ceiling_fan", name: "Modern Ceiling Fan", price: 6200, rating: 4.5, material: "Metal and Wood", image: "https://upload.wikimedia.org/wikipedia/commons/3/3d/Modern_ceiling_fan.jpg" },
    { id: "fan-traditional_ceiling_fan-fan1", category: "fan", subcategory: "traditional_ceiling_fan", name: "Traditional Ceiling Fan", price: 4800, rating: 4.3, material: "Metal", image: "https://upload.wikimedia.org/wikipedia/commons/f/ff/Deckenventilator.jpg" },
    { id: "fan-traditional_ceiling_fan-fan2", category: "fan", subcategory: "traditional_ceiling_fan", name: "Designer Ceiling Fan", price: 7200, rating: 4.6, material: "Metal and Acrylic", image: "https://youconstruct.in/wp-content/uploads/2026/06/ed396277-336f-4a4e-876a-28092304b3f5.jpg" },
    { id: "chair-wooden_chair-chair1", category: "chair", subcategory: "wooden_chair", name: "Wooden Chair", price: 1500, rating: 4.5, material: "Wood", image: image("chair", "wooden_chair", "wooden_chair.jpg") },
    { id: "chair-wooden_chair-chair2", category: "chair", subcategory: "wooden_chair", name: "Premium Wooden Chair", price: 2200, rating: 4.7, material: "Sheesham Wood", image: image("chair", "wooden_chair", "wooden_chair_2.jpg") },
    { id: "chair-plastic_chair-chair1", category: "chair", subcategory: "plastic_chair", name: "Plastic Chair", price: 800, rating: 4, material: "Plastic", image: image("chair", "plastic_chair", "plastic_chair.jpg") },
    { id: "chair-plastic_chair-chair2", category: "chair", subcategory: "plastic_chair", name: "Premium Plastic Chair", price: 1100, rating: 4.2, material: "Plastic", image: image("chair", "plastic_chair", "plastic_chair_2.jpg") },
    { id: "table-wooden_table-table1", category: "table", subcategory: "wooden_table", name: "Wooden Dining Table", price: 8500, rating: 4.6, material: "Wood", image: image("table", "wooden_table", "wooden_table_1.jpg") },
    { id: "table-wooden_table-table2", category: "table", subcategory: "wooden_table", name: "Study Table", price: 4500, rating: 4.3, material: "Engineered Wood", image: image("table", "wooden_table", "wooden_table_2.jpg") },
    { id: "table-glass_table-table1", category: "table", subcategory: "glass_table", name: "Glass Coffee Table", price: 5500, rating: 4.5, material: "Glass", image: image("table", "glass table", "glass_table_1.jpg") },
    { id: "table-glass_table-table2", category: "table", subcategory: "glass_table", name: "Modern Glass Table", price: 7000, rating: 4.7, material: "Tempered Glass", image: image("table", "glass table", "glass_table_2.jpg") },
    { id: "sofa-fabric_sofa-sofa1", category: "sofa", subcategory: "fabric_sofa", name: "Three Seater Fabric Sofa", price: 18000, rating: 4.5, material: "Fabric", image: image("sofa", "fabric_sofa", "fabric_sofa_1.jpg") },
    { id: "sofa-fabric_sofa-sofa2", category: "sofa", subcategory: "fabric_sofa", name: "Luxury Fabric Sofa", price: 25000, rating: 4.8, material: "Velvet Fabric", image: image("sofa", "fabric_sofa", "fabric_sofa_2.jpg") },
    { id: "sofa-leather_sofa-sofa1", category: "sofa", subcategory: "leather_sofa", name: "Leather Sofa", price: 30000, rating: 4.6, material: "Leather", image: image("sofa", "leather_sofa", "leathe_sofa_1.jpg") },
    { id: "sofa-leather_sofa-sofa2", category: "sofa", subcategory: "leather_sofa", name: "Premium Leather Sofa", price: 45000, rating: 4.9, material: "Genuine Leather", image: image("sofa", "leather_sofa", "leather_image_2.jpg") },
    { id: "bed-wooden_bed-bed1", category: "bed", subcategory: "wooden_bed", name: "King Size Wooden Bed", price: 28000, rating: 4.7, material: "Sheesham Wood", image: image("bed", "wooden_bed", "wooden_bed1.jpg") },
    { id: "bed-wooden_bed-bed2", category: "bed", subcategory: "wooden_bed", name: "Queen Size Wooden Bed", price: 22000, rating: 4.5, material: "Solid Wood", image: image("bed", "wooden_bed", "wooden_bed_2.jpg") },
    { id: "bed-storage_bed-bed1", category: "bed", subcategory: "storage_bed", name: "Hydraulic Storage Bed", price: 35000, rating: 4.8, material: "Engineered Wood", image: image("bed", "storage_bed", "wooden_bed_1.jpg") },
    { id: "bed-storage_bed-bed2", category: "bed", subcategory: "storage_bed", name: "Drawer Storage Bed", price: 32000, rating: 4.6, material: "Engineered Wood", image: image("bed", "storage_bed", "wooden_bed_2.jpg") },
    { id: "chandelier-modern_chandelier-chandelier1", category: "chandelier", subcategory: "modern_chandelier", name: "Modern LED Chandelier", price: 6500, rating: 4.6, material: "Metal and Glass", image: image("chandelier", "modern_chandelier", "candeliar_1.jpg") },
    { id: "chandelier-modern_chandelier-chandelier2", category: "chandelier", subcategory: "modern_chandelier", name: "Crystal Chandelier", price: 12000, rating: 4.8, material: "Crystal and Metal", image: image("chandelier", "modern_chandelier", "candeliar_2.jpg") },
    { id: "chandelier-traditional_chandelier-chandelier1", category: "chandelier", subcategory: "traditional_chandelier", name: "Traditional Hanging Chandelier", price: 9000, rating: 4.5, material: "Brass", image: image("chandelier", "traditional_chandelier", "candeliar_1.jpg") },
    { id: "chandelier-traditional_chandelier-chandelier2", category: "chandelier", subcategory: "traditional_chandelier", name: "Royal Vintage Chandelier", price: 15000, rating: 4.9, material: "Brass and Glass", image: image("chandelier", "traditional_chandelier", "candeliar_2.jpg") },
    { id: "vase-ceramic_vase-vase1", category: "vase", subcategory: "ceramic_vase", name: "White Ceramic Vase", price: 1200, rating: 4.5, material: "Ceramic", image: image("vase", "ceramic_vase", "vas_1.jpg") },
    { id: "vase-ceramic_vase-vase2", category: "vase", subcategory: "ceramic_vase", name: "Decorative Ceramic Vase", price: 1800, rating: 4.7, material: "Ceramic", image: image("vase", "ceramic_vase", "vase_2.jpg") },
    { id: "vase-glass_vase-vase1", category: "vase", subcategory: "glass_vase", name: "Transparent Glass Vase", price: 900, rating: 4.3, material: "Glass", image: image("vase", "glass_vase", "vase_1.jpg") },
    { id: "vase-glass_vase-vase2", category: "vase", subcategory: "glass_vase", name: "Designer Glass Vase", price: 1600, rating: 4.6, material: "Glass", image: image("vase", "glass_vase", "vase_2.jpg") }
];
