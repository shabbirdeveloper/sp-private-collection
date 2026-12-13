// GET /api/view?t=TOKEN  → the collection, only for the person the link was made for.
import { db, wrap, send, sha256, newToken, clientIp, parseCookies, cookie, httpError, shapeProperty, effectiveTabs, TAB_LABEL, PROPERTY_FIELDS, signPaths, imagePaths } from "./_lib.js";

const DENY = {
  invalid: "This link is not valid.",
  revoked: "This link has been switched off.",
  expired: "This link has expired.",
  used: "This link was already opened and can't be opened again.",
  device: "This link is private to the person it was sent to and was already opened on another device.",
  ip: "This link is private to the person it was sent to and can't be opened from this network.",
  closed: "This collection is not available right now.",
};

export default wrap(async (req, res) => {
  if (req.method !== "GET") throw httpError(405, "Method not allowed.");
  const token = String(req.query.t || "");
  if (token.length < 20 || token.length > 64) return send(res, 404, { error: DENY.invalid, reason: "invalid" });

  const [link] = await db(`pc_links?token_hash=eq.${sha256(token)}&select=*,pc_collections(*)`);
  if (!link) return send(res, 404, { error: DENY.invalid, reason: "invalid" });
  const col = link.pc_collections;
  const ip = clientIp(req);
  const now = new Date().toISOString();

  const block = async (reason) => {
    await db(`pc_links?id=eq.${link.id}`, {
      method: "PATCH",
      body: { blocked_count: (link.blocked_count || 0) + 1, last_blocked_at: now, last_blocked_ip: ip },
      prefer: "return=minimal",
    });
    send(res, 403, { error: DENY[reason], reason });
  };

  if (link.revoked) return send(res, 410, { error: DENY.revoked, reason: "revoked" });
  if (link.expires_at && new Date(link.expires_at) < new Date()) return send(res, 410, { error: DENY.expired, reason: "expired" });
  if (!col || !col.active) return send(res, 403, { error: DENY.closed, reason: "closed" });
  const tabs = effectiveTabs(col, link);
  if (!tabs.length) return send(res, 403, { error: DENY.closed, reason: "closed" });

  // Device binding: an httpOnly random id per browser. The first browser to open
  // the link owns it; any other browser is refused.
  const cookies = parseCookies(req);
  let device = cookies.pc_dev;
  const setDevice = !device || device.length < 20;
  if (setDevice) device = newToken();
  const deviceHash = sha256(device);

  if (!link.bound_device) {
    // Claim atomically: only succeeds if nobody claimed it in the meantime.
    const claimed = await db(`pc_links?id=eq.${link.id}&bound_device=is.null`, {
      method: "PATCH",
      body: { bound_device: deviceHash, bound_ip: ip, first_opened_at: now, last_opened_at: now, open_count: 1 },
    });
    if (!claimed?.length) return block("device");
  } else {
    if (col.link_mode === "once") return block("used");
    if (link.bound_device !== deviceHash) return block("device");
    if (col.ip_strict && link.bound_ip && link.bound_ip !== ip) return block("ip");
    await db(`pc_links?id=eq.${link.id}`, {
      method: "PATCH",
      body: { last_opened_at: now, open_count: (link.open_count || 0) + 1 },
      prefer: "return=minimal",
    });
  }

  if (setDevice) res.setHeader("Set-Cookie", cookie("pc_dev", device, { maxAge: 365 * 24 * 3600 }));

  const rows = await db(
    `pc_collection_properties?collection_id=eq.${col.id}&visible=eq.true&select=*,pc_properties(${PROPERTY_FIELDS})&order=sort_order.asc`
  );
  const live = rows.filter((r) => r.pc_properties);
  // Photos are in a private bucket: only this valid link gets read links, and they expire in an hour.
  const signed = await signPaths(imagePaths(live.map((r) => r.pc_properties)), 3600);
  const properties = live.map((r) => shapeProperty(r, r.pc_properties, { tabs, showAddress: col.show_address !== false, signed }));

  send(res, 200, {
    collection: {
      name: col.name,
      intro: col.intro || "",
      stay: col.stay_label || "",
      checkIn: col.check_in || "",
      checkOut: col.check_out || "",
      notes: col.notes || "",
      priceNotes: tabs.some((t) => t !== "request") ? col.price_notes || "" : "",
      rangeNotes: tabs.includes("range") ? col.range_notes || "" : "",
      linkMode: col.link_mode,
      tabs: tabs.map((t) => ({ id: t, label: TAB_LABEL[t] })),
    },
    recipient: link.recipient_name,
    properties,
  });
});
