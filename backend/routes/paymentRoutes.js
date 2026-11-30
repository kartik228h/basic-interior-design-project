import express from "express";
import db from "../db/database.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { createPaidOrder, resolveOrderItems } from "../services/marketplaceOrderService.js";
import {
    RazorpayError,
    createOrder,
    fetchOrder,
    fetchPayment,
    isConfigured,
    isWebhookConfigured,
    publicConfig,
    verifyPaymentSignature,
    verifyWebhookSignature
} from "../services/razorpayService.js";

const router = express.Router();

function normalizeItems(items) {
    return (Array.isArray(items) ? items : [])
        .map((item) => ({
            id: String(item?.id || "").trim(),
            quantity: Math.max(1, Math.floor(Number(item?.quantity) || 1))
        }))
        .filter((item) => item.id);
}

function amountInPaise(totalAmount) {
    return Math.round(Number(totalAmount) * 100);
}

function sendPaymentError(res, error, fallbackMessage) {
    const status = error instanceof RazorpayError ? error.status : 500;
    const message = error instanceof RazorpayError ? error.message : fallbackMessage;
    console.error("Razorpay error:", error?.message || error);
    return res.status(status).json({
        success: false,
        code: error?.code || "PAYMENT_ERROR",
        message
    });
}

function parsePendingItems(paymentOrder) {
    try {
        return JSON.parse(paymentOrder.items_json);
    } catch {
        return null;
    }
}

router.post("/razorpay/order", requireAuth, requireRole("customer"), async (req, res) => {
    if (!isConfigured()) {
        return res.status(503).json({
            success: false,
            code: "RAZORPAY_NOT_CONFIGURED",
            message: "Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the backend."
        });
    }

    const body = req.body || {};
    const deliveryAddress = String(body.delivery_address || "").trim();
    const items = normalizeItems(body.items);

    if (!items.length) {
        return res.status(400).json({ success: false, message: "Cart is empty." });
    }
    if (!deliveryAddress) {
        return res.status(400).json({ success: false, message: "Delivery address is required." });
    }

    const pricing = resolveOrderItems(items);
    if (pricing.error) {
        return res.status(pricing.error.status).json({ success: false, message: pricing.error.message });
    }

    const amount = amountInPaise(pricing.totalAmount);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
        return res.status(400).json({ success: false, message: "Cart total is invalid." });
    }

    const { keyId, currency } = publicConfig();
    const receipt = `rcpt_${Date.now()}_${req.user.id}`;

    try {
        const razorpayOrder = await createOrder({
            amount,
            currency,
            receipt,
            notes: {
                user_id: String(req.user.id),
                source: "decora_checkout"
            }
        });

        db.prepare(`
            INSERT INTO payment_orders (
                user_id, razorpay_order_id, amount, currency, receipt, items_json, delivery_address
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
            req.user.id,
            razorpayOrder.id,
            amount,
            currency,
            receipt,
            JSON.stringify(items),
            deliveryAddress
        );

        return res.status(201).json({
            success: true,
            keyId,
            razorpayOrderId: razorpayOrder.id,
            amount: razorpayOrder.amount,
            currency: razorpayOrder.currency,
            receipt,
            name: "AI Decor",
            description: "Furniture order",
            prefill: {
                name: req.user.name,
                email: req.user.email,
                contact: req.user.phone || ""
            }
        });
    } catch (error) {
        return sendPaymentError(res, error, "Could not start the Razorpay payment.");
    }
});

router.post("/razorpay/verify", requireAuth, requireRole("customer"), async (req, res) => {
    if (!isConfigured()) {
        return res.status(503).json({
            success: false,
            code: "RAZORPAY_NOT_CONFIGURED",
            message: "Razorpay is not configured on the backend."
        });
    }

    const body = req.body || {};
    const razorpayOrderId = String(body.razorpay_order_id || "").trim();
    const razorpayPaymentId = String(body.razorpay_payment_id || "").trim();
    const razorpaySignature = String(body.razorpay_signature || "").trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return res.status(400).json({
            success: false,
            message: "Razorpay order id, payment id and signature are required."
        });
    }

    const pending = db.prepare(`
        SELECT * FROM payment_orders
        WHERE razorpay_order_id = ? AND user_id = ?
    `).get(razorpayOrderId, req.user.id);

    if (!pending) {
        return res.status(404).json({ success: false, message: "Payment order was not found." });
    }
    if (pending.status === "paid" && pending.order_id) {
        return res.json({
            success: true,
            orderId: pending.order_id,
            totalAmount: pending.amount / 100,
            alreadyVerified: true
        });
    }

    if (!verifyPaymentSignature({
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        signature: razorpaySignature
    })) {
        return res.status(400).json({
            success: false,
            code: "INVALID_SIGNATURE",
            message: "Payment signature verification failed."
        });
    }

    const items = parsePendingItems(pending);
    if (!items) {
        return res.status(500).json({ success: false, message: "Stored cart could not be read." });
    }
    const pricing = resolveOrderItems(items);
    if (pricing.error) {
        return res.status(pricing.error.status).json({ success: false, message: pricing.error.message });
    }
    if (amountInPaise(pricing.totalAmount) !== Number(pending.amount)) {
        return res.status(400).json({
            success: false,
            code: "AMOUNT_CHANGED",
            message: "Cart total changed while payment was in progress. Please try again."
        });
    }

    try {
        const [razorpayOrder, razorpayPayment] = await Promise.all([
            fetchOrder(razorpayOrderId),
            fetchPayment(razorpayPaymentId)
        ]);

        if (!razorpayPayment || razorpayPayment.order_id !== razorpayOrderId) {
            return res.status(400).json({ success: false, message: "Payment does not belong to this order." });
        }
        if (!["authorized", "captured"].includes(razorpayPayment.status)) {
            return res.status(400).json({
                success: false,
                code: "PAYMENT_NOT_SUCCESSFUL",
                message: "Payment is not successful yet."
            });
        }
        if (Number(razorpayPayment.amount) !== Number(pending.amount)) {
            return res.status(400).json({ success: false, message: "Payment amount does not match the order total." });
        }
        if (razorpayOrder && Number(razorpayOrder.amount) !== Number(pending.amount)) {
            return res.status(400).json({ success: false, message: "Razorpay order amount does not match the cart total." });
        }

        const result = createPaidOrder({
            user: req.user,
            deliveryAddress: pending.delivery_address,
            resolvedItems: pricing.resolvedItems,
            totalAmount: pending.amount / 100,
            razorpayOrderId,
            razorpayPaymentId
        });

        db.prepare(`
            UPDATE payment_orders
            SET status = 'paid', razorpay_payment_id = ?, order_id = ?, updated_at = datetime('now')
            WHERE id = ?
        `).run(razorpayPaymentId, result.orderId, pending.id);

        return res.json({
            success: true,
            orderId: result.orderId,
            totalAmount: pending.amount / 100,
            alreadyVerified: result.alreadyCreated
        });
    } catch (error) {
        return sendPaymentError(res, error, "Could not verify the Razorpay payment.");
    }
});

router.post("/razorpay/webhook", (req, res) => {
    if (!isWebhookConfigured()) {
        return res.status(503).json({
            success: false,
            code: "RAZORPAY_WEBHOOK_NOT_CONFIGURED",
            message: "RAZORPAY_WEBHOOK_SECRET is not configured."
        });
    }

    const rawBody = req.rawBody;
    const signature = req.get("x-razorpay-signature");
    if (!verifyWebhookSignature(rawBody, signature)) {
        return res.status(400).json({ success: false, message: "Invalid Razorpay webhook signature." });
    }

    let event;
    try {
        event = JSON.parse(rawBody.toString("utf8"));
    } catch {
        return res.status(400).json({ success: false, message: "Invalid Razorpay webhook payload." });
    }

    const payment = event?.payload?.payment?.entity;
    const eventOrder = event?.payload?.order?.entity;
    const razorpayOrderId = payment?.order_id || eventOrder?.id || "";
    const razorpayPaymentId = payment?.id || "";

    if (event.event === "payment.failed" && razorpayOrderId) {
        db.prepare(`
            UPDATE payment_orders
            SET status = 'failed', updated_at = datetime('now')
            WHERE razorpay_order_id = ? AND status = 'created'
        `).run(razorpayOrderId);
        return res.json({ success: true, ignored: true });
    }

    if (!["payment.captured", "order.paid"].includes(event.event) || !razorpayOrderId) {
        return res.json({ success: true, ignored: true });
    }

    const pending = db.prepare("SELECT * FROM payment_orders WHERE razorpay_order_id = ?").get(razorpayOrderId);
    if (!pending) {
        return res.json({ success: true, ignored: true });
    }
    if (pending.status === "paid" && pending.order_id) {
        return res.json({ success: true, orderId: pending.order_id, alreadyVerified: true });
    }
    if (!razorpayPaymentId) {
        return res.json({ success: true, ignored: true });
    }
    if (payment && Number(payment.amount) !== Number(pending.amount)) {
        return res.status(400).json({ success: false, message: "Webhook payment amount does not match the order." });
    }

    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(pending.user_id);
    if (!user) {
        return res.status(404).json({ success: false, message: "Payment user was not found." });
    }

    const items = parsePendingItems(pending);
    if (!items) {
        return res.status(500).json({ success: false, message: "Stored cart could not be read." });
    }
    const pricing = resolveOrderItems(items);
    if (pricing.error) {
        return res.status(pricing.error.status).json({ success: false, message: pricing.error.message });
    }
    if (amountInPaise(pricing.totalAmount) !== Number(pending.amount)) {
        return res.status(400).json({ success: false, message: "Cart total changed while payment was in progress." });
    }

    try {
        const result = createPaidOrder({
            user,
            deliveryAddress: pending.delivery_address,
            resolvedItems: pricing.resolvedItems,
            totalAmount: pending.amount / 100,
            razorpayOrderId,
            razorpayPaymentId
        });

        db.prepare(`
            UPDATE payment_orders
            SET status = 'paid', razorpay_payment_id = ?, order_id = ?, updated_at = datetime('now')
            WHERE id = ?
        `).run(razorpayPaymentId, result.orderId, pending.id);

        return res.json({ success: true, orderId: result.orderId, alreadyVerified: result.alreadyCreated });
    } catch (error) {
        return sendPaymentError(res, error, "Could not process the Razorpay webhook.");
    }
});

export default router;
