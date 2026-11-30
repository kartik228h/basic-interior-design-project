import "dotenv/config";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "./db/database.js";
import aiRoutes from "./routes/aiRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import designerRoutes from "./routes/designerRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import sellerRoutes from "./routes/sellerRoutes.js";
import sharedRoutes from "./routes/sharedRoutes.js";
import { protectFrontendPages } from "./middleware/authMiddleware.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, "../frontend");
const uploadsDir = path.resolve(__dirname, "./uploads");

const app = express();
const port = Number(process.env.PORT) || 5000;

function isLocalOrigin(origin) {
    try {
        const { protocol, hostname } = new URL(origin);
        return (protocol === "http:" || protocol === "https:") &&
            (hostname === "localhost" || hostname === "127.0.0.1");
    } catch {
        return false;
    }
}

app.use(cors({
    origin(origin, callback) {
        if (!origin || isLocalOrigin(origin)) {
            callback(null, true);
            return;
        }
        callback(new Error("This frontend origin is not allowed."));
    },
    credentials: true
}));

app.use(express.json({
    limit: "2mb",
    verify: (req, _res, buffer) => {
        if (req.originalUrl.split("?")[0] === "/api/payments/razorpay/webhook") {
            req.rawBody = Buffer.from(buffer);
        }
    }
}));

const aiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many design requests. Please wait a few minutes and try again." }
});

app.get("/api/health", (_request, response) => {
    response.json({ success: true, message: "AI Decor backend is running." });
});

app.use("/api/ai", aiLimiter, aiRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/designer", designerRoutes);
app.use("/api/seller", sellerRoutes);
app.use("/api", sharedRoutes);

// Serve uploaded files
app.use("/uploads", express.static(uploadsDir));

// Server-side protection for role-restricted frontend HTML pages
app.use(protectFrontendPages);

// Serve frontend static assets
app.use(express.static(frontendDir));

// Default root -> login page (or home)
app.get("/", (_req, res) => {
    res.redirect("/pages/user/home/index.html");
});

app.use((error, _request, response, _next) => {
    if (error instanceof multer.MulterError) {
        const message = error.code === "LIMIT_FILE_SIZE"
            ? "Each file must be within the allowed size limit."
            : "The uploaded files could not be processed.";
        response.status(400).json({ success: false, message });
        return;
    }
    response.status(400).json({ success: false, message: error.message || "Request could not be processed." });
});

app.listen(port, () => {
    console.log(`AI Decor backend listening on http://localhost:${port}`);
});
