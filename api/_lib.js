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

/* ---------- tabs ---------- */
// Three page versions, each switchable per collection and per link.
export const TABS = ["request", "range", "price"];
export const TAB_LABEL = { request: "Price request", range: "Price range", price: "Price" };

/** Tabs this link may see right now: switched on for the collection AND allowed for the link. */
export function effectiveTabs(col, link) {
  const allowed = Array.isArray(link?.tabs) ? link.tabs : null;
  return TABS.filter((t) => col?.[`tab_${t}`] && (!allowed || allowed.includes(t)));
}

export function cleanTabs(v) {
  if (v === null || v === undefined || v === "") return null;
  const arr = (Array.isArray(v) ? v : [v]).map(String).filter((t) => TABS.includes(t));
  return arr.length ? [...new Set(arr)] : null;
}

/* ---------- property shaping ---------- */
const int = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.round(Number(v)) : null);

/**
 * Public shape. Prices are only included for tabs this link may see, so a
 * "Price request" recipient never receives a figure, not even in the JSON.
 */
export function shapeProperty(cp, p, { tabs = [], showAddress = true, admin = false } = {}) {
  const images = (Array.isArray(p.images) ? p.images : [])
    .filter((i) => i && typeof i.url === "string" && /^https:\/\//.test(i.url))
    .map((i) => ({ url: i.url, label: String(i.label || "") }));
  const out = {
    id: p.id,
    pos: p.pos ?? null,
    code: p.code || "",
    address: showAddress || admin ? p.address || "" : "",
    place: p.place || "",
    walkMin: int(p.walk_min),
    byPublicTransport: !!p.by_public_transport,
    carMin: int(p.car_min),
    bedrooms: int(p.bedrooms) ?? 0,
    bathrooms: p.bathrooms || "",
    lift: p.lift || "",
    parking: p.parking || "",
    status: p.status || "Available",
    brochurePages: int(p.brochure_pages),
    note: cp?.note || p.note || "",
    images,
  };
  if (admin || tabs.includes("price")) out.price = int(p.price_chf);
  if (admin || tabs.includes("range")) {
    out.priceLow = int(p.price_low_chf);
    out.priceHigh = int(p.price_high_chf);
  }
  if (admin)
    Object.assign(out, {
      visible: cp ? cp.visible : undefined,
      sort_order: cp?.sort_order ?? null,
      collection_note: cp?.note || "",
      property_note: p.note || "",
      brochure_url: p.brochure_url || "",
    });
  return out;
}

export const PROPERTY_FIELDS =
  "id,code,pos,address,place,walk_min,by_public_transport,car_min,bedrooms,bathrooms,lift,parking,status,price_chf,price_low_chf,price_high_chf,brochure_pages,brochure_url,images,note";

export const chf = (n) => (n == null ? "" : "CHF " + Math.round(n).toLocaleString("de-CH").replace(/[\u2019']/g, "\u2019"));

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
