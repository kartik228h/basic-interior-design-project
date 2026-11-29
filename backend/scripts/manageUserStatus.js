import db from "../db/database.js";

const [, , email, action, reason = ""] = process.argv;

if (!email || !["approve", "reject", "suspend", "pending"].includes(action)) {
    console.log("Usage: node scripts/manageUserStatus.js <email> <approve|reject|suspend|pending> [reason]");
    process.exit(1);
}

const statusMap = {
    approve: { account_status: "approved", approval_status: "approved" },
    reject: { account_status: "rejected", approval_status: "rejected" },
    suspend: { account_status: "suspended", approval_status: "suspended" },
    pending: { account_status: "pending", approval_status: "pending" }
};

const target = statusMap[action];
const user = db.prepare("SELECT id, role FROM users WHERE email = ?").get(email.toLowerCase());
if (!user) {
    console.error("User not found:", email);
    process.exit(1);
}

db.prepare(`
    UPDATE users
    SET account_status = ?, approval_status = ?, rejection_reason = ?, updated_at = datetime('now')
    WHERE id = ?
`).run(target.account_status, target.approval_status, reason, user.id);

if (user.role === "interior_designer") {
    db.prepare("UPDATE designer_profiles SET verification_status = ? WHERE user_id = ?").run(target.approval_status, user.id);
} else if (user.role === "furniture_owner") {
    db.prepare("UPDATE furniture_stores SET approval_status = ? WHERE owner_user_id = ?").run(target.approval_status, user.id);
}

console.log(`Updated ${email} (${user.role}) -> ${target.approval_status}`);
