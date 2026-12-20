// Public aggregate ratings for product cards.
// Only approved reviews are counted.
export async function onRequestGet({ env }) {
  if (!env.DB) {
    return new Response(JSON.stringify({
      error: "Database unavailable."
    }), {
      status: 503,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }

  try {
    const { results = [] } = await env.DB.prepare(
      "SELECT product_id, ROUND(AVG(rating), 1) AS average_rating, COUNT(*) AS review_count FROM customer_reviews WHERE status = 'approved' GROUP BY product_id"
    ).all();

    return new Response(JSON.stringify(results), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: "Could not load review summaries."
    }), {
      status: 500,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }
}
