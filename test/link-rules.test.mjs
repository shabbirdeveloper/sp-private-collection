process.env.SUPABASE_URL = "https://mock.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "x";
const { createHash } = await import("node:crypto");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const TOKEN = "abcdefghijklmnopqrstuvwxyz123456";
const col = { id: "c1", name: "Davos test", price_mode: "request", link_mode: "device", ip_strict: false, active: true };
const link = { id: "l1", token_hash: sha(TOKEN), recipient_name: "Anna", revoked: false, bound_device: null, open_count: 0, blocked_count: 0 };
const props = [
  { visible: true, sort_order: 1, lift: null, parking: null, price_range: "CHF 900-1200", properties: { id: "p1", title: "Apt A", property_code: "EW-01", address: "Secret 1", amenities: ["Lift"], highlights: [], property_images: [{ url: "u1", sort_order: 2 }, { url: "u0", sort_order: 1 }] } },
];
let lastProps = null;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const p = u.pathname.replace("/rest/v1/", ""); const m = init.method || "GET";
  const ok = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (p === "pc_links" && m === "GET") return ok(u.searchParams.get("token_hash") === `eq.${link.token_hash}` ? [{ ...link, pc_collections: col }] : []);
  if (p === "pc_links" && m === "PATCH") {
    if (u.searchParams.get("bound_device") === "is.null" && link.bound_device) return ok([]);
    Object.assign(link, JSON.parse(init.body)); return ok([link]);
  }
  if (p === "pc_collection_properties") { lastProps = u.search; return ok(props.filter(r => r.visible)); }
  throw new Error("unmocked " + m + " " + url);
};
const view = (await import("../api/view.js")).default;
const run = async (cookie, ip = "1.1.1.1", t = TOKEN) => {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(d) { this.d = d; return this; } };
  await view({ method: "GET", query: { t }, headers: { cookie: cookie || "", "x-forwarded-for": ip } }, res);
  return res;
};
const a = await run();
const devCookie = a.h["Set-Cookie"].split(";")[0];
console.log("1 first open:", a.s, a.d.properties?.length, "address hidden:", !("address" in a.d.properties[0]), "lift:", a.d.properties[0].lift, "img order:", a.d.properties[0].images.map(i=>i.url).join(","), "price hidden in request mode:", a.d.properties[0].priceRange === "");
const b = await run(devCookie, "9.9.9.9");
console.log("2 same device, other IP:", b.s);
const c = await run("", "1.1.1.1");
console.log("3 other device, same IP:", c.s, c.d.reason, "blocked:", link.blocked_count);
const d = await run(devCookie, "1.1.1.1", "wrongtokenwrongtokenwrongtoken12");
console.log("4 wrong token:", d.s);
col.ip_strict = true; const e = await run(devCookie, "9.9.9.9"); console.log("5 strict IP, other IP:", e.s, e.d.reason); col.ip_strict = false;
col.link_mode = "once"; const f = await run(devCookie); console.log("6 once mode, reload:", f.s, f.d.reason); col.link_mode = "device";
props[0].visible = false; const g = await run(devCookie); console.log("7 property switched off:", g.s, g.d.properties.length); props[0].visible = true;
link.revoked = true; const h = await run(devCookie); console.log("8 revoked:", h.s); link.revoked = false;
col.active = false; const i = await run(devCookie); console.log("9 page off:", i.s); col.active = true;
console.log("headers no-store:", a.h["Cache-Control"], "| robots:", a.h["X-Robots-Tag"]);
