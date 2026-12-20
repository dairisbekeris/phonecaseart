import { makeSession, validSession, cookie, json } from "../_shared.js";

export async function onRequestGet({ request, env }) {
  if (await validSession(request, env.SESSION_SECRET)) {
    return json({ ok: true, authenticated: true });
  }

  return json({ error: "Unauthorized." }, 401);
}

export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return json({ error: "Admin authentication is not configured." }, 503);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  if (body.password !== env.ADMIN_PASSWORD) {
    return json({ error: "Incorrect password." }, 401);
  }

  const token = await makeSession(env.SESSION_SECRET);

  return new Response(
    JSON.stringify({ ok: true, authenticated: true }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Set-Cookie": cookie(token)
      }
    }
  );
}

export async function onRequestDelete() {
  return new Response(
    JSON.stringify({ ok: true }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Set-Cookie": cookie("", 0)
      }
    }
  );
}
