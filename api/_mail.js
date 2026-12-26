// Sends the enquiry email. Two ways, chosen by which settings are present in Vercel:
//   1. Gmail (no domain needed): GMAIL_USER + GMAIL_APP_PASSWORD. Sent over Gmail's SMTP server
//      (smtp.gmail.com, port 465, TLS) from that Gmail address. A Google "app password" is needed,
//      which Google only offers once 2-Step Verification is on for that account.
//   2. Resend: RESEND_API_KEY (+ FROM_EMAIL on a verified domain).
// No extra package: a small SMTP client on Node's own tls module.
import tls from "node:tls";
import { randomBytes } from "node:crypto";

const EMAIL = /^[^\s@<>(),;:"\\\[\]]+@[^\s@<>(),;:"\\\[\]]+\.[^\s@<>(),;:"\\\[\]]+$/;
export const isEmail = (v) => typeof v === "string" && v.length <= 254 && EMAIL.test(v);
const oneLine = (v) => String(v ?? "").replace(/[\r\n]+/g, " ").trim();
const b64 = (s) => Buffer.from(String(s), "utf8").toString("base64");
const wrap76 = (s) => s.replace(/(.{76})/g, "$1\r\n");
// RFC 2047 encoded word, so names and subjects with ü, é, – etc. arrive intact.
const encodeWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

export function mailMode(env = process.env) {
  if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD) return "gmail";
  if (env.RESEND_API_KEY) return "resend";
  return null;
}

export function recipients(env = process.env) {
  return String(env.ENQUIRY_EMAIL || "").split(",").map((s) => s.trim()).filter(isEmail);
}

/** Builds a plain + HTML MIME message. Exported for tests. */
export function buildMessage({ from, fromName, to, replyTo, subject, text, html, date = new Date() }) {
  const boundary = `b_${randomBytes(12).toString("hex")}`;
  const domain = from.split("@")[1] || "localhost";
  const headers = [
    `From: ${fromName ? `${encodeWord(oneLine(fromName))} ` : ""}<${from}>`,
    `To: ${to.join(", ")}`,
    ...(replyTo && isEmail(replyTo) ? [`Reply-To: <${replyTo}>`] : []),
    `Subject: ${encodeWord(oneLine(subject))}`,
    `Date: ${date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${randomBytes(16).toString("hex")}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const part = (type, body) =>
    `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(body))}\r\n`;
  return `${headers.join("\r\n")}\r\n\r\n${part("text/plain", text)}${part("text/html", html)}--${boundary}--\r\n`;
}

/** Minimal SMTP over implicit TLS. `connect` is replaceable for tests. */
export function sendSmtp({ host, port, user, pass, from, to, message, timeoutMs = 15000 }, connect = defaultConnect) {
  return new Promise((resolve, reject) => {
    const sock = connect({ host, port });
    let buf = "";
    let waiting = null;
    let finished = false;
    const done = (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { sock.end(); } catch { /* ignore */ }
      if (err) reject(err); else resolve();
    };
    const timer = setTimeout(() => done(new Error("SMTP timeout")), timeoutMs);
    sock.on("error", (e) => done(e));
    sock.on("close", () => done(new Error("SMTP connection closed")));
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      // A reply is complete when a line has the code followed by a space (or just the code).
      let m;
      while ((m = buf.match(/^(\d{3})(?:[ ][^\r\n]*)?\r\n/m)) && waiting) {
        const end = buf.indexOf(m[0]) + m[0].length;
        const text = buf.slice(0, end);
        buf = buf.slice(end);
        const w = waiting;
        waiting = null;
        w(Number(m[1]), text);
      }
    });
    const expect = (codes) =>
      new Promise((res, rej) => {
        waiting = (code, text) => (codes.includes(code) ? res(code) : rej(new Error(`SMTP ${code}: ${oneLine(text).slice(0, 160)}`)));
      });
    const cmd = (line, codes) => { const p = expect(codes); sock.write(`${line}\r\n`); return p; };

    (async () => {
      await expect([220]);
      await cmd(`EHLO ${from.split("@")[1] || "localhost"}`, [250]);
      await cmd(`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, [235]);
      await cmd(`MAIL FROM:<${from}>`, [250]);
      for (const r of to) await cmd(`RCPT TO:<${r}>`, [250, 251]);
      await cmd("DATA", [354]);
      // Dot-stuffing: a line starting with "." gets a second "." (RFC 5321 4.5.2).
      const body = message.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
      await cmd(`${body.endsWith("\r\n") ? body : `${body}\r\n`}.`, [250]);
      try { await cmd("QUIT", [221]); } catch { /* the message is already accepted */ }
    })().then(() => done(), (e) => done(e));
  });
}

function defaultConnect({ host, port }) {
  return tls.connect({ host, port, servername: host });
}

/**
 * Sends one enquiry email. Returns "gmail" | "resend" when accepted, null when no sender is set.
 * Throws on failure (the enquiry is already saved by then).
 */
export async function sendEnquiryMail({ subject, text, html, replyTo }, { env = process.env, connect } = {}) {
  const to = recipients(env);
  const mode = mailMode(env);
  if (!to.length || !mode) return null;
  if (mode === "gmail") {
    const user = String(env.GMAIL_USER).trim();
    if (!isEmail(user)) throw new Error("GMAIL_USER must be the full Gmail address.");
    const message = buildMessage({ from: user, fromName: env.FROM_NAME || "SwissProperty enquiries", to, replyTo, subject, text, html });
    await sendSmtp(
      { host: "smtp.gmail.com", port: 465, user, pass: String(env.GMAIL_APP_PASSWORD).replace(/\s+/g, ""), from: user, to, message },
      connect
    );
    return "gmail";
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.FROM_EMAIL || "SwissProperty <onboarding@resend.dev>",
      to,
      reply_to: replyTo && isEmail(replyTo) ? replyTo : undefined,
      subject: oneLine(subject),
      html,
      text,
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return "resend";
}
