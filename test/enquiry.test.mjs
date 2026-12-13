// node test/enquiry.test.mjs — enquiry rules against a mock database (no email is sent: no RESEND key).
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://mock.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "x";
delete process.env.RESEND_API_KEY;
const { createHash } = await import("node:crypto");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const TOKEN = "abcdefghijklmnopqrstuvwxyz123456", DEV = "device-cookie-value-1234567890";
const PID = "11111111-1111-1111-1111-111111111111";
const col = { id: "c1", name: "Davos", active: true, tab_request: true, tab_range: true, tab_price: true };
const link = { id: "l1", token_hash: sha(TOKEN), recipient_name: "Anna", revoked: false, bound_device: sha(DEV), tabs: null };
const saved = [];
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const p = u.pathname.replace("/rest/v1/", ""); const m = init.method || "GET";
  const ok = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (p === "pc_links") return ok(u.searchParams.get("token_hash") === `eq.${link.token_hash}` ? [{ ...link, pc_collections: col }] : []);
  if (p === "pc_collection_properties") return ok(u.searchParams.get("property_id") === `eq.${PID}` ? [{ property_id: PID, pc_properties: { code: "DQ189DP" } }] : []);
  if (p === "pc_enquiries" && m === "GET") return ok([]);
  if (p === "pc_enquiries" && m === "POST") { const r = JSON.parse(init.body); saved.push(r); return ok([{ id: "e1", ...r }]); }
  throw new Error("unmocked " + m + " " + url);
};
const handler = (await import("../api/enquiry.js")).default;
const post = async (body, cookie = `pc_dev=${DEV}`) => {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(d) { this.d = d; return this; } };
  await handler({ method: "POST", body: { t: TOKEN, propertyId: PID, name: "Ben", email: "ben@example.com", ...body }, headers: { cookie, "x-forwarded-for": "1.1.1.1" } }, res);
  return res;
};
assert.equal((await post({ kind: "booking", tab: "range" })).s, 200);
assert.equal(saved.at(-1).tab, "range");
assert.equal((await post({ kind: "brochure", tab: "request" })).s, 200);
assert.equal(saved.at(-1).kind, "brochure");
assert.equal((await post({ kind: "price", tab: "price" })).s, 400, "price request only on the request tab");
assert.equal((await post({ kind: "booking" }, "pc_dev=someone-else-device-0000000")).s, 403, "forwarded device can't send");
assert.equal((await post({ kind: "booking", propertyId: "22222222-2222-2222-2222-222222222222" })).s, 400, "property not on page");
link.tabs = ["request"];
await post({ kind: "booking", tab: "price" }); assert.equal(saved.at(-1).tab, "request", "tab the link can't see is not recorded");
assert.equal((await post({ kind: "booking", checkIn: "2027-01-22", checkOut: "2027-01-16" })).s, 400, "dates checked");
console.log("All enquiry rules pass.");
