// POST /api/enquiry  { t, propertyId, kind, name, email, phone, checkIn, checkOut, guests, message }
import { db, wrap, send, sha256, clientIp, parseCookies, httpError, escapeHtml } from "./_lib.js";

const clean = (v, max) => String(v ?? "").trim().slice(0, max);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export default wrap(async (req, res) => {
  if (req.method !== "POST") throw httpError(405, "Method not allowed.");
  const b = typeof req.body === "object" && req.body ? req.body : {};
  const token = clean(b.t, 64);
  const [link] = token.length >= 20 ? await db(`pc_links?token_hash=eq.${sha256(token)}&select=*,pc_collections(*)`) : [];
  if (!link || link.revoked || !link.pc_collections?.active) throw httpError(403, "This link can't send enquiries.");
  // Only the browser that owns the link can send.
  const dev = parseCookies(req).pc_dev;
  if (!dev || sha256(dev) !== link.bound_device) throw httpError(403, "This link can't send enquiries.");

  const name = clean(b.name, 120);
  const email = clean(b.email, 160);
  const phone = clean(b.phone, 40);
  if (!name) throw httpError(400, "Please enter your name.");
  if (!email && !phone) throw httpError(400, "Please enter an email or a phone number.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, "Please check the email address.");

  const col = link.pc_collections;
  const propertyId = clean(b.propertyId, 40);
  const [cp] = await db(
    `pc_collection_properties?collection_id=eq.${col.id}&property_id=eq.${encodeURIComponent(propertyId)}&visible=eq.true&select=property_id,properties(title,property_code,location)`
  );
  if (!cp) throw httpError(400, "This property is not available.");

  // Light flood guard: max 10 enquiries per link per hour.
  const since = new Date(Date.now() - 3600e3).toISOString();
  const recent = await db(`pc_enquiries?link_id=eq.${link.id}&created_at=gte.${since}&select=id`);
  if (recent.length >= 10) throw httpError(429, "Too many requests. Please try again later.");

  const guestsN = Number.parseInt(b.guests, 10);
  const row = {
    collection_id: col.id,
    link_id: link.id,
    property_id: cp.property_id,
    kind: b.kind === "price" ? "price" : "booking",
    name, email: email || null, phone: phone || null,
    check_in: isDate(b.checkIn) ? b.checkIn : null,
    check_out: isDate(b.checkOut) ? b.checkOut : null,
    guests: Number.isFinite(guestsN) && guestsN > 0 && guestsN < 500 ? guestsN : null,
    message: clean(b.message, 2000) || null,
    ip: clientIp(req),
  };
  const [saved] = await db("pc_enquiries", { method: "POST", body: row });

  // Email the enquiry (Resend). The enquiry is already saved, so a mail failure loses nothing.
  const to = process.env.ENQUIRY_EMAIL;
  const key = process.env.RESEND_API_KEY;
  if (to && key) {
    const p = cp.properties || {};
    const lines = [
      ["Request", row.kind === "price" ? "Price request" : "Booking request"],
      ["Property", `${p.property_code ? p.property_code + " · " : ""}${p.title || ""} (${p.location || ""})`],
      ["Collection", col.name],
      ["Link sent to", link.recipient_name + (link.recipient_email ? ` <${link.recipient_email}>` : "")],
      ["Name", name], ["Email", email], ["Phone", phone],
      ["Dates", row.check_in ? `${row.check_in} → ${row.check_out || "?"}` : ""],
      ["Guests", row.guests ?? ""], ["Message", row.message || ""],
    ].filter(([, v]) => v !== "" && v != null);
    const html = `<table cellpadding="6" style="font-family:Arial,sans-serif;font-size:14px">${lines
      .map(([k, v]) => `<tr><td style="color:#777">${escapeHtml(k)}</td><td>${escapeHtml(v).replace(/\n/g, "<br>")}</td></tr>`)
      .join("")}</table>`;
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.FROM_EMAIL || "SwissProperty <onboarding@resend.dev>",
          to: to.split(",").map((s) => s.trim()).filter(Boolean),
          reply_to: email || undefined,
          subject: `${row.kind === "price" ? "Price" : "Booking"} request: ${p.property_code || p.title || "property"} from ${name}`,
          html,
        }),
      });
      if (r.ok) await db(`pc_enquiries?id=eq.${saved.id}`, { method: "PATCH", body: { emailed: true }, prefer: "return=minimal" });
      else console.error("resend", r.status, (await r.text()).slice(0, 200));
    } catch (e) {
      console.error("resend", e);
    }
  }
  send(res, 200, { ok: true });
});
