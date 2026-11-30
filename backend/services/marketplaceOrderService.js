import db from "../db/database.js";

export function resolveOrderItems(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return { error: { status: 400, message: "Cart is empty." } };
    }

    let totalAmount = 0;
    const resolvedItems = [];

    for (const item of items) {
        const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const product = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'active'").get(item.id);
        if (product) {
            if (product.stock_quantity < quantity) {
                return {
                    error: {
                        status: 400,
                        message: `Insufficient stock for '${product.name}'. Available: ${product.stock_quantity}.`
                    }
                };
            }
            const unitPrice = product.discount_price !== null && product.discount_price < product.price
                ? product.discount_price
                : product.price;
            totalAmount += unitPrice * quantity;
            resolvedItems.push({
                product_id: product.id,
                store_id: product.store_id,
                owner_user_id: product.owner_user_id,
                product_name: product.name,
                quantity,
                unit_price: unitPrice,
                isDbProduct: true
            });
            continue;
        }

        const catalogProduct = db.prepare("SELECT * FROM catalog_products WHERE id = ? AND status = 'active'").get(item.id);
        if (!catalogProduct) {
            return { error: { status: 400, message: "Product is no longer available." } };
        }
        if (catalogProduct.stock_quantity < quantity) {
            return {
                error: {
                    status: 400,
                    message: `Insufficient stock for '${catalogProduct.name}'. Available: ${catalogProduct.stock_quantity}.`
                }
            };
        }
        totalAmount += catalogProduct.price * quantity;
        resolvedItems.push({
            product_id: catalogProduct.id,
            store_id: null,
            owner_user_id: null,
            product_name: catalogProduct.name,
            quantity,
            unit_price: catalogProduct.price,
            isDbProduct: false,
            isCatalogProduct: true
        });
    }

    return { resolvedItems, totalAmount };
}

export function createPaidOrder({ user, deliveryAddress, resolvedItems, totalAmount, razorpayOrderId, razorpayPaymentId }) {
    db.exec("BEGIN IMMEDIATE");
    try {
        const existing = db.prepare("SELECT id FROM orders WHERE razorpay_payment_id = ?").get(razorpayPaymentId);
        if (existing) {
            db.exec("COMMIT");
            return { orderId: existing.id, alreadyCreated: true };
        }

        const orderRes = db.prepare(`
            INSERT INTO orders (
                customer_user_id, customer_name, customer_email, delivery_address,
                total_amount, payment_status, razorpay_order_id, razorpay_payment_id
            ) VALUES (?, ?, ?, ?, ?, 'Paid', ?, ?)
        `).run(
            user.id,
            user.name,
            user.email,
            deliveryAddress,
            totalAmount,
            razorpayOrderId,
            razorpayPaymentId
        );
        const orderId = Number(orderRes.lastInsertRowid);

        for (const item of resolvedItems) {
            db.prepare(`
                INSERT INTO order_items (order_id, product_id, store_id, owner_user_id, product_name, quantity, unit_price, item_status, shipping_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'New', 'Pending')
            `).run(orderId, item.product_id, item.store_id, item.owner_user_id, item.product_name, item.quantity, item.unit_price);

            if (item.isDbProduct) {
                db.prepare("UPDATE products SET stock_quantity = stock_quantity - ?, sold_quantity = sold_quantity + ? WHERE id = ?")
                    .run(item.quantity, item.quantity, item.product_id);
            } else if (item.isCatalogProduct) {
                db.prepare("UPDATE catalog_products SET stock_quantity = stock_quantity - ?, sold_quantity = sold_quantity + ? WHERE id = ?")
                    .run(item.quantity, item.quantity, item.product_id);
            }

            if (item.owner_user_id) {
                db.prepare("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)")
                    .run(
                        item.owner_user_id,
                        "New Order Received",
                        `Order #${orderId}: ${item.quantity}x ${item.product_name}`,
                        "/pages/furniture_owner/dashboard/index.html"
                    );
            }
        }

        db.exec("COMMIT");
        return { orderId, alreadyCreated: false };
    } catch (error) {
        try {
            db.exec("ROLLBACK");
        } catch {
            // The transaction may already be closed by SQLite.
        }
        throw error;
    }
}
