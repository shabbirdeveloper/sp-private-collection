// node test/admin.test.mjs — admin input cleaning against a mock database.
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://mock.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "x";
process.env.ADMIN_PASSWORD = "a-long-test-password";
process.env.SESSION_SECRET = "s".repeat(40);
const { makeSession } = await import("../api/_lib.js");
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); const p = u.pathname.replace("/rest/v1/", ""); const m = init.method || "GET";
  calls.push({ p, m, q: u.search, body: init.body ? JSON.parse(init.body) : undefined });
  if (m === "GET") return new Response("[]", { status: 200 });
  return new Response(JSON.stringify([{ id: "x", ...(init.body ? JSON.parse(init.body) : {}) }]), { status: 200 });
};
const admin = (await import("../api/admin.js")).default;
const post = async (body, cookie = `pc_admin=${makeSession()}`) => {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(d) { this.d = d; return this; } };
  await admin({ method: "POST", body, headers: { cookie, host: "pc.example", "x-forwarded-for": "1.1.1.1" } }, res);
  return res;
};
assert.equal((await post({ action: "properties" }, "")).s, 401, "needs sign-in");
let r = await post({ action: "saveProperty", code: " ab 12 ", bedrooms: "2", price_low_chf: "100", price_high_chf: "200", lift: "maybe",
  images: "https://img/1.jpg | Living room\njavascript:alert(1)\nhttp://plain/2.jpg", brochure_url: "" });
assert.equal(r.s, 200);
const body = calls.at(-1).body;
assert.equal(body.code, "AB12"); assert.equal(body.bedrooms, 2); assert.equal(body.lift, "");
assert.deepEqual(body.images, [{ url: "https://img/1.jpg", label: "Living room" }], "only https photos kept");
assert.equal((await post({ action: "saveProperty", code: "X1", price_low_chf: "300", price_high_chf: "200" })).s, 400, "range order checked");
assert.equal((await post({ action: "saveProperty", code: "X2", brochure_url: "javascript:x" })).s, 400);
r = await post({ action: "createLink", collectionId: "11111111-1111-1111-1111-111111111111", recipient_name: "Anna", tabs: ["request", "bogus"] });
assert.equal(r.s, 200); assert.match(r.d.url, /^https:\/\/pc\.example\/v\/[A-Za-z0-9_-]{32}$/);
const linkBody = calls.at(-1).body;
assert.deepEqual(linkBody.tabs, ["request"]); assert.ok(!JSON.stringify(linkBody).includes(r.d.url.split("/v/")[1]), "token not stored");
await post({ action: "updateLink", linkId: "11111111-1111-1111-1111-111111111111", tabs: [] });
assert.equal(calls.at(-1).body.tabs, null, "empty = all tabs");
console.log("All admin rules pass.");
