import { requireAdmin, json } from "../_shared.js";

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "Database unavailable." }, 503);

  const url = new URL(request.url);
  const admin = url.searchParams.get("admin") === "1";

  if (admin && !(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  const productId = url.searchParams.get("product_id");

  if (admin) {
    const { results = [] } = await env.DB.prepare(`
      SELECT r.*,
        (SELECT reply_text FROM review_replies
         WHERE review_id = r.id
         ORDER BY created_at DESC LIMIT 1) AS admin_reply
      FROM customer_reviews r
      ORDER BY r.created_at DESC
    `).all();

    return json(results);
  }

  let query = `
    SELECT r.id, r.product_id, r.customer_name, r.rating,
      r.review_text, r.image_key, r.verified_purchase, r.created_at,
      (SELECT reply_text FROM review_replies
       WHERE review_id = r.id
       ORDER BY created_at DESC LIMIT 1) AS admin_reply
    FROM customer_reviews r
    WHERE r.status = 'approved'
  `;

  if (productId) query += " AND r.product_id = ?";
  query += " ORDER BY r.created_at DESC";

  const statement = env.DB.prepare(query);
  const { results = [] } = productId
    ? await statement.bind(productId).all()
    : await statement.all();

  return json(results);
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: "Database unavailable." }, 503);

  let p;
  try {
    p = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const name = String(p.customer_name || "").trim();
  const email = String(p.customer_email || "").trim();
  const review = String(p.review_text || "").trim();
  const rating = Number(p.rating);
  const productId = String(p.product_id || "").trim();

  if (!name || name.length > 100 ||
      !email || email.length > 200 ||
      !email.includes("@") ||
      !review || review.length > 3000 ||
      !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      !productId) {
    return json({ error: "Please check your review details." }, 400);
  }

  const product = await env.DB.prepare(
    "SELECT id FROM products WHERE id=? AND active=1"
  ).bind(productId).first();

  if (!product) return json({ error: "Product not found." }, 404);

  const id = crypto.randomUUID();

  await env.DB.prepare(`
    INSERT INTO customer_reviews
    (id, product_id, customer_name, customer_email,
     rating, review_text, image_key, verified_purchase, status)
    VALUES (?, ?, ?, ?, ?, ?, '', 0, 'pending')
  `).bind(id, productId, name, email, rating, review).run();

  return json({ ok: true, id, message: "Review submitted for moderation." });
}

export async function onRequestPut({ request, env }) {
  if (!(await requireAdmin(request, env))) {
    return json({ error: "Unauthorized." }, 401);
  }

  let p;
  try {
    p = await request.json();
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  if (!p.id) return json({ error: "Missing review ID." }, 400);

  if (p.status !== undefined) {
    if (!["pending", "approved", "rejected"].includes(p.status)) {
      return json({ error: "Invalid review status." }, 400);
    }

    await env.DB.prepare(
      "UPDATE customer_reviews SET status=? WHERE id=?"
    ).bind(p.status, p.id).run();
  }

  if (typeof p.reply_text === "string" && p.reply_text.trim()) {
    const review = await env.DB.prepare(
      "SELECT id FROM customer_reviews WHERE id=?"
    ).bind(p.id).first();

    if (!review) return json({ error: "Review not found." }, 404);

    await env.DB.prepare(`
      INSERT INTO review_replies
      (id, review_id, admin_name, reply_text)
      VALUES (?, ?, 'PhoneCaseArt', ?)
    `).bind(crypto.randomUUID(), p.id, p.reply_text.trim()).run();
  }

  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!(await requireAdmin(request, env))) return json({ error: "Unauthorized." }, 401);
  if (!env.DB) return json({ error: "Database unavailable." }, 503);
  let p;
  try { p = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
  if (typeof p?.id !== "string" || !p.id.trim()) return json({ error: "Missing review ID." }, 400);
  try {
    const result = await env.DB.batch([
      env.DB.prepare("DELETE FROM review_replies WHERE review_id=?").bind(p.id),
      env.DB.prepare("DELETE FROM customer_reviews WHERE id=?").bind(p.id)
    ]);
    if (!result[1].meta?.changes) return json({ error: "Review not found." }, 404);
    return json({ ok: true });
  } catch {
    return json({ error: "Could not delete review." }, 500);
  }
}
