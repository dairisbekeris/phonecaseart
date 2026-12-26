import { requireAdmin, json } from "../_shared.js";
import { SITE_PAGES } from "../_site-content.js";

function pageMap(rows) {
  const saved = new Map(rows.map(row => [row.slug, row]));
  return SITE_PAGES.map(fallback => {
    const row = saved.get(fallback.slug);
    return row ? {
      slug: row.slug,
      label: fallback.label,
      title: row.title,
      content: row.content,
      published: Number(row.published) === 1,
      updated_at: row.updated_at || null
    } : {...fallback, updated_at: null};
  });
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({error:"Database is not configured."},503);
  const url = new URL(request.url);
  const isAdmin = url.searchParams.get("admin") === "1";
  if (isAdmin && !await requireAdmin(request, env)) return json({error:"Unauthorized."},401);

  try {
    const {results=[]} = await env.DB.prepare("SELECT slug,title,content,published,updated_at FROM site_pages").all();
    const pages = pageMap(results);
    const slug = url.searchParams.get("slug");
    if (slug) {
      const page = pages.find(item => item.slug === slug);
      if (!page || (!isAdmin && !page.published)) return json({error:"Page not found."},404);
      return json(page);
    }
    return json(isAdmin ? pages : pages.filter(page => page.published));
  } catch {
    return json({error:"Could not load website pages."},500);
  }
}

export async function onRequestPut({ request, env }) {
  if (!await requireAdmin(request, env)) return json({error:"Unauthorized."},401);
  if (!env.DB) return json({error:"Database is not configured."},503);

  let body;
  try { body = await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({error:"Invalid page details."},400);
  const definition = SITE_PAGES.find(page => page.slug === body.slug);
  const title = String(body.title || "").trim();
  const content = typeof body.content === "string" ? body.content : null;
  if (!definition || !title || title.length > 160 || content === null || content.length > 30000) {
    return json({error:"Check the page name, title and content."},400);
  }
  const published = body.published === false || body.published === 0 ? 0 : 1;
  if (published && !content.trim()) return json({error:"Add the approved page content before publishing."},400);

  try {
    await env.DB.prepare(`
      INSERT INTO site_pages (slug,title,content,published,updated_at)
      VALUES (?,?,?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(slug) DO UPDATE SET
        title=excluded.title,
        content=excluded.content,
        published=excluded.published,
        updated_at=CURRENT_TIMESTAMP
    `).bind(definition.slug,title,content,published).run();
    return json({ok:true,page:{slug:definition.slug,label:definition.label,title,content,published:!!published}});
  } catch {
    return json({error:"Could not save website page."},500);
  }
}
