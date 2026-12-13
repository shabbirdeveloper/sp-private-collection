// Server-only helpers. Runs in Vercel functions; never shipped to the browser.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
export const newToken = () => randomBytes(24).toString("base64url");

/** Minimal PostgREST client with the service key (bypasses RLS: server only). */
export async function db(path, { method = "GET", body, prefer } = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) throw httpError(500, "Server is not configured.");
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : method !== "GET" ? { Prefer: "return=representation" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) {
    console.error("db error", path, r.status, text.slice(0, 300));
    throw httpError(500, "Database error.");
  }
  return text ? JSON.parse(text) : null;
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function clientIp(req) {
  const xf = String(req.headers["x-forwarded-for"] || "");
  return (xf.split(",")[0] || req.headers["x-real-ip"] || req.socket?.remoteAddress || "").trim();
}

export function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || "")
    .split(";")
    .forEach((p) => {
      const i = p.indexOf("=");
      if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
    });
  return out;
}

export function cookie(name, value, { maxAge, path = "/" } = {}) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    maxAge !== undefined ? `Max-Age=${maxAge}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function noStore(res) {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.setHeader("Referrer-Policy", "no-referrer");
}

export function send(res, status, data) {
  noStore(res);
  res.status(status).json(data);
}

export function wrap(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      if (!e.status) console.error(e);
      send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong." });
    }
  };
}

/* ---------- admin session (HMAC-signed cookie, 12 h) ---------- */
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SESSION_SECRET = process.env.SESSION_SECRET || "";

const sign = (v) => createHmac("sha256", SESSION_SECRET).update(v).digest("base64url");

export function safeEqual(a, b) {
  const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b));
  return timingSafeEqual(x, y);
}

export function checkPassword(pw) {
  if (ADMIN_PASSWORD.length < 12 || SESSION_SECRET.length < 32) throw httpError(500, "Admin is not configured.");
  return safeEqual(String(pw || ""), ADMIN_PASSWORD);
}

export function makeSession() {
  const exp = String(Date.now() + 12 * 3600 * 1000);
  return `${exp}.${sign(exp)}`;
}

export function isAdmin(req) {
  if (!SESSION_SECRET) return false;
  const v = parseCookies(req).pc_admin || "";
  const [exp, sig] = v.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(exp));
}

/* ---------- property shaping ---------- */
const hasWord = (arr, re) => (arr || []).some((s) => re.test(String(s)));

export function shapeProperty(cp, p, { priceMode, admin = false } = {}) {
  const images = (p.property_images || [])
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((i) => ({ url: i.url, label: i.label || "" }));
  const words = [...(p.amenities || []), ...(p.highlights || [])];
  const lift =
    cp.lift || (hasWord(words, /\b(lift|elevator)\b/i) ? "Yes" : hasWord(words, /no (lift|elevator)/i) ? "No" : "");
  const out = {
    id: p.id,
    code: p.property_code || "",
    title: p.title,
    location: p.location || "",
    type: p.property_type || "",
    bedrooms: p.bedrooms ?? 0,
    bathrooms: p.bathrooms ?? 0,
    guests: p.max_guests ?? null,
    size: p.size || "",
    distance: p.distance_from_city_center || "",
    parking: cp.parking || p.parking || "",
    lift,
    description: p.short_description || "",
    highlights: (p.highlights || []).slice(0, 6),
    note: cp.note || "",
    images,
    priceRange: priceMode === "range" ? cp.price_range || "" : "",
  };
  // Street address and vendor stay off the public page (private homes).
  if (admin) Object.assign(out, { address: p.address || "", visible: cp.visible, price_range: cp.price_range || "", lift_override: cp.lift || "", parking_override: cp.parking || "", sort_order: cp.sort_order, slug: p.slug });
  return out;
}

export const PROPERTY_FIELDS =
  "id,slug,title,location,address,property_type,bedrooms,bathrooms,max_guests,size,distance_from_city_center,parking,short_description,highlights,amenities,property_code,property_images(url,label,sort_order)";

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
