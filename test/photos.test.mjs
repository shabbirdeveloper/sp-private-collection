// node test/photos.test.mjs — private photo upload, ordering, deletion and signed links (mock Supabase).
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "https://mock.supabase.co/";
process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_test";
process.env.ADMIN_PASSWORD = "a-long-test-password";
process.env.SESSION_SECRET = "s".repeat(40);
const { makeSession, shapeProperty, IMAGE_PATH } = await import("../api/_lib.js");

const PID = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
let images = [{ path: `${PID}/aaaaaaaaaaaa.jpg`, label: "" }, { url: "https://old.example/1.jpg", label: "" }];
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const m = init.method || "GET";
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ path: u.pathname, m, body, headers: init.headers });
  if (u.pathname.startsWith("/storage/v1/object/upload/sign/"))
    return Response.json({ url: `/object/upload/sign/${u.pathname.split("/sign/")[1]}?token=t` });
  if (u.pathname === "/storage/v1/object/sign/pc-images")
    return Response.json(body.paths.map((p) => ({ path: p, signedURL: `/object/sign/pc-images/${p}?token=r`, error: null })));
  if (u.pathname === "/storage/v1/object/pc-images" && m === "DELETE") return Response.json([]);
  if (u.pathname === "/rest/v1/pc_properties") {
    if (m === "PATCH") { images = body.images ?? images; return new Response(null, { status: 204 }); }
    return Response.json([{ id: PID, code: "DQ1", images, bedrooms: 1, status: "Available" }]);
  }
  return Response.json([]);
};
const admin = (await import("../api/admin.js")).default;
const post = async (body) => {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(d) { this.d = d; return this; } };
  await admin({ method: "POST", body, headers: { cookie: `pc_admin=${makeSession()}`, host: "pc.example" } }, res);
  return res;
};

// Upload link: only images, path made by the server under the property's folder.
assert.equal((await post({ action: "signUpload", propertyId: PID, contentType: "image/gif" })).s, 400, "gif refused");
assert.equal((await post({ action: "signUpload", propertyId: "../x", contentType: "image/png" })).s, 400, "bad id refused");
let r = await post({ action: "signUpload", propertyId: PID, contentType: "image/png" });
assert.equal(r.s, 200);
assert.ok(r.d.path.startsWith(`${PID}/`) && r.d.path.endsWith(".png") && IMAGE_PATH.test(r.d.path), "server-made path");
assert.match(r.d.uploadUrl, /^https:\/\/mock\.supabase\.co\/storage\/v1\/object\/upload\/sign\/pc-images\/.+\?token=t$/);
const signCall = calls.find((c) => c.path.startsWith("/storage/v1/object/upload/sign/"));
assert.equal(signCall.headers.apikey, "sb_secret_test"); assert.equal(signCall.headers.Authorization, undefined, "sb_ key only in apikey");
const newPath = r.d.path;

// Adding: paths for another property or made-up names are ignored.
r = await post({ action: "addImages", propertyId: PID, paths: [newPath, `${OTHER}/bbbbbbbbbbbb.jpg`, `${PID}/../../x.jpg`, "https://evil/x.jpg"] });
assert.equal(r.s, 200);
assert.deepEqual(images.map((i) => i.path || i.url), [`${PID}/aaaaaaaaaaaa.jpg`, "https://old.example/1.jpg", newPath]);
assert.ok(r.d.property.images.every((i) => i.url.startsWith("https://")), "admin gets signed links");
assert.equal(r.d.property.images[0].url, `https://mock.supabase.co/storage/v1/object/sign/pc-images/${PID}/aaaaaaaaaaaa.jpg?token=r`);
assert.equal((await post({ action: "addImages", propertyId: PID, paths: [`${OTHER}/bbbbbbbbbbbb.jpg`] })).s, 400, "nothing valid to add");

// Reorder + delete: unknown entries can't be injected; removed files are deleted from storage.
calls.length = 0;
r = await post({ action: "setImages", propertyId: PID, images: [{ path: newPath, label: "Cover" }, { url: "https://old.example/1.jpg" }, { path: `${OTHER}/cccccccccccc.jpg` }, { url: "https://evil/x.jpg" }] });
assert.equal(r.s, 200);
assert.deepEqual(images, [{ path: newPath, label: "Cover" }, { url: "https://old.example/1.jpg", label: "" }]);
const del = calls.find((c) => c.m === "DELETE");
assert.deepEqual(del.body, { prefixes: [`${PID}/aaaaaaaaaaaa.jpg`] }, "only the removed file of this property is deleted");

// Public shaping: stored photos appear only with a signed link; path is admin-only.
const signed = new Map([[newPath, "https://mock.supabase.co/storage/v1/object/sign/pc-images/x?token=r"]]);
const pub = shapeProperty({ visible: true }, { id: PID, images: [{ path: newPath }, { path: `${PID}/unsigned1234.jpg` }, { url: "javascript:x" }] }, { tabs: ["request"], signed });
assert.equal(pub.images.length, 1); assert.equal(pub.images[0].path, undefined, "no storage path to visitors");
const none = shapeProperty({ visible: true }, { id: PID, images: [{ path: newPath }] }, { tabs: ["request"] });
assert.equal(none.images.length, 0, "no signed link, no photo");

// Missing bucket gives a setup hint.
const base = globalThis.fetch;
globalThis.fetch = async (url, init) => new URL(url).pathname.startsWith("/storage/")
  ? new Response(JSON.stringify({ statusCode: "404", error: "Bucket not found", message: "Bucket not found" }), { status: 400 })
  : base(url, init);
r = await post({ action: "signUpload", propertyId: PID, contentType: "image/jpeg" });
assert.equal(r.s, 500); assert.match(r.d.error, /storage\.sql/);
console.log("All photo rules pass.");
