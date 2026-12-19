import {requireAdmin, json, cleanProduct} from "../_shared.js";
export async function onRequestGet({env}) {
  if (!env.DB) return json({error:"Database is not configured."},503);
  const {results=[]} = await env.DB.prepare("SELECT * FROM products WHERE active=1 ORDER BY created_at DESC").all();
  return json(results.map(cleanProduct));
}
export async function onRequestPost({request, env}) {
  if (!await requireAdmin(request,env)) return json({error:"Unauthorized."},401);
  let p; try { p=await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (!p.name?.trim() || !Number.isFinite(Number(p.price)) || Number(p.price)<0) return json({error:"Enter a product name and valid price."},400);
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO products (id,name,description,price,category,image_key,image_url,images,device_models,case_types,active)
    VALUES (?,?,?,?,?,?,?,?,?,?,1)`).bind(id,p.name.trim(),p.description||"",Number(p.price),p.category||"Abstract",p.image_key||"",p.image_url||"",JSON.stringify(Array.isArray(p.images)?p.images.slice(0,10):[]),JSON.stringify(p.device_models||[]),JSON.stringify(p.case_types||[])).run();
  return json({ok:true,id});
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
  let p; try { p=await request.json(); } catch { return json({error:"Invalid JSON."},400); }
  if (!p.id) return json({error:"Missing product id."},400);
  await env.DB.prepare("UPDATE products SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(p.id).run();
  return json({ok:true});
}
