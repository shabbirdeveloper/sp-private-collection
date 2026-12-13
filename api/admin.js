// /api/admin — everything the owner needs: switch properties on/off, make and revoke links, read enquiries.
// Protected by ADMIN_PASSWORD (server env) and an HMAC-signed httpOnly session cookie.
import { db, wrap, send, httpError, checkPassword, makeSession, isAdmin, cookie, clientIp, newToken, sha256, shapeProperty, PROPERTY_FIELDS } from "./_lib.js";

const UUID = /^[0-9a-f-]{36}$/i;
const id = (v) => {
  if (!UUID.test(String(v || ""))) throw httpError(400, "Bad id.");
  return String(v);
};
const txt = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const slugify = (s) =>
  txt(s, 80).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const listParam = (arr) => `(${arr.map((s) => `"${s.replace(/["\\]/g, "")}"`).join(",")})`;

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
    db(`pc_collection_properties?collection_id=eq.${collectionId}&select=*,properties(${PROPERTY_FIELDS})&order=sort_order.asc`),
    db(`pc_links?collection_id=eq.${collectionId}&select=id,recipient_name,recipient_email,created_at,expires_at,revoked,bound_ip,first_opened_at,last_opened_at,open_count,blocked_count,last_blocked_at,last_blocked_ip&order=created_at.desc`),
    db(`pc_enquiries?collection_id=eq.${collectionId}&select=*,properties(title,property_code),pc_links(recipient_name)&order=created_at.desc&limit=200`),
  ]);
  return {
    collection: col,
    properties: rows.filter((r) => r.properties).map((r) => shapeProperty(r, r.properties, { priceMode: "range", admin: true })),
    links,
    enquiries,
  };
}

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

    case "collections":
      return send(res, 200, { collections: await db("pc_collections?select=*&order=created_at.desc") });

    case "detail":
      return send(res, 200, await collectionDetail(id(b.collectionId)));

    case "createCollection": {
      const name = txt(b.name, 120);
      if (!name) throw httpError(400, "Name is required.");
      const [col] = await db("pc_collections", {
        method: "POST",
        body: {
          name,
          slug: slugify(b.slug || name) + "-" + newToken().slice(0, 4).toLowerCase(),
          price_mode: b.price_mode === "range" ? "range" : "request",
          link_mode: b.link_mode === "once" ? "once" : "device",
        },
      });
      return send(res, 200, { collection: col });
    }

    case "updateCollection": {
      const f = {};
      if (b.name !== undefined) f.name = txt(b.name, 120) || "Collection";
      if (b.intro !== undefined) f.intro = txt(b.intro, 400) || null;
      if (b.price_mode !== undefined) f.price_mode = b.price_mode === "range" ? "range" : "request";
      if (b.link_mode !== undefined) f.link_mode = b.link_mode === "once" ? "once" : "device";
      if (b.ip_strict !== undefined) f.ip_strict = !!b.ip_strict;
      if (b.active !== undefined) f.active = !!b.active;
      await db(`pc_collections?id=eq.${id(b.collectionId)}`, { method: "PATCH", body: f, prefer: "return=minimal" });
      return send(res, 200, { ok: true });
    }

    case "searchProperties": {
      const q = txt(b.q, 60).replace(/[%*,()"\\]/g, " ").trim();
      if (q.length < 2) return send(res, 200, { results: [] });
      const results = await db(
        `properties?or=(title.ilike.*${encodeURIComponent(q)}*,property_code.ilike.*${encodeURIComponent(q)}*,address.ilike.*${encodeURIComponent(q)}*)&select=id,title,property_code,location&order=property_code.asc&limit=30`
      );
      return send(res, 200, { results });
    }

    case "addProperties": {
      const collectionId = id(b.collectionId);
      // Accepts property ids, or a pasted list of codes like "EW-01, EW-02 EW-03".
      let ids = Array.isArray(b.propertyIds) ? b.propertyIds.filter((v) => UUID.test(v)) : [];
      const codes = txt(b.codes, 4000).split(/[\s,;]+/).filter(Boolean).slice(0, 200);
      let notFound = [];
      if (codes.length) {
        const found = await db(`properties?property_code=in.${encodeURIComponent(listParam(codes))}&select=id,property_code`);
        const have = new Set(found.map((f) => String(f.property_code).toLowerCase()));
        notFound = codes.filter((c) => !have.has(c.toLowerCase()));
        ids = ids.concat(found.map((f) => f.id));
      }
      const existing = await db(`pc_collection_properties?collection_id=eq.${collectionId}&select=sort_order`);
      let next = existing.reduce((m, r) => Math.max(m, r.sort_order || 0), 0);
      const body = [...new Set(ids)].map((pid) => ({ collection_id: collectionId, property_id: pid, sort_order: ++next }));
      if (body.length)
        await db("pc_collection_properties?on_conflict=collection_id,property_id", {
          method: "POST",
          body,
          prefer: "resolution=ignore-duplicates,return=minimal",
        });
      return send(res, 200, { added: body.length, notFound });
    }

    case "updateProperty": {
      const f = {};
      if (b.visible !== undefined) f.visible = !!b.visible;
      if (b.price_range !== undefined) f.price_range = txt(b.price_range, 80) || null;
      if (b.lift !== undefined) f.lift = txt(b.lift, 20) || null;
      if (b.parking !== undefined) f.parking = txt(b.parking, 80) || null;
      if (b.note !== undefined) f.note = txt(b.note, 200) || null;
      if (b.sort_order !== undefined) f.sort_order = Number.parseInt(b.sort_order, 10) || 0;
      await db(`pc_collection_properties?collection_id=eq.${id(b.collectionId)}&property_id=eq.${id(b.propertyId)}`, {
        method: "PATCH", body: f, prefer: "return=minimal",
      });
      return send(res, 200, { ok: true });
    }

    case "removeProperty":
      await db(`pc_collection_properties?collection_id=eq.${id(b.collectionId)}&property_id=eq.${id(b.propertyId)}`, {
        method: "DELETE", prefer: "return=minimal",
      });
      return send(res, 200, { ok: true });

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
          expires_at: Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400e3).toISOString() : null,
        },
        prefer: "return=minimal",
      });
      const host = process.env.PUBLIC_BASE_URL || `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
      // The token is shown once here; only its hash is stored.
      return send(res, 200, { url: `${host.replace(/\/$/, "")}/v/${token}` });
    }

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
