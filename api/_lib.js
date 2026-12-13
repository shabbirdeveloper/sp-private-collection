// Server-only helpers. Runs in Vercel functions; never shipped to the browser.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Accepts the Project URL with or without a trailing "/" or "/rest/v1".
const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

export const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");
export const newToken = () => randomBytes(24).toString("base64url");

/**
 * Plain setup hints for the usual misconfigurations. They name what to check,
 * never a key or a URL, so they are safe to show on the sign-in page.
 */
export function setupHint(status, text) {
  const t = String(text || "");
  if (/PGRST205|42P01|does not exist|schema cache/i.test(t))
    return "Database tables not found. Run supabase/private_collection.sql (then the seed file) in this Supabase project's SQL Editor.";
  if (status === 401 || /invalid api key|jwt|unauthorized|apikey/i.test(t))
    return "Supabase refused the key. Set SUPABASE_SERVICE_ROLE_KEY to this project's service_role or secret key (not the anon or publishable key), from the same project as SUPABASE_URL, then redeploy.";
  if (/42501|permission denied/i.test(t))
    return "The key can't read the tables. Re-run the latest supabase/private_collection.sql and check SUPABASE_SERVICE_ROLE_KEY is the service_role or secret key.";
  return "";
}

function configError() {
  if (!SUPABASE_URL || !SERVICE_KEY) return "Server is not configured: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in Vercel.";
  if (!/^https:\/\//i.test(SUPABASE_URL))
    return "SUPABASE_URL must be the Project URL, like https://xxxx.supabase.co";
  if (/^sb_publishable_/.test(SERVICE_KEY) || /anon/i.test(jwtRole(SERVICE_KEY)))
    return "SUPABASE_SERVICE_ROLE_KEY holds the public anon/publishable key. Use the service_role or secret key, then redeploy.";
  return "";
}

function jwtRole(key) {
  try {
    const part = key.split(".")[1];
    return part ? String(JSON.parse(Buffer.from(part, "base64url").toString()).role || "") : "";
  } catch {
    return "";
  }
}

/** Minimal PostgREST client with the service key (bypasses RLS: server only). */
export async function db(path, { method = "GET", body, prefer } = {}) {
  const bad = configError();
  if (bad) throw httpError(500, bad);
  // New-style secret keys (sb_secret_...) go in the apikey header only; legacy service_role JWTs in both.
  const auth = SERVICE_KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${SERVICE_KEY}` };
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: SERVICE_KEY,
        ...auth,
        "Content-Type": "application/json",
        ...(prefer ? { Prefer: prefer } : method !== "GET" ? { Prefer: "return=representation" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    console.error("db fetch failed", path, e?.message);
    throw httpError(500, "Can't reach Supabase. Check SUPABASE_URL is the Project URL, like https://xxxx.supabase.co");
  }
  const text = await r.text();
  if (!r.ok) {
    console.error("db error", path, r.status, text.slice(0, 300));
    throw httpError(500, setupHint(r.status, text) || "Database error.");
  }
  return text ? JSON.parse(text) : null;
}

/* ---------- private photo storage (Supabase Storage, private bucket) ---------- */
export const BUCKET = "pc-images";
// Object paths are always "<property uuid>/<random>.<ext>", made by the server.
export const IMAGE_PATH = /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{8,64}\.(jpg|png|webp)$/;
export const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function storage(path, { method = "POST", body } = {}) {
  const bad = configError();
  if (bad) throw httpError(500, bad);
  const auth = SERVICE_KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${SERVICE_KEY}` };
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/storage/v1/${path}`, {
      method,
      headers: { apikey: SERVICE_KEY, ...auth, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    console.error("storage fetch failed", path, e?.message);
    throw httpError(500, "Can't reach Supabase Storage. Check SUPABASE_URL.");
  }
  const text = await r.text();
  if (!r.ok) {
    console.error("storage error", path, r.status, text.slice(0, 300));
    if (/bucket not found/i.test(text)) throw httpError(500, "Photo storage is not set up. Run supabase/storage.sql in this Supabase project's SQL Editor.");
    throw httpError(500, setupHint(r.status, text) || "Photo storage error.");
  }
  return text ? JSON.parse(text) : null;
}

/** Short-lived read links for private photos. Returns Map(path -> https URL). */
export async function signPaths(paths, expiresIn = 3600) {
  const list = [...new Set(paths.filter((p) => IMAGE_PATH.test(p)))];
  const out = new Map();
  for (let i = 0; i < list.length; i += 500) {
    const rows = await storage(`object/sign/${BUCKET}`, { body: { expiresIn, paths: list.slice(i, i + 500) } });
    for (const r of rows || []) if (r?.signedURL && !r.error) out.set(r.path, `${SUPABASE_URL}/storage/v1${r.signedURL}`);
  }
  return out;
}

/** One-time upload link the admin's browser sends the file to (the key never leaves the server). */
export async function signUpload(path) {
  const r = await storage(`object/upload/sign/${BUCKET}/${path}`);
  if (!r?.url) throw httpError(500, "Photo storage error.");
  return `${SUPABASE_URL}/storage/v1${r.url}`;
}

export async function removePaths(paths) {
  const list = paths.filter((p) => IMAGE_PATH.test(p));
  if (list.length) await storage(`object/${BUCKET}`, { method: "DELETE", body: { prefixes: list } });
}

/** All storage paths referenced by a list of property rows (from their images column). */
export const imagePaths = (props) =>
  props.flatMap((p) => (Array.isArray(p?.images) ? p.images : []).map((i) => i?.path).filter(Boolean));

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
  if (ADMIN_PASSWORD.length < 12 || SESSION_SECRET.length < 32) throw httpError(500, "Admin is not configured: ADMIN_PASSWORD needs 12+ characters and SESSION_SECRET 32+ in Vercel, then redeploy.");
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
export function shapeProperty(cp, p, { tabs = [], showAddress = true, admin = false, signed = null } = {}) {
  // Private photos ({path}) get a short-lived signed link; older {url} entries must be https.
  const images = (Array.isArray(p.images) ? p.images : [])
    .map((i) => {
      if (!i) return null;
      if (i.path) {
        const url = signed?.get(i.path);
        return url ? { url, label: String(i.label || ""), ...(admin ? { path: i.path } : {}) } : null;
      }
      return typeof i.url === "string" && /^https:\/\//.test(i.url) ? { url: i.url, label: String(i.label || "") } : null;
    })
    .filter(Boolean);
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
