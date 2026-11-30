import crypto from "node:crypto";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export class RazorpayError extends Error {
    constructor(message, { status = 502, providerStatus = 0, code = "" } = {}) {
        super(message);
        this.name = "RazorpayError";
        this.status = status;
        this.providerStatus = providerStatus;
        this.code = code;
    }
}

function config() {
    return {
        keyId: String(process.env.RAZORPAY_KEY_ID || "").trim(),
        keySecret: String(process.env.RAZORPAY_KEY_SECRET || "").trim(),
        webhookSecret: String(process.env.RAZORPAY_WEBHOOK_SECRET || "").trim(),
        currency: String(process.env.RAZORPAY_CURRENCY || "INR").trim().toUpperCase()
    };
}

export function isConfigured() {
    const { keyId, keySecret } = config();
    return Boolean(keyId && keySecret);
}

export function isWebhookConfigured() {
    return Boolean(config().webhookSecret);
}

export function publicConfig() {
    const { keyId, currency } = config();
    return { keyId, currency };
}

function authorizationHeader() {
    const { keyId, keySecret } = config();
    if (!keyId || !keySecret) {
        throw new RazorpayError("Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.", {
            status: 503,
            code: "RAZORPAY_NOT_CONFIGURED"
        });
    }
    return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

async function request(path, options = {}) {
    let response;
    try {
        response = await fetch(`${RAZORPAY_API_BASE}${path}`, {
            ...options,
            headers: {
                Authorization: authorizationHeader(),
                "Content-Type": "application/json",
                ...(options.headers || {})
            },
            signal: AbortSignal.timeout(15000)
        });
    } catch (error) {
        if (error instanceof RazorpayError) throw error;
        throw new RazorpayError("Could not reach Razorpay. Please try again.", {
            status: 502,
            code: "RAZORPAY_UNREACHABLE"
        });
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = data?.error?.description || data?.error?.reason || "Razorpay rejected the request.";
        throw new RazorpayError(message, {
            status: 502,
            providerStatus: response.status,
            code: data?.error?.code || "RAZORPAY_ERROR"
        });
    }
    return data;
}

export async function createOrder({ amount, currency, receipt, notes }) {
    return request("/orders", {
        method: "POST",
        body: JSON.stringify({
            amount,
            currency,
            receipt,
            notes,
            payment_capture: 1
        })
    });
}

export async function fetchOrder(orderId) {
    return request(`/orders/${encodeURIComponent(orderId)}`);
}

export async function fetchPayment(paymentId) {
    return request(`/payments/${encodeURIComponent(paymentId)}`);
}

function safeEqualHex(expected, actual) {
    const expectedBuffer = Buffer.from(expected, "utf8");
    const actualBuffer = Buffer.from(String(actual || ""), "utf8");
    return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

export function verifyPaymentSignature({ orderId, paymentId, signature }) {
    const { keySecret } = config();
    if (!keySecret || !orderId || !paymentId || !signature) return false;
    const expected = crypto
        .createHmac("sha256", keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest("hex");
    return safeEqualHex(expected, signature);
}

export function verifyWebhookSignature(rawBody, signature) {
    const { webhookSecret } = config();
    if (!webhookSecret || !signature || rawBody === undefined || rawBody === null) return false;
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody));
    const expected = crypto.createHmac("sha256", webhookSecret).update(body).digest("hex");
    return safeEqualHex(expected, signature);
}
