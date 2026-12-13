// node test/link-rules.test.mjs — checks link rules, tab switches and price hiding against a mock database.
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://mock.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "x";
const { createHash } = await import("node:crypto");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const TOKEN = "abcdefghijklmnopqrstuvwxyz123456";
const col = { id: "c1", name: "Davos test", link_mode: "device", ip_strict: false, active: true, show_address: true, tab_request: true, tab_range: true, tab_price: true, stay_label: "16–22 Jan 2027" };
const link = { id: "l1", token_hash: sha(TOKEN), recipient_name: "Anna", revoked: false, bound_device: null, open_count: 0, blocked_count: 0, tabs: null };
const props = [
  { visible: true, sort_order: 1, note: null, pc_properties: { id: "p1", code: "DQ189DP", pos: 1, address: "Untere Albertistrasse 4", place: "Davos Platz", walk_min: 27, car_min: 5, bedrooms: 0, bathrooms: "1", status: "Available", price_chf: 17500, price_low_chf: 17500, price_high_chf: 17900, brochure_pages: 4, brochure_url: "https://secret.example/b.pdf", images: [{ url: "https://img/1.jpg" }, { url: "javascript:alert(1)" }] } },
];
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const p = u.pathname.replace("/rest/v1/", ""); const m = init.method || "GET";
  const ok = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (p === "pc_links" && m === "GET") return ok(u.searchParams.get("token_hash") === `eq.${link.token_hash}` ? [{ ...link, pc_collections: col }] : []);
  if (p === "pc_links" && m === "PATCH") {
    if (u.searchParams.get("bound_device") === "is.null" && link.bound_device) return ok([]);
    Object.assign(link, JSON.parse(init.body)); return ok([link]);
  }
  if (p === "pc_collection_properties") return ok(props.filter((r) => r.visible));
  throw new Error("unmocked " + m + " " + url);
};
const view = (await import("../api/view.js")).default;
const run = async (cookie, ip = "1.1.1.1", t = TOKEN) => {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(d) { this.d = d; return this; } };
  await view({ method: "GET", query: { t }, headers: { cookie: cookie || "", "x-forwarded-for": ip } }, res);
  return res;
};

const a = await run();
assert.equal(a.s, 200, "first open works");
const devCookie = a.h["Set-Cookie"].split(";")[0];
const p0 = a.d.properties[0];
assert.deepEqual(a.d.collection.tabs.map((t) => t.id), ["request", "range", "price"]);
assert.equal(p0.price, 17500); assert.equal(p0.priceLow, 17500); assert.equal(p0.priceHigh, 17900);
assert.equal(p0.images.length, 1, "only https images");
assert.ok(!("brochure_url" in p0), "brochure link never sent");
assert.equal(p0.address, "Untere Albertistrasse 4");
assert.equal(a.h["Cache-Control"], "no-store, private");

assert.equal((await run(devCookie, "9.9.9.9")).s, 200, "same device, other network");
const c = await run("", "1.1.1.1");
assert.equal(c.s, 403); assert.equal(c.d.reason, "device"); assert.equal(link.blocked_count, 1, "forwarded link is blocked and counted");
assert.equal((await run(devCookie, "1.1.1.1", "wrongtokenwrongtokenwrongtoken12")).s, 404);
col.ip_strict = true; assert.equal((await run(devCookie, "9.9.9.9")).d.reason, "ip"); col.ip_strict = false;
col.link_mode = "once"; assert.equal((await run(devCookie)).d.reason, "used"); col.link_mode = "device";
props[0].visible = false; assert.equal((await run(devCookie)).d.properties.length, 0, "property switch"); props[0].visible = true;
link.revoked = true; assert.equal((await run(devCookie)).s, 410); link.revoked = false;
col.active = false; assert.equal((await run(devCookie)).s, 403); col.active = true;

// Request-only link: no prices at all in the response.
link.tabs = ["request"];
let r = await run(devCookie);
assert.deepEqual(r.d.collection.tabs.map((t) => t.id), ["request"]);
assert.ok(!("price" in r.d.properties[0]) && !("priceLow" in r.d.properties[0]), "no prices for a request-only link");
assert.ok(!JSON.stringify(r.d).includes("17500"), "no price figure anywhere");
// Range-only link: range, no single price.
link.tabs = ["range"]; r = await run(devCookie);
assert.ok(!("price" in r.d.properties[0]) && r.d.properties[0].priceLow === 17500);
// Collection switches the range tab off: that link now sees nothing.
col.tab_range = false; r = await run(devCookie);
assert.equal(r.s, 403); assert.equal(r.d.reason, "closed"); col.tab_range = true;
// Tab off for everyone, link allows all: the other two remain.
link.tabs = null; col.tab_price = false; r = await run(devCookie);
assert.deepEqual(r.d.collection.tabs.map((t) => t.id), ["request", "range"]); assert.ok(!("price" in r.d.properties[0])); col.tab_price = true;
// Address switch.
col.show_address = false; r = await run(devCookie); assert.equal(r.d.properties[0].address, ""); col.show_address = true;

console.log("All link, tab and price rules pass.");
