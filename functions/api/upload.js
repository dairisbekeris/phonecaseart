import {requireAdmin, json} from "../../shared/_shared.js";
export async function onRequestPost({request,env}) {
  if (!await requireAdmin(request,env)) return json({error:"Unauthorized."},401);
  if (!env.IMAGES) return json({error:"Image storage is not configured."},503);
  const form = await request.formData();
  const file = form.get("image");
  if (!(file instanceof File)) return json({error:"Choose an image file."},400);
  if (!["image/jpeg","image/png","image/webp"].includes(file.type)) return json({error:"Use JPG, PNG or WebP."},415);
  if (file.size > 8*1024*1024) return json({error:"Image must be 8 MB or smaller."},413);
  const ext = file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
  const key = `${crypto.randomUUID()}.${ext}`;
  await env.IMAGES.put(key,file.stream(),{httpMetadata:{contentType:file.type}});
  const base = (env.PUBLIC_IMAGE_BASE_URL||"").replace(/\/$/,"");
  if (!base) return json({error:"Set PUBLIC_IMAGE_BASE_URL to your public R2/custom-domain base URL."},503);
  return json({key,url:`${base}/${key}`});
}
