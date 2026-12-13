// /api/admin — everything the owner needs: properties, collections, tab and property switches,
// per-recipient links and enquiries. Protected by ADMIN_PASSWORD (server env) and an
// HMAC-signed httpOnly session cookie.
import {
  db, wrap, send, httpError, checkPassword, makeSession, isAdmin, cookie, clientIp, newToken, sha256,
  shapeProperty, PROPERTY_FIELDS, cleanTabs, signPaths, signUpload, removePaths, imagePaths, IMAGE_PATH, IMAGE_TYPES,
} from "./_lib.js";

const UUID = /^[0-9a-f-]{36}$/i;
const id = (v) => {
  if (!UUID.test(String(v || ""))) throw httpError(400, "Bad id.");
  return String(v);
};
const txt = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const intOrNull = (v, min = 0, max = 10_000_000) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw httpError(400, "Please check the numbers.");
  return n;
};
const dateOrNull = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
const slugify = (s) =>
  txt(s, 80).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const listParam = (arr) => `(${arr.map((s) => `"${s.replace(/["\\]/g, "")}"`).join(",")})`;
const STATUSES = ["Available", "Prov. reserved", "Offered", "Booked"];


function propertyFields(b) {
  const f = {};
  if (b.code !== undefined) {
    f.code = txt(b.code, 20).toUpperCase().replace(/\s+/g, "");
    if (!f.code) throw httpError(400, "Code is required.");
  }
  if (b.pos !== undefined) f.pos = intOrNull(b.pos, 0, 9999);
  if (b.address !== undefined) f.address = txt(b.address, 160);
  if (b.place !== undefined) f.place = txt(b.place, 80);
  if (b.walk_min !== undefined) f.walk_min = intOrNull(b.walk_min, 0, 600);
  if (b.by_public_transport !== undefined) f.by_public_transport = !!b.by_public_transport;
  if (b.car_min !== undefined) f.car_min = intOrNull(b.car_min, 0, 600);
  if (b.bedrooms !== undefined) f.bedrooms = intOrNull(b.bedrooms, 0, 20) ?? 0;
  if (b.bathrooms !== undefined) f.bathrooms = txt(b.bathrooms, 20);
  if (b.lift !== undefined) f.lift = ["Yes", "No"].includes(b.lift) ? b.lift : "";
  if (b.parking !== undefined) f.parking = txt(b.parking, 80);
  if (b.status !== undefined) {
    if (!STATUSES.includes(b.status)) throw httpError(400, "Unknown status.");
    f.status = b.status;
  }
  if (b.price_chf !== undefined) f.price_chf = intOrNull(b.price_chf);
  if (b.price_low_chf !== undefined) f.price_low_chf = intOrNull(b.price_low_chf);
  if (b.price_high_chf !== undefined) f.price_high_chf = intOrNull(b.price_high_chf);
  if (f.price_low_chf != null && f.price_high_chf != null && f.price_high_chf < f.price_low_chf)
    throw httpError(400, "The higher price must not be below the lower price.");
  if (b.brochure_pages !== undefined) f.brochure_pages = intOrNull(b.brochure_pages, 0, 500);
  if (b.brochure_url !== undefined) {
    const u = txt(b.brochure_url, 500);
    if (u && !/^https:\/\/[^\s"<>]+$/.test(u)) throw httpError(400, "The brochure link must start with https://");
    f.brochure_url = u || null;
  }
  if (b.note !== undefined) f.note = txt(b.note, 200) || null;
  return f;
}

async function login(req, res, password) {
  const ip = clientIp(req) || "unknown";
  const [att] = await db(`pc_admin_attempts?ip=eq.${encodeURIComponent(ip)}`);
  if (att?.locked_until && new Date(att.locked_until) > new Date()) throw httpError(429, "Too many tries. Wait 15 minutes.");
  if (!checkPassword(password)) {
    const fails = (att?.fails || 0) + 1;
    await db("pc_admin_attempts?on_conflict=ip", {
      method: "POST",
      body: { ip, fails: fails >= 5 ? 0 : fails, locked_until: fails >= 5 ? new Date(Date.now() + 15 * 60e3).toISOString() : null },
      prefer: "resolution=merge-duplicates,return=minimal",
    });
    throw httpError(401, "Wrong password.");
  }
  if (att) await db(`pc_admin_attempts?ip=eq.${encodeURIComponent(ip)}`, { method: "DELETE", prefer: "return=minimal" });
  res.setHeader("Set-Cookie", cookie("pc_admin", makeSession(), { maxAge: 12 * 3600 }));
  return { ok: true };
}

async function collectionDetail(collectionId) {
  const [col] = await db(`pc_collections?id=eq.${collectionId}`);
  if (!col) throw httpError(404, "Collection not found.");
  const [rows, links, enquiries] = await Promise.all([
    db(`pc_collection_properties?collection_id=eq.${collectionId}&select=*,pc_properties(${PROPERTY_FIELDS})&order=sort_order.asc`),
    db(`pc_links?collection_id=eq.${collectionId}&select=id,recipient_name,recipient_email,tabs,created_at,expires_at,revoked,bound_ip,first_opened_at,last_opened_at,open_count,blocked_count,last_blocked_at,last_blocked_ip&order=created_at.desc`),
    db(`pc_enquiries?collection_id=eq.${collectionId}&select=*,pc_properties(code,address),pc_links(recipient_name)&order=created_at.desc&limit=200`),
  ]);
  return {
    collection: col,
    properties: await shapeAll(rows.filter((r) => r.pc_properties), (r) => r.pc_properties),
    links,
    enquiries,
  };
}

// Admin views get read links for the stored photos (1 hour).
// Pass collection rows with propOf to keep their per-page fields; plain property rows without it.
async function shapeAll(items, propOf = null) {
  const prop = propOf || ((x) => x);
  const signed = await signPaths(imagePaths(items.map(prop)));
  return items.map((it) => shapeProperty(propOf ? it : null, prop(it), { admin: true, signed }));
}

async function oneProperty(pid) {
  const [p] = await db(`pc_properties?id=eq.${pid}&select=${PROPERTY_FIELDS}`);
  return p ? (await shapeAll([p]))[0] : null;
}

const MAX_IMAGES = 80;

async function getImages(propertyId) {
  const [p] = await db(`pc_properties?id=eq.${propertyId}&select=id,images`);
  if (!p) throw httpError(404, "Property not found.");
  return Array.isArray(p.images) ? p.images : [];
}

async function saveImages(propertyId, images) {
  await db(`pc_properties?id=eq.${propertyId}`, { method: "PATCH", body: { images }, prefer: "return=minimal" });
}

// A stored path must belong to this property and be one the server made.
const ownPath = (propertyId, p) => typeof p === "string" && IMAGE_PATH.test(p) && p.startsWith(`${propertyId}/`);

export default wrap(async (req, res) => {
  if (req.method !== "POST") throw httpError(405, "Method not allowed.");
  const b = typeof req.body === "object" && req.body ? req.body : {};

  if (b.action === "login") return send(res, 200, await login(req, res, b.password));
  if (b.action === "logout") {
    res.setHeader("Set-Cookie", cookie("pc_admin", "", { maxAge: 0 }));
    return send(res, 200, { ok: true });
  }
  if (!isAdmin(req)) throw httpError(401, "Please sign in.");

  switch (b.action) {
    case "me":
      return send(res, 200, { ok: true });

    /* ---------- property list (shared by all collections) ---------- */
    case "properties": {
      const rows = await db(`pc_properties?select=${PROPERTY_FIELDS}&order=pos.asc.nullslast,code.asc`);
      return send(res, 200, { properties: await shapeAll(rows) });
    }

    case "saveProperty": {
      const f = propertyFields(b);
      if (b.propertyId) {
        await db(`pc_properties?id=eq.${id(b.propertyId)}`, { method: "PATCH", body: f, prefer: "return=minimal" });
        return send(res, 200, { ok: true });
      }
      if (!f.code) throw httpError(400, "Code is required.");
      const dupe = await db(`pc_properties?code=eq.${encodeURIComponent(f.code)}&select=id`);
      if (dupe.length) throw httpError(400, `A property with code ${f.code} already exists.`);
      const [p] = await db("pc_properties", { method: "POST", body: f });
      return send(res, 200, { property: (await shapeAll([p]))[0] });
    }

    case "deleteProperty": {
      const pid = id(b.propertyId);
      const old = await getImages(pid);
      await db(`pc_properties?id=eq.${pid}`, { method: "DELETE", prefer: "return=minimal" });
      await removePaths(old.map((i) => i?.path).filter((p) => ownPath(pid, p))).catch((e) => console.error("photo cleanup", e?.message));
      return send(res, 200, { ok: true });
    }

    /* ---------- private photos / brochure pages ---------- */
    case "signUpload": {
      // Gives the browser a one-time link to upload one file straight to the private bucket.
      const pid = id(b.propertyId);
      const ext = IMAGE_TYPES[b.contentType];
      if (!ext) throw httpError(400, "Only JPG, PNG or WebP images.");
      const current = await getImages(pid);
      if (current.length >= MAX_IMAGES) throw httpError(400, `A property can have up to ${MAX_IMAGES} images.`);
      const path = `${pid}/${newToken().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24)}.${ext}`;
      return send(res, 200, { path, uploadUrl: await signUpload(path) });
    }

    case "addImages": {
      // Called after the files are uploaded: appends them in the order given.
      const pid = id(b.propertyId);
      const paths = (Array.isArray(b.paths) ? b.paths : []).filter((p) => ownPath(pid, p));
      if (!paths.length) throw httpError(400, "No uploaded images to add.");
      const current = await getImages(pid);
      const have = new Set(current.map((i) => i?.path).filter(Boolean));
      const next = current.concat(paths.filter((p) => !have.has(p)).map((path) => ({ path, label: "" })));
      if (next.length > MAX_IMAGES) throw httpError(400, `A property can have up to ${MAX_IMAGES} images.`);
      await saveImages(pid, next);
      return send(res, 200, { property: await oneProperty(pid) });
    }

    case "setImages": {
      // New order, labels, and deletions. Only images already on the property are kept.
      const pid = id(b.propertyId);
      const current = await getImages(pid);
      const byKey = new Map(current.map((i) => [i?.path || i?.url, i]));
      const seen = new Set();
      const next = [];
      for (const it of Array.isArray(b.images) ? b.images : []) {
        const key = it?.path || it?.url;
        if (!key || seen.has(key) || !byKey.has(key)) continue;
        seen.add(key);
        next.push({ ...byKey.get(key), label: txt(it.label, 80) });
      }
      const removed = current.map((i) => i?.path).filter((p) => p && !seen.has(p) && ownPath(pid, p));
      await saveImages(pid, next);
      if (removed.length) await removePaths(removed).catch((e) => console.error("photo cleanup", e?.message));
      return send(res, 200, { property: await oneProperty(pid) });
    }

    /* ---------- collections ---------- */
    case "collections":
      return send(res, 200, { collections: await db("pc_collections?select=*&order=created_at.desc") });

    case "detail":
      return send(res, 200, await collectionDetail(id(b.collectionId)));

    case "createCollection": {
      const name = txt(b.name, 120);
      if (!name) throw httpError(400, "Name is required.");
      const [col] = await db("pc_collections", {
        method: "POST",
        body: { name, slug: (slugify(b.slug || name) || "collection") + "-" + newToken().slice(0, 4).toLowerCase() },
      });
      return send(res, 200, { collection: col });
    }

    case "updateCollection": {
      const f = {};
      if (b.name !== undefined) f.name = txt(b.name, 120) || "Collection";
      if (b.intro !== undefined) f.intro = txt(b.intro, 400) || null;
      if (b.stay_label !== undefined) f.stay_label = txt(b.stay_label, 120);
      for (const t of ["notes", "price_notes", "range_notes"]) if (b[t] !== undefined) f[t] = txt(b[t], 2000) || null;
      if (b.check_in !== undefined) f.check_in = dateOrNull(b.check_in);
      if (b.check_out !== undefined) f.check_out = dateOrNull(b.check_out);
      for (const t of ["tab_request", "tab_range", "tab_price", "show_address", "ip_strict", "active"])
        if (b[t] !== undefined) f[t] = !!b[t];
      if (b.link_mode !== undefined) f.link_mode = b.link_mode === "once" ? "once" : "device";
      await db(`pc_collections?id=eq.${id(b.collectionId)}`, { method: "PATCH", body: f, prefer: "return=minimal" });
      return send(res, 200, { ok: true });
    }

    case "addProperties": {
      const collectionId = id(b.collectionId);
      // Accepts property ids, a pasted list of codes ("DQ189DP, CA113DP"), or all: true.
      let ids = Array.isArray(b.propertyIds) ? b.propertyIds.filter((v) => UUID.test(v)) : [];
      let notFound = [];
      if (b.all) {
        ids = ids.concat((await db("pc_properties?select=id")).map((p) => p.id));
      } else {
        const codes = txt(b.codes, 4000).toUpperCase().split(/[\s,;]+/).filter(Boolean).slice(0, 200);
        if (codes.length) {
          const found = await db(`pc_properties?code=in.${encodeURIComponent(listParam(codes))}&select=id,code`);
          const have = new Set(found.map((f) => String(f.code).toUpperCase()));
          notFound = codes.filter((c) => !have.has(c));
          ids = ids.concat(found.map((f) => f.id));
        }
      }
      const existing = await db(`pc_collection_properties?collection_id=eq.${collectionId}&select=property_id,sort_order`);
      const already = new Set(existing.map((r) => r.property_id));
      let next = existing.reduce((m, r) => Math.max(m, r.sort_order || 0), 0);
      const body = [...new Set(ids)].filter((pid) => !already.has(pid)).map((pid) => ({ collection_id: collectionId, property_id: pid, sort_order: ++next }));
      if (body.length)
        await db("pc_collection_properties?on_conflict=collection_id,property_id", {
          method: "POST",
          body,
          prefer: "resolution=ignore-duplicates,return=minimal",
        });
      return send(res, 200, { added: body.length, notFound });
    }

    case "updateCollectionProperty": {
      const f = {};
      if (b.visible !== undefined) f.visible = !!b.visible;
      if (b.note !== undefined) f.note = txt(b.note, 200) || null;
      if (b.sort_order !== undefined) f.sort_order = Number.parseInt(b.sort_order, 10) || 0;
      await db(`pc_collection_properties?collection_id=eq.${id(b.collectionId)}&property_id=eq.${id(b.propertyId)}`, {
        method: "PATCH", body: f, prefer: "return=minimal",
      });
      return send(res, 200, { ok: true });
    }

    case "setAllVisible":
      await db(`pc_collection_properties?collection_id=eq.${id(b.collectionId)}`, {
        method: "PATCH", body: { visible: !!b.visible }, prefer: "return=minimal",
      });
      return send(res, 200, { ok: true });

    case "removeProperty":
      await db(`pc_collection_properties?collection_id=eq.${id(b.collectionId)}&property_id=eq.${id(b.propertyId)}`, {
        method: "DELETE", prefer: "return=minimal",
      });
      return send(res, 200, { ok: true });

    /* ---------- per-recipient links ---------- */
    case "createLink": {
      const recipient_name = txt(b.recipient_name, 120);
      if (!recipient_name) throw httpError(400, "Who is this link for?");
      const days = Number.parseInt(b.expires_days, 10);
      const token = newToken();
      await db("pc_links", {
        method: "POST",
        body: {
          collection_id: id(b.collectionId),
          token_hash: sha256(token),
          recipient_name,
          recipient_email: txt(b.recipient_email, 160) || null,
          tabs: cleanTabs(b.tabs),
          expires_at: Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400e3).toISOString() : null,
        },
        prefer: "return=minimal",
      });
      const host = process.env.PUBLIC_BASE_URL || `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
      // The token is shown once here; only its hash is stored.
      return send(res, 200, { url: `${host.replace(/\/$/, "")}/v/${token}` });
    }

    case "updateLink":
      await db(`pc_links?id=eq.${id(b.linkId)}`, { method: "PATCH", body: { tabs: cleanTabs(b.tabs) }, prefer: "return=minimal" });
      return send(res, 200, { ok: true });

    case "revokeLink":
      await db(`pc_links?id=eq.${id(b.linkId)}`, { method: "PATCH", body: { revoked: !!(b.revoked ?? true) }, prefer: "return=minimal" });
      return send(res, 200, { ok: true });

    case "resetLink": // e.g. the recipient changed phone: next open binds again
      await db(`pc_links?id=eq.${id(b.linkId)}`, {
        method: "PATCH", body: { bound_device: null, bound_ip: null, first_opened_at: null }, prefer: "return=minimal",
      });
      return send(res, 200, { ok: true });

    default:
      throw httpError(400, "Unknown action.");
  }
});
