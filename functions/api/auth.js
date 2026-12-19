import {makeSession, cookie, json, requireAdmin} from "../_shared.js";

export async function onRequestGet({request, env}) {
  if (!env.SESSION_SECRET) return json({error:"Session secret is not configured."},503);
  if (!await requireAdmin(request,env)) return json({error:"Unauthorized."},401);
  return json({ok:true});
}

export async function onRequestPost({request, env}) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return json({error:"Admin secrets are not configured."},503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({error:"Invalid request."},400);
  }

  if (typeof body.password !== "string" || body.password !== env.ADMIN_PASSWORD) {
    return json({error:"Incorrect password."},401);
  }

  const token = await makeSession(env.SESSION_SECRET);

  return new Response(JSON.stringify({ok:true}), {
    headers:{
      "Content-Type":"application/json",
      "Set-Cookie":cookie(token),
      "Cache-Control":"no-store"
    }
  });
}

export async function onRequestDelete() {
  return new Response(JSON.stringify({ok:true}), {
    headers:{
      "Content-Type":"application/json",
      "Set-Cookie":cookie("",0),
      "Cache-Control":"no-store"
    }
  });
}
