import {requireAdmin, json, cleanProduct} from "../_shared.js";
export async function onRequestGet({request, env}) {
  if (!env.DB) return json({error:"Database is not configured."},503);
  const isAdmin = new URL(request.url).searchParams.get("admin") === "1";
  if (isAdmin && !await requireAdmin(request, env)) return json({error:"Unauthorized."},401);
  try {
    const query = isAdmin
      ? "SELECT * FROM products ORDER BY active DESC, created_at DESC"
      : "SELECT * FROM products WHERE active=1 ORDER BY created_at DESC";
    const {results=[]} = await env.DB.prepare(query).all();
    return json(results.map(cleanProduct));
  } catch {
    return json({error:"Could not load products."},500);
  }
}
export async function onRequestPost({request, env}) {
  if (!await requireAdmin(request,env)) return json({error:"Unauthorized."},401);
  if (!env.DB) return json({error:"Database is not configured."},503);
  let p; try { p=await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (typeof p?.name !== "string" || !p.name.trim() || !Number.isFinite(Number(p.price)) || Number(p.price)<0) return json({error:"Enter a product name and valid price."},400);
  const id = crypto.randomUUID();
  try {
    await env.DB.prepare(`INSERT INTO products (id,name,description,price,category,image_key,image_url,images,device_models,case_types,active)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(id,p.name.trim(),p.description||"",Number(p.price),p.category||"Abstract",p.image_key||"",p.image_url||"",JSON.stringify(Array.isArray(p.images)?p.images.slice(0,10):[]),JSON.stringify(p.device_models||[]),JSON.stringify(p.case_types||[]),p.active===false?0:1).run();
    return json({ok:true,id});
  } catch {
    return json({error:"Could not save product to the database."},500);
  }
}
export async function onRequestPut({request,env}) {
  if (!await requireAdmin(request,env)) return json({error:"Unauthorized."},401);
  let p; try { p=await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (!p.id || !p.name?.trim() || !Number.isFinite(Number(p.price)) || Number(p.price)<0) return json({error:"Missing product details."},400);
  await env.DB.prepare(`UPDATE products SET name=?,description=?,price=?,category=?,image_key=?,image_url=?,images=?,device_models=?,case_types=?,active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
    .bind(p.name.trim(),p.description||"",Number(p.price),p.category||"Abstract",p.image_key||"",p.image_url||"",JSON.stringify(Array.isArray(p.images)?p.images.slice(0,10):[]),JSON.stringify(p.device_models||[]),JSON.stringify(p.case_types||[]),p.active===false?0:1,p.id).run();
  return json({ok:true});
}
export async function onRequestDelete({request,env}) {
  if (!await requireAdmin(request,env)) return json({error:"Unauthorized."},401);
  if (!env.DB) return json({error:"Database is not configured."},503);
  let p; try { p=await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (typeof p?.id !== "string" || !p.id.trim()) return json({error:"Missing product id."},400);
  // Older admin pages use DELETE to hide a product. Require an explicit permanent request.
  if (p.permanent !== true) {
    try {
      const result = await env.DB.prepare("UPDATE products SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(p.id).run();
      return result.meta?.changes ? json({ok:true}) : json({error:"Product not found."},404);
    } catch { return json({error:"Could not hide product."},500); }
  }
  try {
    const product = await env.DB.prepare("SELECT image_key,image_url,images FROM products WHERE id=?").bind(p.id).first();
    if (!product) return json({error:"Product not found."},404);
    const deleted = await env.DB.prepare("DELETE FROM products WHERE id=?").bind(p.id).run();
    if (!deleted.meta?.changes) return json({error:"Product not found."},404);

    // Order items retain their purchase snapshots. Reviews and their images are retained.
    const images = cleanProduct(product).images;
    const keys = [...new Set([product.image_key, ...images.map(image=>image?.key)])]
      .filter(key=>typeof key === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(key));
    let removed = 0, cleanupPending = 0;
    for (const key of keys) {
      try {
        // Never remove an object still used by another product, a review or site design.
        const used = await env.DB.prepare(`SELECT 1 AS found FROM products
          WHERE instr(coalesce(image_key,''),?) OR instr(coalesce(image_url,''),?) OR instr(coalesce(images,''),?)
          UNION ALL SELECT 1 FROM customer_reviews WHERE instr(coalesce(image_key,''),?)
          UNION ALL SELECT 1 FROM site_design WHERE instr(coalesce(settings_json,''),?) LIMIT 1`)
          .bind(key,key,key,key,key).first();
        if (used) continue;
        if (!env.IMAGES) { cleanupPending++; continue; }
        await env.IMAGES.delete(key);
        removed++;
      } catch { cleanupPending++; }
    }
    return json({ok:true,images_removed:removed,image_cleanup_pending:cleanupPending});
  } catch {
    return json({error:"Could not delete product."},500);
  }
}
export async function onRequestPatch({request,env}) {
  if (!await requireAdmin(request,env)) return json({error:"Unauthorized."},401);
  if (!env.DB) return json({error:"Database is not configured."},503);
  let p; try { p=await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (typeof p?.id !== "string" || !p.id.trim() || typeof p.active !== "boolean") return json({error:"Missing product status."},400);
  try {
    const result = await env.DB.prepare("UPDATE products SET active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(p.active?1:0,p.id).run();
    return result.meta?.changes ? json({ok:true}) : json({error:"Product not found."},404);
  } catch { return json({error:"Could not update product status."},500); }
}
